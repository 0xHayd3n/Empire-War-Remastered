import assert from 'node:assert/strict';
import test from 'node:test';
import { LandWorld } from '../public/js/game/land.js';
import { World } from '../public/js/game/sim.js';
import { CAT, spline } from '../public/js/game/projflight.js';

const TICK = 1 / 30;
const def = { num: () => 0, bool: () => false };
const terrain = (peaks = {}) => ({ size: 5, heights: Float32Array.from({ length: 25 }, (_, i) => peaks[i % 5] || 0) });
const landTarget = (x, z = 3) => ({ x, y: 0, z, hitRadius: 0.5, aimZ: 1, holder: { position: { z } } });
const landShot = (fields = {}) => ({
  cat: CAT.ROCKET, w: { proj: def }, x: 0, y: 0, z: 3, vx: 300, vy: 0, vz: 0, speed: 300, age: 0, total: 1000, flown: 0, ...fields
});
const land = (targets = [], ground = terrain(), rule = 9) => Object.assign(Object.create(LandWorld.prototype), {
  terrain: ground, battlePhysicsRule: rule, hitMax: 1, foesNear: () => targets, shotMeets: () => true,
  shotEnds(s, hit) { s.ended = true; s.hit = hit; return false; }
});
const spaceShot = (fields = {}) => ({
  cat: CAT.ROCKET, def, x: 0, y: 0, z: 3, vx: 300, vy: 0, vz: 0, speed: 300, age: 0, team: 0, ...fields
});
function space(rule = 9) {
  const w = Object.assign(Object.create(World.prototype), {
    units: [], projectiles: [], battlePhysicsRule: rule, calls: [], makeHitGrid() {},
    shotStrike(...args) { this.calls.push(args); return this.onStrike?.(...args) ?? -1; },
    shotStruck(p) { p.hitDone = true; },
    shotEnded(p) { p.ended = true; }
  });
  return w;
}
const path = spline([[0, 0, 3], [5, 0, 3], [8, 0, 3]]);

test('land and space cast the terminal spline step before detonation, including when it ends exactly at this tick', () => {
  for (const speed of [240, 300]) {
    const target = landTarget(6);
    const s = landShot({ speed, path });
    land([target]).flyShot(s, TICK);
    assert.equal(s.hit, target);
    const w = space();
    const p = w.addShot(spaceShot({ speed, path }));
    w.onStrike = (_, x0, y0, z0, x1) => x0 < 6 && x1 > 6 ? 0 : -1;
    w.updateProjectiles(TICK);
    assert.equal(p.hitDone, true);
    assert.equal(w.calls[0][4], 8, 'the query ends at the spline endpoint');
  }
  const s = landShot({ path });
  land().flyShot(s, TICK);
  assert.equal(s.ended, true, 'clean terminal steps still detonate');
  assert.equal(s.x, 8);
});

test('land picks the first hill impact even when both ends clear the ground', () => {
  const s = landShot({ cat: CAT.DEFAULT, z: 20, speed: 1200, vx: 1200, target: landTarget(36, 20) });
  land([s.target], terrain({ 1: 50 })).flyShot(s, TICK);
  assert.equal(s.ground, true);
  assert.equal(s.hit, null);
  assert(Math.abs(s.x - 8) < 0.01, `entrance onto the ridge should be x=8, got ${s.x}`);
  assert(Math.abs(s.z - 20) < 0.01);
  const low = landShot({ z: 20, speed: 1200, vx: 1200 });
  assert.equal(land([], terrain({ 1: 19 })).flyShot(low, TICK), true, 'a shot clearing the crest flies on');
  const near = landTarget(5, 20);
  const earlyHull = landShot({ z: 20, speed: 1200, vx: 1200 });
  land([near], terrain({ 1: 50 })).flyShot(earlyHull, TICK);
  assert.equal(earlyHull.hit, near, 'a hull in front of the ridge wins');

  // On the diagonal inside just one cell the height is 60f - 100f²:
  // 0 at entry, 5 at midpoint, -40 at exit, but 9 at the interior crest.
  const saddle = { size: 2, heights: new Float32Array([0, 30, 30, -40]) };
  const diagonal = landShot({ z: 8, speed: Math.hypot(600, 600), vx: 600, vy: 600 });
  land([], saddle).flyShot(diagonal, TICK);
  assert.equal(diagonal.ground, true);
  assert(Math.abs(diagonal.x - 4) < 0.01);
});

test('land and space cap the tested segment at the projectile range or lifetime', () => {
  for (const limit of [{ reach: 5 }, { reach: 0, life: TICK / 2 }]) {
    const s = landShot({ ...limit, cat: CAT.LASER, w: { proj: { ...def, _life: limit.life || 0 } } });
    land([landTarget(9)]).flyShot(s, TICK);
    assert.equal(s.hit, null);
    assert.equal(s.expired, true);
    assert.equal(s.x, 5);
    // Both the packed simple-bolt loop and the general projectile path.
    for (const homing of [false, true]) {
      const w = space();
      const p = w.addShot(spaceShot({ ...limit, cat: CAT.LASER, homing }));
      w.updateProjectiles(TICK);
      assert.equal(w.calls[0][4], 5);
      assert.equal(p.x, 5);
      assert.equal(p.ended, true);
    }
  }
  const s = landShot({ cat: CAT.LASER, reach: 5 });
  const near = landTarget(4);
  land([near]).flyShot(s, TICK);
  assert.equal(s.hit, near, 'an earlier hull hit still wins over expiry');
});

test('homing uses a target-local offset even when other axes are zero', () => {
  const target = { x: 10, y: 0, z: 3, aimZ: 0, heading: 0 };
  const s = landShot({ cat: CAT.MISSILE, speed: 10, vx: 10, target, ox: 0, oy: 5, oz: 0, w: { proj: { ...def, _turn: 100 } } });
  land().flyShot(s, TICK);
  assert(s.vy > 4);
  const w = space();
  const p = w.addShot(spaceShot({ cat: CAT.MISSILE, speed: 10, vx: 10, homing: true, target, ox: 0, oy: 5, oz: 0, turn: 100 }));
  w.updateProjectiles(TICK);
  assert(p.vy > 4);
});

test('historical land and space rules retain their terminal-path and range results', () => {
  const s = landShot({ path });
  land([landTarget(6)], terrain(), 8).flyShot(s, TICK);
  assert.equal(s.hit, null);
  const w = space(7);
  w.addShot(spaceShot({ path }));
  w.updateProjectiles(TICK);
  assert.equal(w.calls.length, 0);
  const old = landShot({ cat: CAT.LASER, reach: 5 });
  const target = landTarget(9);
  land([target], terrain(), 8).flyShot(old, TICK);
  assert.equal(old.hit, target);
});
