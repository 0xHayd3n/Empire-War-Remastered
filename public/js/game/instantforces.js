import { factionChoices, factionKey, readDetachment, productList, openingProducts } from './tacticalroster.js';
import { activeLanguage } from '../language.js';

// Private to this setup screen. A late reply can warm a kit but never change the
// currently selected seat. The launch carries only immutable source references.
export function instantForces(catalog, current, native) {
  const choices = Object.fromEntries(['land', 'space'].map(d => [d, factionChoices(catalog, current, native, d)]));
  const ready = new Map();
  const get = (domain, value) => choices[domain].get(value);
  function resolve(domain, ref) {
    if (!ref || typeof ref !== 'object') return null;
    const value = ref.profile === current && get(domain, ref.faction)?.home ? ref.faction : factionKey(ref.profile, ref.faction);
    const c = get(domain, value);
    return c && c.ref.revision === ref.revision ? value : null;
  }
  const id = (domain, value) => domain + ':' + value;
  async function load(domain, value) {
    const c = get(domain, value);
    if (!c) throw Error('This faction or revision is not available. Choose another faction.');
    if (!c.home && !ready.has(id(domain, value))) {
      const k = await readDetachment(c.ref, domain, activeLanguage);
      ready.set(id(domain, value), { roster: productList(k), opening: openingProducts(k) });
    }
  }
  return {
    get,
    resolve,
    // A local faction can have a compiled land roster but no native opening.
    // Keep its source and revision; never pick another profile as a default.
    localGround: faction => {
      const nativePick = get('land', faction);
      const scoped = factionKey(current, faction);
      return nativePick?.home ? faction : get('land', scoped) ? scoped : null;
    },
    load,
    options: d => [...choices[d]].map(([k, c]) => [k, c.label]),
    guest: (d, v) => !!get(d, v) && !get(d, v).home,
    roster: v => ready.get(id('space', v))?.roster || [],
    groundRoster: v => ready.get(id('land', v))?.roster || [],
    ground: (v, company = '') => {
      const kit = ready.get(id('land', v));
      if (!kit) return [];
      return company ? (kit.roster.some(r => r.name === company) ? [company] : []) : kit.opening;
    }
  };
}

// A localized display name isn't a unique company identity. Only expand
// ambiguous names, using the donor's authored variant identifier.
export function companyOptions(roster) {
  const first = 'Default companies';
  const normalized = label => label.trim().toLowerCase();
  const counts = new Map([[normalized(first), 1]]);
  for (const { label } of roster) {
    const key = normalized(label);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const rows = [[first, '']];
  const used = new Set([normalized(first)]);
  for (const { label, name, sourceUnit } of roster) {
    const id = sourceUnit || name;
    const title = counts.get(normalized(label)) > 1 ? `${label} — ${id.replace(/_+/g, ' ')}` : label;
    let unique = title;
    for (let i = 2; used.has(normalized(unique)); i++) unique = `${title} (${i})`;
    used.add(normalized(unique));
    rows.push([unique, name]);
  }
  return rows;
}

// Moving a battle between local origins sends quantities rather than thousands of repeated names.
export function packArmy(army) {
  const runs = [];
  for (const name of army) {
    const last = runs.at(-1);
    if (last?.[0] === name) last[1]++;
    else runs.push([name, 1]);
  }
  return runs;
}
export function unpackArmy(counts) {
  if (!Array.isArray(counts) || counts.length > 4000) throw Error('Invalid fleet draft.');
  const army = [];
  for (const row of counts) {
    if (
      !Array.isArray(row) ||
      row.length !== 2 ||
      typeof row[0] !== 'string' ||
      row[0].length > 400 ||
      !Number.isInteger(row[1]) ||
      row[1] < 1 ||
      row[1] > 4000 - army.length
    )
      throw Error('Invalid fleet quantity.');
    army.push(...Array(row[1]).fill(row[0]));
  }
  return army;
}
