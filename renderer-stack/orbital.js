// Cinematic orbital atmosphere for Universal tactical space battles.
//
// Plain three r182 WebGL2 + @takram/three-atmosphere + postprocessing. There is
// no React root and no second canvas here: the caller already owns the r182
// WebGLRenderer (`view.renderer`), the scene, the camera and the HUD overlay,
// and hands this module a synchronous `drawNative` that performs the normal
// game draw. This module replaces only the active space draw.
//
//   const orbital = await createSpaceAtmosphere(view, {
//     dominantDisk,      // (scene) => { mesh, sphere } | null   (the game's own)
//     lighting,          // the game's shared lighting uniforms
//     incidentTargetsGL  // (renderer) => void, the game's incident-light install
//   });
//   orbital.render(world, dt, () => view.drawNative(world, r, dt));
//   orbital.dispose();
//
// Contract
//   The creator throws on invalid assets or renderer setup so the caller can
//   retain normal rendering. Without a modeled planet, a distant neighboring
//   world is added to the authored backdrop alongside the catalog stars.
//   render() is synchronous, draws one frame, and calls drawNative() itself; if
//   the module is disposed or the renderer has been replaced it falls back to
//   drawNative() unchanged.
//
// What this reproduces (calibrated against the working R3F study)
//   - a fixed planet anchor posed in map units by orbit-anchor.js, with its
//     own slow cloud clock, and put back afterwards;
//   - fixed Terminator sun key shared by the planet surface, the atmosphere and
//     the shadow pass, with the map's own sun restored when the draw ends;
//   - the catalog sky (orbit-sky.js) and the precomputed scattering tables
//     (tables/*.bin, byte-identical to the package assets);
//   - ACES filmic tone mapping and FXAA after the aerial perspective, and the
//     standard sRGB encode the native display pipeline also applies.
//
// Native post caveat
//   The game's own post chain (bloom, grade, close-edge resolve, lens flare)
//   reads its scene colour from a target it allocates itself, so it cannot also
//   feed the Takram composer. For this draw only, post.begin is replaced by a
//   one-line redirect into the composer's input buffer that returns false, and
//   post.flare is disabled; post.end() then never runs and the composer owns the
//   final image. Everything touched (post.begin, post.flare, post.r,
//   updateShadows, renderer.render, the planet material's uniforms) is restored
//   in a finally block, and the game's HUD overlay canvas is never involved.
//   Bloom and grade are therefore absent from this path by construction, not by
//   tuning.
//
// Asset locations
//   tables/*.bin are fetched with a relative same-origin URL resolved against
//   import.meta.url, so the build must emit this file as a real ES module with
//   import.meta.url preserved and copy tables/ next to the emitted bundle. No
//   network asset is requested.
import * as T from 'three';
import { Ellipsoid } from '@takram/three-geospatial';
import { AerialPerspectiveEffect, AtmosphereParameters } from '@takram/three-atmosphere';
import {
  EffectComposer,
  EffectPass,
  FXAAEffect,
  Pass,
  ToneMappingEffect,
  ToneMappingMode
} from 'postprocessing';
import { createPlanetAnchor, fitPlanetGeometry, TERMINATOR_KEY, terminatorSun } from './orbit-anchor.js';
import { createDistantWorld } from './distant-world.js';
import { planetBounceRadiance } from '../public/js/planetshine.js';
import { createOrbitalSky, selfCheckStarsCatalog } from './orbit-sky.js';

const TABLES = new URL('./tables/', import.meta.url);
// Same sphere the tables were generated for; also the world-to-ECEF scale unit.
const RADIUS = AtmosphereParameters.DEFAULT.bottomRadius;

