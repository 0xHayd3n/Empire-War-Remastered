import assert from 'node:assert/strict';
import { canIssueMove, editQueuedMove, filterRoles, paceFractions } from '../public/js/game/tactical-desk.js';
import { knownObjectives, jumpToObjective } from '../public/js/game/tactical-map-layers.js';
import { canopyWindowShader } from '../public/js/canopy-view.js';
import { movePaceAt, movePaceText, stationaryMove } from '../public/js/game/space-move-pace.js';

const native = [0.9, 0.8];
assert.equal(paceFractions([20, 80], 'default', native), native);
assert.deepEqual(paceFractions([20, 80], 'slowest', native), [1, 0.25]);
assert.deepEqual(paceFractions([20, 80], '50%', native), [0.5, 0.125]);
assert.deepEqual(paceFractions([20, 80], 'free', native), [1, 1]);
assert.deepEqual([0, 999, 1000, 1999, 2000].map(movePaceAt), ['default', 'default', '75%', '75%', '50%']);
assert.equal(movePaceText(movePaceAt(1000)), '75% of slowest ship');
assert.deepEqual(paceFractions([20, 80], movePaceAt(1250), native), [0.75, 0.1875]);
assert.equal(stationaryMove({ x: 10, y: 10 }, 13, 14), true);
assert.equal(stationaryMove({ x: 10, y: 10 }, 14, 14), false);
assert.deepEqual(filterRoles({ isStation: true, sizeClass: 'CAPITAL' }), []);
assert.deepEqual(filterRoles({ isSquad: true, isBomber: true, healthFrac: 0.4 }), ['Bombers', 'Damaged']);
assert.equal(canIssueMove({ isMobile: true, members: [{ inside: true }] }, true), false);
const active = { kind: 'move', x: 5, y: 5 };
const q = {
  isMobile: true,
  order: active,
  queue: [
    { kind: 'move', x: 10, y: 10, pace: 0.5 },
    { kind: 'attackmove', x: 20, y: 25 }
  ]
};
const world = { min: { x: 0, y: 0 }, max: { x: 80, y: 80 } };
assert(!editQueuedMove(q, { index: 0, expect: q.queue[1], remove: true }, world));
assert(editQueuedMove(q, { index: 0, expect: q.queue[0], x: -20, y: 99 }, world));
assert.equal(q.order, active);
assert.deepEqual(q.queue[0], { kind: 'move', x: 0, y: 80, pace: 0.5 });
assert(editQueuedMove(q, { index: 1, expect: q.queue[1], remove: true }, world));
assert.equal(q.queue.length, 1);
const ui = {
  game: { view: {} },
  me: 0,
  world: {
    viewFogged: x => x >= 10,
    points: [
      { reinforce: true, side: 0, x: 3, y: 5 },
      { reinforce: true, side: 1, x: 4, y: 5 }
    ],
    storyBlips: new Map([
      ['open', { x: 4, y: 3 }],
      ['fog', { x: 60, y: 1 }]
    ])
  }
};
const points = knownObjectives(ui, true);
assert.deepEqual(
  points.map(p => [p.id, p.optional]),
  [
    ['landing-0', true],
    ['story:open', false]
  ]
);
ui.game.following = {};
jumpToObjective(ui, points[1], true);
assert.deepEqual(ui.game.view, { x: 4, y: 3 });
assert.equal(ui.game.following, null);
for (const wg of [false, true]) assert.match(canopyWindowShader(wg), wg ? /P\.canopyCenter \* vec2f\(1.0,-1.0\)/ : /\+ canopyCenter/);
console.log(
  'PASS tactical desk: stale waypoint rejection, active order retention, pace ratios, visibility and selected canopy shader offsets'
);
