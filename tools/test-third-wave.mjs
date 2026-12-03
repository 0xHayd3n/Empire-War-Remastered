import assert from 'node:assert/strict';
import { groupedAbilities } from '../public/js/game/group-abilities.js';
import { execute } from '../public/js/game/commands.js';
import { occupiedRelays } from '../public/js/game/space-relays.js';
import { BattleRenderBudget } from '../public/js/game/battle-render-budget.js';
import { validatePlan } from '../public/js/game/coop-battle-plan.js';
import { readPatrol } from '../public/js/game/fleet-patrol.js';
import { archiveCycle, forkCheckpoint, newCheckpointBranch } from '../public/js/game/checkpoint-history.js';
import { getSave, listSaves } from '../public/js/game/savegame.js';

const p = { team: {} },
  foe = { team: {} },
  def = { kind: 'DEFEND', target: 'none' };
const unit = (id, player, cooldown) => {
  const state = { def, cooldown, active: false };
  return { id, player, x: 10, y: 10, abilities: [state], abilityState: k => (k === def.kind ? state : null) };
};
const owners = [unit(1, p, 10), unit(2, p, 0), unit(3, p, 0)];
const enemy = unit(4, foe, 0),
  calls = [];
const world = {
  time: 5,
  units: [...owners, enemy],
  squads: [],
  min: { x: 0, y: 0 },
  max: { x: 100, y: 100 },
  useAbility: u => {
    calls.push(u.id);
    u.abilityState(def.kind).active = true;
    return null;
  }
};
const [button] = groupedAbilities(owners, world.time);
assert.deepEqual([button.ready, button.cooling], [2, 1]);
assert.deepEqual(execute(world, p, { c: 'ability', kind: def.kind, on: true, one: true, u: [4, 3, 2, 1, 2] }), { ok: true });
assert.deepEqual(calls, [2]);
assert.deepEqual(execute(world, p, { c: 'ability', kind: def.kind, on: true, one: true, u: [1, 2, 3] }), { ok: true });
assert.deepEqual(calls, [2, 3]);
assert.deepEqual(
  occupiedRelays(
    [
      { x: 0, y: 0 },
      { x: 3000, y: 0 }
    ],
    [enemy, owners[0]],
    [p.team, foe.team]
  ),
  ['contested', null]
);
assert.deepEqual(occupiedRelays([{ x: 0, y: 0 }], [{ ...enemy, hyper: true }, owners[0]], [p.team, foe.team]), [p.team]);
assert.deepEqual(readPatrol([0, 1], 2), [0, 1]);
assert.equal(readPatrol([0, 2], 2), null);
assert.equal(readPatrol([1, 1], 2), null);
assert.equal(validatePlan({ kind: 'Enemy unit', x: 10, y: 10 }, world), null);
assert.deepEqual(validatePlan({ kind: 'Drop lane', x: 155, y: -12 }, world), { kind: 'Drop lane', x: 100, y: 0 });
const budget = new BattleRenderBudget();
for (let i = 0; i < 145; i++) budget.sample(1 / 30, 60, 50);
assert.equal(budget.shadowScale(), 0.45);
for (let i = 0; i < 900; i++) budget.sample(1 / 60, 60, 50);
assert.equal(budget.shadowScale(), 1);

const store = new Map();
globalThis.localStorage = {
  get length() {
    return store.size;
  },
  key: i => [...store.keys()][i],
  setItem: (k, v) => store.set(k, v),
  getItem: k => store.get(k),
  removeItem: k => store.delete(k)
};
const branch = newCheckpointBranch();
const original = n => ({
  format: 'sw-revival-save',
  version: 2,
  name: `Checkpoint ${n}`,
  mode: 'galactic',
  saved: new Date(Date.UTC(2026, 0, n)).toISOString(),
  summary: { factions: ['Rebel'], family: 'conquest' },
  setup: { checkpointBranch: branch },
  galaxy: {
    campaign: 'test',
    planets: [{ owner: 'Rebel' }, { owner: n > 1 ? 'Rebel' : 'Empire' }],
    fleets: [{ owner: 'Rebel', nid: 1, planet: n }]
  }
});
const a = await archiveCycle(original(1), branch),
  b = await archiveCycle(original(2), branch);
assert.match((await getSave(b)).summary.checkpointDiff, /Worlds \+1 .*1 fleet relocated/);
const fork = forkCheckpoint(await getSave(b));
assert.notEqual(fork.setup.checkpointBranch, branch);
assert.equal((await getSave(b)).name, 'Checkpoint 2');
await archiveCycle({ ...original(3), setup: fork.setup }, fork.setup.checkpointBranch);
await archiveCycle(original(3), branch);
await archiveCycle(original(4), branch);
assert.equal(await getSave(a), null);
assert.equal((await listSaves()).filter(r => r.id.includes(branch)).length, 3);
assert.equal((await listSaves()).filter(r => r.id.includes(fork.setup.checkpointBranch)).length, 1);
console.log(
  'PASS group ability ownership and ordering, relay contest, patrol route bounds, co-op marker bounds, shadow scale recovery and checkpoint branch retention'
);
