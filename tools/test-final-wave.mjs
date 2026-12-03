import assert from 'node:assert/strict';
import { DelayedFrames, watchFrame, watcherSocketURL } from '../public/js/game/delayed-watch.js';
import { roleOrder } from '../public/js/game/coop-units.js';
import { validBookmarks } from '../public/js/game/replay-desk.js';
import { readReclaim } from '../public/js/game/support-reclaim.js';
import { readSettingsProfile } from '../public/js/game/settings-profile.js';
import { playsetLock, readPlaysetLock } from '../public/js/game/playset-lockfile.js';
import { dependencyIssues } from './workshop-dependencies.mjs';
const delay = new DelayedFrames();
delay.sample({ time: 30 }, 0);
delay.sample({ time: 31 }, 1000);
assert.equal(delay.take(59999), null);
assert.equal(delay.take(60000).time, 30);
assert.equal(delay.take(60999), null);
assert.equal(delay.take(61000).time, 31);
assert.equal(delay.take(61001), null);
const p = { team: 0, id: 0 },
  f = { team: 1, id: 1 };
const a = { x: 1, y: 2, player: p },
  b = { x: 3, y: 4, player: f },
  c = { x: 5, y: 6, player: f };
const w = {
  viewer: p,
  fog: true,
  min: { x: 0, y: 0 },
  max: { x: 20, y: 20 },
  time: 10,
  canSee: (_, u) => u === b,
  selectables: () => [a, b, c]
};
assert.deepEqual(watchFrame(w).marks, [
  [1, 2, 0, 1],
  [3, 4, 1, 1]
]);
assert.throws(() => watcherSocketURL({ relay: 'http://remote.invalid', game: 'fixture01', token: 'f'.repeat(32) }));
assert.match(watcherSocketURL({ relay: 'http://127.0.0.1:9026', game: 'fixture01', token: 'f'.repeat(32) }), /^ws:\/\/127\.0\.0\.1/);
assert(roleOrder(2, 2, { c: 'move', u: [7] }, new Set(), new Set([7])));
assert(!roleOrder(2, 0, { c: 'move', u: [7] }, new Set(), new Set([7])));
assert(!roleOrder(2, 2, { c: 'move', u: [7, 8] }, new Set(), new Set([7])));
assert(!roleOrder(2, 2, { c: 'purchase', u: [7] }, new Set(), new Set([7])));
assert(!roleOrder(2, 2, { c: 'formmove', p: '7' }, new Set(), new Set([7])));
assert(roleOrder(2, 0, { c: 'move', u: [7] }, new Set([2]), new Set([7])));
assert.deepEqual(
  validBookmarks(
    [
      { tick: 20, label: '  A\n  ' },
      { tick: 0, label: 'b' },
      { tick: 40, label: 'c' }
    ],
    35
  ),
  [{ tick: 20, label: 'A' }]
);
const credential = { room: 'fixture01', peer: 2, relay: 'http://127.0.0.1:9026', token: '0'.repeat(36), until: 102 };
assert.deepEqual(readReclaim(JSON.stringify(credential), 100), credential);
assert.equal(readReclaim(JSON.stringify(credential), 103), null);
assert.equal(readReclaim(JSON.stringify({ ...credential, peer: 0 }), 100), null);
const mod = { source: 'mounted', workshop: '1125571106', files: 'inv1:' + 'a'.repeat(64) };
const lock = playsetLock({ edition: 'foc', mods: [mod] });
assert.deepEqual(readPlaysetLock(lock), lock);
assert.throws(() => readPlaysetLock({ ...lock, mods: [mod, mod] }));
const stock = { format: 'swr-controls-access', version: 1, bindings: {}, access: { radarShapes: true, captionScale: 1.5 } };
assert.equal(readSettingsProfile(stock).access.radarShapes, true);
assert.throws(() => readSettingsProfile({ ...stock, access: { radarShapes: 'true' } }));
assert.throws(() => readSettingsProfile({ ...stock, bindings: { constructor: ['KeyA'] } }));
const declared = new Map([
  ['1', { installed: true, requirements: ['2'] }],
  ['2', { installed: false, requirements: ['1'] }]
]);
assert.deepEqual(
  dependencyIssues(['1'], id => declared.get(id)),
  [
    'Workshop 1 requires 2, which is not in the working order.',
    'Workshop 2 is missing, ambiguous, or not ready.',
    'Cycle involving Workshop 1.'
  ]
);
console.log('PASS Wave 5: strict 60-second queue, visible contact filter, authenticated roles, portable file validation');
