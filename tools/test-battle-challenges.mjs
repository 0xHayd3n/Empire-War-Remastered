import assert from 'node:assert/strict';
import { challengeCompatibility, challengeIssue, makeChallenge, readChallenge } from '../public/js/game/battle-challenges.js';

const map = '_MP_SPACE_KUAT.TED';
const content = { edition: 'foc', mods: [{ name: 'Fixture', source: 'mounted', workshop: '123', packRevision: 'v1' }] };
const factions = ['Rebel', 'Empire'];
const native = {
  mode: 'space',
  mapFile: map,
  credits: 3500,
  popCap: 18,
  fog: true,
  preBuilt: true,
  teamFactions: factions,
  players: [
    { human: true, team: 0 },
    { human: false, team: 1, difficulty: 'medium' }
  ]
};
const card = makeChallenge(native, content);
assert.deepEqual(card.setup, native);
assert.deepEqual(await readChallenge(new File([JSON.stringify(card)], 'battle.swrchallenge')), card);
assert.equal(challengeCompatibility(card, content, [map], factions), '');
assert.match(challengeCompatibility(card, { ...content, edition: 'eaw' }, [map], factions), /running/);
assert.match(challengeCompatibility(card, { ...content, mods: [] }, [map], factions), /missing Fixture/);
assert.match(challengeCompatibility(card, { ...content, mods: [{ ...content.mods[0], packRevision: 'v2' }] }, [map], factions), /changed/);
assert.match(challengeCompatibility(card, content, [], factions), /Battlefield unavailable/);
assert.match(challengeCompatibility(card, content, [map], ['Rebel']), /faction is unavailable/);
const authored = makeChallenge({ ...native, planetBattle: { id: 'Kuat', authored: true } }, content);
assert.match(challengeCompatibility(authored, content, [map], factions), /Select the authored battlefield/);
assert.equal(challengeCompatibility(authored, content, [map], factions, { file: map, world: { id: 'Kuat' }, authored: true }), '');
for (const patch of [
  { mode: 'land' },
  { mapFile: '../unsafe.ted' },
  { net: {} },
  { convoyRun: true },
  { fighterDrill: true },
  { scoutCounters: true }
])
  assert.equal(makeChallenge({ ...native, ...patch }, content), null);
assert.notEqual(challengeIssue({ ...card, version: 2 }), '');
assert.notEqual(challengeIssue({ ...card, setup: { ...card.setup, restore: {} } }), '');
await assert.rejects(readChallenge(new File(['X'.repeat(65 * 1024)], 'oversize.swrchallenge')), /too large/);
console.log('PASS battle challenge schema, authored map identity, and content checks');
