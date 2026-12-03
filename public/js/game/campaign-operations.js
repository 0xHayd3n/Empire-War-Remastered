import { db } from '../gamedata.js';
import { enemy, conflictAt, hidden } from './galacticrelation.js';
import { intelligence } from './galacticfog.js';

export const soloOperations = g => g.universalPath === 1 && !g.humans && !g.observer && !!g.active;
const planetName = p => db.t(p.type.str('Text_ID')) || p.name;
const readyFleet = (f, g, p) => f.owner === g.active && !f.leg && f.planet === p.index && f.units.some(u => !u.dead);
const home = (g, p) => p && !p.destroyed && p.owner === g.active && p.station && (p.stationOwner || p.owner) === g.active;
const goodId = id => typeof id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);

export function dockShips(g, p) {
  if (!soloOperations(g) || g.vessels?.open || !home(g, p)) return [];
  return g.fleets
    .filter(f => readyFleet(f, g, p))
    .flatMap(f => f.units.filter(u => !u.dead && goodId(u.vessel?.id) && u.vessel.condition?.hull > 0 && u.vessel.condition.hull < 1));
}
export function repairInstallment(hull) {
  return Math.min(50, Math.ceil(Math.max(0, 1 - hull - 1e-8) * 1000));
}
export function dockStart(g, p, v) {
  if (g.dockRepair || !dockShips(g, p).some(u => u.vessel === v)) return false;
  g.dockRepair = { id: v.id, rev: v.rev, planet: p.index, at: g.time + 2 };
  return true;
}
export function stepDock(g, change) {
  const job = g.dockRepair;
  if (!job) return;
  const p = g.planets[job.planet],
    u = dockShips(g, p).find(u => u.vessel.id === job.id && u.vessel.rev === job.rev);
  if (!u) {
    g.dockRepair = null;
    return;
  }
  if (g.time < job.at || conflictAt(g, p.index, g.active)) return;
  const v = u.vessel,
    c = v.condition,
    amount = repairInstallment(c.hull);
  if (!amount) {
    g.dockRepair = null;
    return;
  }
  if (!(g.players.find(p => p.faction === g.active)?.credits >= amount)) return;
  c.hull = Math.min(1, Math.round((c.hull + amount / 1000) * 1e6) / 1e6);
  if (c.hull === 1 && c.parts.every(([, h]) => h === 1)) delete v.condition;
  job.at = g.time + 2;
  job.rev = ++v.rev;
  change(g, g.active, -amount, true, 'repairs', p.index);
  if (c.hull === 1) g.dockRepair = null;
}
export function restoreOperations(g, s) {
  const validPlanet = i => Number.isInteger(i) && i >= 0 && i < g.planets.length;
  const j = s.dockRepair;
  g.dockRepair =
    soloOperations(g) && j && goodId(j.id) && Number.isSafeInteger(j.rev) && j.rev >= 0 && validPlanet(j.planet) && Number.isFinite(j.at)
      ? { id: j.id, rev: j.rev, planet: j.planet, at: Math.min(g.time + 2, Math.max(g.time, j.at)) }
      : null;
  const b = s.blockade;
  g.blockade = soloOperations(g) && g.universalRules?.blockades === true && validPlanet(b) ? b : null;
  g.warChronicle =
    soloOperations(g) && Array.isArray(s.warChronicle)
      ? s.warChronicle
          .slice(-100)
          .flatMap(e =>
            e &&
            validPlanet(e.p) &&
            Number.isFinite(e.time) &&
            e.time >= 0 &&
            Number.isInteger(e.cycle) &&
            e.cycle > 0 &&
            ['gained', 'lost', 'won', 'defeat', 'blockade'].includes(e.kind)
              ? [
                  {
                    p: e.p,
                    time: e.time,
                    cycle: e.cycle,
                    kind: e.kind,
                    ...(e.mode === 'space' || e.mode === 'land' ? { mode: e.mode } : {})
                  }
                ]
              : []
          )
      : [];
}
function undisputed(g, p, orbit) {
  const fleets = orbit ? orbit.get(p.index) || [] : g.fleets.filter(f => f.planet === p.index && !f.leg);
  if (p.station && p.spaceLevel > 0 && (p.stationOwner || p.owner) !== g.active) return false;
  return (
    fleets.some(f => readyFleet(f, g, p) && !hidden(f) && f.units.some(u => !u.dead && u.type.bool('Hyperspace') && !u.carries)) &&
    !fleets.some(f => f.owner !== g.active && enemy(g.active, f.owner) && !hidden(f) && f.units.some(u => !u.dead))
  );
}
export function activeBlockade(g, p, orbit) {
  return (
    g.blockade === p.index &&
    g.universalRules?.blockades === true &&
    soloOperations(g) &&
    !p.destroyed &&
    enemy(g.active, p.owner) &&
    undisputed(g, p, orbit)
  );
}
export function startBlockade(g, p) {
  if (
    !soloOperations(g) ||
    g.universalRules?.blockades !== true ||
    g.blockade != null ||
    !intelligence(g, p)?.ownerKnown ||
    !enemy(g.active, p.owner) ||
    p.destroyed ||
    !undisputed(g, p)
  )
    return false;
  g.blockade = p.index;
  chronicle(g, p.index, 'blockade');
  return true;
}
export function stepCampaignOperations(game, change) {
  const g = game.galaxy;
  if (!soloOperations(g)) return;
  if (g.blockade != null && !activeBlockade(g, g.planets[g.blockade])) g.blockade = null;
  stepDock(g, change);
  if (game.chronicleNext > g.time) return;
  game.chronicleNext = g.time + 0.5;
  const own = new Set(g.planets.filter(p => !p.background && !p.destroyed && p.owner === g.active).map(p => p.index));
  if (game.chronicleOwners) {
    for (const p of own) if (!game.chronicleOwners.has(p)) chronicle(g, p, 'gained');
    for (const p of game.chronicleOwners) if (!own.has(p)) chronicle(g, p, 'lost');
  }
  game.chronicleOwners = own;
}
export function chronicleOwnership(game, p, before) {
  const g = game.galaxy;
  if (!soloOperations(g) || !p || p.owner === before) return;
  if (p.owner === g.active) {
    chronicle(g, p.index, 'gained');
    game.chronicleOwners?.add(p.index);
  } else if (before === g.active) {
    chronicle(g, p.index, 'lost');
    game.chronicleOwners?.delete(p.index);
  }
}
export function chronicle(g, p, kind, mode) {
  if (!soloOperations(g) || !g.planets[p]) return;
  const log = (g.warChronicle ||= []);
  log.push({ p, kind, cycle: (g.fiscal?.cycle || 0) + 1, time: g.time, ...(mode ? { mode } : {}) });
  if (log.length > 100) log.shift();
}
const action = (text, activate) => ({ text, activate });
export const opsTabs = ['Dockside repairs', 'Orbital blockade', 'War chronicle'];
export function campaignOperationsRows(game, view, select, refresh, live) {
  const g = game.galaxy,
    p = g.planets[game.selected];
  if (!soloOperations(g) || !opsTabs.includes(view)) return [];
  if (view === 'Dockside repairs') {
    const job = g.dockRepair;
    if (job)
      return [
        action(`Dockside repairs in progress · ${planetName(g.planets[job.planet])} · up to 50 credits every 2s`, () =>
          select(g.planets[job.planet])
        ),
        action('Stop dockside repairs', () => {
          if (live()) g.dockRepair = null;
          refresh(view);
        })
      ];
    return [
      action('Select a friendly yard with a damaged tracked vessel · hull only'),
      ...dockShips(g, p).map(u =>
        action(
          `Start hull repairs · ${db.t(u.type.str('Text_ID')) || u.type.name} · ≈${Math.ceil((1 - u.vessel.condition.hull) * 1000 - 1e-8)} credits`,
          () => {
            if (live()) dockStart(g, p, u.vessel);
            refresh(view);
          }
        )
      )
    ];
  }
  if (view === 'Orbital blockade') {
    if (g.universalRules?.blockades !== true) return [action('Orbital blockade is off for this campaign')];
    if (g.blockade != null)
      return [
        action(`Blockading ${planetName(g.planets[g.blockade])} · trade income suspended`, () => select(g.planets[g.blockade])),
        action('Lift blockade', () => {
          if (live()) g.blockade = null;
          refresh(view);
        })
      ];
    return [
      action('Select a known hostile world with undefended orbit held by your fleet'),
      ...(p && intelligence(g, p)?.ownerKnown && enemy(g.active, p.owner) && !p.destroyed
        ? [
            action(`Establish blockade · ${planetName(p)}`, () => {
              if (live() && !startBlockade(g, p)) game.message?.('Blockade unavailable. Your fleet must hold uncontested orbit.');
              refresh(view);
            })
          ]
        : [])
    ];
  }
  const selected = game.galacticLog.chronicleAt,
    entries = (g.warChronicle || [])
      .filter(e => selected == null || selected === e.p)
      .slice()
      .reverse();
  const kinds = { gained: 'World gained', lost: 'World lost', won: 'Battle won', defeat: 'Battle lost', blockade: 'Blockade established' };
  return [
    action(selected == null ? 'Show only selected planet' : 'Show all planets', () => {
      game.galacticLog.chronicleAt = selected == null ? p?.index : null;
      refresh(view);
    }),
    ...(entries.length
      ? entries.map(e =>
          action(`Cycle ${e.cycle} · ${kinds[e.kind]}${e.mode ? ' (' + e.mode + ')' : ''} · ${planetName(g.planets[e.p])}`, () =>
            select(g.planets[e.p])
          )
        )
      : [action('No events recorded for this view')])
  ];
}
