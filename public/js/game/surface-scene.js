// A strategic miniature, not a second tactical world. The campaign renderer, mounted models
// and textures are shared; only the relief and contact marks belong to this view.
import * as THREE from 'three';
import { db } from '../gamedata.js';
import { loadMap, mapPhotoReference } from '../ted.js';
import { lighting, loadModel } from '../model.js';
import { layoutMarkerGroups } from './baselayoutdata.js';
import { neutralPoint, surveyBeacon } from './surface-objective.js';
import { siteSignal, reservedBody, surveySocket, projectSite } from './surface-site-light.js';
import { reliefHeight } from './surface-relief.js';
import { SurfaceGlobe } from './surface-globe.js';
import { surfaceTablet } from './surface-tablet.js';
import { tabletFootprint } from './surface-chassis.js';
import { circularFootprint } from './surface-aperture.js';
import { ConsoleOptics } from './surface-optics.js';
import { viewOptions } from './viewpreferences.js';
import { aimOrbit, distantSky } from './surface-orbit.js';
import { surfaceModelBody } from './surface-models.js';
import { posePlacement } from './surface-placement-pose.js';
import { posedBox } from './surface-posed-bounds.js';

const V = () => new THREE.Vector3();
const viewDirection = new THREE.Vector3(0.24, -0.92, 0.77).normalize();
const across = new THREE.Vector3(-viewDirection.y, viewDirection.x, 0).normalize();
const along = new THREE.Vector3(-across.y, across.x, 0);
const groundFile = t => t?.str('Land_Model_Name') || '';
// Use the same authored object semantics as landgame's map-placement pass. A capture point
// identifies a tactical location, not its future owner or an extra strategic building site.
function captureSites(objects) {
  return objects.flatMap(marker => {
    const t = marker.type,
      team = /^TEAM_\d\d_(REINFORCEMENT_POINT.*)$/i.exec(t.name);
    const capture = [...t.list('Behavior'), ...t.list('LandBehavior')].some(b => b.toUpperCase() === 'CAPTURE_POINT');
    const type = capture ? t : team && db.type(team[1]);
    if (!type) return [];
    const behaviors = new Set([...type.behaviors(), ...type.list('LandBehavior').map(b => b.toUpperCase())]);
    const purpose =
      behaviors.has('REINFORCEMENT_POINT') || /REINFORCEMENT_POINT/i.test(type.name)
        ? 'Reinforcement point'
        : behaviors.has('TACTICAL_BUILD_OBJECTS')
          ? 'Capturable build pad'
          : 'Capture point';
    return [{ marker, type, purpose }];
  });
}

// Only authored inert scenery; never simulate or expose map-placed combatants.
function surveyScenery(map) {
  const scenery = map.objects.filter(o => /^prop(?:s)?(?:_|$)/i.test(o.type.tag) && groundFile(o.type));
  const props = [], types = new Set(), count = Math.min(84, scenery.length);
  for (let i = 0; i < count; i++) {
    const o = scenery[Math.floor(i * scenery.length / count)], file = groundFile(o.type);
    if (types.size >= 9 && !types.has(file)) continue;
    types.add(file);
    props.push({ file, pos: o.pos, rot: o.rot, scale: o.scale * o.type.num('Scale_Factor', 1) });
  }
  return props;
}

export async function loadSurfaceField(file, wanted, onSource, beforeDecode) {
  if (!wanted()) return null;
  const map = await loadMap(file, { wanted, beforeDecode, survey: true });
  if (!wanted() || !map?.terrain) return null;
  const ref = mapPhotoReference(map);
  onSource?.(ref);
  return buildSurfaceField(map, wanted, ref);
}

