import assert from 'node:assert/strict';
import { repairInstallment } from '../public/js/game/campaign-operations.js';
import { terrainOcclusion } from '../public/js/game/ground-fire-preview.js';
import { combatCaption } from '../public/js/game/combat-captions.js';
import { compareBranches } from '../public/js/game/replay-compare.js';
import { raceWinner } from '../public/js/game/shipyard-race.js';

assert.equal(repairInstallment(0.5), 50);
assert.equal(repairInstallment(0.993), 7);
assert.equal(repairInstallment(1), 0);
const a = { x: 0, y: 0, z: 5 },
  b = { x: 80, y: 0, z: 5 };
assert.equal(
  terrainOcclusion(() => 0, a, b, 20),
  null
);
assert.deepEqual(
  terrainOcclusion(x => (x === 40 ? 9 : 0), a, b, 20),
  { x: 40, y: 0 }
);
assert.equal(combatCaption('UNIT_CRUISER_DEATH_SFX', 0.7), 'Explosion · right');
assert.equal(combatCaption('orbital_bombard', -0.7), 'Orbital bombardment · left');
assert.equal(combatCaption('unrelated_line', 0), '');
const r = {
  forkStep: 50,
  until: 100,
  build: 'test',
  content: { edition: 'foc' },
  setup: { seed: 7 },
  inputs: [
    [20, 0, { c: 'move' }],
    [51, 0, { c: 'guard' }],
    [90, 0, { c: 'move' }]
  ]
};
const alt = { ...r, until: 80, inputs: [r.inputs[0], [52, 0, { c: 'reinforce' }]], timeline: [{ kind: 'loss-detail', step: 65 }] };
assert.deepEqual(compareBranches(r, alt), {
  fork: 50,
  until: 80,
  left: { orders: 1, losses: 0, firstReserve: null, actions: [{ step: 51, label: 'guard' }] },
  right: { orders: 1, losses: 1, firstReserve: 52, actions: [{ step: 52, label: 'reinforce' }] }
});
assert.throws(() => compareBranches(r, { ...alt, forkStep: 51 }), /same fork point/);
assert.throws(() => compareBranches(r, { ...alt, inputs: alt.inputs.slice(1) }), /before takeover differ/);
const ship = { player: { team: 1 }, x: 0, y: 0 },
  foe = { player: { team: 2 }, x: 0, y: 0 };
const race = { built: new Set([ship]) };
assert.equal(raceWinner(race, [ship], 0, a), null);
assert.equal(raceWinner(race, [ship, foe], 7, a), null);
assert.equal(raceWinner(race, [ship], 8, a), null);
assert.equal(raceWinner(race, [ship], 16, a), 1);
console.log('PASS sixth wave: repair bounds, static sight lines, captions, branch compatibility and contested beacon reset');
