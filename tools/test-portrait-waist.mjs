// Waist-up portrait contract: the roster still is a head-and-waist bust with a
// dissolved hem, and only for a humanoid. Vehicles and structures keep the whole
// silhouette the earlier exact-fit framing gave them. No browser, no GL: the
// framing is camera arithmetic and the hem is plain RGBA rows.
//
//   node tools/test-portrait-waist.mjs                    # this checkout
//   PORTRAIT_SRC=C:/staged/public/js/game node tools/test-portrait-waist.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as T from 'three';

const base = pathToFileURL(path.resolve(process.env.PORTRAIT_SRC || 'public/js/game') + path.sep);
const framing = await import(new URL('surface-portrait-framing.js', base));
const bust = await import(new URL('surface-portrait-bust.js', base));

// ---- a standing humanoid rig: feet 0, hips 4.1, head 9.0, crown 9.8 --------
const root = new T.Group(),
  bones = new Map();
const bone = (name, z) => {
  const o = new T.Object3D();
  o.name = name;
  o.position.set(0, 0, z);
  bones.set(name, o);
  root.add(o);
};
bone('B_Head', 9.0);
bone('B_Neck', 8.6);
bone('B_Chest', 7.4);
bone('B_Pelvis', 4.1);
root.updateMatrixWorld(true);
const inst = { root, bones: [...bones.values()], bone: n => bones.get(n) },
  h = 9.8,
  box = new T.Box3(new T.Vector3(-1.2, -0.9, 0), new T.Vector3(1.2, 0.8, h));

const across = (camera, p) => {
  const v = p.clone().applyMatrix4(camera.matrixWorldInverse);
  return { y: v.y, t: (v.y - camera.bottom) / (camera.top - camera.bottom) };
};
// ---- a bust is not a shoulder crop ----------------------------------------
{
  const camera = new T.OrthographicCamera();
  framing.frameInfantry(camera, inst, box.clone(), 1);
  const top = across(camera, new T.Vector3(0, 0, h)),
    head = across(camera, new T.Vector3(0, 0, 9.0)),
    hips = across(camera, new T.Vector3(0, 0, 4.1));
  const eps = 1e-4;
  assert(top.t > 0.95 && top.t <= 1 + eps, `crown sits at the top edge, got ${top.t}`);
  assert(hips.t > -eps && hips.t < 0.16, `hips close the frame, got ${hips.t}`);
  assert(head.t > 0.72 && head.t < 0.93, `head in the upper third, got ${head.t}`);
  // The shoulders-up crop this replaces clipped everything below 6.9: the chest
  // itself was the last visible row. A bust must include the whole torso.
  assert(hips.y < camera.bottom + 0.5, 'the waist is inside the frame, not above it');
  assert(camera.top - camera.bottom > 0.5 * h, 'the crop is taller than a shoulder crop');
  // Centred on the figure's own axis, not on a carried rifle.
  assert(Math.abs(camera.left + camera.right) < 1e-6, 'optically centred');
  assert(camera.near > 0 && camera.far > camera.near, 'a real depth range survives');
}

// ---- a rig without head or hip joints still frames a torso ----------------
{
  const rig = new T.Group(),
    noJoints = { root: rig, bones: [], bone: () => null },
    camera = new T.OrthographicCamera();
  framing.frameInfantry(camera, noJoints, box.clone(), 1);
  const span = camera.top - camera.bottom;
  assert(span > 0.3 * h && span < 0.7 * h, `fallback bust stays a bust, got ${span}`);
  assert(Math.abs(camera.left + camera.right) < 1e-6);
}

// ---- vehicles and structures keep their whole silhouette ------------------
{
  const vehicle = new T.Box3(new T.Vector3(-14, -28, 0), new T.Vector3(14, 15, 24)),
    camera = new T.OrthographicCamera();
  framing.frameCamera(camera, vehicle, framing.VIEW.unit, 1, 1.06);
  camera.updateMatrixWorld();
  for (let i = 0; i < 8; i++) {
    const p = new T.Vector3(
      i & 1 ? vehicle.max.x : vehicle.min.x,
      i & 2 ? vehicle.max.y : vehicle.min.y,
      i & 4 ? vehicle.max.z : vehicle.min.z
    ).applyMatrix4(camera.matrixWorldInverse);
    assert(p.x >= camera.left - 1e-4 && p.x <= camera.right + 1e-4, 'vehicle corner inside the width');
    assert(p.y >= camera.bottom - 1e-4 && p.y <= camera.top + 1e-4, 'vehicle corner inside the height');
  }
  assert.equal(bust.fadesToWaist('unit'), false, 'a vehicle is never cropped or faded');
  assert.equal(bust.fadesToWaist('building'), false, 'a structure is never cropped or faded');
  assert.equal(bust.fadesToWaist('infantry'), true, 'a person dissolves at the hem');
}

