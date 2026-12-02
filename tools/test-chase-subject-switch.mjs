// No retail files: a quick switch of chase subject must not inherit the previous
// hull's heading or zoom, while a re-entry of the same subject must not snap.
import assert from 'node:assert/strict';
globalThis.window ??= globalThis;
globalThis.localStorage ??= { getItem: () => null };
globalThis.document = {
  addEventListener() {},
  removeEventListener() {},
  querySelector: () => null,
  pointerLockElement: null,
  body: { classList: { toggle() {}, add() {}, remove() {}, contains: () => false } }
};
const { ChaseView } = await import('../public/js/game/chaseview.js');
const { Group } = await import('three');
const lightHull = new Group(),
  heavyHull = new Group();

const C = new ChaseView({});
C.showReticle = () => {};

// A light hull takes the sight.
C.enter(700, 1500, 0, 8, 0.1, 0, lightHull);
assert.equal(C.on, true, 'the sight is active');
assert.equal(C.size, 8);
const small = { dist: C.dist, min: C.min, max: C.max };
assert.equal(small.dist, 36, 'a light hull starts at its default standoff');

// The player exits and, while the blend is still running, switches to a heavy hull.
C.exit();
assert.equal(C.on, false);
C.k = 0.5;
C.enter(720, 1500, 0, 50, 2, 0, heavyHull);
assert.equal(C.size, 50, 'the new subject sets the framing size');
assert.ok(Math.abs(C.yaw - 2) < 1e-9, 'the new subject seeds its own heading');
assert.ok(C.dist >= C.min - 1e-9, `zoom ${C.dist} must not sit inside the new hull's minimum ${C.min}`);
assert.ok(C.dist <= C.max + 1e-9, 'zoom stays inside the new maximum');

// Re-entering the same subject keeps the player's chosen heading and zoom.
C.exit();
C.k = 0.5;
C.dist = 120;
C.yaw = 1.234;
C.pitch = 0.42;
C.enter(720, 1660, 0, 50, 2, 0, heavyHull);
assert.ok(Math.abs(C.yaw - 1.234) < 1e-9, 'the same subject keeps the player heading');
assert.ok(Math.abs(C.pitch - 0.42) < 1e-9, 'the same subject keeps the player pitch');
assert.equal(C.dist, 120, 'the same subject keeps the player zoom');

// A fresh entry (no blend running) still seeds everything as before.
C.exit();
C.k = 0;
C.enter(0, 0, 0, 20, 0.75, 0);
assert.equal(C.dist, 90);
assert.ok(Math.abs(C.yaw - 0.75) < 1e-9);
assert.ok(Math.abs(C.pitch - 0.18) < 1e-9);
console.log('PASS: a switched chase subject reseeds heading and zoom during the exit blend; the same subject keeps both');