// Takram's aerial perspective, kept intact up to mainImage() and then narrowed:
// the precomputed scattering and transmittance functions still do the work, but
// the integration is limited to the globe using the live depth, so it cannot
// fog foreground ships or the HUD, and it cannot darken the sky twice.
const AIR_MAIN_IMAGE = /* glsl */ `
    void mainImage(const vec4 inputColor, const vec2 uv, out vec4 outputColor) {
      outputColor = vec4(inputColor.rgb,1.0);
      vec3 ray = normalize(vRayDirection);
      vec3 c = vCameraPosition;
      float b = dot(c, ray);
      float closest2 = max(dot(c,c) - b*b, 0.0);
      float top2 = ATMOSPHERE.top_radius * ATMOSPHERE.top_radius;
      if (b >= 0.0 || closest2 >= top2) return;
      float entry = -b - sqrt(top2 - closest2);
      float ground2 = ATMOSPHERE.bottom_radius * ATMOSPHERE.bottom_radius;
      if (dot(c,c) <= ground2) return;
      float depth = readDepthValue(depthBuffer, uv);
      if(depth < 1.0 - 1e-7){
        vec4 viewHit = inverseProjectionMatrix * vec4(uv*2.0-1.0, depth*2.0-1.0, 1.0);
        vec3 worldHit = (inverseViewMatrix * vec4(viewHit.xyz/viewHit.w,1.0)).xyz;
        vec3 hit = (worldToECEFMatrix*vec4(worldHit,1.0)).xyz*METER_TO_LENGTH_UNIT;
        if (length(hit-c) < entry-0.003*ATMOSPHERE.bottom_radius) return;
      }
      vec3 tr;
      vec3 air;
      if (closest2 < ground2) {
        float planetHit=-b-sqrt(ground2-closest2);
        air=GetSkyRadianceToPoint(c,c+ray*(planetHit-0.15),0.0,sunDirection,tr);
      } else {
        air=GetSkyRadiance(c,ray,0.0,sunDirection,tr);
      }
      air=clamp(air,vec3(0.0),vec3(0.40));
      if(any(isnan(air))) return;
      outputColor.rgb = inputColor.rgb * mix(vec3(1.0),clamp(tr,0.0,1.0),0.38) + air;
    }
`;

async function table(name) {
  const response = await fetch(new URL(name, TABLES), { credentials: 'same-origin' });
  if (!response.ok) throw new Error('Atmosphere table ' + name + ' is unavailable (' + response.status + ')');
  return response.arrayBuffer();
}

