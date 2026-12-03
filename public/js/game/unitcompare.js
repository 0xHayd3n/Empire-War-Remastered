import { db } from '../gamedata.js';
import { element, field } from './operationsetup.js';
import { unitStatDiff } from './unit-stat-diff.js';

const title = t => db.t(t.str('Text_ID')) || t.name;
const fmt = n => (Number.isFinite(n) ? n.toLocaleString() : '—');
export function compareStats(t, mode) {
  if (!t) return [];
  const space = mode === 'space';
  return [
    ['Class', t.str(space ? 'Space_Layer' : 'Movement_Class') || [...t.categories()].join(', ') || '—'],
    ['Build credits (base)', fmt(t.num('Tactical_Build_Cost_Multiplayer', t.num('Build_Cost_Credits', NaN)))],
    ['Health (type data)', fmt(t.num('Tactical_Health', NaN))],
    ['Shield capacity', fmt(t.num('Shield_Points', NaN))],
    ['Max speed (type data)', fmt(t.num('Max_Speed', NaN))],
    ['Squad members', t.list(space ? 'Squadron_Units' : 'Company_Units').length || '—']
  ];
}
const advice = t => {
  const c = t.categories();
  if (c.has('BOMBER')) return 'Send a fighter screen with bombers; use them against large targets.';
  if (c.has('FIGHTER')) return 'Screen heavier ships and intercept bombers.';
  if (c.has('CAPITAL')) return 'Escort capitals against bombers and watch for lost hardpoints.';
  return 'No general counter tip for this type. Weapons and scripts can override class expectations.';
};
export function unitCompare() {
  const root = element('details', 'us-disclosure unit-compare');
  const summary = element('summary');
  summary.textContent = 'Compare mounted units';
  const body = element('div', 'unit-compare-content');
  root.append(summary, body);
  let context = '',
    list = [],
    picks = ['', ''],
    mode;
  const diff = unitStatDiff(() => list.find(t => t.name === picks[0]), () => mode);
  const render = () => {
    body.replaceChildren();
    if (!list.length) {
      body.textContent = 'No native roster for this selection.';
      return;
    }
    const choices = list.map(t => [t.name, title(t)]);
    picks.forEach((v, i) => {
      const label = `Unit ${i + 1}`;
      const control = field(label, choices, v, next => {
        picks[i] = next;
        if (i === 0) diff.clear();
        paint();
      });
      control.querySelector('select').setAttribute('aria-label', label);
      body.append(control);
    });
    body.append(table, diff.root);
    diff.clear();
    paint();
  };
  const table = element('table');
  function paint() {
    table.replaceChildren();
    const a = list.find(t => t.name === picks[0]),
      b = list.find(t => t.name === picks[1]);
    if (!a || !b) return;
    const row = (head, ...cells) => {
      const tr = table.insertRow();
      for (const [i, text] of cells.entries()) {
        const c = tr.appendChild(element(head || i === 0 ? 'th' : 'td'));
        if (head || i === 0) c.scope = head ? 'col' : 'row';
        c.textContent = text;
      }
    };
    row(true, 'Mounted type data', title(a), title(b));
    const stats = compareStats(b, mode);
    compareStats(a, mode).forEach(([name, value], i) => row(false, name, value, stats[i][1]));
    row(false, 'Role tip', advice(a), advice(b));
  }
  const update = (nextMode, sides) => {
    const key = `${nextMode}:${sides.join(',')}`;
    if (context === key) return;
    context = key;
    mode = nextMode;
    const teams = sides.map(n => n.toUpperCase());
    list = [...db.types.values()]
      .filter(t => {
        const buy = t.num('Tactical_Build_Cost_Multiplayer', t.num('Build_Cost_Credits', -1));
        return (
          buy >= 0 &&
          t.list('Affiliation').some(n => teams.includes(n.toUpperCase())) &&
          (mode === 'space'
            ? t.str('Space_Layer') || t.list('Squadron_Units').length
            : t.str('Movement_Class') || t.list('Company_Units').length)
        );
      })
      .sort((a, b) => title(a).localeCompare(title(b)));
    picks = [list[0]?.name, (list[1] || list[0])?.name];
    if (root.open) render();
  };
  root.ontoggle = () => {
    if (root.open) render();
  };
  return { root, update };
}
