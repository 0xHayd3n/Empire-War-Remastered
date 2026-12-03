// Focused, no-browser regression for the additive 'Death debris' scrap that is
// archived when a vehicle death cannot capture its own art (no holder/model).
//
// The shared ejecta mesh is one rotated, non-uniformly scaled tetrahedron. Once
// parked it has no body, so its drawn pose is the only evidence left. This test
// drives the real Rapier world, parks a real fragment through the layer's own
// fallback and measures the drawn mesh against the terrain height field.
//
// Scope: presentation only. The solved Rapier XY, the tilt, the archive record
// and the released native bodies are all checked here too.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene, Vector3 } from 'three';
import { VehicleWrecks } from '../public/js/game/vehicle-wrecks.js';
import { loadWreckPhysics } from '../public/js/game/rapier-runtime.js';

const R = await loadWreckPhysics();
const STEP = 1 / 60;

const flat = () => 0;
const slope = (x, y) => 0.18 * x - 0.12 * y;
const mirrored = (x, y) => -0.18 * x + 0.12 * y;

const cases = [
  { name: 'flat terrain', height: flat },
  { name: 'sloped terrain', height: slope },
  { name: 'mirrored slope', height: mirrored }
];

// Omit the holder on purpose: this is the additive fallback that leaves scrap,
// not a captured vehicle hull. VEHICLE keeps the ground-keeping keepGround path.
function parkOneScrap(height, { x = 100, y = 100 } = {}) {
  const scene = new Scene();
  const fogged = () => false;
  const layer = new VehicleWrecks(R, scene, height, fogged);
  let parkedAt = null;
  const parkScrap = layer.parkScrap.bind(layer);
  layer.parkScrap = (root, pos) => {
    parkedAt = { x: pos.x, y: pos.y, z: pos.z, quaternion: root.quaternion.clone() };
    parkScrap(root, pos);
  };
  const emitted = layer.presentDeath({ kind: 'VEHICLE', x, y, z: height(x, y), heading: 0, visualRadius: 28 });
  assert.equal(emitted, true, 'the death must emit additive scrap');
  for (let i = 0; i < 180 && !layer.parked.length; i++) layer.step(STEP);
  assert.equal(layer.parked.length, 1, 'the fragment must be archived as parked scrap');
  assert.equal(layer.residue.pieces.length, 0, 'the live fragment must be released');
  assert.equal(layer.world.bodies.len(), 0, 'no native bodies may survive parking');
  assert.equal(layer.world.colliders.len(), 0, 'no native colliders may survive parking');
  const rec = layer.parked[0];
  assert.equal(rec.pieces.length, 1);
  assert.equal(rec.pieces[0].body, null, 'parked scrap owns no body');
  const root = rec.pieces[0].root;
  assert.equal(root.name, 'Death debris');
  assert.ok(parkedAt, 'parkScrap must be the path that archives the fragment');
  // The fix may only move the mesh vertically: solved XY and the posed tilt stay.
  assert.ok(Math.abs(root.position.x - parkedAt.x) < 1e-6, 'solved X must be preserved');
  assert.ok(Math.abs(root.position.y - parkedAt.y) < 1e-6, 'solved Y must be preserved');
  // Componentwise: the body's rotation is float32, so a renormalised
  // Quaternion.angleTo() would report ~1e-3 for the identical pose.
  const tiltError = Math.max(
    ...root.quaternion.toArray().map((v, i) => Math.abs(v - parkedAt.quaternion.toArray()[i]))
  );
  assert.ok(tiltError < 1e-6, `the solved Rapier tilt must be preserved (err=${tiltError})`);
  assert.ok(Math.abs(rec.x - parkedAt.x) < 1e-6 && Math.abs(rec.y - parkedAt.y) < 1e-6);
  return { scene, layer, root, parkedAt };
}

// Smallest drawn clearance of every mesh position vertex against the terrain
// directly under that vertex. Negative means visibly below the ground.
function lowestClearance(root, height) {
  root.updateMatrixWorld(true);
  const attr = root.geometry.attributes.position;
  const v = new Vector3();
  let min = Infinity;
  for (let i = 0; i < attr.count; i++) {
    v.fromBufferAttribute(attr, i);
    root.localToWorld(v);
    min = Math.min(min, v.z - height(v.x, v.y));
  }
  return min;
}

for (const { name, height } of cases) {
  test(`parked Death debris clears ${name}`, () => {
    const { root, parkedAt } = parkOneScrap(height);
    const min = lowestClearance(root, height);
    assert.ok(
      Math.abs(min) < 0.05,
      `lowest drawn vertex must touch the terrain (min=${min}, centre z=${parkedAt.z})`
    );
    assert.ok(min > -0.05, `no vertex may sink below the terrain (min=${min})`);
    // Nothing buried: the fragment must still be above its own centre's ground.
    assert.ok(
      root.position.z >= height(root.position.x, root.position.y) - 1e-6,
      'the parked centre may not be below its terrain height'
    );
  });
}
