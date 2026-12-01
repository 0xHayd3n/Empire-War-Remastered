import { db } from '../gamedata.js';
import { intelligence } from './galacticfog.js';
import { moveWaitingJob, productionEstimates } from './galacticproduction.js';
import { directTravelSeconds } from './fleets.js';
import { suppliedWorlds } from './conquest-logistics.js';
import { campaignOperationsRows, opsTabs } from './campaign-operations.js';

export const operationsAllowed = game =>
  game.galaxy?.universalPath === 1 && !game.net && !game.galaxy.humans && !game.galaxy.observer && game.me === game.galaxy.active;
const row = (text, activate) => ({ text, activate });
const name = p => db.t(p.type.str('Text_ID')) || p.name;
const shipName = u => db.t(u.type.str('Text_ID')) || u.type.name;
const seconds = t => `${Math.ceil(Math.max(0, t))}s`;
const idle = f => !f.leg && !f.path?.length && f.units.some(u => !u.dead);
const stationOkay = (p, owner) => p && p.owner === owner && !p.background && !p.destroyed && !p.restricted;

export function rendezvousCandidates(g, owner, to) {
  if (!stationOkay(g.planets[to], owner)) return [];
  return g.fleets.flatMap(fleet => {
    if (fleet.owner !== owner || fleet.planet === to || !idle(fleet) || fleet.patrol || !stationOkay(g.planets[fleet.planet], owner))
      return [];
    const eta = directTravelSeconds(g, fleet, to);
    return eta !== null ? [{ fleet, from: fleet.planet, eta }] : [];
  });
}

export function planRendezvous(game, to, selected) {
  if (!operationsAllowed(game) || game.busy || game.over || selected.size < 2 || selected.size > 4) return false;
  const g = game.galaxy,
    picks = rendezvousCandidates(g, game.me, to).filter(o => selected.has(o.fleet));
  if (picks.length !== selected.size) return false;
  const last = Math.max(...picks.map(o => o.eta));
  game.rendezvous = { to, orders: picks.map(o => ({ ...o, when: g.time + last - o.eta })) };
  return true;
}

export function stepRendezvous(game) {
  const plan = game.rendezvous;
  if (!plan || game.busy || !operationsAllowed(game)) return;
  const g = game.galaxy;
  for (const o of plan.orders) {
    if (o.done) continue;
    // Abort an unlaunched order if a manual order, merge or ownership change invalidates it.
    const f = o.fleet;
    if (
      !g.fleets.includes(f) ||
      !idle(f) ||
      f.planet !== o.from ||
      f.owner !== game.me ||
      f.patrol ||
      !stationOkay(g.planets[o.from], game.me) ||
      !stationOkay(g.planets[plan.to], game.me) ||
      directTravelSeconds(g, f, plan.to) !== o.eta
    ) {
      o.done = true;
      game.galacticLog?.message('Rendezvous: a scheduled departure was canceled because the fleet or route changed.');
      continue;
    }
    if (g.time + 1e-7 < o.when) continue;
    o.done = true;
    game.moveFleet(f, plan.to, null, [plan.to]);
  }
  if (plan.orders.every(o => o.done)) game.rendezvous = null;
}

export function intelAge(g, p) {
  const v = intelligence(g, p);
  if (!v?.discovered) return 'Unscouted';
  if (v.fleetContents && v.groundContents) return 'Full orbital and surface intel · live';
  if (!Number.isFinite(v.surveyed)) return 'Partial intel · no full survey on record';
  return `Partial intel · last full survey ${seconds(g.time - v.surveyed)} ago`;
}

