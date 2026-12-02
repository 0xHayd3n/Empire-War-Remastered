import { db } from '../gamedata.js';
import { describeContent, loadContent } from '../content.js';
import { exportJson } from './campaign-start-card.js';

const schema = 'swr-unit-stats';
const number = (t, k, fallback) => {
  const n = t.num(k, fallback ?? NaN);
  return Number.isFinite(n) ? n : null;
};
export function statRecord(t, mode) {
  return {
    credits: number(t, 'Tactical_Build_Cost_Multiplayer', t.num('Build_Cost_Credits', NaN)),
    population: number(
      t,
      mode === 'space' && t.has('Space_Override_Population_Value') ? 'Space_Override_Population_Value' : 'Population_Value'
    ),
    health: number(t, 'Tactical_Health'),
    shields: number(t, 'Shield_Points'),
    abilities: [...new Set(t.sub('Abilities').flatMap(n => n.children.map(a => a.tag)))].sort().slice(0, 80).join(', ').slice(0, 2000)
  };
}
export function compareStatRecord(record, t, mode) {
  if (record?.format !== schema || record.version !== 1 || record.unit !== t.name || record.mode !== mode || !record.stats)
    throw Error('Choose a baseline for this unit ID and battlefield domain.');
  return Object.entries(statRecord(t, mode)).map(([field, value]) => {
    const before = record.stats[field];
    if (field === 'abilities' ? typeof before !== 'string' || before.length > 2000 : before !== null && !Number.isFinite(before))
      throw Error('Invalid unit baseline.');
    return { field, before, value, changed: before !== value };
  });
}
export function unitStatDiff(getUnit, getMode) {
  const root = document.createElement('details');
  root.className = 'us-disclosure stats-diff';
  const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  const save = make('button', 'Download Unit 1 baseline');
  save.type = 'button';
  const file = make('input', '');
  file.type = 'file';
  file.accept = '.swrunit';
  file.setAttribute('aria-label', 'Load unit stat baseline');
  const note = make('p', 'Export from the other mounted playset, then choose the same unit in Unit 1 here.');
  note.setAttribute('role', 'status');
  const out = make('table', '');
  let guard = 0;
  save.onclick = async () => {
    const t = getUnit(),
      mode = getMode();
    if (!t) return;
    const content = await loadContent();
    exportJson(
      { format: schema, version: 1, mode, unit: t.name, profile: describeContent(content).slice(0, 500), stats: statRecord(t, mode) },
      'unit-baseline.swrunit'
    );
  };
  file.onchange = async () => {
    const turn = ++guard,
      f = file.files[0],
      t = getUnit(),
      mode = getMode();
    out.replaceChildren();
    if (!f || !t) return;
    try {
      if (f.size > 8192) throw Error('That unit baseline is too large.');
      const r = JSON.parse(await f.text());
      if (turn !== guard || getUnit() !== t || getMode() !== mode) return;
      const rows = compareStatRecord(r, t, mode);
      note.textContent = `${t.name} · ${typeof r.profile === 'string' ? r.profile.slice(0, 500) : 'saved baseline'} → ${describeContent(await loadContent())}`;
      const row = (...cells) => {
        const tr = out.insertRow();
        for (const c of cells) tr.insertCell().textContent = c === null ? '—' : String(c);
      };
      row('Field', 'Baseline', 'Mounted', 'Change');
      for (const item of rows) row(item.field, item.before, item.value, item.changed ? 'Changed' : '—');
    } catch (e) {
      if (turn === guard) note.textContent = e.message;
    }
  };
  root.append(make('summary', 'Compare Unit 1 across playsets'), save, file, note, out);
  return {
    root,
    clear() {
      ++guard;
      out.replaceChildren();
      file.value = '';
      note.textContent = 'Select a baseline for Unit 1.';
    }
  };
}
