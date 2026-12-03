import assert from 'node:assert/strict';
import * as T from 'three';
import { ArmorDamage } from '../public/js/game/armor-geometry.js';
// One laser crosses two enormous triangles (no convenient existing vertex to move).
const shared = new T.PlaneGeometry(100, 100);
shared.clearGroups();
const root = new T.Group(),
  mesh = new T.Mesh(shared, new T.MeshBasicMaterial()),
  twin = new T.Mesh(shared, mesh.material);
root.position.set(123, 456, 75);
root.rotation.z = 0.7;
root.add(mesh);
root.updateMatrixWorld(true);
const armor = new ArmorDamage(),
  u = {};
const at = new T.Vector3(8, -3, 0).applyMatrix4(mesh.matrixWorld);
function depth(dx) {
  const p = at.clone().add(new T.Vector3(dx, 0, 20)),
    ray = new T.Raycaster(p, new T.Vector3(0, 0, -1));
  return ray.intersectObject(mesh, false)[0]?.point.z;
}
assert.equal(depth(0), 75);
assert(armor.hit(u, root, at.x, at.y, at.z, 5, false, 0));
assert(depth(0) < 74);
assert.equal(depth(12), 75);
assert.equal(twin.geometry, shared);
assert.equal(shared.attributes.position.count, 4);
armor.clear();
assert.equal(mesh.geometry, shared);
assert(armor.hit(u, root, at.x, at.y, at.z, 5, true, 1));
assert.equal(depth(0), undefined);
assert.equal(depth(12), 75);
assert.notEqual(mesh.geometry, shared);
u.dead = true;
armor.update();
assert.equal(mesh.geometry, shared);
assert.equal(depth(0), 75);
console.log('Localized dent, open hole, intact surrounding plate, instance isolation and cleanup passed.');

// Regression: a rejected projection must not spend the 0.32s per-unit window,
// while the global 0.075s attempt budget still rate-limits every try.
function plate() {
  const group = new T.Group(),
    plate = new T.Mesh(new T.PlaneGeometry(100, 100), new T.MeshBasicMaterial());
  group.add(plate);
  group.updateMatrixWorld(true);
  return { group, plate };
}
const punch = (m, dx = 0) =>
  new T.Raycaster(new T.Vector3(8 + dx, -3, 20), new T.Vector3(0, 0, -1)).intersectObject(m, false)[0]?.point.z;
{
  // 60 is beyond radius*5, so the projection is rejected and nothing is cut.
  const { group, plate: panel } = plate(),
    damage = new ArmorDamage(),
    victim = {};
  assert.equal(damage.hit(victim, group, 8, -3, 60, 5, true, 0), false);
  assert.equal(damage.rows.size, 0);
  assert.equal(punch(panel), 0);
  // Past the global attempt window the same unit must still breach.
  assert.equal(damage.hit(victim, group, 8, -3, 0, 5, true, 0.12), true);
  assert.equal(damage.rows.size, 1);
  assert.equal(punch(panel), undefined);
  // The per-unit window now starts at the successful cut only.
  assert.equal(damage.hit(victim, group, 8, -3, 0, 5, true, 0.19), false);
  assert.equal(damage.hit(victim, group, 8, -3, 0, 5, true, 0.45), true);
  damage.clear();
}
{
  // Control: without the rejected attempt the same valid hit lands identically.
  const control = plate(),
    damage = new ArmorDamage(),
    victim = {};
  assert.equal(damage.hit(victim, control.group, 8, -3, 0, 5, true, 0.12), true);
  assert.equal(damage.rows.size, 1);
  assert.equal(punch(control.plate), undefined);
}
{
  // Global attempt budget still guards the expensive projection on its own.
  const { group } = plate(),
    damage = new ArmorDamage();
  assert.equal(damage.hit({}, group, 8, -3, 60, 5, true, 0), false);
  assert.equal(damage.hit({}, group, 8, -3, 0, 5, true, 0.05), false);
  assert.equal(damage.rows.size, 0);
  assert.equal(damage.hit({}, group, 8, -3, 0, 5, true, 0.19), true);
  assert.equal(damage.rows.size, 1);
}
console.log('Rejected projection keeps the next valid cut available; success-only cooldown and global attempt budget hold.');