export function operationsRows(game, view, select, refresh, live) {
  const g = game.galaxy,
    owner = game.me,
    to = game.selected;
  const go = tab => row(tab || 'Back to Droid Log', () => refresh(tab));
  if (!operationsAllowed(game)) return [];
  if (!view) return [row('Galactic Operations Board', () => refresh('Overview'))];
  const supply = suppliedWorlds(g);
  const nav = [...['Overview', 'Shipyard schedule', 'Planetary intel', 'Fleet rendezvous', ...opsTabs].filter(tab => view !== tab).map(go), go(null)];
  if (opsTabs.includes(view)) return [...nav, ...campaignOperationsRows(game, view, select, refresh, live)];
  if (view === 'Shipyard schedule') {
    const lines = [];
    for (const p of g.planets) {
      if (p.owner !== owner || !p.production?.space?.some(q => q.owner === owner)) continue;
      lines.push(row(`${name(p)} · orbit production`, () => select(p)));
      productionEstimates(g, p, owner, supply).forEach(({ item, index, eta, stalled }) => {
        lines.push(row(`${index + 1}. ${shipName(item)} · ${stalled || `~${seconds(eta)} to complete`}`));
        if (index >= 2)
          lines.push(
            row(`Move ${shipName(item)} earlier · ${name(p)}`, () => {
              if (!live() || !moveWaitingJob(g, p, owner, item)) return;
              game.ui?.refresh();
              refresh(view);
            })
          );
      });
    }
    return [
      row('Shipyard schedule · estimates use current build rates'),
      ...nav,
      ...(lines.length ? lines : [row('No orbital jobs queued')])
    ];
  }
  if (view === 'Planetary intel')
    return [
      row('Planetary intel · no undiscovered locations shown'),
      ...nav,
      ...g.planets
        .filter(p => !p.background && intelligence(g, p)?.discovered)
        .sort((a, b) => Number(b.index === to) - Number(a.index === to))
        .map(p => row(`${name(p)} · ${intelAge(g, p)}`, () => select(p)))
    ];
  if (view === 'Fleet rendezvous') {
    const chosen = (game.galacticLog.rendezvousDraft ||= new Set());
    const candidates = rendezvousCandidates(g, owner, to);
    const checked = candidates.filter(x => chosen.has(x.fleet));
    const idlePlan = game.rendezvous;
    return [
      row('Fleet rendezvous · select a friendly destination on the galaxy map first'),
      ...nav,
      ...(idlePlan
        ? [
            row(`Scheduled rendezvous at ${name(g.planets[idlePlan.to])} · ${idlePlan.orders.filter(o => !o.done).length} waiting`),
            row('Cancel remaining departures', () => {
              if (live()) game.rendezvous = null;
              refresh(view);
            })
          ]
        : []),
      ...(g.planets[to] ? [row(`Destination: ${name(g.planets[to])}`)] : []),
      ...candidates.map((o, i) =>
        row(
          `${chosen.has(o.fleet) ? 'Remove' : 'Include'} fleet ${i + 1} at ${name(g.planets[o.from])} · ${o.fleet.units.length} units · ${seconds(o.eta)} travel`,
          () => {
            if (chosen.has(o.fleet)) chosen.delete(o.fleet);
            else if (chosen.size < 4) chosen.add(o.fleet);
            refresh(view);
          }
        )
      ),
      ...(checked.length >= 2 && !idlePlan
        ? [
            row('Schedule synchronized departures', () => {
              if (live() && planRendezvous(game, to, new Set(checked.map(o => o.fleet)))) chosen.clear();
              refresh(view);
            })
          ]
        : []),
      row('Direct lanes only · schedules are not saved')
    ];
  }
  const lines = [];
  const pending = game.pendingBattle?.request;
  if (pending && g.planets[pending.p] && [pending.attacker, pending.defender].includes(owner))
    lines.push(row(`Pending battle · ${name(g.planets[pending.p])}`, () => select(g.planets[pending.p])));
  for (const p of g.planets) {
    if (p.owner !== owner || p.destroyed || p.background) continue;
    const at = g.fleets.filter(f => f.owner === owner && f.planet === p.index && idle(f));
    const queue = productionEstimates(g, p, owner, supply)[0];
    if (queue?.stalled) lines.push(row(`${queue.stalled} · ${name(p)}`, () => select(p)));
    if (!at.length && !p.station && !p.garrison.some(u => !u.dead && u.owner === owner))
      lines.push(row(`No orbital or garrison defense · ${name(p)}`, () => select(p)));
    const idleAt = at.filter(f => !f.patrol);
    if (idleAt.length) lines.push(row(`Idle fleets: ${idleAt.length} · ${name(p)}`, () => select(p)));
  }
  return [
    row('Galactic Operations Board · current campaign'),
    ...nav,
    ...(lines.length ? lines : [row('Nothing currently needs attention')])
  ];
}
