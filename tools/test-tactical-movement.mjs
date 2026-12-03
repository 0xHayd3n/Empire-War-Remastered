import assert from 'node:assert/strict';
import test from 'node:test';
import { TacticalMovement } from '../public/js/game/tactical-movement.js';
import { GroundTravel } from '../public/js/game/ground-travel.js';
import { LandWorld } from '../public/js/game/land.js';
import { Pathfinder } from '../public/js/game/pathfind.js';
import { PathCore, SCELL, STILL } from '../public/js/game/pathcore.js';
import { World } from '../public/js/game/sim.js';
import { motionRule, installBattlePhysics } from '../public/js/game/battle-physics.js';
import { loadWreckPhysics } from '../public/js/game/rapier-runtime.js';
const R = await loadWreckPhysics();
function unit(x, data = {}) {
  return {
    x,
    y: 0,
    z: 0,
    kind: 'INFANTRY',
    foot: true,
    side: 0,
    speed: 100,
    maxSpeed: 100,
    maxHealth: 100,
    hitRadius: 1,
    isMobile: true,
    ...data
  };
}
function drive(m, units, move) {
  const hits = [];
  m.begin(units, 0.1);
  move();
  m.end(units, (...hit) => hits.push(hit));
  return hits;
}
const near = (actual, want) => assert(Math.abs(actual - want) < 0.012, `${actual} should be near ${want}`);
for (const domain of ['land', 'space']) {
  test(domain + ': slow approaches stop at actual contact without applying any damage; free motion and separating motion pass', () => {
    const m = new TacticalMovement(R, domain),
      a = unit(0),
      b = unit(2.4),
      c = unit(12, { z: 6 });
    assert.deepEqual(
      drive(m, [a, b, c], () => {
        a.x += 0.8;
        c.x += 0.8;
      }),
      []
    );
    near(a.x, 0.4);
    near(c.x, 12.8);
    assert.equal(m.motionStops, 1);
    assert.equal(m.impacts, 0);
    drive(m, [a, b, c], () => {
      a.x -= 0.5;
    });
    near(a.x, -0.1);
  });
  test(domain + ': contact propagates up a moving column within the same tick', () => {
    const m = new TacticalMovement(R, domain),
      leader = unit(3),
      rear = unit(0),
      wall = unit(5.2);
    const hits = drive(m, [wall, rear, leader], () => {
      rear.x += 1.8;
      leader.x += 1.8;
    });
    near(leader.x, 3.2);
    near(rear.x, 1.2);
    assert.equal(hits.length, 0);
    assert.equal(m.motionStops, 2);
  });
  test(domain + ': starting or spawning overlapped does not trap or launch a unit', () => {
    const m = new TacticalMovement(R, domain),
      a = unit(0),
      b = unit(1);
    drive(m, [a, b], () => (a.x -= 2));
    assert.equal(a.x, -2);
    assert.equal(m.motionStops, 0);
  });
}
test('static stations and occupied structures block; garrison orders, authored enemy crush, scripted travel and fields keep their own behavior', () => {
  for (const domain of ['land', 'space']) {
    const m = new TacticalMovement(R, domain),
      a = unit(0),
      wall = unit(
        3,
        domain === 'land' ? { kind: 'STRUCTURE', structure: true, foot: false, footprint: [0] } : { isMobile: false, isStation: true }
      );
    assert.deepEqual(
      drive(m, [a, wall], () => (a.x = 2)),
      []
    );
    near(a.x, 1);
    a.x = 0;
    if (domain === 'land') a.squad = { entering: wall };
    else {
      wall.isStation = false;
      wall.isField = true;
    }
    drive(m, [a, wall], () => (a.x = 2));
    near(a.x, 2);
  }
  const m = new TacticalMovement(R, 'land'),
    a = unit(0, { kind: 'VEHICLE', foot: false, crusher: true }),
    b = unit(3, { side: 1, squashable: true });
  drive(m, [a, b], () => (a.x = 2));
  assert.equal(a.x, 2);
});
test('crossing a closed tile between two open endpoints stops at its edge, even diagonally; flight and free routing are exempt', () => {
  const m = new TacticalMovement(R, 'land');
  m.terrain = new GroundTravel(R, 20, (u, x, y) => x !== 20 || y !== 0);
  for (const [dx, dy, fly, free, want] of [
    [45, 0, false, false, 10],
    [45, 45, false, false, 10],
    [45, 0, true, false, 45],
    [45, 0, false, true, 45]
  ]) {
    const a = unit(0, { flies: fly, speed: 200, path: [{ free }] });
    drive(m, [a], () => {
      a.x = dx;
      a.y = dy;
    });
    near(a.x, want);
  }
});

