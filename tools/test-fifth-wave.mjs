import assert from 'node:assert/strict';
import { extractState, stepExtract } from '../public/js/game/capture-extract.js';
import { priorityHardpoint } from '../public/js/game/hardpoint-priority.js';
import { lossRecorder } from '../public/js/game/loss-breakdown.js';
import { replayMoment } from '../public/js/game/battle-timeline.js';

const fighter = (side, x) => ({ side, x, y: 0, captures: true, kind: 'INFANTRY' });
const a = fighter(0, 0),
  b = fighter(1, 1);
const state = extractState(
  [
    { x: -200, y: 0 },
    { x: 200, y: 0 }
  ],
  { x: 0, y: 0 }
);
assert.equal(stepExtract(state, [a, b]), null);
assert.equal(state.carrier, null, 'contested core cannot be picked up');
b.x = 150;
stepExtract(state, [a, b]);
assert.equal(state.carrier, a);
a.dead = true;
stepExtract(state, [a, b]);
assert.equal(state.carrier, null);
b.x = 0;
stepExtract(state, [a, b]);
assert.equal(state.carrier, b);
b.x = 200;
assert.equal(stepExtract(state, [a, b]), 1);
const part = (x, kind, alive = true) => ({ kind, alive, targetable: true, destroyable: true, worldPos: () => ({ x, y: 0 }) });
const left = part(0, 'HARD_POINT_ENGINE'),
  right = part(80, 'HARD_POINT_ENGINE');
const ship = { hardpoints: [left, right, part(99, 'HARD_POINT_ENGINE', false)] };
assert.equal(priorityHardpoint({ x: 98, y: 0 }, ship, 'engines'), right);
assert.equal(priorityHardpoint({ x: 0, y: 0 }, ship, 'engines'), left);
assert.equal(priorityHardpoint({ x: 0, y: 0 }, ship, 'hangars'), null);
const player = { team: 0 },
  viewer = { team: 0 },
  events = [],
  enemy = { type: {}, name: 'Frigate' };
const own = { player, x: 50, y: 30, name: 'Escort' };
let found = false,
  tick = 10;
const record = lossRecorder(
  events,
  viewer,
  () => found,
  () => tick
);
record(own, enemy, 0, 40, true);
found = true;
tick = 20;
record({ ...own, player: { team: 1 }, dead: true }, enemy, 50, 0, false);
assert.equal(events.length, 0);
own.dead = true;
record(own, enemy, 200, 0, false);
assert.equal(events[0].shieldsAt, 10);
assert.deepEqual(
  events[0].hits.map(h => h.source),
  ['', 'Frigate']
);
assert.deepEqual(replayMoment({ until: 50 }, events[0]), { until: 20, x: 50, y: 30 });
console.log('PASS fifth wave: core contest/death/opposing extraction, varied hardpoint choice, fog-safe replay loss detail');
