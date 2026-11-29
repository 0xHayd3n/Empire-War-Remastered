// One still of one mounted model, painted in one faction colour, drawn into a
// private renderer. The page and the portrait worker share this file: the worker
// owns an OffscreenCanvas and its own GL context, the page keeps the fallback path
// for browsers without an offscreen module worker. Nothing here reads the DOM
// beyond the canvas it is handed, so both callers run the same baker, materials
// and framing and produce pixel-identical stills.
//
// Contract
//  - `openStudio({ width, height, canvas })` returns the one detached renderer,
//    its empty depth map, scene and camera, or null when this machine cannot open
//    another GL context. `studio.dispose()` closes it.
//  - `bakePortrait(job, studio, { width, height, wanted })` builds a fresh instance
//    of `job.file`, applies the authored idle pose, waits for the mounted textures,
//    frames the posed box and returns a PNG Blob. A person is framed as a bust -
//    crown to hips - and its hem dissolves; a vehicle or a structure keeps the
//    exact fit of its whole silhouette. It throws for a model with no art and
//    returns null when `wanted()` says the request was abandoned before it is
//    encoded. Every instance, material copy and texture copy it makes is disposed
//    before it resolves.
//  - `job` is `{ file, paint, kind, rig }` where `paint` is a normalized rgb triple (or
//    null) and `kind` is `'building' | 'infantry' | 'unit'`. A job is plain data:
//    the worker receives it by structured clone.
import * as T from '../../vendor/three/build/three.module.js';
import { loadModel } from '../model.js';
import { poseStill } from './surface-placement-pose.js';
import { standaloneFileTexture, prepareSceneTextures } from '../dds.js';
import { previewMaterial } from './previewmaterial.js';
import { frameInfantry, frameCamera, fittedStill, VIEW } from './surface-portrait-framing.js';
import { posedBox } from './surface-posed-bounds.js';
import { equipSurfaceFigure } from './surface-equipment.js';
import { resolveSurfaceRig } from './surface-company-kit.js';
import { fadesToWaist, isBaseDecal } from './surface-portrait-bust.js';

const MARGIN = 1.06; // a little air around the silhouette
const READY_MS = 6000; // wait for this model's textures before caching a still

// Paint identity, not a color object: the same faction tint must arrive at the
// cache and at the worker whether the caller passes a THREE.Color, a triple or a
// hex string. The triple is what crosses the thread boundary.
export function paintTriple(color) {
  if (!color) return null;
  if (color.isColor) return [color.r, color.g, color.b];
  if (Array.isArray(color)) return [color[0] ?? 1, color[1] ?? 1, color[2] ?? 1];
  const c = new T.Color(color);
  return [c.r, c.g, c.b];
}

// A still baked before the model's DDS files land would be cached half-painted,
// so wait for them once - but a stuck loader must not stall the serial queue.
async function texturesReady(root) {
  let timer = 0;
  const late = new Promise(resolve => (timer = setTimeout(() => resolve(false), READY_MS)));
  const ok = await Promise.race([prepareSceneTextures(root).then(() => true), late]);
  clearTimeout(timer);
  return ok;
}

const _center = new T.Vector3(),
  _mesh = new T.Box3();

// One renderer for one surface, always detached from the document. Only this
// module's stills are ever drawn into it.
export function openStudio({ width, height, canvas = null } = {}) {
  const gl = new T.WebGLRenderer({
    ...(canvas ? { canvas } : {}),
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'low-power'
  });
  gl.outputColorSpace = T.LinearSRGBColorSpace;
  gl.setPixelRatio(1);
  gl.setSize(width, height, false);
  gl.setClearColor(0x000000, 0);
  const depth = new T.DepthTexture(1, 1);
  depth.compareFunction = T.LessEqualCompare;
  depth.needsUpdate = true;
  const camera = new T.OrthographicCamera();
  camera.up.set(0, 0, 1);
  return {
    gl,
    depth,
    camera,
    scene: new T.Scene(),
    dispose: () => {
      depth.dispose();
      gl.dispose();
      gl.forceContextLoss();
    }
  };
}

