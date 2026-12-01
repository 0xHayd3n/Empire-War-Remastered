// Orbital deep-space backdrop for the Abregado tactical battle.
//
// One Scene, drawn in place of the game's authored background scene:
//   - the real star catalog bundled with @takram/three-atmosphere 0.19.1
//     (assets/stars.bin, served here as tables/stars.bin), and
//   - a faint, desaturated galactic band built from world direction vectors.
//
// Contract
//   createOrbitalSky(data, options?) -> { scene, dispose, signature, starCount, options }
//     data      stars.bin as an ArrayBuffer, a typed array view, or base64.
//     options   optional tuning, see DEFAULT_OPTIONS.
//   The caller renders sky.scene with its own renderer and the live tactics
//   camera, into a linear half-float target, and applies its own tone mapping
//   and AA afterwards. Nothing else is needed.
//
// Invariants (all of them are why this cannot drift with the camera)
//   1. World-fixed. Star positions are baked into geometry in world space and
//      the band is evaluated from world direction vectors only. No view target,
//      sun, planet or gameplay state is read.
//   2. No parallax, no translation. Star clip position is
//      projection * vec4(viewDirection, 0.0): an "infinite" projection whose w
//      is the camera-space depth of the direction, so the field is centred on
//      the eye, not the origin. The band reconstructs the eye ray from NDC and
//      the live camera basis, so it is eye-locked too. Neither object can be
//      clipped by the tactics near/far planes.
//   3. Static. No uniform changes per frame except two size/eye-basis values
//      that are pure functions of the live camera and drawing buffer size (see
//      onBeforeRender). No time, no random, no scroll, no twinkle, no parity
//      with the frame index: two frames with the same camera are identical.
//   4. Depth-independent. Both materials use depthTest:false, depthWrite:false,
//      transparent:true and additive blending, so the sky never writes depth
//      and never occludes gameplay; frustumCulled:false so no bounding-sphere
//      test can drop it. Values are authored in linear HDR, not display space.
//   5. Deterministic inputs only: the catalog bytes and the constants below.
//
// Catalog format (verbatim from @takram/three-atmosphere 0.19.1)
//   src/StarsGeometry.ts builds InterleavedBuffers with a 10-byte record:
//     int16 x, y, z   (offset 0, stride 5 int16, normalized by 32767 -> unit sphere)
//     uint8 magnitude (offset 6,  stride 10 bytes)
//     uint8 r, g, b   (offset 7,  stride 10 bytes, sRGB-ish)
//   src/StarsMaterial.ts maps magnitude 0..1 with magnitudeRange default
//   (-2, 8). We keep the record layout and magnitude convention but write our
//   own materials: Takram's StarsMaterial needs its atmosphere uniforms, and
//   its point splat is not tone-mapping-aware in this pipeline.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Matrix3,
  Mesh,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3
} from 'three';

const CATALOG_RECORD_BYTES = 10;
const CATALOG_POSITION_SCALE = 32767; // Int16 normalized range, as in StarsGeometry

// Magnitude window, matching StarsMaterial's magnitudeRange default (-2, 8) but
// shifted one stop brighter at the top so the catalog's brightest star is not
// wasted on a value the display curve cannot show.
const MAGNITUDE_MIN = -1.5;
const MAGNITUDE_MAX = 8.0;

// Fixed catalog -> world rotation (row-major), from Euler XYZ (-0.41, 0.87, 0.21)
// rad. Baked into the geometry, so the object transform stays identity and the
// star field cannot be moved by anything upstream.
const CATALOG_TO_WORLD = [
  0.63066, -0.489158, 0.602488, 0.13442, 0.833461, 0.535979, -0.764329, -0.257034, 0.591384
];

// Galactic pole in world space: the band's bright core crosses the middle of a
// default forward (-Z) tactical view on a diagonal. Fixed; only the camera
// rotation decides where it lands on screen.
const GALACTIC_POLE = [0.781408, 0.621119, 0.060108];
// Galactic centre, in the band plane (dot ~ 0.063), for a very faint bulge.
const GALACTIC_CENTRE = [0.618277, -0.708843, 0.339523];

