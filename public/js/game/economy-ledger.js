import { db } from '../gamedata.js';

const kinds = ['planet', 'trade', 'production', 'other', 'fiscal', 'cap', 'deal', 'repairs'];
export const ledgerAllowed = g => g.universalPath === 1 && !g.humans && !g.observer && !!g.active;

export function readLedger(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-48)
    .filter(
      r =>
        r &&
        kinds.includes(r.kind) &&
        Number.isFinite(r.value) &&
        Number.isSafeInteger(r.cycle) &&
        r.cycle > 0 &&
        Number.isInteger(r.planet) &&
        r.planet >= -1 &&
        r.planet < 10000
    )
    .map(({ kind, value, cycle, planet }) => ({ kind, value, cycle, planet }));
}

export function ledgerEntry(g, owner, value, kind = 'other', planet = -1) {
  if (!g.ledger || owner !== g.active || !value || !Number.isFinite(value) || !kinds.includes(kind)) return;
  const cycle = (g.fiscal?.cycle || 0) + 1;
  const r = g.ledger.find(r => r.cycle === cycle && r.kind === kind && r.planet === planet);
  if (r) r.value += value;
  else g.ledger.push({ cycle, kind, planet, value });
  if (g.ledger.length > 48) g.ledger.shift();
}
const labels = {
  planet: 'Local income',
  trade: 'Trade',
  production: 'Construction / refunds',
  other: 'Other transactions',
  fiscal: 'Other fiscal changes',
  deal: 'Neutral trade contract',
  repairs: 'Dockside hull repairs',
  cap: 'Treasury cap'
};
export function ledgerRows(g, expanded, set, focus) {
  if (!g.ledger || !ledgerAllowed(g)) return [];
  const action = (text, activate) => ({ text, color: activate ? '#9fd8ff' : '#f2d791', wrap: true, activate });
  if (!expanded) return [action('Economy ledger · recent credit changes', () => set(true))];
  const cycle = g.ledger.at(-1)?.cycle;
  const close = action('Close economy ledger', () => set(false));
  const rows = [];
  if (!cycle) return [action('No credit changes have been recorded yet.'), close];
  const latest = g.ledger.filter(r => r.cycle === cycle && r.value);
  const sums = new Map();
  for (const r of latest) sums.set(r.kind, (sums.get(r.kind) || 0) + r.value);
  const value = n => `${n >= 0 ? '+' : '−'}${Math.abs(Math.round(n)).toLocaleString()}`;
  rows.push(action(`Economy ledger · cycle ${cycle} · recent entries (${value(latest.reduce((a, r) => a + r.value, 0))} credits)`));
  for (const [kind, n] of sums) rows.push(action(`${labels[kind]}: ${value(n)}`));
  for (const r of latest.filter(r => g.planets[r.planet]?.owner === g.active).slice(-12)) {
    const p = g.planets[r.planet];
    rows.push(action(`${db.t(p.type.str('Text_ID')) || p.name} · ${labels[r.kind]} ${value(r.value)}`, () => focus(p)));
  }
  return [...rows, close];
}