// ---- the hem fades to nothing and leaves colour alone ---------------------
{
  const w = 4,
    rows = 20,
    data = new Uint8ClampedArray(w * rows * 4);
  for (let i = 0; i < data.length; i += 4) data.set([200, 120, 40, 255], i);
  const before = data.slice();
  bust.fadeRows(data, w, rows, 0.2);
  const alphaAt = y => data[(y * w + 2) * 4 + 3],
    start = Math.floor(rows * (1 - 0.2));
  for (let y = 0; y < start; y++) assert.equal(alphaAt(y), 255, `row ${y} untouched above the hem`);
  assert.equal(alphaAt(rows - 1), 0, 'the last row is transparent');
  assert.ok(alphaAt(start) > 0 && alphaAt(start) < 255, 'the hem ramps, it does not cut');
  for (let y = start; y < rows - 1; y++) assert.ok(alphaAt(y + 1) <= alphaAt(y), `row ${y} fades monotonically`);
  for (let i = 0; i < data.length; i += 4) assert.deepEqual([...data.slice(i, i + 3)], [...before.slice(i, i + 3)], 'colour is untouched');
}

// An edge-reaching barrel fades without washing out a separate nearby limb.
{
  const w=80,h=64, data=new Uint8ClampedArray(w*h*4), at=(x,y)=>(y*w+x)*4;
  for(let y=12;y<=18;y++)for(let x=20;x<w;x++)data.set([67,77,87,255],at(x,y));
  data.set([10,20,30,255],at(w-2,40));
  const before=data.slice();
  bust.featherCuts?.(data,w,h);
  assert.equal(data[at(w-1,15)+3],0,'clipped barrel clears the right edge');
  const a=x=>data[at(x,15)+3];assert(a(w-4)>0 && a(w-4)<255 && a(w-3)<a(w-4));
  assert.equal(data[at(w-2,40)+3],255,'a nearby intact silhouette keeps its alpha');
  assert.deepEqual([...data.slice(at(w-1,15),at(w-1,15)+3)],[67,77,87]);
  assert.equal(a(35),before[at(35,15)+3]);
  for(const [x,y] of [[0,18],[20,0],[15,h-1]]){const p=new Uint8ClampedArray(w*h*4);p.fill(255,at(x,y),at(x,y)+4);bust.featherCuts(p,w,h);assert.equal(p[at(x,y)+3],0);}
}

// ---- a baked ring prop is not a body -------------------------------------
{
  const figure = new T.Box3(new T.Vector3(-1.2, -0.9, 0), new T.Vector3(1.2, 0.8, h)),
    mesh = (extra = {}) => ({ isMesh: true, isSkinnedMesh: false, name: 'mesh', material: { userData: {} }, ...extra });
  const ring = new T.Box3(new T.Vector3(-1.5, -1.2, -0.02), new T.Vector3(1.5, 1.2, 0.06)),
    torso = new T.Box3(new T.Vector3(-0.6, -0.4, 4.0), new T.Vector3(0.6, 0.4, 7.6)),
    skinned = { ...mesh({ isSkinnedMesh: true }) };
  assert.equal(bust.isBaseDecal(mesh(), ring, figure), true, 'a flat disc at the feet is a ring prop');
  assert.equal(bust.isBaseDecal(mesh(), torso, figure), false, 'the torso is never dropped');
  assert.equal(bust.isBaseDecal(skinned, ring, figure), false, 'deforming art is never dropped');
  assert.equal(bust.isBaseDecal(mesh({ material: { userData: { additive: true } } }), ring, figure), false, 'the additive pass keeps its own rule');
  assert.equal(bust.isBaseDecal(mesh({ name: 'B_Foot_L' }), ring, figure), false, 'a joint is not a decal');
}

console.log('PASS: waist-up bust, hips in frame, hem fade, ring prop dropped, vehicle silhouette intact.');