const DEFAULT_OPTIONS = {
  // Single brightness knob for the star field (linear HDR, pre-tone-map).
  starGain: 1.3,
  // Display compression of catalog flux (1 = physical, 0 = flat). 0.6 keeps the
  // catalog's 3,500:1 dynamic range readable without dimming the bright stars.
  starGamma: 0.6,
  // Angular radius of a median star in radians, scaled by the live projection
  // and drawing buffer height.
  starAngularSize: 0.0034,
  // A floor of 2 px keeps the sprite peak independent of sub-pixel phase, which
  // is what stops faint stars from twinkling as the camera moves.
  starMinPixels: 2.0,
  starMaxPixels: 8.0,
  // Peak band radiance. 0 disables the band entirely.
  bandIntensity: 0.032,
  // Linear vacuum floor, only used when the caller's renderer has autoClear on.
  background: [0.0012, 0.0013, 0.0015]
};

const STAR_VERTEX_SHADER = /* glsl */ `
  attribute float magnitude;
  attribute vec3 starColor;

  uniform float uGain;
  uniform float uGamma;
  uniform float uMagnitudeMin;
  uniform float uMagnitudeMax;
  uniform float uAngularSize;
  uniform float uPixelHeight;
  uniform float uOrthoDepth;
  uniform vec2 uPixelClamp;

  varying vec3 vColor;
  varying float vFlat;

  void main() {
    // Rotation only: mat3() drops the translation, so the field is eye-locked
    // and cannot translate or parallax.
    vec3 viewDirection = mat3(modelViewMatrix) * position;

    // Catalog magnitude byte 0..1 -> flux, then a fixed display compression.
    float flux = pow(10.0, -0.4 * mix(uMagnitudeMin, uMagnitudeMax, magnitude));
    vColor = starColor * (uGain * pow(flux, uGamma));

    // Brighter stars are slightly larger, never bloomed.
    float sizeFactor = 0.55 + 0.65 * pow(flux, 0.25);
    float pixelsPerRadian = isOrthographic
      ? uPixelHeight
      : 0.5 * uPixelHeight * projectionMatrix[1][1];
    float sizePixels = clamp(uAngularSize * sizeFactor * pixelsPerRadian,
                             uPixelClamp.x, uPixelClamp.y);
    gl_PointSize = sizePixels;
    // Small sprites get a flat-topped disc: their peak then does not depend on
    // where the pixel grid falls inside the sprite. Large (bright) sprites get
    // the soft gaussian so they read as photographic stars, not dots.
    vFlat = clamp((4.0 - sizePixels) / 2.0, 0.0, 1.0);

    if (isOrthographic) {
      // Degenerate for a parallel projection; keep the field plausible and let
      // depth clipping reject what is behind the camera.
      gl_Position = projectionMatrix * vec4(normalize(viewDirection) * uOrthoDepth, 1.0);
    } else {
      // Infinite projection: w carries the eye-space depth of the direction, so
      // the star sits on the far plane for any near/far the tactics camera uses.
      vec4 clipPosition = projectionMatrix * vec4(viewDirection, 0.0);
      clipPosition.z = clipPosition.w * 0.999999;
      gl_Position = clipPosition;
    }
  }
`;

const STAR_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vFlat;

  void main() {
    vec2 offset = gl_PointCoord * 2.0 - 1.0;
    float radiusSquared = dot(offset, offset);
    if (radiusSquared >= 1.0) discard;

    float flatCore = 1.0 - smoothstep(0.35, 1.0, radiusSquared);
    float softCore = exp(-4.4 * radiusSquared);
    float flatHalo = 0.04 * (1.0 - radiusSquared);
    float softHalo = 0.12 * exp(-1.7 * radiusSquared) * (1.0 - radiusSquared);

    float intensity = mix(softCore + softHalo, flatCore + flatHalo, vFlat);
    gl_FragColor = vec4(vColor * intensity, 1.0);
  }
