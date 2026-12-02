import assert from 'node:assert/strict';
import test from 'node:test';
import { ObjType } from '../public/js/gamedata.js';
import { LandWorld } from '../public/js/game/land.js';

test('a fixed forward weapon waits to turn before firing at an attack target', () => {
  const type = new ObjType('GroundInfantry', 'FacingFixture');
  const target = { x: 100, y: 0, z: 0, aimZ: 6, side: 1, dead: false };
  const foe = target.squad = { members: [target] };
  const u = { type, x: 0, y: 0, z: 0, side: 0, heading: Math.PI, turn: Math.PI,
    path: [], weapon: { cooldown: 0 }, target, range: 150, squad: { foe, advance: Infinity } };
  u.squad.members = [u];
  const fired = [];
  const w = Object.assign(Object.create(LandWorld.prototype), {
    time: 0, targetEnemy: () => true, clearShooting: () => false, edgeOf: () => 0, setAnim: () => {},
    burst: u => fired.push(u.heading)
  });
  w.fight(u, 1 / 30);
  assert.equal(fired.length, 0, 'turning away from the enemy must not emit a muzzle shot');
  for (let i = 0; i < 30; i++) w.fight(u, 1 / 30);
  assert(fired.length > 0, 'the weapon fires when facing its enemy');
  assert(fired.every(h => Math.abs(h) <= Math.PI / 12 + 1e-8));
});
