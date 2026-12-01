import { db } from '../gamedata.js';
import { intelligence } from './galacticfog.js';
import { conflictAt } from './galacticrelation.js';

export const dealCost = 300,
  dealPayout = 150,
  dealCycles = 3;
const allowed = g => g.universalPath === 1 && !g.humans?.length && !g.multiplayer && !g.observer && !!g.active;
const neutral = p => p && !p.destroyed && !p.background && db.faction(p.owner)?.bool('Is_Neutral');
const inOrbit = (g, p, owner) => g.fleets.some(f => f.planet === p.index && !f.leg && f.owner === owner && f.units.some(u => !u.dead));
const qualifying = (g, p, owner) => neutral(p) && inOrbit(g, p, owner) && !conflictAt(g, p.index, owner);
const canDeal = (g, p) =>
  allowed(g) &&
  !g.neutralDeal &&
  g.visibility?.viewer === g.active &&
  intelligence(g, p)?.ownerKnown &&
  neutral(p) &&
  inOrbit(g, p, g.active);

export function signDeal(g, p, change) {
  if (!canDeal(g, p) || !qualifying(g, p, g.active) || !(g.players.find(p => p.faction === g.active)?.credits >= dealCost)) return false;
  g.neutralDeal = { planet: p.index, remaining: dealCycles };
  change(g, g.active, -dealCost, true, 'deal', p.index);
  return true;
}
export function stepDeal(g, change) {
  if (!allowed(g) || !(g.neutralDeal?.remaining > 0)) return;
  const p = g.planets[g.neutralDeal.planet];
  --g.neutralDeal.remaining;
  if (qualifying(g, p, g.active)) change(g, g.active, dealPayout, true, 'deal', p.index);
}
export function readDeal(g, d) {
  return allowed(g) &&
    d &&
    Number.isInteger(d.planet) &&
    g.planets[d.planet] &&
    Number.isInteger(d.remaining) &&
    d.remaining >= 0 &&
    d.remaining <= dealCycles
    ? { planet: d.planet, remaining: d.remaining }
    : null;
}
export function dealRows(g, live, confirm, select) {
  if (!allowed(g)) return [];
  if (g.neutralDeal) {
    const { planet, remaining } = g.neutralDeal,
      p = g.planets[planet];
    return p
      ? [{ text: `${p.name} trade contract · ${remaining ? `${remaining} fiscal cycles left` : 'closed'}`, activate: () => select(p) }]
      : [];
  }
  return g.planets
    .filter(p => canDeal(g, p))
    .map(p => ({
      text: `${p.name} neutral trade contract · ${dealCost} credits`,
      activate: () => {
        if (live()) confirm(p);
      }
    }));
}
