import { equalFooting } from './universaleligibility.js';
import { conflictAt } from './galacticrelation.js';

export const logisticsEligible = g => g.universalPath === 1 && !g.humans && g.active === 'Rebel' && g.campaign?.name === equalFooting;
const available = (g, p) => !!p && p.owner === g.active && p.selectable && !p.restricted && !p.background && !p.destroyed;
export function supplyHome(g) {
  const home = g.players.find(p => p.faction === g.active)?.home;
  return available(g, g.planets[home]) ? home : g.planets.find(p => available(g, p))?.index;
}
export function suppliedWorlds(g) {
  const supply = g.universalRules?.supply;
  if (!supply || !logisticsEligible(g)) return null;
  const open = new Set(),
    queue = [];
  const visit = i => {
    if (!open.has(i) && available(g, g.planets[i]) && !conflictAt(g, i, g.active)) {
      queue.push(i);
      open.add(i);
    }
  };
  visit(supply.home);
  for (let i = 0; i < queue.length; i++) for (const link of g.links[queue[i]] || []) visit(link.to);
  const depot = g.quartermaster?.depot, point = g.planets[depot];
  if (Number.isInteger(depot) && point?.station && (point.stationOwner || point.owner) === g.active && g.time >= g.quartermaster.depotAt && available(g, point) && !conflictAt(g, depot, g.active)) {
    open.add(depot);
    const local = (g.links[depot] || []).map(l => l.to).filter(i => available(g, g.planets[i]) && !conflictAt(g, i, g.active)).slice(0, 3);
    for (const i of local) open.add(i);
  }
  return open;
}
export const supplyRate = (g, open, owner, planet) => (open && g.active === owner && !open.has(planet) ? 0.5 : 1);
export function readLogistics(rules, raw) {
  if (Number.isInteger(raw?.supply?.home) && raw.supply.home >= 0 && raw.supply.home < 10000) rules.supply = { home: raw.supply.home };
  const o = raw?.orbit;
  if (o && (o.planet === null || (Number.isInteger(o.planet) && o.planet >= 0 && o.planet < 10000)))
    rules.orbit = { planet: o.planet, recon: o.planet !== null && o.recon === true };
}
function orbitHeld(g, i) {
  const p = g.planets[i];
  return (
    !!p &&
    !p.destroyed &&
    p.owner !== g.active &&
    !conflictAt(g, i, g.active) &&
    (!p.station || (p.stationOwner || p.owner) === g.active) &&
    g.fleets.some(f => f.owner === g.active && !f.leg && f.planet === i && f.units.some(u => !u.dead))
  );
}
export function offerOrbit(g, result) {
  const orbit = g.universalRules?.orbit;
  if (
    !orbit ||
    !logisticsEligible(g) ||
    result.mode === 'land' ||
    result.winner !== 'attacker' ||
    result.sides?.[0] !== g.active ||
    !orbitHeld(g, result.planet)
  )
    return false;
  if (orbit.planet === result.planet && orbit.recon) return false;
  orbit.planet = result.planet;
  orbit.recon = false;
  return true;
}
export function chooseRecon(g, i) {
  const orbit = g.universalRules?.orbit;
  if (!orbit || !logisticsEligible(g) || orbit.planet !== i || orbit.recon || !orbitHeld(g, i)) return false;
  orbit.recon = true;
  return true;
}
export function pruneOrbit(g) {
  const orbit = g.universalRules?.orbit;
  if (orbit && orbit.planet !== null && !orbitHeld(g, orbit.planet)) {
    orbit.planet = null;
    orbit.recon = false;
  }
}
export function consumeOrbit(g, b) {
  const orbit = g.universalRules?.orbit;
  if (!orbit || !logisticsEligible(g) || b.mode !== 'land' || b.attacker !== g.active || b.raid || orbit.planet !== b.p) return false;
  const recon = orbit.recon && orbitHeld(g, b.p);
  orbit.planet = null;
  orbit.recon = false;
  return recon;
}
export function supplyReadout(g, selected) {
  const open = suppliedWorlds(g),
    p = g.planets[selected];
  if (!open || !available(g, p)) return '';
  return `${p.name} · ${open.has(selected) ? 'Supply connected · full shipbuilding speed' : 'Supply cut · fleet construction at 50%'}`;
}
export function logisticsRows(g, refresh, locate, canSelect) {
  if (!logisticsEligible(g)) return [];
  const rows = [],
    open = suppliedWorlds(g),
    orbit = g.universalRules?.orbit;
  const line = (text, activate) => ({ text, activate, color: activate ? '#9fd8ff' : '#f2d791', wrap: true });
  if (open) {
    const home = g.planets[g.universalRules.supply.home];
    rows.push(
      line(
        `Supply lanes · ${home?.name || 'Home port'} · connected ${open.size} worlds. Isolated shipyards build fleet reinforcements at half speed.`
      )
    );
    for (const p of g.planets.filter(p => available(g, p) && !open.has(p.index))) rows.push(line(`Supply cut: ${p.name}`, () => locate(p)));
  }
  if (orbit?.planet !== null && orbit?.planet !== undefined && orbitHeld(g, orbit.planet)) {
    const p = g.planets[orbit.planet];
    rows.push(
      line(
        orbit.recon ? `Orbital recon armed: ${p.name}` : `Choose orbital recon at ${p.name} · 18 seconds of vision on landing`,
        orbit.recon
          ? null
          : () => {
              if (canSelect() && chooseRecon(g, p.index)) refresh();
            }
      )
    );
  }
  return rows;
}
