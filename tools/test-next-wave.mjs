import assert from 'node:assert/strict';
import { setRelation } from '../public/js/game/galacticrelation.js';
import { missingShips, readBlueprint, saveBlueprint } from '../public/js/game/fleetblueprints.js';
import { equalFooting } from '../public/js/game/universaleligibility.js';
import { beginUniversalRules, restoreUniversalRules } from '../public/js/game/universalrules.js';
import { chooseRecon, consumeOrbit, offerOrbit, pruneOrbit, suppliedWorlds, supplyRate } from '../public/js/game/conquest-logistics.js';
import { holdoutResult, missionIssue, readHoldoutRules } from '../public/js/game/holdout-mission.js';
import { defaultViewOption, useContactShapes, viewOptions } from '../public/js/game/viewpreferences.js';

const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k), setItem: (k, v) => store.set(k, v) };
assert(saveBlueprint('stock', ['A', 'A', 'B']));
assert(saveBlueprint('mod', ['C']));
assert.deepEqual(readBlueprint('stock'), ['A', 'A', 'B']);
assert.deepEqual(readBlueprint('mod'), ['C']);
assert.deepEqual(missingShips(readBlueprint('stock'), { units: [{ type: { name: 'A' } }, { dead: true, type: { name: 'B' } }] }), [
  ['A', 1],
  ['B', 1]
]);
const g = {
  active: 'Rebel',
  universalPath: 1,
  campaign: { name: equalFooting },
  players: [{ faction: 'Rebel', home: 0 }],
  links: [[{ to: 1 }], [{ to: 0 }, { to: 2 }], [{ to: 1 }], []],
  planets: ['Rebel', 'Rebel', 'Rebel', 'Empire'].map((owner, index) => ({ owner, index, selectable: true })),
  fleets: [{ owner: 'Rebel', planet: 3, units: [{ stealth: false }] }]
};
assert.equal(suppliedWorlds(g), null);
beginUniversalRules(g, { supplyLanes: true, orbitalRecon: true }, []);
assert.deepEqual([...suppliedWorlds(g)], [0, 1, 2]);
g.planets[1].owner = 'Empire';
assert.deepEqual([...suppliedWorlds(g)], [0]);
assert.equal(supplyRate(g, suppliedWorlds(g), 'Rebel', 2), 0.5);
assert.equal(supplyRate(g, suppliedWorlds(g), 'Empire', 2), 1);
g.planets[1].owner = 'Rebel';
assert.equal(supplyRate(g, suppliedWorlds(g), 'Rebel', 2), 1);
setRelation(g, 'Empire', 'Rebel', 1);
const result = { mode: 'space', planet: 3, sides: ['Rebel', 'Empire'], winner: 'attacker' };
const landing = { mode: 'land', p: 3, attacker: 'Rebel' };
assert(!offerOrbit(g, { ...result, winner: 'defender' }));
assert(offerOrbit(g, result));
assert(chooseRecon(g, 3));
assert(!chooseRecon(g, 3));
g.universalRules = restoreUniversalRules(structuredClone(g.universalRules));
assert(!consumeOrbit(g, { ...landing, p: 1 }));
assert(consumeOrbit(g, landing));
assert(!consumeOrbit(g, landing));
assert(offerOrbit(g, result));
g.fleets = [];
pruneOrbit(g);
assert.equal(g.universalRules.orbit.planet, null);
assert.equal(suppliedWorlds({ ...g, humans: ['Rebel'] }), null);
assert(!restoreUniversalRules({ supply: { home: '0' }, orbit: { planet: -1, recon: true } }));
assert.deepEqual(readHoldoutRules({ duration: 45, waves: 2 }), { duration: 45, waves: 2 });
for (const rules of [
  { duration: 0, waves: 2 },
  { duration: 45, waves: 9000 },
  { duration: 45, waves: 2, script: '' }
]) {
  assert(!readHoldoutRules(rules));
  assert.match(missionIssue({ format: 'swr-holdout-1', rules, battle: {} }), /not a supported/i);
}
assert.equal(holdoutResult(false, 44, 45), null);
assert.equal(holdoutResult(false, 45, 45), 'won');
assert.equal(holdoutResult(true, 45, 45), 'lost');
assert.equal(defaultViewOption('combatReadability'), false);
assert(!useContactShapes());
viewOptions.combatReadability = true;
assert(useContactShapes());
assert(!viewOptions.radarShapes);
console.log('PASS blueprint isolation, supply cut and restoration, one-use orbital support, bounded Holdout rules and readability opt-in');
