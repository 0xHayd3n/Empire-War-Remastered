import assert from 'node:assert/strict';
import * as T from 'three';
import { orbitalBody, aimOrbit, facing, east, north } from '../public/js/game/surface-orbit.js';
import { frontCap } from '../public/js/game/surface-cap.js';
// A translated, rotated oblate body and an oversized ring. The globe must fit
// the solid geometry; the cap must track its front surface, not a nominal sphere.
const root = new T.Group(),
  shell = new T.Mesh(new T.SphereGeometry(3, 48, 28), new T.MeshBasicMaterial());
shell.material.userData.planet = true;
shell.scale.set(0.75, 1.3, 0.96);
shell.position.set(6, -4, 2);
root.add(shell);
const ring = new T.Mesh(new T.RingGeometry(12, 15, 64), new T.MeshBasicMaterial({ transparent: true }));
root.add(ring);
root.rotation.set(0.37, 0.46, 0.3);
root.position.set(300, -900, 770);
root.scale.setScalar(27);
root.updateMatrixWorld(true);
const model = orbitalBody({ root, box: new T.Box3().setFromObject(root) }),
  cap = frontCap(model.shell);
const disk = model.shell.geometry.boundingSphere.clone().applyMatrix4(model.shell.matrixWorld);
assert(disk.center.length() < 1e-5);
assert(Math.abs(disk.radius - 1) < 1e-5);
assert(root.children.includes(shell));
for (const [u, v] of [
  [0, 0],
  [0.3, 0.4],
  [-0.53, 0.35],
  [0.5, -0.6]
]) {
  const at = east
      .clone()
      .multiplyScalar(u * cap.span)
      .addScaledVector(north, v * cap.span),
    eye = at.clone().addScaledVector(facing, 3);
  const ray = new T.Raycaster(eye, facing.clone().negate());
  const hit = ray.intersectObject(model.shell)[0];
  assert(hit);
  assert(Math.abs(cap.depth(u, v) - (3 - hit.distance)) < 0.008, 'sampled overlay tracks the actual foreground triangle');
}
for (const [w, h] of [
  [1440, 900],
  [390, 844]
]) {
  const eye = new T.PerspectiveCamera(48);
  const center = new T.Vector3(810, -903, 5100);
  aimOrbit(eye, center, 780, w, h);
  const uv = center.clone().project(eye);
  assert(Math.hypot(uv.x, uv.y) < 1e-7);
}
console.log('PASS: ring exclusion, off-origin asymmetric body fit, front-face registration and centered wide/narrow cameras.');
