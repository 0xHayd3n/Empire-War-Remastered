// Loose scenery must draw the geometry its land LOD selects, not a merge baked before the swap.
// LandInstances.collect selects scenery levels, then batches the prop; the plan behind that
// batch is reused for up to 64 frames, so a swapped member geometry has to re-bake first.
import assert from 'node:assert/strict';
import * as T from 'three';
import { instanceable } from '../public/js/model.js';
import { LandScenery } from '../public/js/game/scenery-lod.js';
import { LandInstances } from '../public/js/game/landinstances.js';

const CAMERA = new T.PerspectiveCamera(55, 1, 1, 20000);

function material() {
  const mat = new T.MeshBasicMaterial();
  instanceable.add(mat);
  return mat;
}

function tree(mat, high) {
  const grp = new T.Group();
  for (const x of [-2.5, 2.5]) {
    const mesh = new T.Mesh(high, mat);
    mesh.position.x = x;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    grp.add(mesh);
  }
  return grp;
}

// A prop shaped like a registered stock scenery model: same material, two rigid local meshes.
function rig(renderer = null) {
  const mat = material(),
    high = new T.SphereGeometry(2, 16, 8),
    low = new T.SphereGeometry(2, 6, 4),
    scene = new T.Scene(),
    grp = tree(mat, high);
  scene.add(grp);
  scene.updateMatrixWorld(true);
  const scenery = new LandScenery();
  scenery.register(
    [
      {
        grp,
        modelFile: 'p_fixture_tree.alo',
        inst: { model: { meshes: [] }, meshByName: new Map(), drawBox: new T.Box3().setFromObject(grp) }
      }
    ],
    true
  );
  scenery.levels.set(high, [low, low]);
  const batch = new LandInstances(scene, renderer, CAMERA);
  batch.scenery = scenery;
  batch.displayHeight = 720;
  const frame = z => {
    CAMERA.position.z = z;
    CAMERA.updateMatrixWorld(true);
    batch.collect([], null, [], CAMERA.position, [grp]);
    const tris = batch.box.children.reduce((n, im) => n + (im.geometry.index.count * im.count) / 3, 0),
      merges = batch.box.children.filter(im => im.visible && im.count),
      world = new T.Box3().setFromObject(grp);
    batch.restore();
    return { tris, merges, world, selected: grp.children.reduce((n, o) => n + o.geometry.index.count / 3, 0) };
  };
  return { mat, high, low, scene, grp, scenery, batch, frame };
}

// Far then close: the close frames must not keep submitting the merge baked at the far band.
{
  const { high, low, grp, batch, frame } = rig(),
    far = frame(1000);
  assert.equal(far.selected, (low.index.count / 3) * 2);
  assert.equal(far.tris, (low.index.count / 3) * 2);
  assert.equal(far.merges.length, 1);
  const farGeo = far.merges[0].geometry;
  for (let i = 0; i < 3; i++) {
    const close = frame(15);
    assert.equal(close.selected, (high.index.count / 3) * 2);
    assert.equal(close.tris, (high.index.count / 3) * 2, 'close frame ' + i + ' drew the swapped-in topology');
    assert.equal(close.merges.length, 1);
  }
  const closeGeo = frame(15).merges[0].geometry;
  assert.notEqual(closeGeo, farGeo);
  // Reverting to the far band reuses the earlier merge instead of baking a duplicate.
  const back = frame(1000);
  assert.equal(back.tris, (low.index.count / 3) * 2);
  assert.equal(back.merges[0].geometry, farGeo);
  assert.equal(frame(15).merges[0].geometry, closeGeo);
  // A rebake reuses the plan's own identity list; it is not a per-frame allocation.
  const geos = batch.plans.get(grp).groups[0].geos;
  frame(1000);
  frame(15);
  assert.equal(batch.plans.get(grp).groups[0].geos, geos);
  assert.equal(geos[0], high);
  assert.equal(batch.plans.get(grp).groups[0].probe, grp.children[0]);
  // The merged draw is still one instanced submission standing in for both meshes.
  assert(grp.children.every(mesh => mesh.layers.mask === 2));
}

// Static props that never change band still merge, and keep merging into the same geometry.
{
  const { high, grp, batch, frame } = rig(),
    first = frame(15);
  assert.equal(first.tris, (high.index.count / 3) * 2);
  const geo = first.merges[0].geometry;
  for (let i = 0; i < 70; i++) {
    const next = frame(15);
    assert.equal(next.tris, (high.index.count / 3) * 2);
    assert.equal(next.merges[0].geometry, geo);
    assert.equal(next.merges.length, 1);
  }
  assert.equal(batch.plans.get(grp).groups.length, 1);
  assert.equal(first.world.equals(frame(15).world), true);
}

// While the pool for a new merge compiles, fall back to the current member geometry, never the old merge.
{
  const renderer = {
      isMirror: false,
      compile: () => {},
      compileAsync: im => Promise.resolve(im),
      properties: { get: () => null },
      getContext: () => null
    },
    { high, low, grp, batch, frame } = rig(renderer);
  assert.equal(frame(1000).tris, 0); // nothing merged before the first pool compiles
  batch.readyAll();
  const far = frame(1000);
  assert.equal(far.tris, (low.index.count / 3) * 2);
  const close = frame(15);
  assert.equal(close.selected, (high.index.count / 3) * 2);
  assert.equal(close.tris, 0, 'a compiling pool must not submit the stale merge');
  assert(grp.children.every(mesh => mesh.visible && mesh.layers.mask === 1));
  assert(grp.children.every(mesh => mesh.geometry === high));
  batch.readyAll();
  const ready = frame(15);
  assert.equal(ready.tris, (high.index.count / 3) * 2);
  assert.equal(ready.merges.length, 1);
}

console.log('PASS loose scenery rebakes its merged batch when a land LOD swap replaces member geometry');
