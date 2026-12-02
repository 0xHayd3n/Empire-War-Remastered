import { db } from '../gamedata.js';
import { portraitClassLabel } from './portraitbadge.js';
import { lineGlyph } from './battleline-actions.js';
import { decorateBattleLineClass } from './battleline-roster.js';
import { hologramSignal } from './battleline-hologram.js';
import { landContactVisible } from './tactical-visibility.js';

const rangeText = (unit, space) => {
  const actors = (unit.members || unit.fighters || [unit]).filter(u => !u.dead);
  const max = Math.round(
    Math.max(
      0,
      ...actors.map(u =>
        Math.max(
          u.maxRange || u.range || 0,
          ...(space ? (u.hardpoints || []).filter(h => h.isWeapon && h.alive).map(h => h.range || 0) : [])
        )
      )
    )
  );
  const min = Math.round(actors[0]?.type?.num('Targeting_Min_Attack_Distance', 0) || 0);
  return max > 0 ? `Maximum weapon range: ${max}${min > 0 ? ` · Minimum: ${min}` : ''}` : '';
};

const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

// Company/squadron wrappers do not always carry the encyclopedia entry.
function unitSummary(type) {
  if (!type) return '';
  const sources = [type, ...['Company_Units', 'Squadron_Units'].map(key => db.type(type.list(key)[0])).filter(Boolean)];
  for (const source of sources) {
    const text = source
      .list('Encyclopedia_Text')
      .map(id => db.text.get(id.toUpperCase()) || '')
      .join(' ')
      .replace(/\\n|\s+/g, ' ')
      .trim();
    if (text) return text;
  }
  return '';
}

// A read-only summary. Orders and the mounted selection model stay with the
// original HUD; the portrait uses the same art resolver as a roster card.
export function mountSelectionProfile(bar, body) {
  const el = (tag, className) => {
    const node = body.ownerDocument.createElement(tag);
    if (className) node.className = className;
    return node;
  };
  const panel = el('section', 'deck-selection-profile'),
    figure = el('div', 'deck-holo-figure'),
    portrait = el('div', 'deck-selection-portrait deck-holo-render'),
    details = el('div', 'deck-selection-details'),
    name = el('strong', 'deck-selection-name'),
    role = el('div', 'deck-selection-role'),
    summary = el('p', 'deck-selection-summary'),
    stats = el('dl', 'deck-selection-stats');
  panel.setAttribute('aria-label', 'Selection');
  portrait.setAttribute('aria-hidden', 'true');
  const range = el('span', 'deck-range-note'),
    label = el('span'),
    tip = el('span', 'deck-range-tip');
  range.tabIndex = 0;
  label.textContent = 'Range';
  tip.id = 'deck-weapon-range-tip';
  tip.setAttribute('role', 'tooltip');
  range.setAttribute('aria-describedby', tip.id);
  range.append(lineGlyph(range, 'deck-quick-glyph', ['M12 3v4m0 10v4M3 12h4m10 0h4m-3 0a6 6 0 1 1-12 0 6 6 0 1 1 12 0z']), label, tip);
  details.append(name, role, summary, stats, range);
  figure.append(portrait);
  panel.append(figure, details);
  body.prepend(panel);
  function stat(label) {
    const term = el('dt'),
      value = el('dd'),
      row = el('div');
    term.textContent = label;
    row.append(term, value);
    stats.append(row);
    return (text = '') => {
      setText(value, text);
      row.hidden = !text;
    };
  }
  const members = stat('Squad');
  let subject, type, lastSignal, count;
  const usable = u => {
    if (!u?.type || u.dead || u.gone || u.scriptHidden || u.netHidden || u.seen === false) return false;
    if (bar.game.setup?.mode === 'land') return !u.members?.length || u.members.some(m => !m.dead && landContactVisible(bar.game.world, bar.game.me, m));
    return bar.ui.sees?.(u) ?? true;
  };
  function update(enabled, hover = null, onlyChanged = false) {
    if (!enabled || !bar.ui) {
      panel.hidden = true;
      return 'idle';
    }
    const selection = bar.ui.selection.filter(usable),
      preview = !selection.length && usable(hover) && !hover.isPad ? hover : null,
      lead = selection[0] || preview,
      single = selection.length === 1,
      signal = hologramSignal({ selected: selection.length, preview });
    if (onlyChanged && signal === lastSignal && lead === subject && lead?.type === type && selection.length === count) return signal;
    lastSignal = signal;
    count = selection.length;
    panel.hidden = !lead;
    if (lead !== subject || lead?.type !== type) {
      subject = lead;
      type = lead?.type;
      if (bar.paintPortrait) bar.paintPortrait(portrait, type, lead, true, true);
      decorateBattleLineClass(figure, lead?.heroType || type);
      setText(summary, unitSummary(type));
      setText(name, type ? db.t(type.str('Text_ID')) || type.name.replaceAll('_', ' ') : '');
      setText(role, type ? portraitClassLabel(lead?.heroType || type) : '');
    }
    panel.dataset.selection = preview ? 'preview' : single ? 'unit' : lead ? 'group' : 'empty';
    figure.hidden = !lead;
    panel.setAttribute('aria-label', preview ? 'Hovered unit details' : single ? 'Selected unit details' : 'Lead unit details');
    const weaponRange = lead && !preview ? rangeText(lead, bar.commandDeck?.mode === 'space') : '';
    range.hidden = !weaponRange;
    setText(tip, weaponRange);
    const squad = lead?.isSquad && (lead.members || lead.fighters);
    members(squad?.length ? `${squad.filter(u => !u.dead).length}/${squad.length}` : '');
    return signal;
  }
  return {
    node: panel,
    update,
    restore() {
      bar.portraits?.release(portrait);
      panel.remove();
    }
  };
}
