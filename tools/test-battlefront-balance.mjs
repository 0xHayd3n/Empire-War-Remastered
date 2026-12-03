import test from 'node:test';
import assert from 'node:assert/strict';
import { LandWorld } from '../public/js/game/land.js';
import { Shooter } from '../public/js/game/shooter.js';
import { CAT } from '../public/js/game/projflight.js';
import { botVehicleStandOff, fixedBattlefrontHit, finishLastStands, nearestLastStandEnemy, infantryDraft, vehicleDraft } from '../public/js/game/battlefront-balance.js';

const foot = (side, extra = {}) => ({
  side, speed: 100, foot: true, maxHealth: 120,
  type: { categories: () => new Set(), bool: () => false }, ...extra
});
const weapon = (cat, blast = 0) => ({ proj: { str: () => cat, num: () => blast } });
const shooter = { hitScale: () => 1, meleeOf: () => false };
const shot = (from, category = 'LASER', blast) => ({ from, w: weapon(category, blast) });

test('regular blaster, vehicle, emplacement and sword hits use the upstream class ratios', () => {
  const victim = foot(1);
  assert.equal(fixedBattlefrontHit(shooter, shot(foot(0)), victim), 12);
  assert.equal(fixedBattlefrontHit(shooter, shot({ kind: 'VEHICLE' }), victim), 30);
  assert.equal(fixedBattlefrontHit(shooter, shot({ structure: true }), victim), 30);
  assert.equal(fixedBattlefrontHit(shooter, shot(foot(0), 'LIGHT_SABER'), victim), 40);
  const player = foot(0, { remote: true });
  assert.equal(fixedBattlefrontHit({ ...shooter, hitScale: () => 2 }, shot(player), foot(1, { maxHealth: 100 })), 23);
});

test('heroes, armor, explosions and splash retain the authored damage path', () => {
  const baseline = shot(foot(0));
  assert.equal(fixedBattlefrontHit(shooter, baseline, { kind: 'VEHICLE', maxHealth: 1000 }), null);
  assert.equal(fixedBattlefrontHit(shooter, baseline, foot(1, { type: { categories: () => new Set(['LANDHERO']), bool: () => false } })), null);
  for (const name of ['GRENADE', 'ROCKET', 'MISSILE', 'BOMB', 'CLUSTER_BOMB', 'STATIC_BOMB'])
    assert.equal(fixedBattlefrontHit(shooter, shot(foot(0), name), foot(1)), null);
  assert.equal(fixedBattlefrontHit(shooter, shot(foot(0), 'LASER', 40), foot(1)), null);
});

test('actual LandWorld impact routes Battlefront fixed damage without changing RTS or bypassing deflection', () => {
  const hits = [];
  const b = shot(foot(0)), victim = foot(1);
  const world = { shotMeets: () => true, deflects: () => false, absorbs: () => 1, shotDamage: () => 35,
    shotBlast: () => {}, hurt: (_victim, amount, _from, mode) => hits.push([amount, mode]) };
  LandWorld.prototype.shotEnds.call(world, b, victim);
  world.shooter = shooter;
  LandWorld.prototype.shotEnds.call(world, b, victim);
  world.deflects = () => true;
  LandWorld.prototype.shotEnds.call(world, b, victim);
  assert.deepEqual(hits, [[35, ''], [12, 'fixed']]);
});

function stand(tickets, units) {
  const world = { time: 1, team: [0, 1], beaten: new Set(), units, transports: [], enemy: (a, b) => a.side !== b.side };
  return { tickets, world, spawningN: [], beat: t => world.beaten.add(t) };
}

test('last stand gives surviving soldiers 90 seconds and targets only opponents still in the fight', () => {
  const lead = foot(0, { x: 0, y: 0 }), enemy = foot(1, { x: 20, y: 0 });
  const match = stand([0, 100], [lead, foot(1, { inside: true, x: 1, y: 0 }), enemy]);
  finishLastStands(match);
  assert.equal(nearestLastStandEnemy(match, lead), enemy);
  match.world.time = 90.99;
  finishLastStands(match);
  assert.equal(match.world.beaten.size, 0);
  match.world.time = 91;
  finishLastStands(match);
  assert.deepEqual([...match.world.beaten], [0]);
});

test('simultaneous last stands leave a winner and pending arrivals avoid premature defeat', () => {
  const match = stand([0, 0], [foot(0), foot(1), foot(1)]);
  finishLastStands(match);
  match.world.time = 91;
  finishLastStands(match);
  assert.deepEqual([...match.world.beaten], [0]);
  const arrival = stand([0, 1], [foot(1)]);
  arrival.spawningN[0] = 1;
  finishLastStands(arrival);
  assert.equal(arrival.world.beaten.size, 0);
  arrival.spawningN[0] = 0;
  finishLastStands(arrival);
  assert(arrival.world.beaten.has(0));
});

