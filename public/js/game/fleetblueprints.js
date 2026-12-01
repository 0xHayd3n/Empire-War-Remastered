import { db } from '../gamedata.js';
import { finderShips, checkYard, knownPort } from './shipyardfinder.js';
import { productionCost } from './galacticproduction.js';

const label = t => db.t(t.str('Text_ID')) || t.name;
const line = text => ({ text, color: '#f2d791', wrap: true });
const action = (text, activate) => ({ text, activate, color: '#9fd8ff', wrap: true });
const storage = 'swr-fleet-blueprints-v1';

export function readBlueprint(key) {
  try {
    const data = JSON.parse(localStorage.getItem(`${storage}:${key}`));
    return data?.key === key && Array.isArray(data.ships) && data.ships.length <= 20 && data.ships.every(n => typeof n === 'string')
      ? data.ships
      : [];
  } catch {
    return [];
  }
}
export function saveBlueprint(key, ships) {
  try {
    localStorage.setItem(`${storage}:${key}`, JSON.stringify({ key, ships }));
    return true;
  } catch {
    return false;
  }
}
export function missingShips(names, fleet) {
  const need = new Map();
  for (const name of names) need.set(name, (need.get(name) || 0) + 1);
  for (const u of fleet?.units || []) {
    const n = (u.carries || u.type).name;
    if (!u.dead && need.get(n) > 0) need.set(n, need.get(n) - 1);
  }
  return [...need].filter(([, n]) => n > 0);
}

export function blueprintRows(g, view, key, set, locate, selected) {
  if (!view) return [action('Fleet blueprint · Plan a roster', () => set({ ships: readBlueprint(key), page: 0, fleet: 0 }))];
  const { ships, page } = view;
  const fleets = g.fleets.filter(f => f.owner === g.active && !f.leg && f.planet === selected);
  const fleet = fleets[view.fleet];
  const rows = [line(`Fleet blueprint · ${ships.length}/20 slots`), action('Close fleet blueprint', () => set(null))];
  rows.push(
    action('Save fleet blueprint', () =>
      set({ ...view, notice: saveBlueprint(key, ships) ? 'Saved to this browser.' : 'Could not save this blueprint.' })
    )
  );
  if (view.notice) rows.push(line(view.notice));
  if (fleet) {
    rows.push(line(`Matching orbit fleet ${view.fleet + 1} of ${fleets.length} at ${g.planets[selected].name}.`));
    if (fleets.length > 1) rows.push(action('Compare next fleet here', () => set({ ...view, fleet: (view.fleet + 1) % fleets.length })));
  } else rows.push(line('Select a system with one of your fleets before opening the log; previewing the full roster for now.'));
  let total = 0,
    unavailable = false;
  for (const [name, qty] of missingShips(ships, fleet)) {
    const t = db.type(name);
    const eligible = t
      ? g.planets
          .filter(p => knownPort(g, p) && !checkYard(g, p, t))
          .map(p => [p, productionCost(g, p, g.active, t)])
          .sort((a, b) => a[1] - b[1])
      : [];
    if (eligible.length) {
      const [p, cost] = eligible[0];
      total += qty * cost;
      rows.push(
        action(`Need ${qty} × ${label(t)} · ${p.name} · ${cost} each`, () => {
          if (!checkYard(g, p, t)) locate(p);
        })
      );
    } else {
      unavailable = true;
      rows.push(line(`Need ${qty} × ${t ? label(t) : name} · no eligible yard`));
    }
  }
  if (ships.length)
    rows.push(line(`Estimated credits${unavailable ? ' (buildable ships only)' : ''}: ${total.toLocaleString()}. No orders placed.`));
  for (const name of new Set(ships)) {
    const t = db.type(name);
    rows.push(
      action(`Remove one: ${t ? label(t) : name}`, () => {
        const copy = ships.slice();
        copy.splice(copy.indexOf(name), 1);
        set({ ...view, ships: copy, notice: '' });
      })
    );
  }
  const pool = finderShips(g),
    size = 8;
  if (ships.length < 20)
    for (const t of pool.slice(page * size, (page + 1) * size))
      rows.push(action(`Add: ${label(t)}`, () => set({ ...view, ships: [...ships, t.name], notice: '' })));
  if (page > 0) rows.push(action('Previous blueprint ships', () => set({ ...view, page: page - 1 })));
  if ((page + 1) * size < pool.length && ships.length < 20)
    rows.push(action('More blueprint ships', () => set({ ...view, page: page + 1 })));
  return rows;
}