export async function buildSurfaceField(map, wanted, ref = mapPhotoReference(map)) {
  if (!wanted() || !map.terrain) return null;
  const { surfaceRelief, surfaceLight } = await import('./surface-relief.js');
  const markers = map.objects.map(o => ({ ...o, x: o.pos[0], y: o.pos[1] }));
  const groups = layoutMarkerGroups(markers);
  const pads = [...groups.inside, ...groups.outside, ...groups.specific, ...groups.units];
  const light = surfaceLight(map.environment);
  const relief = await surfaceRelief(map.terrain, wanted, light, true);
  if (!relief || !wanted()) {
    relief?.dispose();
    return null;
  }
  return new SurfaceField(relief, pads, map, light, ref);
}

class SurfaceField {
  constructor(relief, pads, map, light, ref) {
    this.relief = relief;
    this.scene = new THREE.Scene();
    this.globe = new SurfaceGlobe(relief.mesh);
    this.scene.add(this.globe.root);
    this.rect = tabletFootprint(relief.mesh.geometry, viewDirection);
    this.round = circularFootprint(this.rect,viewDirection);
    this.footprint = viewOptions.groundDisplay === 'rectangular' ? this.rect : this.round;
    this.optics = new ConsoleOptics(map.terrain,light,Math.max(this.footprint.w,this.footprint.h));
    if(this.optics.water)this.scene.add(this.optics.water);
    this.map = map;
    this.photoRef = ref;
    this.exposures = 0;
    this.plan = new THREE.OrthographicCamera();
    this.panorama = new THREE.PerspectiveCamera(48, 1, 1, 100000);
    this.camera = this.panorama;
    this.plan.up.set(0, 0, 1);
    this.panorama.up.set(0, 0, 1);
    this.galaxyEye = new THREE.PerspectiveCamera();
    this.pads = pads;
    this.captures = captureSites(map.objects);
    this.frameMarkers = [...pads, ...this.captures.map(c => c.marker)];
    // A scripted or scenery-only TED may contain no strategic markers at all. Frame its
    // actual terrain rather than pointing an empty Box3 at the origin or fabricating pads.
    if (!this.frameMarkers.length) {
      relief.mesh.geometry.computeBoundingBox();
      const { min, max } = relief.mesh.geometry.boundingBox;
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) this.frameMarkers.push({ pos: [x, y, (min.z + max.z) / 2] });
    }
    this.figures = new Map();
    this.artVersion = 0;
    this.point = V();
    this.extent = Math.max(...map.max, 1000);
    // One feathered contact footprint shared by every miniature, offset away from the land sun.
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const ctx = cv.getContext('2d'),
      fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, 'rgba(12,19,26,.85)');
    fade.addColorStop(0.48, 'rgba(12,19,26,.63)');
    fade.addColorStop(1, 'rgba(12,19,26,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 64, 64);
    this.shadowMap = new THREE.CanvasTexture(cv);
    this.shadowGeo = new THREE.PlaneGeometry(2, 2);
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowMap,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });
    this.sun = V().fromArray(light.dir);
    this.landLight = light;
    this.prevSun = V();
    this.prevAmbient = new THREE.Color();
    this.prevColor = new THREE.Color();
    this.surveyPrint = viewOptions.surveyPrint;
    if (this.surveyPrint === 'photo') this.props = surveyScenery(map);
  }
  prepareDetail(rush = false) {
    if (rush && !this.photoStarted) this.directPrint = true;
    if (!this.dressed) {
      this.dressed = true;
      // The mounted layer bake runs off-thread. Decorative props and the second
      // renderer are only needed for a requested photograph.
      this.detail = (this.surveyPrint === 'photo' && !this.directPrint ? this.photograph() : this.printRelief())
        .catch(() => {})
        .finally(() => {
          this.detailReady = true;
        });
    }
    return this.detail;
  }
  async photograph() {
    const templates = new Map(),
      props = new THREE.Group();
    // These scenery models are independent. Avoid a chain of up to nine cold
    // asset round trips, without flooding the renderer with every mod prop.
    const files = [...new Set(this.props.map(p => p.file))];
    let next = 0;
    const load = async () => {
      while (!this.dead && !this.directPrint && next < files.length) {
        const file = files[next++];
        templates.set(file, (await loadModel(file).catch(() => null))?.root);
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, files.length) }, load));
    if (this.dead) return;
    if (this.directPrint) return this.printRelief();
    for (const p of this.props) {
      const tree = templates.get(p.file)?.clone();
      if (!tree) continue;
      tree.position.fromArray(p.pos);
      const deg = Math.PI / 180;
      tree.rotation.set(...p.rot.map(a => a * deg), 'ZYX');
      tree.rotateZ(Math.PI / 2);
      tree.scale.setScalar(p.scale || 1);
      props.add(tree);
    }
    const map = this.map;
    this.photoStarted = true;
    this.map = null;
    const { photograph } = await import('./surface-photograph.js');
    if (this.dead) return;
    const still = await photograph(this, map, props).catch(()=>null);
    if (this.dead) return;
    if (still) {
      this.relief.refine = null;
      this.globe.print(still);
      this.printKind = 'photo'; this.exposures++;
    } else await this.printRelief();
  }
  // A player already entering a cold field needs one finished print, not two
  // successive exposures. Bake this TED's actual painted layers and heights.
  async printRelief() {
    const refine=this.relief.refine; this.relief.refine=null; this.map=null;
    const image=await refine?.();
    if (!this.dead && image) {
      this.globe.print(image.canvas);
      this.printKind = 'relief';
    }
  }
  prepareHousing() {
    this.footprint = viewOptions.groundDisplay === 'rectangular' ? this.rect : this.round;
    if (this.tablet && this.tablet.footprint !== this.footprint) {
      this.tablet.mesh.removeFromParent();this.tablet.dispose();this.tablet=null;
    }
    if (!this.tablet) {
      this.tablet = surfaceTablet(this.relief.mesh.geometry, this.footprint, this.optics.metal, this.optics.surface);
      this.tablet.mesh.visible = false; this.scene.add(this.tablet.mesh);
    }
  }
  prepareTablet() {
    this.prepareHousing();
    this.globe.prepareProjection(this.footprint);
  }
  prime(renderer) {
    if (!renderer || this.primed || viewOptions.groundDisplay==='terrain' || this.dead) return;
    this.primed=true;
    this.prepareHousing();
    // Linking needs a sampler, not a contour print of the temporary first-light image.
    // Landing prepares and uploads the final projection before revealing the table.
    this.optics.surface.uniforms.printMap.value=this.globe.original;
    // Compile the two real, normally invisible optical surfaces while the globe
    // is still in front. No draws, camera/visibility mutations or wait for I/O.
    const samples=new THREE.Scene();
    samples.add(new THREE.Mesh(this.globe.plate.geometry,this.optics.surface),new THREE.Mesh(this.tablet.mesh.geometry,this.optics.metal));
    this.compiling=!!renderer.pendingPipelines;
    try {Promise.resolve(renderer.compileAsync(samples,this.plan)).catch(()=>{}).finally(()=>{this.compiling=false;samples.clear();});}
    catch {this.compiling=false;}
  }
  fit(insets, ground) {
    const w = innerWidth,
      h = innerHeight;
    const style = viewOptions.groundDisplay, tablet = style !== 'terrain';
    if (this.w === w && this.h === h && this.insets === insets && this.fitStyle === style) return;
    this.footprint = style === 'rectangular' ? this.rect : this.round;
    this.fitStyle = style;this.tableFit = tablet;
    this.ground = ground;
    this.camera = ground ? this.plan : this.panorama;
    this.revision = (this.revision || 0) + 1;
    this.insets = insets;
    this.w = w;
    this.h = h;
    const cam = this.plan,
      ext = this.extent;
    cam.position.copy(viewDirection).multiplyScalar(ext * 4);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const box = new THREE.Box3();
    for (const pad of this.frameMarkers) box.expandByPoint(this.point.fromArray(pad.pos).applyMatrix4(cam.matrixWorldInverse));
    if (tablet && this.footprint.radius) {
      // Fit the actual relief and strategic sites. The circular continuation and
      // metal housing aren't playable land; their ends can run off screen.
      const p = this.relief.mesh.geometry.attributes.position;
      for (let i=0;i<p.count;i++) box.expandByPoint(this.point.fromBufferAttribute(p,i).applyMatrix4(cam.matrixWorldInverse));
    } else if (tablet) {
      const {min,max} = this.footprint.bounds;
      for (const x of [min.x,max.x]) for (const y of [min.y,max.y]) for (const z of [min.z,max.z])
        box.expandByPoint(this.point.set(x,y,z).applyMatrix4(cam.matrixWorldInverse));
    }
    const center = box.getCenter(V()),
      size = box.getSize(V());
    const narrow = w < 680,
      aspect = w / h;
    const top = (insets?.top ?? h * 0.16) + 25,
      bottom = h - (tablet ? 32 : insets?.bottom ?? h * 0.18) - 25;
    const rightInset = tablet ? 8 : Math.min(w * 0.46, insets?.right || 0),
      leftInset = Math.min(w * 0.35, insets?.left || 0);
    this.span = Math.max(
      size.x / (aspect * (1 - (rightInset + leftInset) / w) * (tablet && this.footprint.radius ? .95 : narrow ? .84 : .86)),
      size.y / Math.max(0.12, (bottom - top) / h),
      ext * 0.38
    );
    const target = center.applyMatrix4(cam.matrixWorld);
    cam.position.copy(target).addScaledVector(viewDirection, ext * 4);
    cam.lookAt(target);
    cam.left = -this.span * aspect * (1 + (leftInset - rightInset) / w) * 0.5;
    cam.right = cam.left + this.span * aspect;
    cam.top = (this.span * (top + bottom)) / (2 * h);
    cam.bottom = cam.top - this.span;
    cam.near = 1;
    cam.far = ext * 12;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.planFocus = V()
      .set((cam.left + cam.right) / 2, (cam.top + cam.bottom) / 2, 0)
      .applyQuaternion(cam.quaternion)
      .add(target);
    this.planSpan = this.span;
    this.planHome=cam.position.clone();this.applyPan();
    {
      this.panFocus = this.globe.center.clone();
      this.panFocus.z = this.globe.baseZ;
      this.panDepth = aimOrbit(this.panorama, this.panFocus, this.globe.radius, w, h);
      this.panSpan = 2 * Math.tan(THREE.MathUtils.degToRad(this.panorama.fov / 2)) * this.panDepth;
      if (!ground) this.span = this.panSpan;
    }
  }
  resetPan(){this.panX=this.panY=0;this.applyPan();}
  applyPan(){if(!this.planHome)return;const cam=this.plan;
    cam.position.copy(this.planHome);cam.translateX(this.panX||0);cam.translateY(this.panY||0);cam.updateMatrixWorld();}
  panBy(dx,dy){if(!this.planHome)return;
    const units=this.planSpan/(this.h*this.plan.zoom), limit=this.extent;
    this.panX=THREE.MathUtils.clamp((this.panX||0)-dx*units,-limit,limit);
    this.panY=THREE.MathUtils.clamp((this.panY||0)+dy*units,-limit,limit);this.applyPan();}
  tilt(to, animate) {
    this.goal = Number(to);
    if (!animate || this.blend == null) this.blend = this.goal;
  }
  pose(ground) {
    const goal = this.goal ?? +ground,
      now = performance.now(),
      delta = Math.max(0, Math.min(0.1, (now - (this.lastFrame ?? now - 16)) / 1000));
    this.lastFrame = now;
    const from = this.blend ?? goal,
      k = -Math.expm1(-15 * delta);
    this.blend = Math.abs(goal - from) < 0.001 ? goal : THREE.MathUtils.lerp(from, goal, k);
    const t = Math.min(1, this.blend),
      scale = 1 + Math.max(0, this.blend - 1) * 1.1;
    if (this.plan.zoom !== scale) {
      this.plan.zoom = scale;
      this.plan.updateProjectionMatrix();
    }
    if (t === 0 || t === 1) {
      this.camera = t ? this.plan : this.panorama;
      this.span = t ? this.planSpan / scale : this.panSpan;
      return;
    }
    // Interpolate the angle about the field while reducing perspective. The final orthographic
    // frame has the same projected centre and scale, rather than jumping to a different target.
    const eye = (this.movingEye ??= new THREE.PerspectiveCamera()),
      depth = 1 / THREE.MathUtils.lerp(1 / this.panDepth, 1 / (this.extent * 42), t);
    this.span = THREE.MathUtils.lerp(this.panSpan, this.planSpan, t);
    eye.fov = (2 * Math.atan(this.span / (2 * depth)) * 180) / Math.PI;
    eye.aspect = this.w / this.h;
    eye.near = Math.max(1, depth - this.extent * 9);
    eye.far = depth + this.extent * 45;
    eye.quaternion.slerpQuaternions(this.panorama.quaternion, this.plan.quaternion, t);
    eye.position
      .set(0, 0, depth)
      .applyQuaternion(eye.quaternion)
      .add(this.point.lerpVectors(this.panFocus, this.planFocus, t));
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld();
    this.camera = eye;
  }
  worldAtScreen(x, y, out = this.point) {
    return out.set((x / this.w) * 2 - 1, 1 - (y / this.h) * 2, -0.52).unproject(this.camera);
  }
  sync(rows, color, showPoints = true) {
    for (const [key, f] of this.figures)
      if (!rows.some(r => r.key === key && r.file === f.file && r.files === f.files && siteSignal(r) === f.role)) {
        f.root.removeFromParent();
        f.shadow?.removeFromParent();f.signal?.dispose();
        this.figures.delete(key); this.artVersion++;
      }
    for (const r of rows) {
      const point = r.kind === 'capture', role=siteSignal(r),preview=!!role && !point && !r.record;
      if ((point || preview ? !showPoints : !r.file) || this.figures.has(r.key)) continue;
      const root = new THREE.Group(),
        f = { root, file: r.file, files:r.files, role, preview };
      this.figures.set(r.key, f); this.artVersion++;
      this.scene.add(root);
      const wanted = () => !this.dead && this.figures.get(r.key) === f;
      const prepare = async () => {
        const files=preview?[reservedBody(r)].filter(Boolean):r.files || (r.file ? [r.file] : []);
        for (const file of files) {
          const inst = await loadModel(file, { teamColor: point ? new THREE.Color(.6,.6,.6) : new THREE.Color(...color) }).catch(() => null);
          if (!wanted()) return;
          if (!inst) continue;
          if (point) await neutralPoint(inst, r.pointType, file);
          else if (r.record) {
            const body = surfaceModelBody(r.site?.type || r.record.type, r.kind, file);
            if (!(await posePlacement(inst, body, file, r.kind, wanted, new THREE.Color(...color)))) {
              if (!wanted()) return;
              continue;
            }
          }
          if (!wanted()) return;
          let visible = false;
          inst.root.traverseVisible(o => {
            if (o.isMesh && o.material.visible && !o.material.userData.additive && o.geometry.attributes.position?.count) visible = true;
          });
          if (!visible) continue; // Some wrappers only contain hidden or effect meshes.
          // Use opaque bounds: hardpoint/billboard effects may dwarf the actual hull.
          const box = r.record && inst.animated ? posedBox(inst, Infinity) : inst.box;
          if (box.isEmpty()) continue;
          const size = box.getSize(V()),
            center = box.getCenter(V());
          f.measure = Math.max(size.x, size.y, size.z, 0.01);
          inst.root.position.set(-center.x, -center.y, -box.min.z);
          root.rotation.z = ((r.marker.rot[2] || 0) * Math.PI) / 180;
          root.add(inst.root);
          if(role){f.signal=projectSite(root);if(preview)f.signal.set(true);}
          f.shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
          this.scene.add(f.shadow);
          f.resolvedFile = file;
          return;
        }
      };
      const fallback = () => {
        if ((!point && !preview) || f.measure || this.dead || this.figures.get(r.key) !== f) return;
        const marker=point?(this.beacon ??= surveyBeacon()):(this.socket ??= surveySocket());
        root.add(marker.root.clone()); f.measure = 1; f.survey = true;f.signal=projectSite(root);
      };
      f.prepared = prepare().then(fallback, fallback); // Company art failures keep their portrait/name.
    }
  }
  frame(rows, drag, insets, ground = false) {
    this.fit(insets, ground);
    this.pose(ground);
    this.globe.pose(this.blend);
    // Only seat the sheet on its base once the globe-to-plane morph is complete.
    const projected = this.tableFit && this.blend >= .995;
    if (projected && this.tablet?.footprint !== this.footprint) this.prepareTablet();
    if (this.tablet) this.tablet.mesh.visible = projected;
    this.optics.setAperture(projected ? this.footprint : null);
    this.globe.projectOn(projected ? this.footprint : null);
    this.globe.plate.material = projected && !this.compiling ? this.optics.surface : this.globe.material;
    if(this.optics.water)this.optics.water.visible=projected && !this.compiling;
    for (const r of rows) {
      const f = this.figures.get(r.key),
        at = this.point.fromArray(r.marker.pos);
      // Miniatures sharing one physical site are fanned out on the relief. Pin,
      // model and shadow use the same display point; orders keep the TED ID.
      if (r.site?.spread) {
        const [dx,dy] = r.site.spread, pixel = this.span / this.h;
        at.addScaledVector(across, dx*44*pixel).addScaledVector(along, dy*46*pixel/viewDirection.z);
      }
      if (r.record || r.kind === 'capture' || f?.preview) at.z = Math.max(at.z, reliefHeight(this.relief.mesh.geometry, at.x, at.y));
      if (f) {
        const projectedSite=!!f.role && (f.preview || (projected && !!this.footprint.radius));
        f.signal?.set(projectedSite);
        f.root.visible = this.blend > 0.72 && (!f.preview || projected);
        f.root.position.copy(at);
        const px = (f.preview ? 32 : r.kind === 'building' ? 72 : r.kind === 'capture' ? 30 : 40) * (0.72 + 0.28 * Math.min(1, this.blend));
        const length = (px / this.h) * this.span;
        if (f.measure) f.root.scale.setScalar(length / f.measure);
        if (drag?.key === r.key) this.worldAtScreen(drag.x, drag.y, f.root.position);
        if (f.shadow) {
          f.shadow.visible = f.root.visible && !projectedSite;
          f.shadow.position.copy(at);
          f.shadow.position.x -= length * 0.13 * this.sun.x;
          f.shadow.position.y -= length * 0.13 * this.sun.y;
          f.shadow.position.z += 2;
          f.shadow.rotation.z = Math.atan2(this.sun.y, this.sun.x);
          f.shadow.scale.set(length * 0.66, length * 0.46, 1);
        }
      }
      at.project(this.camera);
      r.x = ((at.x + 1) * this.w) / 2;
      r.y = ((1 - at.y) * this.h) / 2;
    }
  }
  // Freeze the composed overview too. The galactic simulation/DOM remain live; idle frames
  // do not submit the planet, terrain or fleet hulls. Only new art, fleet changes or a resize
  // invalidate the plate. Zoom always returns to the interactive camera projection.
  composed(renderer, game, still=false, air=null) {
    this.globe.mount(game.planetViews[game.view.planet]?.inst);
    const canvas = renderer.domElement,
      eligible = still && this.blend === 0 && this.goal === 0 && this.dressed && this.globe.source && !this.freezeFailed;
    const key = eligible
      ? [
          this.exposures,
          this.revision,
          canvas.width,
          canvas.height,
          air?.revision, viewOptions.galaxyLook, viewOptions.planetNightFill, viewOptions.planetLimb
        ].join('|')
      : null;
    if (key && key === this.freezeKey && this.frozen?.isConnected) return;
    this.thaw();
    this.render(renderer, game, air);
    if (key && !renderer.pendingPipelines?.().length) {
      const c = (this.frozen ??= document.createElement('canvas'));
      c.className = 'sc-frozen';
      c.setAttribute('aria-hidden', 'true');
      c.style.pointerEvents = 'none';
      try {
        renderer.endFrame?.();
        c.width = canvas.width;
        c.height = canvas.height;
        c.getContext('2d', { alpha: false }).drawImage(canvas, 0, 0);
        c.style.filter = canvas.style.filter;
        c.style.transform = canvas.style.transform; // The WebGPU surface presents native bottom-up pixels.
        canvas.after(c);
        this.freezeKey = key;
      } catch {
        this.freezeFailed = true;
        this.thaw();
      }
    }
  }
  thaw() {
    this.frozen?.remove();
    this.freezeKey = null;
  }
  render(renderer, galaxy, air=null) {
    const { sunDir, ambient, sunColor } = lighting;
    this.prevSun.copy(sunDir.value);
    this.prevColor.copy(sunColor.value);
    this.prevAmbient.copy(ambient.value);
    const auto = renderer.autoClear;
    try {
      renderer.autoClear = false;
      renderer.clear();
      // Reuse only the real campaign's distant scenery. No other planets, routes, intel or
      // tactical skydome are composited into the surface. Never mutate the campaign camera.
      if (galaxy) this.globe.mount(galaxy.planetViews[galaxy.view.planet]?.inst);
      if (galaxy) distantSky(renderer, galaxy, this.galaxyEye);
      sunDir.value.copy(this.sun);
      sunColor.value.setRGB(...this.landLight.direct);
      ambient.value.setRGB(...this.landLight.sky);
      if(this.globe.housing?.radius){
        // Cast a blue fill from the glass onto the actual mounted miniatures.
        // Keep their materials and faction markings; the finally block restores
        // the campaign lights even if the renderer fails.
        ambient.value.r*=.74;ambient.value.g+=.055;ambient.value.b+=.22;
        sunColor.value.r*=.83;sunColor.value.b+=.09;
      }
      if (this.globe.housing) {
        this.optics.pose(this.globe.projection,this.span/this.h,galaxy?.paused);
        if(this.globe.housing.radius){const t=this.optics.surface.uniforms.optics.value.x;
          for(const f of this.figures.values())if(f.signal && f.root.visible)f.signal.illuminate(t,this.footprint,f.root.position,f.role==='build',this.span/this.h);}
      } else this.optics.last = null;
      renderer.render(this.scene, this.camera);
      if (this.blend === 0 && this.globe.source) air?.render(renderer,this.camera,this.globe.body.position,this.globe.radius);
    } finally {
      renderer.autoClear = auto;
      sunDir.value.copy(this.prevSun);
      sunColor.value.copy(this.prevColor);
      ambient.value.copy(this.prevAmbient);
    }
  }
  dispose() {
    if (this.dead) return;
    this.dead = true;
    this.scene.clear();
    for(const f of this.figures.values())f.signal?.dispose();
    this.figures.clear();
    this.beacon?.dispose();this.socket?.dispose();
    this.thaw();
    this.frozen = null;
    this.map = this.photoRef = null;
    this.tablet?.dispose();
    this.optics.dispose();
    this.globe.dispose();
    this.relief.dispose();
    this.shadowGeo.dispose();
    this.shadowMat.dispose();
    this.shadowMap.dispose();
  }
}

