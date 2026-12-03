import assert from 'node:assert/strict';
import { launchPlan } from './universal-atlas.mjs';
import { snapshotGalaxy, applyGalaxy } from '../public/js/game/galaxy.js';
import { galaxyHash, runCommand } from '../public/js/game/galacticnet.js';
import { restoreCampaignCaps } from '../public/js/game/campaigncaps.js';
import { World } from '../public/js/game/sim.js';
import { LandWorld } from '../public/js/game/land.js';
import { db } from '../public/js/gamedata.js';

const atlas = { profiles: [{ id: 'stock', rows: [{ id: 'map', faction: 'Blue', variants: [{ id: 'target' }] }] }] };
const plan = caps => launchPlan(atlas, { profile: 'stock', row: 'map', target: 'target', difficulty: 'medium', ...caps }).setup;
assert.equal(plan({}).options, undefined);
assert.equal(plan({ landPopCap: 0, spacePopCap: 0 }).options, undefined);
for (const caps of [{ landPopCap: 1 }, { spacePopCap: '250' }, { landPopCap: -5 }, { spacePopCap: 10050 }]) assert.throws(() => plan(caps), /battle limit/);
assert.deepEqual(plan({ landPopCap: 1000, spacePopCap: 10000 }).options, { landPopCap: 1000, spacePopCap: 10000 });
const galaxy = () => ({ campaign: { name: 'test' }, players: [], planets: [], fleets: [] });
const host = { galaxy: galaxy(), net: { lock: { hostPlayer: 4 } }, actingPid: 4 };
const guest = { ...host, galaxy: galaxy() };
for (const peer of [host, guest]) {
  const g = peer.galaxy;
  restoreCampaignCaps(g, plan({ landPopCap: 20, spacePopCap: 250 }).options);
  const order = (pid, change) => { peer.actingPid = pid; return runCommand(peer, 'Blue', { c: 'popcaps', ...change }); };
  assert.deepEqual(order(7, { land: 5, space: 50 }), {});
  assert.deepEqual(order(4, { land: 50, space: -1 }), {});
  assert.deepEqual([g.landPopCap, g.spacePopCap], [20, 250]);
  assert.deepEqual(order(4, { space: 300 }), { ok: true });
  assert.deepEqual([g.landPopCap, g.spacePopCap], [20, 300]);
  const restored = galaxy();
  applyGalaxy(restored, JSON.parse(JSON.stringify(snapshotGalaxy(g))));
  assert.deepEqual([restored.landPopCap, restored.spacePopCap], [20, 300]);
  order(4, { land: 0 });
  assert(!('landPopCap' in snapshotGalaxy(g)));
  assert.equal(g.spacePopCap, 300);
  applyGalaxy(restored, snapshotGalaxy(galaxy()));
  assert.equal(restored.landPopCap, undefined);
  assert.equal(restored.spacePopCap, undefined);
}
assert.equal(galaxyHash(host), galaxyHash(guest));
runCommand(host, 'Blue', { c: 'popcaps', land: 30 });
assert.notEqual(galaxyHash(host), galaxyHash(guest));

// A tactical override applies to both sides; zero preserves each faction's or planet's authored rule.
const world = { campaign: true, players: [45, 55].map(authored => ({ faction: { num: () => authored } })), units: [], squads: [] };
World.prototype.recountPop.call(world);
assert.deepEqual(world.players.map(p => p.popCap), [45, 55]);
world.players.forEach(p => p.popCapFixed = 250);
World.prototype.recountPop.call(world);
assert.deepEqual(world.players.map(p => p.popCap), [250, 250]);
const ground = { campaign: true, campaignAttacker: 0, popOverride: 20 };
assert.deepEqual([0, 1].map(side => LandWorld.prototype.popCap.call(ground, side)), [20, 20]);
const saved = db.constants;
try {
  db.constants = { num: (key, fallback) => key === 'Max_Ground_Forces_On_Planet' ? 17 : fallback };
  ground.popOverride = 0;
  assert.equal(LandWorld.prototype.popCap.call(ground, 1), 17);
} finally { db.constants = saved; }
console.log('PASS: campaign limits — atlas, independent caps, both sides, host orders, saves and authored defaults.');