// An HTML canvas and an OffscreenCanvas encode a PNG through different calls.
const encodePng = still =>
  typeof still.convertToBlob === 'function'
    ? still.convertToBlob({ type: 'image/png' })
    : new Promise(resolve => still.toBlob(resolve, 'image/png'));

export async function bakePortrait(job, { gl, depth, scene, camera }, { width, height, wanted = () => true }) {
  // A fresh instance, never one the battlefield is fighting with: this still is
  // one model, painted once, and disposed as soon as its pixels exist.
  const teamColor = job.paint ? new T.Color().fromArray(job.paint) : null;
  const inst = await loadModel(job.file, { teamColor, fresh: true });
  if (!inst) throw Error('No mounted model');
  const owned = new Map(),
    materials = new Map();
  try {
    // Roster and placement use the same mounted animation family and verify that
    // it actually moves this rig. Never publish a bind stance over the mod icon.
    const groundUnit = job.kind !== 'building' && job.kind !== 'ship';
    if (groundUnit && !await poseStill(inst, job.file, job.kind, job.rig)) throw Error('No compatible authored unit pose');
    const box = inst.skins.length ? posedBox(inst) : inst.box.clone();
    if (box.isEmpty()) box.copy(inst.box);
    // Frame the body, then load its authored props before gathering textures.
    // wanted() is also the async worker encode handshake, not a per-prop flag.
    if (groundUnit) await equipSurfaceFigure(inst, (await resolveSurfaceRig(job.file,job.rig))?.parts, teamColor);
    const center = box.getCenter(_center);
    inst.root.position.set(-center.x, -center.y, -center.z);
    box.min.sub(center);
    box.max.sub(center);
    // The silhouette decision below measures meshes in this centred space.
    inst.root.updateMatrixWorld(true);
    const needed = new Set(),
      deforming = new Set(inst.skins.map(s => s.mesh));
    inst.root.traverseVisible(o => {
      if (!o.isMesh) return;
      for (const key of ['map', 'normalMap', 'glossMap']) {
        const t = o.material?.uniforms?.[key]?.value;
        if (t?.isTexture) needed.add(t);
      }
    });
    for (const [src, copy] of await Promise.all([...needed].map(async t => [t, await standaloneFileTexture(t).catch(() => null)])))
      if (copy) owned.set(src, copy);
    if (!(await texturesReady(inst.root))) throw Error('Model textures still loading');
    inst.root.traverse(o => {
      if (!o.isMesh || !o.material?.uniforms) return;
      // A transparent still has nothing for an additive pass to add into, and
      // its black texels would read as a dark rectangle over the tile.
      if (o.material.userData.additive) {
        o.visible = false;
        return;
      }
      // A flat ring or contact disc baked into a person's rig is not a body, and
      // at a waist-up crop it would read as a halo across the figure.
      if (job.kind === 'infantry' && !deforming.has(o) && isBaseDecal(o, _mesh.setFromObject(o), box)) {
        o.visible = false;
        return;
      }
      let copy = materials.get(o.material);
      if (!copy) materials.set(o.material, (copy = previewMaterial(o.material, owned, depth)));
      o.material = copy;
      o.frustumCulled = false;
    });
    scene.add(inst.root);
    if (job.kind === 'infantry') frameInfantry(camera, inst, box, width / height);
    else frameCamera(camera, box, VIEW[job.kind], width / height, MARGIN);
    scene.updateMatrixWorld(true);
    if (gl.getContext().isContextLost?.()) throw Error('Lost portrait context');
    gl.render(scene, camera);
    if (gl.getContext().isContextLost?.()) throw Error('No portrait pixels');
    // Abandoned: do not read the pixels back, encode or cache them.
    if (!(await wanted())) return null;
    const whole = !fadesToWaist(job.kind),
      still = fittedStill(gl.domElement, whole);
    const blob = await encodePng(still);
    if (!blob) throw Error('Empty portrait');
    return blob;
  } finally {
    inst.root.removeFromParent();
    scene.clear();
    for (const copy of materials.values()) copy.dispose();
    for (const copy of owned.values()) copy.dispose();
  }
}
