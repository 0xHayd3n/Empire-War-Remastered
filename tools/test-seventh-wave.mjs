import assert from 'node:assert/strict';
import { matchStartCard, readStartCard, startCard } from '../public/js/game/campaign-start-card.js';
import { statRecord, compareStatRecord } from '../public/js/game/unit-stat-diff.js';
import { orbitalWindow } from '../public/js/game/shieldbreaker.js';
import { activeCeasefire } from '../public/js/game/galaxy-desk.js';
import { screenProjectile } from '../public/js/game/point-defense.js';

const p = { id: 'stock', revision: 'stock' };
const card = startCard(p, {
  row: 'campaign',
  target: 'campaign',
  difficulty: 'hard',
  settings: { credits: 8000 },
  politics: 25,
  frontTruce: true,
  fleetMark: 1,
  landPopCap: 50,
  restore: { rejected: true },
  net: true
});
assert.deepEqual(readStartCard(JSON.stringify(card)), card);
assert.deepEqual(card.variant, {
  row: 'campaign',
  target: 'campaign',
  difficulty: 'hard',
  settings: { credits: 8000 },
  politics: 25,
  frontTruce: true,
  fleetMark: 1,
  landPopCap: 50
});
assert.equal(matchStartCard(card, [{ ...p, revision: 'wrong' }]), null);
assert.equal(matchStartCard(card, [p]), p);
assert.throws(() => readStartCard('{"version":900}'), /Not a supported/);
const unit = { name: 'UNIT', has: () => false, num: (k, v) => (k === 'Population_Value' ? 8 : v), sub: () => [] };
const stats = statRecord(unit, 'space');
assert.equal(stats.credits, null);
assert.equal(stats.population, 8);
const comparison = compareStatRecord(
  { format: 'swr-unit-stats', version: 1, unit: 'UNIT', mode: 'space', stats: { ...stats, population: 5 } },
  unit,
  'space'
);
assert.deepEqual(
  comparison.filter(v => v.changed),
  [{ field: 'population', before: 5, value: 8, changed: true }]
);
assert.deepEqual([0, 80, 210].map(orbitalWindow), [100, 80, 50]);
const g = {
  universalRules: { frontTruce: true },
  active: 'Rebel',
  planets: [{ owner: 'Rebel' }, { owner: 'Rebel' }],
  time: 10,
  frontTruce: { p: 0, enemy: 'Empire', until: 11 }
};
assert(activeCeasefire(g, 0, 'Empire', 'Rebel'));
assert(!activeCeasefire(g, 1, 'Empire', 'Rebel'));
assert(!activeCeasefire(g, 0, 'Underworld', 'Rebel'));
g.planets[0].owner = 'Empire';
assert(!activeCeasefire(g, 0, 'Empire', 'Rebel'));
g.planets[0].owner = 'Rebel';
g.time = 11;
assert(!activeCeasefire(g, 0, 'Empire', 'Rebel'));
const target = { player: { team: 1 }, x: 0, y: 0 };
const escort = { type: { name: 'Tartan_Patrol_Cruiser' }, screenTarget: target, order: { kind: 'guard', target }, x: 20, y: 0 };
const missile = { homing: true, target, owner: { team: 2 }, x: 60, y: 0, def: { name: 'missile' } };
const world = { screenEscorts: [escort], time: 1 };
assert(screenProjectile(world, missile));
assert(!screenProjectile(world, missile));
world.time = 4;
assert(!screenProjectile(world, { ...missile, x: 800 }));
assert(!screenProjectile(world, { ...missile, owner: target.player }));
escort.order = { kind: 'move' };
assert(!screenProjectile(world, missile));
console.log(
  'PASS seventh wave: card validation, stat baseline, orbital window limits, scoped ceasefire, and escort cooldown/friendly exclusions'
);