// The tables are raw little-endian half-float RGBA, the same bytes the package
// ships; the element count is the only structural check needed.
function lut(buffer, name, width, height, depth) {
  if (buffer.byteLength % 2 !== 0) throw new Error('Corrupt atmosphere table: ' + name);
  const data = new Uint16Array(buffer);
  if (data.length !== width * height * (depth || 1) * 4) {
    throw new Error('Corrupt atmosphere table: ' + name);
  }
  const texture = depth
    ? new T.Data3DTexture(data, width, height, depth)
    : new T.DataTexture(data, width, height);
  texture.format = T.RGBAFormat;
  texture.type = T.HalfFloatType;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// The game's tactical draw, into the composer's input buffer.
class NativeDrawPass extends Pass {
  constructor(draw) {
    super('Universal native battle');
    this.needsSwap = false;
    this.draw = draw;
  }
  render(renderer, inputBuffer) {
    this.draw(renderer, inputBuffer);
  }
}

export async function createSpaceAtmosphere(view, { dominantDisk, lighting, incidentTargetsGL, calibrated = false, neighborhood, readPlanetAlbedo }) {
  const renderer = view?.renderer;
  if (!renderer?.isWebGLRenderer || !view.scene || !view.camera || !view.bgScene || !view.post?.begin)
    throw new Error('Orbital postprocessing needs a complete WebGL space view');

  // Favor the original mesh. Painted planets remain in the original backdrop;
  // only an actual globe can act as the geometric scattering anchor.
  let anchor = null;
  if (calibrated) {
    const disk = dominantDisk(view.scene);
    if (disk?.mesh?.material?.uniforms?.atmosphere) anchor = createPlanetAnchor(disk.mesh, { calibrated });
  } else {
    let coverage = 0;
    view.scene.traverseVisible(mesh => {
      if (!mesh.isMesh || !mesh.material?.visible || !mesh.material?.userData?.planet || !mesh.material.uniforms?.atmosphere) return;
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      const fitted = fitPlanetGeometry(mesh.geometry);
      if (!fitted) return;
      try {
        const body = createPlanetAnchor(mesh, { fitted });
        const angularSize = body.radius / body.center.length();
        if (angularSize > coverage) { anchor = body; coverage = angularSize; }
      } catch { /* An unsupported authored disk keeps its original appearance. */ }
    });
  }
  const floating = renderer.extensions.has('EXT_color_buffer_float');
  const [stars, ...tables] = await Promise.all([
    table('stars.bin'),
    ...(floating ? ['transmittance.bin', 'scattering.bin', 'irradiance.bin', 'higher_order_scattering.bin'].map(table) : [])
  ]);
  selfCheckStarsCatalog(stars);

  // Textures and the sky scene are owned here; the composer owns its own
  // passes and effects and is disposed separately.
  const created = [];
  const track = resource => {
    created.push(resource);
    return resource;
  };
  let atmosphere = null;
  let composer = null;
  const previousToneMapping = renderer.toneMapping;
  const previousAutoClear = renderer.autoClear;
  const previousOutputColorSpace = renderer.outputColorSpace;
  const restoreOutput = () => {
    renderer.toneMapping = previousToneMapping;
    renderer.autoClear = previousAutoClear;
    renderer.outputColorSpace = previousOutputColorSpace;
  };
  try {
    const sky = track(createOrbitalSky(stars));
    const distant = anchor ? null : track(createDistantWorld(view.rig, neighborhood()));
    anchor ||= distant.anchor;
    const tunedAbregado = calibrated && !distant;
    // Additive: keep each map's own background art behind the catalog.
    sky.scene.background = null;
    if (tables.length) {
      const [transmittance, scattering, irradiance, higherOrder] = tables;
      atmosphere = new AerialPerspectiveEffect(view.camera, {
        transmittanceTexture: track(lut(transmittance, 'transmittance', 256, 64)),
        scatteringTexture: track(lut(scattering, 'scattering', 256, 128, 32)),
        irradianceTexture: track(lut(irradiance, 'irradiance', 64, 16)),
        higherOrderScatteringTexture: track(lut(higherOrder, 'higher_order_scattering', 256, 128, 32)),
        sky: true,
        sun: false,
        moon: false,
        ground: false,
        correctAltitude: false,
        correctGeometricError: false,
        ellipsoid: new Ellipsoid(RADIUS, RADIUS, RADIUS)
      });

      // Keep Takram's precomputed functions; replace only the integration.
      const source = atmosphere.getFragmentShader();
      const entry = source.indexOf('void mainImage(');
      if (entry < 0) throw new Error('Unexpected Takram shader revision');
      atmosphere.setFragmentShader(source.slice(0, entry) + AIR_MAIN_IMAGE);
      atmosphere.blendMode.opacity.value = 1;
      const scale = RADIUS / anchor.radius;
      atmosphere.worldToECEFMatrix
        .makeScale(scale, scale, scale)
        .setPosition(-anchor.center.x * scale, -anchor.center.y * scale, -anchor.center.z * scale);
    }

    renderer.toneMapping = T.NoToneMapping;
    incidentTargetsGL(renderer);

    composer = new EffectComposer(renderer, {
      frameBufferType: floating ? T.HalfFloatType : T.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: true,
      multisampling: 0
    });

    const key = new T.Vector3();
    const mapKey = new T.Vector3();
    const lastSun = lighting.sunDir.value;
    const size = [0, 0];
    // The composer sizes its buffers and every pass/fx resolution from the
    // renderer's drawing buffer, not from the CSS box, so a resolution change
    // (gfx.scale or a supersample adjustment) is a resize even when the game
    // keeps the same logical size for its own layout.
    const drawing = new T.Vector2();
    let queued = null;
    let disposed = false;
    let frames = 0;
    let lastSample = null;
    const fallbackAlbedo = [0.34, 0.34, 0.34];
    let albedo = distant?.albedo || fallbackAlbedo, probing = false;
    const reflection = { source: { sphere: anchor }, rgb: [0, 0, 0] };
    const keyVector = [], centerVector = anchor.center.toArray(), rgb = [];

    // Feed the composer's input buffer with the real tactical draw. Only the
    // live tactical draws use the fixed key; internal reflection, shadow and
    // probe passes keep their normal resource ownership.
    function drawInto(gl, target) {
      if (!queued) return;
      const uniforms = queued.body?.mesh.material.uniforms;
      const atmosphereValue = atmosphere && uniforms?.atmosphere?.value;
      const previousAtmosphere = atmosphereValue ? atmosphereValue.clone() : null;
      const previousSurfaceSun = uniforms?.sunDir;
      const glRender = gl.render;
      const updateShadows = view.updateShadows;
      const post = view.post;
      const previousBegin = post.begin;
      const previousFlare = post.flare;
      const previousOutput = post.r;
      try {
        if (atmosphereValue) atmosphereValue.setW(0);
        if (uniforms && previousSurfaceSun) uniforms.sunDir = { value: key };
        if (queued.body && !distant && typeof updateShadows === 'function') {
          view.updateShadows = function (...args) {
            lastSun.copy(key);
            return updateShadows.apply(this, args);
          };
        }
        post.flare = false;
        post.begin = function () {
          gl.setRenderTarget(target);
          return false;
        };
        gl.render = function (scene, camera) {
          if (scene === view.bgScene) {
            // Fitting a planet does not make its map's painted sky disposable.
            // Only the reviewed Abregado shot replaces its authored backdrop.
            if (!tunedAbregado || !queued.body) glRender.call(this, scene, camera);
            glRender.call(this, sky.scene, camera);
            if (distant && queued.body) {
              // Use an extended clip only for the backdrop pass. The real
              // world and its foreground depth keep the tactical camera.
              const far = camera.far;
              try {
                camera.far = Math.max(far, distant.far);
                camera.updateProjectionMatrix();
                glRender.call(this, distant.scene, camera);
              } finally {
                camera.far = far;
                camera.updateProjectionMatrix();
              }
            }
            return;
          }
          if (scene === view.scene) {
            if (queued.body && !distant) lastSun.copy(key);
            if (gl.getRenderTarget() === target) target.texture.userData.incidentScene = true;
          }
          return glRender.call(this, scene, camera);
        };
        queued.draw(queued.body ? reflection : null);
      } finally {
        gl.render = glRender;
        view.updateShadows = updateShadows;
        post.begin = previousBegin;
        post.flare = previousFlare;
        post.r = previousOutput;
        lastSun.copy(mapKey);
        if (previousAtmosphere) atmosphereValue.copy(previousAtmosphere);
        if (uniforms && previousSurfaceSun) uniforms.sunDir = previousSurfaceSun;
        target.texture.userData.incidentScene = false;
      }
    }

    composer.addPass(new NativeDrawPass(drawInto));
    if (atmosphere) composer.addPass(new EffectPass(view.camera, atmosphere));
    composer.addPass(new EffectPass(view.camera, new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })));
    composer.addPass(new EffectPass(view.camera, new FXAAEffect()));

    function render(world, dt, drawNative) {
      if (typeof drawNative !== 'function') return;
      if (disposed || !world || renderer !== view.renderer) return drawNative();
      const width = Math.max(1, Math.round(view.width || 0));
      const height = Math.max(1, Math.round(view.height || 0));
      renderer.getDrawingBufferSize(drawing);
      if (size[0] !== width || size[1] !== height || size[2] !== drawing.x || size[3] !== drawing.y) {
        size[0] = width;
        size[1] = height;
        size[2] = drawing.x;
        size[3] = drawing.y;
        // The logical size stays the caller's (updateStyle false); the composer
        // reads the fresh drawing buffer while resizing its own targets.
        composer.setSize(width, height, false);
      }
      const time = Number.isFinite(world.time) ? world.time : 0;
      mapKey.copy(lastSun);
      // A scripted planet death must not leave a ghost disk of scattering.
      let body = anchor;
      if (body) {
        let object = body.mesh;
        const scene = distant?.scene || view.scene;
        while (object && object !== scene && object.visible) object = object.parent;
        if (object !== scene) body = null;
      }
      if (atmosphere) atmosphere.blendMode.opacity.value = body ? 1 : 0;
      if (body) {
        if (tunedAbregado) key.copy(TERMINATOR_KEY);
        else terminatorSun(body.center, mapKey, key);
        atmosphere?.sunDirection.copy(key);
      }
      queued = { body, draw: drawNative };
      // The composer's last pass renders to the canvas, and that is the only
      // place three reads renderer.outputColorSpace; scene draws go to a render
      // target and stay linear, so this adds no shader variants to the battle.
      // It gives the standard sRGB encode the native display pipeline also
      // applies, after ACES and FXAA.
      const outputColorSpace = renderer.outputColorSpace;
      try {
        if (body) {
          body.apply(time);
          if (!distant && !probing && readPlanetAlbedo) {
            probing = true;
            readPlanetAlbedo(renderer, body.mesh, body, () => !disposed).then(color => {
              if (!disposed && color) albedo = color;
            }).catch(error => console.warn('Planet albedo unavailable; using neutral reflectance.', error));
          }
          key.toArray(keyVector);
          lighting.sunColor.value.toArray(rgb);
          reflection.rgb = planetBounceRadiance(keyVector, centerVector, rgb, albedo);
        }
        renderer.outputColorSpace = T.SRGBColorSpace;
        composer.render(dt || 0);
        frames++;
        lastSample = body
          ? { mode: 'planet', source: distant ? 'distant' : 'authored', neighborhood: distant?.neighborhood,
              atmosphere: !!atmosphere, ...body.sample(time, key, sky.signature),
              bounce: { radiance: reflection.rgb, albedo: [...albedo], source: distant ? 'procedural' : albedo === fallbackAlbedo ? 'neutral' : 'measured' } }
          : { mode: 'sky', atmosphere: false, time, sky: sky.signature };
      } finally {
        renderer.outputColorSpace = outputColorSpace;
        queued = null;
        body?.restore();
      }
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      queued = null;
      anchor?.restore();
      composer.dispose();
      for (const resource of created) resource.dispose?.();
      restoreOutput();
      renderer.setRenderTarget(null);
    }

    return {
      render,
      dispose,
      sample: () => lastSample,
      get frames() {
        return frames;
      }
    };
  } catch (error) {
    composer?.dispose();
    if (!composer) atmosphere?.dispose();
    for (const resource of created) resource.dispose?.();
    restoreOutput();
    throw error;
  }
}
