import assert from 'node:assert/strict';
import {
  warCards,
  warGameSetup,
  readWarGame,
  scenarioFleets,
  validDraft,
  draftCost,
  bankSalvage,
  seriesText,
  weekAt,
  weekLabel
} from '../public/js/game/war-game-rules.js';

const stock = { stock: true, foc: true };
assert.equal(new Set(warCards.map(c => c.id)).size, 10);
for (const card of warCards) {
  const setup = warGameSetup(card.id);
  assert.equal(setup.mode, card.mode);
  assert.equal(readWarGame(setup, stock).card, card);
  assert.equal(readWarGame(setup, { ...stock, stock: false }), null);
  assert.equal(readWarGame({ ...setup, net: {} }, stock), null);
  assert.equal(readWarGame({ ...setup, replay: {} }, stock), null);
  assert.equal(readWarGame({ ...setup, mapFile: '_Space_Other.ted' }, stock), null);
}
assert.equal(readWarGame({ ...warGameSetup('duel'), warGame: undefined }, stock), null);
assert.equal(draftCost([1, 0, 1, 1]), 12);
assert(validDraft([1, 0, 1, 1]));
for (const n of [
  [2, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 1.5, 0, 0],
  [1, -1, 0, 0],
  [1, 0, 0]
])
  assert.equal(warGameSetup('draft', { counts: n }), null);
const draft = readWarGame(warGameSetup('draft', { counts: [0, 3, 1, 0] }), stock);
assert.deepEqual(scenarioFleets(draft)[0], [
  'Tartan_Patrol_Cruiser',
  'Tartan_Patrol_Cruiser',
  'Tartan_Patrol_Cruiser',
  'TIE_Fighter_Squadron'
]);

const monday = Date.UTC(2026, 3, 20);
const week = weekAt(monday);
assert.equal(weekAt(monday - 1), week - 1);
assert.equal(weekAt(monday + 6 * 86400000), week);
assert.equal(weekLabel(week), '2026-04-20');
const weekly = warGameSetup('weekly', { week });
assert.deepEqual(weekly, warGameSetup('weekly', { week }));
assert.notEqual(weekly.seed, warGameSetup('weekly', { week: week + 1 }).seed);
assert.equal(warGameSetup('weekly', { week: 1.2 }), null);

const scored = [0, 0];
assert.equal(bankSalvage(scored, [new Set([0, 1]), new Set()], 1), null);
assert.deepEqual(scored, [0, 0]);
assert.equal(bankSalvage(scored, [new Set([0]), new Set([0])], 11), null);
assert.equal(bankSalvage(scored, [new Set([0])], 2), 0);
assert.deepEqual(scored, [24, 0]);

const open = warGameSetup('swap'),
  other = warGameSetup('swap', { leg: 1, first: 'won' });
assert.equal(open.seed, other.seed);
assert.equal(other.players[1].human, true);
assert.deepEqual(scenarioFleets(readWarGame(open, stock)), scenarioFleets(readWarGame(other, stock)));
assert.equal(warGameSetup('swap', { leg: 1 }), null);
assert.equal(seriesText('won', false), 'Series drawn · 1–1');
assert.equal(seriesText('won', true), 'Series won · 2–0');
assert.equal(seriesText('lost', false), 'Series lost · 0–2');
console.log('PASS War Games: fixed stock roster gates, fleet budget, contested salvage, opposite leg and UTC rollover');