test('a unit leaving a closed spawn region stops at the next separate blocker', () => {
  const open = (_, x, y) => x !== 0 && x !== 40;
  const travel = new GroundTravel(R, 20, open), legacy = new GroundTravel(R, 20, open, false);
  const start = { x: 0, y: 0 }, straight = { x: 60, y: 0 };
  near(travel.limit({}, start, straight), 0.5);
  near(travel.limit({}, start, { x: 60, y: 60 }), 0.5);
  assert.equal(travel.limit({}, start, { x: 20, y: 0 }), 1, 'the closed spawn location can still be escaped');
  assert.equal(legacy.limit({}, start, straight), 1, 'older recordings retain the old bypass');
});

test('vehicle formation lanes use full clearance, or leave the whole formation on the normal route', () => {
  const front = unit(20, { y: 20, need: 2, kind: 'VEHICLE', foot: false, turn: 1 });
  const rear = unit(0, { need: 2, kind: 'VEHICLE', foot: false, turn: 1 });
  const a = { id: 2, members: [front] }, b = { id: 1, members: [rear] };
  const slots = [{ q: b, at: { x: 100, y: 0 } }, { q: a, at: { x: 100, y: 20 } }];
  const F = { pts: [{ x: 0, y: 10 }, { x: 40, y: 40 }, { x: 100, y: 10 }], speed: 40 };
  let blocked = true;
  const w = Object.create(LandWorld.prototype);
  w.time = 0;
  w.isOpen = (x, y, need) => !(blocked && x === 60 && y === 0 && need === 2);
  installBattlePhysics(w, R, 'land', 4, 20);
  assert.equal(w.ramImpacts.terrain.limit(rear, rear, { x: 100, y: 0 }), 1, 'ordinary center sweep accepts the narrow cell');
  assert.equal(w.vehicleLanes(F, slots, 100, 10), null, 'a tight cell along either lane rules out splitting the formation');
  blocked = false;
  const lanes = w.vehicleLanes(F, slots, 100, 10);
  assert(lanes);
  front.vehicleLane = lanes.get(a);
  const newYield = () => ({ ...lanes.get(b) });
  const lane = newYield();
  assert.equal(lane.front, front, 'front-to-back order must not depend on selection order');
  assert.equal(w.vehicleYield(lane), true);
  front.y += 100;
  assert.equal(w.vehicleYield(lane), true, 'sideways movement does not clear the lane');
  front.lastX = front.x;
  front.x += lane.gap + 1;
  assert.equal(w.vehicleYield(lane), true, 'an unaccepted step cannot release a follower');
  front.lastX = front.x;
  assert.equal(w.vehicleYield(lane), false);
  assert.equal(lane.front, null);
  front.x = 20;
  assert.equal(w.vehicleYield({ ...lane }), false, 'already released followers do not queue again');
  front.vehicleLane = null;
  assert.equal(w.vehicleYield(newYield()), false, 'reordering the lead releases the follower');
  front.vehicleLane = lanes.get(a);
  w.time = lane.until;
  assert.equal(w.vehicleYield(newYield()), false, 'a stalled lead cannot hold the queue indefinitely');
  w.battlePhysicsRule = 3;
  assert.equal(w.vehicleLanes(F, slots, 100, 10), null, 'older rules keep their formation travel');
  w.weaponCasts.dispose();
});

test('a blocked ground unit is not marked arrived at its proposed waypoint or left at the height of the far slope', () => {
  const m = new TacticalMovement(R, 'land', null, (x, y) => (x * x) / 10),
    a = unit(0),
    b = unit(3),
    head = { x: 5, y: 0 };
  a.path = [head];
  drive(m, [a, b], () => {
    a.x = 5;
    a.z = 2.5;
    a.legTo = head;
    a.path.shift();
  });
  assert(a.x < 2);
  near(a.z, (a.x * a.x) / 10);
  assert.deepEqual(a.path, [head]);
});