`;

const BAND_VERTEX_SHADER = /* glsl */ `
  varying vec2 vNdc;

  void main() {
    // Screen-space quad at a constant clip depth: no near/far dependence, and
    // the NDC varyings interpolate exactly (both triangles share one w).
    vNdc = position.xy;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BAND_FRAGMENT_SHADER = /* glsl */ `
  uniform mat3 uCameraBasis;
  uniform vec2 uProjectionInverse;
  uniform vec3 uPole;
  uniform vec3 uCentre;
  uniform float uIntensity;
  uniform vec3 uCoolTint;
  uniform vec3 uWarmTint;

  varying vec2 vNdc;

  // Sine-free hash: deterministic and identical on every conforming WebGL2 GPU
  // (no large-argument sin(), no precision-dependent branches).
  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float valueNoise(vec3 p) {
    vec3 cell = floor(p);
    vec3 f = fract(p);
    vec3 w = f * f * (3.0 - 2.0 * f);
    float n000 = hash13(cell + vec3(0.0, 0.0, 0.0));
    float n100 = hash13(cell + vec3(1.0, 0.0, 0.0));
    float n010 = hash13(cell + vec3(0.0, 1.0, 0.0));
    float n110 = hash13(cell + vec3(1.0, 1.0, 0.0));
    float n001 = hash13(cell + vec3(0.0, 0.0, 1.0));
    float n101 = hash13(cell + vec3(1.0, 0.0, 1.0));
    float n011 = hash13(cell + vec3(0.0, 1.0, 1.0));
    float n111 = hash13(cell + vec3(1.0, 1.0, 1.0));
    return mix(mix(mix(n000, n100, w.x), mix(n010, n110, w.x), w.y),
               mix(mix(n001, n101, w.x), mix(n011, n111, w.x), w.y), w.z);
  }

  float fbm3(vec3 p) {
    float sum = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 3; i++) {
      sum += amplitude * valueNoise(p);
      p *= 2.03;
      amplitude *= 0.5;
    }
    return sum;
  }

  void main() {
    // Eye ray from NDC and the live camera basis. Exact for any perspective
    // near/far (including infinite far) because only the 1/P00, 1/P11 ratios
    // are used - no matrix inverse, nothing to lose precision on.
    vec3 viewDirection = vec3(vNdc.x * uProjectionInverse.x,
                              vNdc.y * uProjectionInverse.y,
                              -1.0);
    vec3 direction = normalize(uCameraBasis * viewDirection);

    float latitude = dot(direction, uPole);
    float theta = abs(latitude);
    float core = exp(-(theta * theta) / (0.17 * 0.17));
    float halo = exp(-(theta * theta) / (0.48 * 0.48));
    float mask = core * 0.82 + halo * 0.30;
    // Early-out well below one 8-bit step so unbanded pixels cost nothing.
    if (mask < 0.01) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }

    float clump = fbm3(direction * 3.1 + vec3(11.7, 3.9, 21.3));
    float fine = fbm3(direction * 8.7 + vec3(41.2, 17.5, 5.1));
    float dust = fbm3(direction * 15.3 + vec3(7.3, 51.1, 33.7));

    float brightness = mask * (0.55 + 0.90 * clump) * (0.84 + 0.32 * fine);
    // Feathered dust lanes hugging the midplane; subtractive, never new colour.
    float lane = smoothstep(0.50, 0.86, dust) * exp(-(latitude * latitude) / (0.085 * 0.085));
    brightness *= 1.0 - 0.70 * lane;

    // Very faint bulge toward the fixed galactic centre: +55% of an already
    // tiny value, so the band can never become an authored nebula.
    float bulge = pow(max(dot(direction, uCentre), 0.0), 20.0);
    brightness *= 1.0 + 0.55 * bulge;

    float warmth = clamp(0.20 + 0.55 * smoothstep(0.35, 0.80, clump) + 0.25 * bulge, 0.0, 1.0);
    vec3 tint = mix(uCoolTint, uWarmTint, warmth);

    gl_FragColor = vec4(max(brightness, 0.0) * uIntensity * tint, 1.0);
  }
`;

// ---------------------------------------------------------------------------
// Catalog decoding (pure, no GPU)
// ---------------------------------------------------------------------------

function toBytes(data) {
  if (data == null) throw new Error('Corrupt stars catalog: no data');
  if (typeof data === 'string') {
    const clean = data.trim().replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
    if (clean.length === 0) throw new Error('Corrupt stars catalog: empty string');
    if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(clean);
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  throw new TypeError('Corrupt stars catalog: expected base64, ArrayBuffer or a typed array');
}

function srgbToLinear(value) {
  return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}

/** Decode the Takram stars.bin record layout into render-ready arrays. */
export function parseStarsCatalog(data) {
  const bytes = toBytes(data);
  if (bytes.byteLength === 0) throw new Error('Corrupt stars catalog: zero bytes');
  if (bytes.byteLength % CATALOG_RECORD_BYTES !== 0) {
    throw new Error(
      'Corrupt stars catalog: ' + bytes.byteLength + ' bytes is not a whole number of ' +
        CATALOG_RECORD_BYTES + '-byte records'
    );
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = bytes.byteLength / CATALOG_RECORD_BYTES;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const magnitudes = new Float32Array(count);

  let digest = 0x811c9dc5; // FNV-1a, 32 bit, over the raw record bytes
  let magnitudeByteMin = 255;
  let magnitudeByteMax = 0;

  for (let i = 0; i < count; i++) {
    const offset = i * CATALOG_RECORD_BYTES;

    let x = view.getInt16(offset, true) / CATALOG_POSITION_SCALE;
    let y = view.getInt16(offset + 2, true) / CATALOG_POSITION_SCALE;
    let z = view.getInt16(offset + 4, true) / CATALOG_POSITION_SCALE;
    const length = Math.hypot(x, y, z) || 1;
    x /= length;
    y /= length;
    z /= length;
    positions[i * 3] = CATALOG_TO_WORLD[0] * x + CATALOG_TO_WORLD[1] * y + CATALOG_TO_WORLD[2] * z;
    positions[i * 3 + 1] = CATALOG_TO_WORLD[3] * x + CATALOG_TO_WORLD[4] * y + CATALOG_TO_WORLD[5] * z;
    positions[i * 3 + 2] = CATALOG_TO_WORLD[6] * x + CATALOG_TO_WORLD[7] * y + CATALOG_TO_WORLD[8] * z;

    const magnitudeByte = bytes[offset + 6];
    magnitudes[i] = magnitudeByte / 255;
    magnitudeByteMin = Math.min(magnitudeByteMin, magnitudeByte);
    magnitudeByteMax = Math.max(magnitudeByteMax, magnitudeByte);

    // Colour: sRGB bytes -> linear, normalised to unit peak, then tempered 40%
    // toward white. The catalog is blue-white biased; tempering keeps the
    // variation photographic instead of candy.
    let r = srgbToLinear(bytes[offset + 7] / 255);
    let g = srgbToLinear(bytes[offset + 8] / 255);
    let b = srgbToLinear(bytes[offset + 9] / 255);
    const peak = Math.max(r, g, b, 1e-4);
    r /= peak;
    g /= peak;
    b /= peak;
    colors[i * 3] = 0.6 * r + 0.4;
    colors[i * 3 + 1] = 0.6 * g + 0.4;
    colors[i * 3 + 2] = 0.6 * b + 0.4;

    for (let k = 0; k < CATALOG_RECORD_BYTES; k++) {
      digest = Math.imul(digest ^ bytes[offset + k], 0x01000193) >>> 0;
    }
  }

  return {
    count,
    positions,
    colors,
    magnitudes,
    digest,
    magnitudeByteMin,
    magnitudeByteMax
  };
}

/**
 * Cheap validity gate for a catalog that came from disk: throws on any violated
 * expectation and returns a one-line summary otherwise. Safe to call once at
 * mount, before anything is uploaded.
 */
export function selfCheckStarsCatalog(data) {
  const catalog = parseStarsCatalog(data);
  if (catalog.count < 1000) throw new Error('Stars catalog too small: ' + catalog.count);
  if (catalog.magnitudeByteMax <= catalog.magnitudeByteMin) {
    throw new Error('Stars catalog magnitude bytes are constant');
  }
  let maxPositionError = 0;
  let minColor = Infinity;
  let maxColor = -Infinity;
  for (let i = 0; i < catalog.count; i++) {
    const x = catalog.positions[i * 3];
    const y = catalog.positions[i * 3 + 1];
    const z = catalog.positions[i * 3 + 2];
    maxPositionError = Math.max(maxPositionError, Math.abs(Math.hypot(x, y, z) - 1));
    const magnitude = catalog.magnitudes[i];
    if (!(magnitude >= 0 && magnitude <= 1)) throw new Error('Magnitude out of range at ' + i);
    for (let c = 0; c < 3; c++) {
      const value = catalog.colors[i * 3 + c];
      minColor = Math.min(minColor, value);
      maxColor = Math.max(maxColor, value);
    }
  }
  if (maxPositionError > 1e-4) {
    throw new Error('Stars catalog positions are not on the unit sphere: ' + maxPositionError);
  }
  if (!(minColor >= 0.4 && maxColor <= 1.0001)) {
    throw new Error('Stars catalog colours outside the tempered range: ' + minColor + '..' + maxColor);
  }
  return {
    count: catalog.count,
    digest: catalog.digest,
    maxPositionError,
    magnitudeByteRange: [catalog.magnitudeByteMin, catalog.magnitudeByteMax],
    colorRange: [minColor, maxColor],
    summary:
      'stars=' + catalog.count +
      ' digest=0x' + catalog.digest.toString(16).padStart(8, '0') +
      ' magnitudeBytes=' + catalog.magnitudeByteMin + '..' + catalog.magnitudeByteMax +
      ' colors=' + minColor.toFixed(2) + '..' + maxColor.toFixed(2) +
      ' unitError=' + maxPositionError.toExponential(2)
  };
}

// ---------------------------------------------------------------------------
// Sky
// ---------------------------------------------------------------------------

/**
 * Build the orbital backdrop. The returned Scene is meant to be drawn with the
 * caller's renderer and the live tactics camera, in place of the native
 * background render call, into a linear half-float target.
 */
export function createOrbitalSky(data, options = {}) {
  const settings = { ...DEFAULT_OPTIONS, ...options };
  const catalog = parseStarsCatalog(data);
  if (catalog.count === 0) throw new Error('Corrupt stars catalog: no records');

  const scene = new Scene();
  scene.name = 'orbital-sky';
  const background = new Color().setRGB(
    settings.background[0],
    settings.background[1],
    settings.background[2]
  );
  // Only used when the caller's renderer has autoClear enabled (the native
  // background draw clears too). With autoClear off the sky composites
  // additively and this colour is never written.
  scene.background = background;

  // --- Star field ---------------------------------------------------------
  const starGeometry = new BufferGeometry();
  starGeometry.setAttribute('position', new BufferAttribute(catalog.positions, 3));
  starGeometry.setAttribute('magnitude', new BufferAttribute(catalog.magnitudes, 1));
  starGeometry.setAttribute('starColor', new BufferAttribute(catalog.colors, 3));
  // No bounding sphere: the vertices live on a unit sphere around the origin,
  // which says nothing about where they are drawn.
  starGeometry.boundingSphere = null;
  starGeometry.boundingBox = null;

  const starUniforms = {
    uGain: { value: settings.starGain },
    uGamma: { value: settings.starGamma },
    uMagnitudeMin: { value: MAGNITUDE_MIN },
    uMagnitudeMax: { value: MAGNITUDE_MAX },
    uAngularSize: { value: settings.starAngularSize },
    uPixelHeight: { value: 900 },
    uOrthoDepth: { value: 1000 },
    uPixelClamp: { value: new Vector2(settings.starMinPixels, settings.starMaxPixels) }
  };
  const starMaterial = new ShaderMaterial({
    uniforms: starUniforms,
    vertexShader: STAR_VERTEX_SHADER,
    fragmentShader: STAR_FRAGMENT_SHADER,
    transparent: true,
    blending: AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false
  });

  const stars = new Points(starGeometry, starMaterial);
  stars.name = 'orbital-sky-stars';
  stars.frustumCulled = false;
  stars.matrixAutoUpdate = false;
  stars.renderOrder = -999;
  scene.add(stars);

  // --- Faint galactic band ------------------------------------------------
  const bandGeometry = new PlaneGeometry(2, 2);
  const bandUniforms = {
    uCameraBasis: { value: new Matrix3() },
    uProjectionInverse: { value: new Vector2(1, 1) },
    uPole: { value: new Vector3(...GALACTIC_POLE) },
    uCentre: { value: new Vector3(...GALACTIC_CENTRE) },
    uIntensity: { value: settings.bandIntensity },
    // Desaturated: both tints are near-neutral, the warm one is off-white, not
    // orange, and the band peak is a fraction of a single faint star.
    uCoolTint: { value: new Vector3(0.88, 0.91, 0.97) },
    uWarmTint: { value: new Vector3(0.98, 0.94, 0.87) }
  };
  const bandMaterial = new ShaderMaterial({
    uniforms: bandUniforms,
    vertexShader: BAND_VERTEX_SHADER,
    fragmentShader: BAND_FRAGMENT_SHADER,
    transparent: true,
    blending: AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false
  });

  const band = new Mesh(bandGeometry, bandMaterial);
  band.name = 'orbital-sky-band';
  band.frustumCulled = false;
  band.matrixAutoUpdate = false;
  band.renderOrder = -1000;
  band.visible = settings.bandIntensity > 0;
  scene.add(band);

  // --- Live camera plumbing (orientation and size only, never animation) ---
  const drawingBufferSize = new Vector2();
  const right = new Vector3();
  const up = new Vector3();
  const back = new Vector3();

  function eyeBasisFrom(camera) {
    // Columns of camera.matrixWorld are the world images of view +X, +Y, +Z.
    // normalise() keeps the band correct even if the tactics camera carries a
    // non-unit scale, and the matrix is rebuilt each draw from the live camera
    // so the sky rotates with the eye while staying fixed in the world.
    const elements = camera.matrixWorld.elements;
    right.set(elements[0], elements[1], elements[2]).normalize();
    up.set(elements[4], elements[5], elements[6]).normalize();
    back.set(elements[8], elements[9], elements[10]).normalize();
    bandUniforms.uCameraBasis.value.set(
      right.x, up.x, back.x,
      right.y, up.y, back.y,
      right.z, up.z, back.z
    );

    const projection = camera.projectionMatrix.elements;
    const p00 = projection[0];
    const p11 = projection[5];
    bandUniforms.uProjectionInverse.value.set(
      p00 !== 0 && Number.isFinite(p00) ? 1 / p00 : 1,
      p11 !== 0 && Number.isFinite(p11) ? 1 / p11 : 1
    );
  }

  band.onBeforeRender = (_renderer, _scene, camera) => {
    eyeBasisFrom(camera);
  };

  stars.onBeforeRender = (renderer, _scene, camera) => {
    renderer.getDrawingBufferSize(drawingBufferSize);
    if (drawingBufferSize.y > 0) starUniforms.uPixelHeight.value = drawingBufferSize.y;
    // Orthographic fallback only; the tactics camera is perspective.
    if (camera && camera.isOrthographicCamera) {
      starUniforms.uOrthoDepth.value = Math.abs(camera.far) > 1 ? Math.abs(camera.far) : 1000;
    }
  };

  const signature = [
    'orbital-sky/v1',
    'stars=' + catalog.count,
    'digest=0x' + catalog.digest.toString(16).padStart(8, '0'),
    'band=' + (settings.bandIntensity > 0 ? settings.bandIntensity : 'off'),
    'pole=' + GALACTIC_POLE.map(v => v.toFixed(3)).join(',')
  ].join(' ');

  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    scene.remove(stars, band);
    starGeometry.dispose();
    starMaterial.dispose();
    bandGeometry.dispose();
    bandMaterial.dispose();
    scene.background = null;
  }

  return {
    scene,
    dispose,
    signature,
    starCount: catalog.count,
    options: { ...settings }
  };
}
