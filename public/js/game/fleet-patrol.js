import { visibleTransit, intelligence } from './galacticfog.js';
import { conflictAt, relation } from './galacticrelation.js';
import { baseSpeed } from './fleets.js';

export function readPatrol(route, count) {
  return Array.isArray(route) && route.length === 2 && route[0] !== route[1] && route.every(i => Number.isInteger(i) && i >= 0 && i < count)
    ? route.slice()
    : null;
}
const port = (g, i) => {
  const p = g.planets[i];
  return !!(p?.selectable && !p.restricted && !p.destroyed && !p.background && p.owner === g.active && intelligence(g, p)?.discovered);
};
function adjacent(g, a, b) {
  return g.links[a]?.some(l => l.to === b) && g.links[b]?.some(l => l.to === a);
}
const ship = (g, f) =>
  f?.owner === g.active && g.fleets.includes(f) && !!f.units.length && baseSpeed(f) > 0 && !f.raid && f.landOn === undefined;
const enabled = game => !!game.galaxy.universalPath && !game.net && !game.galaxy.humans && game.me === game.galaxy.active;

export function patrolChoices(g, f) {
  if (!ship(g, f) || f.leg || !port(g, f.planet)) return [];
  return (g.links[f.planet] || []).filter(l => adjacent(g, f.planet, l.to) && port(g, l.to)).map(l => g.planets[l.to]);
}
function risk(g, route) {
  return route.find(
    i =>
      !port(g, i) ||
      (intelligence(g, g.planets[i])?.fleetPresence && conflictAt(g, i, g.active)) ||
      g.fleets.some(f => f.units.length && f.leg?.b === i && relation(f.owner, g.active) === 1 && visibleTransit(g, f, g.active))
  );
}
export function startPatrol(game, f, p) {
  if (
    !enabled(game) ||
    game.busy ||
    game.over ||
    !patrolChoices(game.galaxy, f).includes(p) ||
    risk(game.galaxy, [f.planet, p.index]) !== undefined
  )
    return false;
  f.patrol = [f.planet, p.index];
  f.patrolAfter = 0;
  return true;
}
export function stepPatrols(game) {
  const g = game.galaxy;
  if (!enabled(game) || game.busy || game.over) return;
  for (const f of g.fleets) {
    if (!f.patrol) continue;
    const [a, b] = f.patrol,
      threat = risk(g, f.patrol);
    if (!ship(g, f) || !adjacent(g, a, b) || threat !== undefined || (!f.leg && !f.patrol.includes(f.planet))) {
      delete f.patrol;
      game.galacticLog?.message(
        `Patrol stopped${threat !== undefined ? ' · route no longer clear' : ''}${f.leg ? ' · finishing current jump' : ''}`,
        { urgent: true, planet: threat }
      );
      continue;
    }
    if (f.leg || (f.patrolAfter || 0) > g.time) continue;
    const next = f.planet === a ? b : a;
    const slot = [0, 1, 2].find(
      i =>
        !g.fleets.some(
          other =>
            other !== f &&
            other.owner === f.owner &&
            ((other.planet === next && (other.slot ?? 0) === i) || (other.leg?.b === next && other.destinationSlot === i))
        )
    );
    if (slot === undefined || !game.moveFleet(f, next, slot, [next], true)) {
      delete f.patrol;
      game.galacticLog?.message('Patrol stopped · no free arrival berth');
    }
  }
}
export function patrolRows(game, next, set) {
  if (!enabled(game)) return [];
  const g = game.galaxy;
  const action = (text, activate) => ({ text, activate, color: '#9fd8ff', wrap: true });
  if (next)
    return [
      action('Cancel patrol planning', () => set(null)),
      ...patrolChoices(g, next).map(p =>
        action(`Patrol to ${p.name} and back`, () => {
          if (!startPatrol(game, next, p)) game.message('Patrol could not start. Check the route and your fleet.');
          set(null);
        })
      )
    ];
  return [
    ...g.fleets
      .filter(f => f.owner === g.active && f.patrol)
      .map(f =>
        action(`Stop patrol: ${f.patrol.map(i => g.planets[i]?.name).join(' ↔ ')}`, () => {
          delete f.patrol;
          set(null);
        })
      ),
    ...g.fleets
      .filter(f => f.planet === game.selected && !f.patrol && patrolChoices(g, f).length)
      .map(f => action(`Plan patrol · Fleet ${(f.slot ?? 0) + 1}`, () => set(f)))
  ];
}