test('a revised ground leg issued inside the tick is not consumed by a rejected step', () => {
  const m = new TacticalMovement(R, 'land'),
    a = unit(0, { path: [{ x: -4, y: 0 }] }),
    b = unit(3),
    head = { x: 5, y: 0 };
  drive(m, [a, b], () => {
    a.path = [head]; // Formation steering and re-pathing run after begin().
    m.groundLeg?.(a, head);
    a.x = 5;
    a.legTo = head;
    a.path.shift();
  });
  near(a.x, 1);
  assert.deepEqual(a.path, [head]);
});

test('an infantry stop animation cannot finish a move on the far side of a blocker', () => {
  const m = new TacticalMovement(R, 'land'), head = { x: 5, y: 0 },
    a = unit(0, { scriptZ: 0, path: [head], stopping: { v: 51, dec: 1, to: head }, holder: { position: { set() {} }, rotation: {} } }),
    b = unit(3);
  const w = { battlePhysicsRule: 2, ramImpacts: m, isOpen: () => true, show() {} };
  drive(m, [a, b], () => LandWorld.prototype.walkStop.call(w, a, head, 5, 0.1));
  near(a.x, 1);
  assert.deepEqual(a.path, [head]);
  drive(m, [a], () => {
    a.stopping = { v: 51, dec: 1, to: head };
    LandWorld.prototype.walkStop.call(w, a, head, 5 - a.x, 0.1);
  });
  near(a.x, 5);
  assert.deepEqual(a.path, []);
});

test('same hard collision is charged once, clip before damage, resume a saved contact without a duplicate', () => {
  const m = new TacticalMovement(R, 'space'),
    a = unit(0),
    b = unit(4);
  let h = drive(m, [a, b], () => (a.x = 8));
  assert.equal(h.length, 1);
  near(a.x, 2);
  const ids = u => (u === a ? 'a' : 'b');
  const saved = m.snapshot(ids);
  assert.equal(saved.length, 1);
  const next = new TacticalMovement(R, 'space');
  next.restore(saved, id => (id === 'a' ? a : b));
  h = drive(next, [a, b], () => (a.x += 8));
  assert.equal(h.length, 0);
  near(a.x, 2);
});
test('fighter flight owns fighter pairs, while large hulls still stop them and old recordings keep their contacts', () => {
  for (const [rule, otherFighter, goal] of [[2, true, 0.4], [3, true, 0.8], [3, false, 0.4]]) {
    const w = {};
    installBattlePhysics(w, R, 'space', rule);
    const a = unit(0, { isFighter: true }), b = unit(2.4, { isFighter: otherFighter });
    assert.deepEqual(drive(w.ramImpacts, [a, b], () => (a.x = 0.8)), []);
    near(a.x, goal);
    assert.equal(w.ramImpacts.motionStops, goal === 0.4 ? 1 : 0);
    w.weaponCasts.dispose();
  }
});

test('hard allied contacts still stop hulls but do not deal damage or latch, for either team', () => {
  const team = [0, 1, 0, 1], players = team.map((n, id) => ({ id, team: n, human: id === 0 }));
  for (const domain of ['land', 'space']) for (const [rule, aSide, bSide, hits] of [
    [5, 0, 0, 0], [5, 0, 2, 0], [5, 1, 3, 0], [5, 1, 2, 1], [4, 0, 2, 1]
  ]) {
    const w = Object.assign(Object.create(LandWorld.prototype), { team, groundZ: () => 0 });
    installBattlePhysics(w, R, domain, rule);
    const hull = (x, side) => unit(x, { kind: 'VEHICLE', foot: false, side, player: players[side] });
    const a = hull(0, aSide), b = hull(4, bSide), m = w.ramImpacts;
    assert.equal(drive(m, [a, b], () => (a.x = 8)).length, hits, `${domain} rule ${rule}: ${aSide} vs ${bSide}`);
    near(a.x, 2);
    near(b.x, 4);
    assert.equal(m.motionStops, 1);
    assert.equal(m.impacts, hits);
    assert.equal(m.held.size, hits);
    w.weaponCasts?.dispose();
  }
});

