import { applyTransportLosses, resolveAutoBattle } from './galacticautoresolve.js';
import { intelligence } from './galacticfog.js';
import { fleetStealthed } from './orbitpanes.js';

function sampleRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
// Forecasts must not use the live RNG, write outcomes, or inspect unknown enemy rosters.
export function battleRisk(game, r) {
  const g = game.galaxy,
    mine = [r.attacker, r.defender].indexOf(game.me);
  if (r.mode !== 'space') return null;
  const contrast = game.ai?.plans?.autoContrast;
  if (mine < 0 || !contrast || !game.battles?.roster) return null;
  const planet = g.planets[r.p];
  if (!planet || g.visibility?.viewer !== game.me) return null;
  const intel = intelligence(g, planet);
  if (!intel?.fleetContents || !intel.spaceLevel) return null;
  const sides = [game.battles.roster(r.p, r.attacker, true), game.battles.roster(r.p, r.defender, true)];
  const shown = new Set(g.fleets.filter(f => f.planet === r.p && !f.leg && !fleetStealthed(f)).flatMap(f => f.units));
  sides[1 - mine] = sides[1 - mine].filter(u => u.station || shown.has(u.record));
  if (!sides[1 - mine].length) return null;
  if (sides.some(rows => rows.length > 120)) return null;
  const losses = [],
    winners = new Set(),
    leaders = new Set();
  let power;
  for (let i = 0; i < 16; i++) {
    const result = resolveAutoBattle(...sides, contrast, { space: true, random: sampleRandom(73 + i * 99991) });
    if (g.universalRules?.transportLosses !== undefined) applyTransportLosses(result, sides, g.active, g.universalRules.transportLosses);
    winners.add(result.winner);
    power = result.initial.map(a => Math.round(a[0].power));
    const live = result.sides[mine].alive;
    const lost = sides[mine].filter(u => !u.groundBase && !live.has(u));
    losses.push(lost.length);
    for (const u of lost) if (u.hero || u.record?.vessel) leaders.add(u.original);
  }
  return {
    min: Math.min(...losses),
    max: Math.max(...losses),
    power: power[mine],
    opposing: power[1 - mine],
    leaders: [...leaders],
    favored: winners.size === 1 ? (winners.has(mine) ? 'yours' : 'opponent') : null
  };
}

export function paintBattleRisk(parent, result, name) {
  const node = document.createElement('aside');
  node.className = 'fleet-readiness battle-risk';
  node.setAttribute('aria-label', 'Auto-resolve risk');
  const line = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    node.append(el);
  };
  line('strong', 'Auto-resolve risk');
  if (!result) line('span', 'No reliable estimate: reconnaissance or battle data is incomplete.');
  else {
    line(
      'span',
      `Sampled losses: ${result.min}–${result.max} friendly units. ${result.favored === 'yours' ? 'Your side favored.' : result.favored === 'opponent' ? 'Opponent favored.' : ''}`
    );
    line(
      'span',
      `Starting strength: ${result.power.toLocaleString()} vs ${result.opposing.toLocaleString()} (before matchups and attrition).`
    );
    if (result.leaders.length) line('span', `Heroes or tracked vessels at risk: ${result.leaders.slice(0, 4).map(name).join(', ')}`);
    line('small', '16 samples of observed forces; not a guarantee.');
  }
  parent.append(node);
  return node;
}
