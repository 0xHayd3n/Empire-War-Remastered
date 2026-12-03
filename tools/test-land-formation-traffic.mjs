import assert from 'node:assert/strict';
import test from 'node:test';
import { trafficSections, columnTargets, crowdDetour, infantryStride } from '../public/js/game/land-formation-traffic.js';
import { yieldToVehicleLanes } from '../public/js/game/landcollide.js';

const route = (pts, cum, sides = null) => ({ pts, cum, len: cum.at(-1), f: { hw: 20 }, sides });
const p = (x, y) => ({ x, y });

test('infantry shorten only strides that would move deeply into a squadmate', () => {
  const u = { foot:true, hitRadius:3 }, neighbor = { foot:true, hitRadius:3, x:5, y:0 };
  u.squad = { members:[u, neighbor] };
  assert(Math.abs(infantryStride(u, 0, 0, 4, 0) - 0.35) < 1e-9);
  assert.equal(infantryStride(u, 0, 0, -4, 0), 1, 'moving away is never blocked');
  assert.equal(infantryStride(u, 0, 0, 0, 4), 1, 'passing to the side is never blocked');
  neighbor.dead = true;
  assert.equal(infantryStride(u, 0, 0, 4, 0), 1);
});

test('moving foot yields to an allied vehicle on its assigned lane without changing either path', () => {
  const goal = p(100, 0), walker = { ...p(0, 0), side: 0, hitRadius: 9, path: [goal], vehicleLane: { goal } };
  const path = [p(60, 20)], pose = [];
  const soldier = { ...p(0, 11), side: 0, foot: true, hitRadius: 3, need: 1, speed: 30, lift: 0, hoverZ: 0, path,
    holder: { position: { set: (...xyz) => pose.push(xyz) } } };
  const world = { units: [walker, soldier], ally: (a, b) => a === b, clear: () => true, groundZ: () => 2 };
  yieldToVehicleLanes(world, 1 / 30);
  assert(Math.abs(soldier.x) < 1e-9);
  assert.equal(soldier.y, 12);
  assert.deepEqual(pose, [[soldier.x, soldier.y, 2]]);
  assert.equal(soldier.path, path);
  assert.equal(walker.path[0], goal);
  assert.equal(walker.y, 0);

  for (const [label, change] of [
    ['closed terrain', () => { world.clear = () => false; }],
    ['enemy', () => { walker.side = 1; }],
    ['replaced lane', () => { walker.path = [p(100, 0)]; }],
    ['idle soldier', () => { soldier.path = []; }]
  ]) {
    Object.assign(soldier, { ...p(0, 11), path });
    Object.assign(walker, { side: 0, path: [goal] });
    world.clear = () => true;
    change();
    yieldToVehicleLanes(world, 1 / 30);
    assert.equal(soldier.y, 11, label);
  }
});

test('an open route stays in formation; narrow samples combine into one section', () => {
  const straight = [p(0, 0), p(300, 0)];
  assert.deepEqual(trafficSections(route(straight, [0, 300])), []);
  assert.deepEqual(trafficSections(route(straight, [0, 300], { s: [0, 30, 60, 90, 120], free: [Infinity, Infinity, 20, 20, Infinity] })),
    [{ start: 30, end: 125 }]);
});

test('a sharp turn also narrows the formation even when sections on either side are wide', () => {
  assert.deepEqual(trafficSections(route([p(0, 0), p(60, 0), p(12, 64)], [0, 60, 140])), [{ start: 30, end: 90 }]);
});

test('an occupied turn keeps a stable right of way and a leader can clear the end', () => {
  const rank = (id, s, hx = 3) => ({ q: { id }, g: { hx }, s });
  const [lead, neck, tail] = [rank(1, 70), rank(3, 70), rank(2, 57, 6)];
  const section = { start: 40, end: 80 };
  const wait = columnTargets(section, [neck, tail, lead]);
  assert.equal(wait.get(lead), 92);
  assert.equal(wait.get(neck), 70);
  assert.equal(wait.get(tail), 58);
  lead.s = 84;
  assert.equal(columnTargets(section, [lead, tail, neck]).get(neck), 75);
  assert.equal(columnTargets(section, [tail, neck, lead]).get(neck), 75);
});

test('a stalled unit can go around an ally, but never through closed terrain or a filled lane', () => {
  const from = p(0, 0), goal = p(40, 0), bodies = [{ x: 12, y: 0, r: 8 }];
  const clear = (a, b) => a.y >= 0 && b.y >= 0;
  const path = crowdDetour(from, goal, bodies, clear);
  assert(path && path.length > 1 && path.at(-1) === goal);
  assert(path.every(e => e.y >= 0));
  const blocked = (a, b) => Math.abs(a.y) <= 2 && Math.abs(b.y) <= 2;
  assert.equal(crowdDetour(from, goal, bodies, blocked), null);
  assert.equal(crowdDetour(from, goal, [], clear), null);
});
