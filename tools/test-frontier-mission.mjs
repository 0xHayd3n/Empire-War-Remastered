import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchPlan } from './universal-atlas.mjs';
import { frontier, frontierProblems, beginFrontier, stepFrontier } from '../public/js/game/frontiermission.js';
import { restoreUniversalRules } from '../public/js/game/universalrules.js';

const fixture = () => ({
  active: frontier.player,
  campaign: { name: frontier.campaign },
  players: [frontier.player, frontier.opponent].map(faction => ({ faction })),
  planets: [
    { index: 0, name: frontier.planet, owner: frontier.player, selectable: true, type: { str: () => frontier.landMap } },
    { index: 1, name: frontier.pressureFrom, owner: frontier.opponent, selectable: true }
  ],
  links: [[{ to: 1 }], [{ to: 0 }]],
  fleets: [
    {
      owner: frontier.player,
      planet: 0,
      units: Object.entries(frontier.defense).flatMap(([name, n]) => Array.from({ length: n }, () => ({ type: { name } })))
    }
  ],
  fiscal: { cycle: 0 }
});

test('launchPlan accepts only the exact stock Rebel opening and excludes other objective paths', () => {
  const row = { id: frontier.campaign, faction: frontier.player, variants: [{ id: frontier.campaign, sites: [] }] };
  const atlas = {
    profiles: [
      { id: 'stock', rows: [row] },
      { id: 'workshop', rows: [row] }
    ]
  };
  const q = { profile: 'stock', row: row.id, target: row.id, difficulty: 'medium', frontier: true };
  assert.deepEqual(launchPlan(atlas, q).setup.universalOptions, { frontier: true });
  for (const extra of [{ profile: 'workshop' }, { frontier: 'true' }, { envoy: true }, { expedition: true }, { convoy: true }])
    assert.throws(() => launchPlan(atlas, { ...q, ...extra }), /Frontier/);
  delete q.frontier;
  assert.deepEqual(launchPlan(atlas, q).setup.universalOptions, {});
});

test('preflight names changed maps, factions, disconnected worlds, and absent units', () => {
  assert.deepEqual(frontierProblems(fixture()), []);
  const g = fixture();
  g.planets[0].type.str = () => 'NOT_THE_MAP.TED';
  g.players.pop();
  g.links[0] = [];
  g.fleets[0].units = [];
  const issues = frontierProblems(g).join('; ');
  for (const reason of [frontier.landMap, frontier.opponent, frontier.pressureFrom, Object.keys(frontier.defense)[0]])
    assert(issues.includes(reason), issues);
  assert.throws(() => beginFrontier(g), /Hold the Frontier/);
});

test('holding three completed fiscal cycles wins exactly once after the original start cycle, including after restore', () => {
  const g = fixture();
  g.fiscal.cycle = 7;
  g.universalRules = { frontier: beginFrontier(g) };
  g.fiscal.cycle = 9;
  assert.equal(stepFrontier(g), null);
  g.universalRules = restoreUniversalRules(JSON.parse(JSON.stringify(g.universalRules)));
  assert.equal(g.universalRules.frontier.startCycle, 7);
  g.fiscal.cycle = 10;
  assert.equal(stepFrontier(g), frontier.player);
  assert.equal(stepFrontier(g), null);
  assert.equal(g.universalRules.frontier.status, 'won');
  assert.equal(restoreUniversalRules({ frontier: { startCycle: -1, status: 'active' } }), null);
});

test('loss of Bespin takes precedence even at the completion boundary and recapture cannot undo defeat', () => {
  const g = fixture();
  g.universalRules = { frontier: beginFrontier(g) };
  g.fiscal.cycle = 3;
  g.planets[0].owner = 'Underworld';
  assert.equal(stepFrontier(g), frontier.opponent);
  g.planets[0].owner = frontier.player;
  assert.equal(stepFrontier(g), null);
  assert.equal(g.universalRules.frontier.status, 'lost');
});