test('mobile allies no longer stop each other, but hostile hulls and allied fixed obstacles still do', () => {
  const team = [0, 0, 1];
  for (const domain of ['land', 'space']) {
    const w = Object.assign(Object.create(LandWorld.prototype), { team, groundZ: () => 0 });
    installBattlePhysics(w, R, domain, 6);
    const hull = (x, side) => unit(x, { kind: 'VEHICLE', foot: false, side, player: { id: side, team: team[side] } });
    const a = hull(0, 0), ally = hull(4, 1), foe = hull(4, 2), fixed = hull(4, 1);
    Object.assign(fixed, domain === 'land'
      ? { kind: 'STRUCTURE', structure: true, footprint: [0] }
      : { isMobile: false, isStation: true });
    for (const [b, end, count] of [[ally, 8, 0], [foe, 2, 1], [fixed, 2, 0]]) {
      a.x = 0;
      assert.equal(drive(w.ramImpacts, [a, b], () => (a.x = 8)).length, count);
      near(a.x, end);
    }
    w.weaponCasts?.dispose();
  }
});

test('space routes treat allied mobile hulls as passable but do not park on them', () => {
  const p = new PathCore({ battlePhysicsRule: 6, fields: [] }, {}, 50);
  const q = { ax: 10, sd: 10, r: 10 };
  const ship = { layer: 1, isMobile: true, player: { team: { id: 0 } }, heading: 0 };
  // Same data shape carried to the route worker, from a different allied seat.
  const ally = { layer: 1, mobileTeam: 0 };
  const block = { o: ally, x: SCELL / 2, y: SCELL / 2, ext: q, dx: 1, dy: 0 };
  p.cells.set(0, [block]);
  const sweep = park => p.sweep(ship, q, block.x - 60, block.y, block.x, block.y, 0, 1, true, park);
  assert.equal(sweep(false), 0);
  assert.equal(sweep(true), STILL);
  ally.mobileTeam = 1;
  assert.equal(sweep(false), STILL);
  ally.mobileTeam = 0;
  p.world.battlePhysicsRule = 5;
  assert.equal(sweep(false), STILL);
});

test('moving and landing crushers never crush allied infantry, even on another AI seat', () => {
  const w = Object.assign(Object.create(LandWorld.prototype), { team: [0, 1, 0, 1], landingCrushRule: true });
  const hits = [];
  w.hurt = u => hits.push(u);
  for (const side of [0, 1]) {
    const tank = unit(0, { side, kind: 'VEHICLE', foot: false, body: 12, crusher: true, path: [{ x: 10, y: 0 }] });
    const foot = faction => unit(1, { side: faction, body: 4, squashable: true });
    const same = foot(side), ally = foot(side + 2), enemy = foot(1 - side);
    w.units = [tank, same, ally, enemy];
    for (const run of [() => w.crushPass(), () => w.crushLanding(tank)]) {
      hits.length = 0;
      run();
      assert.deepEqual(hits, [enemy]);
    }
  }
});

test('a land or space blast faction filter cannot make a teammate take accidental splash', () => {
  const proj = { str: () => 'EMPIRE', bool: () => false, num: (_, value) => value };
  const unitAt = (side, factionName, team) => ({ side, x: side, y: 0, z: 0, hitRadius: 1, targetableUnit: true,
    player: { id: side, factionName, team }, type: { bool: () => true }, hardpoints: [] });
  const owner = unitAt(0, 'Empire', 0), ally = unitAt(1, 'Pirate', 0), enemy = unitAt(2, 'Rebel', 1), immune = unitAt(3, 'Empire', 1);
  const land = Object.assign(Object.create(LandWorld.prototype), { team: [0, 0, 1, 1], factions: ['Empire', 'Pirate', 'Rebel', 'Empire'] });
  const hits = [];
  const space = { units: [owner, ally, enemy, immune], blastHit: u => hits.push(u) };
  for (const rule of [4, 5]) {
    land.battlePhysicsRule = space.battlePhysicsRule = rule;
    const want = rule === 5 ? [enemy] : [ally, enemy];
    assert.deepEqual(space.units.filter(u => land.blastReaches(u, owner.side, proj)), want);
    hits.length = 0;
    World.prototype.areaDamage.call(space, 0, 0, 20, 100, 'Damage_Normal', owner.player, { proj });
    assert.deepEqual(hits, want);
  }
});

