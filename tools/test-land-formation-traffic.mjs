import assert from 'node:assert/strict';
import test from 'node:test';
import { trafficSections, columnTargets, crowdDetour } from '../public/js/game/land-formation-traffic.js';

const route = (pts, cum, sides = null) => ({ pts, cum, len: cum.at(-1), f: { hw: 20 }, sides });
const p = (x, y) => ({ x, y });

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
