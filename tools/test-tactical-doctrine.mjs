import assert from 'node:assert/strict';
import { damageControl, interceptTarget, zoneRadius } from '../public/js/game/space-doctrine.js';
import { doctrineHit, landDoctrine, tickLandDoctrine } from '../public/js/game/land-doctrine.js';

const engine = { kind: 'HARD_POINT_ENGINE', alive: true, health: 0, maxHealth: 100 };
const gun = { isWeapon: true, alive: true, health: 40, maxHealth: 100 };
const ship = { isMobile: true, sizeClass: 'CAPITAL', health: 45, maxHealth: 100, hardpoints: [engine, gun] };
assert.equal(damageControl(ship, 'engine'), false, 'a destroyed engine is not resurrected');
assert.equal(damageControl(ship, 'weapon'), true);
assert.equal(gun.health, 75);
assert.equal(damageControl(ship, 'hull'), false, 'one allocation per hull');
assert.equal(ship.health, 45);

const patrol = { player: { team: 0, bit: 1 }, order: { x: 10, y: 10 } };
const hostile = { player: { team: 1 }, squad: {}, x: 10, y: 10 + zoneRadius, seenBy: 1 };
assert(interceptTarget(patrol, hostile));
assert(!interceptTarget(patrol, { ...hostile, y: hostile.y + 1 }));
assert(!interceptTarget(patrol, { ...hostile, seenBy: 0 }));
assert(!interceptTarget(patrol, { ...hostile, player: patrol.player }));
assert(!interceptTarget(patrol, { ...hostile, squad: null }), 'surface hulls are not zone targets');

const w = { viewer: 0, time: 10, ally: (a, b) => a === b, fieldSmoke: { x: 0, y: 0, radius: 80, until: 11 } };
const foe = { side: 1, x: -124, y: 0 },
  victim = { side: 0, x: 124, y: 0 },
  shot = { sx: foe.x, sy: foe.y };
assert.equal(doctrineHit(w, victim, foe, shot, 50, false), 50, 'plain battles remain untouched');
assert.deepEqual(landDoctrine(w, 0, [], { kind: 'smoke' }), {});
w.tacticalDoctrine = true;
assert.equal(doctrineHit(w, victim, foe, shot, 50, false), 20);
assert.equal(doctrineHit(w, victim, foe, shot, 50, true), 50);
assert.deepEqual(w.batteryEstimate, { x: -140, y: 0, radius: 110, until: 22 });
w.time = 11;
assert.equal(doctrineHit(w, victim, foe, shot, 50, false), 50, 'cover expires exactly on time');

const point = { x: 0, y: 0, side: 0 };
const medicTarget = { x: 4, y: 3, side: 0, kind: 'INFANTRY', foot: true, health: 50, maxHealth: 100 };
w.points = [point];
w.aidStation = { side: 0, point };
w.units = [medicTarget];
tickLandDoctrine(w, 1);
assert.equal(medicTarget.health, 55);
w.units.push({ x: 20, y: 0, side: 1 });
tickLandDoctrine(w, 1);
assert.equal(medicTarget.health, 55);
point.side = 1;
tickLandDoctrine(w, 1);
assert.equal(w.aidStation, null);
console.log(
  'PASS Tactical Choices: one live system repair, intercept boundary/fog, smoke bypass/expiry, coarse estimate and contested station'
);
