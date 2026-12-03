import { db } from '../gamedata.js';
import { embarkGround, landFriendly, carriedCompany, companyTransport, planetAllowsCompany } from './invasion.js';
import { baseSpeed, blocks, orderMove } from './fleets.js';
import { intelligence, strategicStealth, VIS } from './galacticfog.js';
import { localQuartermaster } from './quartermaster-rules.js';

export const ownedLanding = (g, p) =>
  !!p && p.owner === g.active && !p.background && !p.destroyed && !p.restricted && p.type.bool('Planet_Surface_Accessible', true);
const connected = (g, a, b) => a !== b && (g.links[a] || []).some(l => l.to === b);
export const availableLift = (g, p) =>
  ownedLanding(g, p) ? p.garrison.filter(u => !u.dead && u.owner === g.active && companyTransport(carriedCompany(u))) : [];
export function liftPreview(g, from, to, ordered) {
  if (
    !localQuartermaster(g) ||
    !ownedLanding(g, from) ||
    !ownedLanding(g, to) ||
    !connected(g, from.index, to.index) ||
    blocks(g, from.index, g.active) ||
    blocks(g, to.index, g.active)
  )
    return null;
  const candidates = availableLift(g, from),
    room = Math.max(0, db.constants.num('Max_Ground_Forces_On_Planet', 10) - to.garrison.length);
  const all = [...new Set(ordered)].filter(u => candidates.includes(u) && planetAllowsCompany(to, carriedCompany(u)));
  const taking = all.slice(0, room);
  if (!taking.length || !(baseSpeed({ owner: g.active, units: taking.map(u => ({ type: companyTransport(carriedCompany(u)) })) }) > 0))
    return null;
  return { taking, room, staying: ordered.length - taking.length };
}
export function launchLift(g, from, to, ordered, evacuation = false) {
  const plan = liftPreview(g, from, to, ordered);
  if (!plan) return null;
  const fleet = embarkGround(g, from.index, g.active, { records: plan.taking, fresh: true });
  if (!fleet) return null;
  if (!orderMove(g, fleet, to.index, null, null, { human: true, path: [to.index] })) {
    landFriendly(g, fleet, from.index, { records: plan.taking, raid: true });
    return null;
  }
  // Native embark preserves the garrison order. Keep the player's priority for unloading if room shrinks en route.
  fleet.units = plan.taking.filter(u => fleet.units.includes(u));
  fleet.lift = { to: to.index, evacuation: !!evacuation };
  return fleet;
}
export function landLift(g, f, to) {
  if (!f.lift) return null;
  const target = f.lift.to;
  delete f.lift;
  if (to !== target || !ownedLanding(g, g.planets[to])) return 'Troop lift stopped. Companies remain aboard.';
  landFriendly(g, f, to);
  return f.units.length ? 'Some companies could not land. They remain aboard.' : 'Troop lift completed. Companies landed.';
}
export function reconEligible(g, f) {
  return (
    !!f &&
    f.owner === g.active &&
    !f.leg &&
    !f.patrol &&
    !f.lift &&
    !f.recon &&
    f.units.length === 1 &&
    !f.units[0].dead &&
    !f.units[0].carries &&
    strategicStealth(f.units[0], f.owner) &&
    baseSpeed(f) > 0
  );
}
export function reconChoices(g, f) {
  if (!localQuartermaster(g) || !reconEligible(g, f) || !ownedLanding(g, g.planets[f.planet])) return [];
  return (g.links[f.planet] || [])
    .map(l => g.planets[l.to])
    .filter(p => p && !p.background && !p.restricted && !p.destroyed && intelligence(g, p)?.discovered);
}
export function startRecon(g, f, p) {
  if (!reconChoices(g, f).includes(p) || !connected(g, p.index, f.planet)) return false;
  const from = f.planet;
  if (!orderMove(g, f, p.index, null, null, { human: true, path: [p.index] })) return false;
  f.recon = { from, to: p.index, phase: 'out', at: g.time };
  return true;
}
export function stepRecon(g, notify) {
  if (!localQuartermaster(g)) return;
  for (const f of g.fleets) {
    const r = f.recon;
    if (!r || f.leg) continue;
    const cancel = () => {
      delete f.recon;
      notify?.('Recon ended. The scout is holding position.');
    };
    if (r.phase === 'back' && f.planet === r.from) {
      delete f.recon;
      notify?.('Recon scout returned.');
      continue;
    }
    if (
      f.planet !== r.to ||
      f.units.length !== 1 ||
      !strategicStealth(f.units[0], g.active) ||
      f.units[0].dead ||
      !ownedLanding(g, g.planets[r.from]) ||
      !connected(g, r.to, r.from) ||
      blocks(g, r.from, g.active)
    ) {
      cancel();
      continue;
    }
    if (r.phase === 'out') {
      r.phase = 'observe';
      r.at = g.time + 2;
      continue;
    }
    if (g.time < r.at) continue;
    if (r.phase !== 'observe' || !orderMove(g, f, r.from, null, null, { human: true, path: [r.from] })) {
      cancel();
      continue;
    }
    const p = g.planets[r.to],
      source = 'quartermaster:recon';
    p.visibilityModifiers = (p.visibilityModifiers || []).filter(m => m.source !== source || m.owner !== g.active);
    p.visibilityModifiers.push({
      owner: g.active,
      source,
      mask: VIS.OWNER | VIS.FLEET_CONTENTS | VIS.FLEET_COUNT | VIS.GROUND_CONTENTS,
      expires: g.time + 15
    });
    r.phase = 'back';
    notify?.('Recon report received. Scout returning home.');
  }
}