test('a replacement space order does not follow the old route or accept its in-flight result', () => {
  const old = { kind: 'move', x: 100, y: 0 }, next = { kind: 'move', x: 100, y: 50 };
  const u = { id: 1, order: next, radius: 5, x: 0, y: 0, heading: 0 };
  const p = Object.assign(Object.create(Pathfinder.prototype), {
    world: { time: 1, battlePhysicsRule: 2 }, version: 0, asked: new Map(), stepMs: Infinity, statesUsed: 0,
    find: () => null
  });
  u.route = { order: old, gx: old.x, gy: old.y, i: 0, pts: [{ x: 0, y: -120 }, old], wp: {}, ver: 0, check: 2, again: 1.5 };
  assert.equal(p.next(u, next), null, 'do not steer toward the old waypoint after a nearby replacement click');
  const chosen = u.route;
  p.asked.set(u.id, { rid: 1, u, order: old, gx: old.x, gy: old.y, ver: 0 });
  p.answer({ rid: 1, id: u.id, pts: [{ x: 0, y: -120 }, old] });
  assert.equal(u.route, chosen, 'an old worker result must not overwrite the replacement route');
});

test('older solo rulesets retain their motion behavior; multiplayer and the galaxy do not opt in', () => {
  assert.equal(motionRule({ mode: 'space' }), 9);
  assert.equal(motionRule({ mode: 'land' }), 9);
  assert.equal(motionRule({ mode: 'space', ramRule: 1, replay: {}, battlePhysicsRule: 9 }), 9);
  assert.equal(motionRule({ mode: 'land', restore: { battle: { physicsRule: 9 } } }), 9);
  assert.equal(motionRule({ mode: 'land', ramRule: 1, replay: {}, battlePhysicsRule: 8 }), 8);
  assert.equal(motionRule({ mode: 'land', restore: { battle: { physicsRule: 8 } } }), 8);
  assert.equal(motionRule({ ramRule: 1, replay: {}, battlePhysicsRule: 7 }), 7);
  assert.equal(motionRule({ restore: { battle: { physicsRule: 7 } } }), 7);
  assert.equal(motionRule({ ramRule: 1, replay: {}, battlePhysicsRule: 6 }), 6);
  assert.equal(motionRule({ restore: { battle: { physicsRule: 6 } } }), 6);
  assert.equal(motionRule({ ramRule: 1, replay: {}, battlePhysicsRule: 5 }), 5);
  assert.equal(motionRule({ restore: { battle: { physicsRule: 5 } } }), 5);
  assert.equal(motionRule({ ramRule: 1, replay: {}, battlePhysicsRule: 4 }), 4);
  assert.equal(motionRule({ restore: { battle: { physicsRule: 4 } } }), 4);
  assert.equal(motionRule({ ramRule: 1, replay: {}, battlePhysicsRule: 3 }), 3);
  assert.equal(motionRule({ restore: { battle: { physicsRule: 3 } } }), 3);
  assert.equal(motionRule({ ramRule: 1, replay: {}, battlePhysicsRule: 2 }), 2);
  assert.equal(motionRule({ restore: { battle: { physicsRule: 2 } } }), 2);
  assert.equal(motionRule({ ramRule: 1, replay: {}, battlePhysicsRule: 1 }), 1);
  for (const setup of [{ mode: 'galactic' }, { replay: {}, ramRule: 1 }, { restore: { battle: {} } }, { net: {} }, { shooterNet: {} }])
    assert.equal(motionRule(setup), 0);
  assert.equal(motionRule({ restore: { battle: { physicsRule: 1 } } }), 1);
  const w = {};
  installBattlePhysics(w, R, 'space', 0);
  assert(!(w.ramImpacts instanceof TacticalMovement));
});