test('bot drafts use ranged infantry on viable rosters and balanced vehicle tiers', () => {
  const blade = { cost: 0, reach: 20 }, rifle = { cost: 50, reach: 120 }, special = { cost: 120, reach: 160 };
  const classes = [blade, rifle, special], rangeOf = c => c.reach;
  assert.deepEqual(infantryDraft(classes, rangeOf, 80, () => 0.4), [rifle]);
  assert.deepEqual(infantryDraft(classes, rangeOf, 80, () => 0.1), [special]);
  assert.deepEqual(infantryDraft([blade], rangeOf, 80, () => 0.4), [blade]);
  const light = { cost: 150 }, medium = { cost: 550 }, heavy = { cost: 1200 };
  assert.equal(vehicleDraft([light, medium, heavy], () => 0.5), light);
  assert.equal(vehicleDraft([light, medium, heavy], () => 0.8), medium);
  assert.equal(vehicleDraft([light, medium, heavy], () => 0.95), heavy);
  assert.equal(vehicleDraft([light, medium], () => 0.95), medium);
});

test('the live objective favors unclaimed posts, then spreads bots away from friendly arrivals', () => {
  const unit = { side: 0, x: 0, y: 0 };
  const held = { side: 1, x: 300, y: 0 };
  const free = { side: -1, x: 390, y: 0 };
  const clear = { side: -1, x: 450, y: 400 };
  const w = { points: [held, free, clear], units: [unit], ally: (a, b) => a === b };
  const sh = Object.assign(Object.create(Shooter.prototype), { world: w, destOf: u => u.dest });
  assert.equal(sh.objective(unit), free);
  w.units.push(...Array.from({ length: 4 }, () => ({ side: 0, captures: true, dest: free })));
  assert.equal(sh.objective(unit), clear);
  assert.equal(botVehicleStandOff({ range: 500 }, { range: 350 }), 297.5);
  assert.equal(botVehicleStandOff({ range: 500 }, { range: 50 }), 200);
  assert.equal(botVehicleStandOff({ range: 500 }, {}), 500);
});

test('equal rifle reach uses a basic class from either side, not melee, specialist, or hero data', () => {
  const rifle = (cost, reach, extra = {}) => ({ cost, foot: true, unit: { num: () => reach }, ...extra });
  const rosters = [[rifle(0, 15), rifle(20, 360), rifle(90, 900)], [rifle(30, 400), rifle(40, 1200, { hero: true })]];
  const sh = Object.assign(Object.create(Shooter.prototype), {
    game: { factions: ['Empire', 'Rebel'] }, classes: side => rosters[side], reachOfClass: c => c.unit.num()
  });
  const rifleman = foot(0, { baseRange: 360, weapon: { reach: 360 } });
  sh.evenRifleRange(rifleman, CAT.LASER);
  assert.equal(rifleman.range, 400);
  assert.equal(rifleman.weapon.reach, 400);
  const rocket = foot(1, { baseRange: 360, weapon: { reach: 360 } });
  sh.evenRifleRange(rocket, CAT.ROCKET);
  assert.equal(rocket.weapon.reach, 360);
  const short = foot(1, { baseRange: 150, weapon: { reach: 150 } });
  sh.evenRifleRange(short, CAT.LASER);
  assert.equal(short.weapon.reach, 150);
});

test('the live reinforcement owner reserves vehicle capacity until the shuttle resolves', () => {
  const unit = { name: 'Fixture', str: () => 'infantry' };
  const car = { unit, cost: 200, foot: false };
  const rifle = { unit, cost: 40, foot: true };
  const queue = [];
  const sh = Object.assign(Object.create(Shooter.prototype), {
    world: { n: 30, units: Array.from({ length: 5 }, () => ({ side: 0, speed: 50 })), time: 1, nearestOpen: (x, y) => ({ x, y }) },
    classes: () => [car, rifle], points: () => [{ x: 100, y: 100 }], reachOfClass: () => 100,
    options: [], optionsAt: [], noFootClass: [], spawningN: [], carsComing: [], waves: { on: () => true, add: e => queue.push(e) }
  });
  const random = Math.random;
  try {
    Math.random = () => 0;
    assert(sh.respawnOne(0));
    assert.equal(sh.carsComing[0], 1);
    assert(sh.respawnOne(0));
    assert.deepEqual(queue.map(e => e.car), [true, false]);
    queue[0].done(null);
    assert.equal(sh.carsComing[0], 0);
    assert(sh.respawnOne(0));
    assert(queue[2].car, 'failed landing frees the reserved vehicle slot');
  } finally {
    Math.random = random;
  }
});
