import { db, factionColor } from '../gamedata.js';
import { portraitClass } from './portraitclass.js';
import { portraitClassLabel } from './portraitbadge.js';
import { solidMask } from './solidroles.js';
import { battleLineCrest } from './battleline-crest.js';
import { symbols } from './tacticalsymbols.js';

const masks = new Map();
function classSilhouette(type, doc) {
  const role = symbols[portraitClass(type)]?.role;
  if (!role) return '';
  if (!masks.has(role)) masks.set(role, `url("${solidMask(doc, role).toDataURL()}")`);
  return masks.get(role);
}

export function decorateBattleLineClass(slot, type) {
  const doc = slot.ownerDocument,
    key = type && portraitClass(type),
    mark = key && classSilhouette(type, doc);
  if (mark) {
    slot.style.setProperty('--roster-class-mask', mark);
    let badge = slot.querySelector(':scope > .deck-unit-class');
    if (!badge) {
      badge = doc.createElement('span');
      badge.className = 'deck-unit-class';
      badge.setAttribute('aria-hidden', 'true');
      const rank = doc.createElement('i');
      rank.className = 'deck-class-rank';
      badge.append(rank);
      slot.append(badge);
    }
    badge.toggleAttribute('data-hero', key === 'hero');
    const grade = symbols[key]?.grade ?? Number(key.split(':')[1] || 0);
    badge.firstElementChild.style.setProperty('--class-pips', grade);
    badge.firstElementChild.hidden = !grade;
  } else {
    slot.style.removeProperty('--roster-class-mask');
    slot.querySelector(':scope > .deck-unit-class')?.remove();
  }
}

// The native portrait remains on the original slot; the glass is decorative.
export function decorateBattleLineSlot(slot, unit, sampleFaction) {
  const doc = slot.ownerDocument,
    faction = unit?.player?.factionName || sampleFaction;
  slot.style.setProperty('--roster-faction', (faction && factionColor(faction)) || '#748da0');
  decorateBattleLineClass(slot, unit?.heroType || unit?.type);
  const art = slot.querySelector(':scope > .ic'),
    crest = art?.querySelector(':scope > .deck-unit-crest');
  if (crest?.dataset.faction !== faction) {
    crest?.remove();
    if (art && faction) {
      const node = doc.createElement('span');
      node.className = 'deck-unit-crest';
      node.dataset.faction = faction;
      node.setAttribute('aria-hidden', 'true');
      art.prepend(node);
      void battleLineCrest(doc, faction).then(mark => {
        if (!mark || node.parentNode !== art) return;
        node.style.setProperty('--crest-art', `url("${mark.url}")`);
        node.dataset.crestSource = mark.source;
        node.classList.add('has-art');
      });
    }
  }
}

export function setBattleLineSlotInput(slot, unit) {
  if (unit) {
    const label = db.t(unit.type.str('Text_ID')) || unit.type.name.replaceAll('_', ' ');
    const role = portraitClassLabel(unit.type);
    slot.tabIndex = 0;
    slot.setAttribute('role', 'button');
    slot.setAttribute('aria-label', role ? `${label} · ${role}` : label);
  } else if (slot.hasAttribute('data-roster-input')) {
    slot.removeAttribute('tabindex');
    slot.removeAttribute('role');
    slot.removeAttribute('aria-label');
  }
  slot.toggleAttribute('data-roster-input', !!unit);
}

export function battleLineHealth(item) {
  const units = item.group || [item.unit];
  let total = 0;
  for (const unit of units) total += unit.dead ? 0 : Math.max(0, Math.min(1, unit.healthFrac || 0));
  return units.length ? total / units.length : 0;
}
