// Battle line presentation groups. Only a wrapper's parent changes: its slot
// index, ability rack, click and hotkey routes, health bars and the production
// queue stay on the mounted bar, and nothing here reads or writes selection.
import { portraitClass } from './portraitclass.js';
import { roles, symbols } from './tacticalsymbols.js';

// The badge class is finer than a roster heading (tracked, tank and heavy tank
// all read as Armor), so headings follow the broad class the tactical marks use.
// Slots sharing a heading share one group; the label is also the group key.
const headings = {
  infantry: 'Infantry',
  vehicle: 'Armor',
  walker: 'Armor',
  artillery: 'Artillery',
  aircraft: 'Aircraft',
  fighter: 'Fighters',
  bomber: 'Bombers',
  corvette: 'Corvettes',
  frigate: 'Frigates',
  capital: 'Capital ships',
  super: 'Capital ships',
  transport: 'Transports',
  station: 'Stations',
  structure: 'Structures',
  hero: 'Heroes',
  company: 'Companies',
  squadron: 'Squadrons',
  ship: 'Ships',
  unit: 'Units'
};
const fallback = 'Selected units';

function headingOf(badge) {
  const mark = badge && symbols[badge],
    broad = mark && roles[mark.role]?.[2];
  const label = (broad && headings[broad]) || mark?.label || fallback;
  return { key: label, label };
}

// Pure: the live badge class per roster slot (null for an empty slot, a build
// card or the production queue) -> groups in first-appearance order, each
// listing its slots in slot order so a group never reshuffles its own cards.
export function rosterGroupPlan(classes) {
  const groups = new Map();
  classes.forEach((badge, slot) => {
    if (badge === null) return;
    const { key, label } = headingOf(badge);
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { key, label, slots: [] }));
    group.slots.push(slot);
  });
  return [...groups.values()];
}

// The live classes come from the mounted item, never from a captured snapshot:
// a recycled slot changes unit without remounting the deck.
export function mountRosterGroups(cards, wrappers, slots) {
  const doc = cards.ownerDocument,
    mounted = new Map();
  // Selected units remain ahead of the unselected field roster and reserves.
  const end = () => cards.querySelector(':scope > :is(.deck-roster-field, .deck-roster-ready, .deck-roster-build, .deck-queue)');
  // Moving a node in the document drops focus in some browsers. Cards keep
  // their native handlers, so the focused button must survive a regroup.
  const put = (node, parent, anchor) => {
    const focused = node.contains?.(doc.activeElement) ? doc.activeElement : null;
    parent.insertBefore(node, anchor);
    focused?.focus?.({ preventScroll: true });
  };
  const before = (node, parent, anchor) => {
    if (node.parentNode === parent && node.nextElementSibling === anchor) return;
    put(node, parent, anchor);
  };
  const classes = () =>
    wrappers.map((wrapper, slot) => {
      const type = wrapper && slots[slot]?.item?.unit?.type;
      return type ? portraitClass(type) || '' : null;
    });
  function flatten() {
    const anchor = end();
    // Forward insertion ahead of the same node lands the wrappers back in slot
    // order, whatever order the groups held them in.
    for (const wrapper of wrappers) if (wrapper) put(wrapper, cards, anchor);
    for (const rec of mounted.values()) rec.node.remove();
    mounted.clear();
  }
  // Called from the deck refresh, possibly every frame, so an unchanged roster
  // and an unchanged Battle line/Compact mode cost one signature comparison.
  let active = false,
    signature = '';
  function place(enabled) {
    const badges = enabled ? classes() : [],
      sig = badges.map(badge => badge ?? '~').join(',');
    if (enabled === active && sig === signature) return;
    active = enabled;
    signature = sig;
    if (!enabled) return flatten();
    const plan = rosterGroupPlan(badges),
      keep = new Set(plan.map(group => group.key)),
      anchor = end(),
      home = new Map(),
      stranded = [];
    for (const group of plan) for (const slot of group.slots) if (wrappers[slot]) home.set(wrappers[slot], group.key);
    for (const [key, rec] of [...mounted]) {
      for (const card of [...rec.row.childNodes]) if (home.get(card) !== key) stranded.push(card);
      if (keep.has(key)) continue;
      rec.node.remove();
      mounted.delete(key);
    }
    // A card that left its class (it became a build or an empty slot) goes back
    // to the flat row in slot order; one that changed class moves with its new
    // heading when that group is filled in below.
    stranded.sort((a, b) => wrappers.indexOf(a) - wrappers.indexOf(b));
    for (const card of stranded) put(card, cards, anchor);
    const placed = [];
    for (const group of plan) {
      let rec = mounted.get(group.key);
      if (!rec) {
        const node = doc.createElement('div'),
          row = doc.createElement('div'),
          label = doc.createElement('span');
        node.className = 'deck-roster-group';
        node.dataset.rosterGroup = group.key;
        node.setAttribute('role', 'group');
        row.className = 'deck-roster-group-cards';
        label.className = 'deck-roster-group-label';
        // The group carries the heading as its accessible name; the visible
        // label stays decorative so it is not announced twice.
        label.setAttribute('aria-hidden', 'true');
        node.append(row, label);
        mounted.set(group.key, (rec = { node, row, label }));
      }
      if (rec.label.textContent !== group.label) {
        rec.label.textContent = group.label;
        rec.node.setAttribute('aria-label', group.label);
      }
      let cursor = rec.row.firstElementChild;
      for (const slot of group.slots) {
        const wrapper = wrappers[slot];
        if (!wrapper) continue;
        if (wrapper !== cursor) before(wrapper, rec.row, cursor);
        cursor = wrapper.nextElementSibling;
      }
      placed.push(rec);
    }
    // Last heading first: each group goes in front of the one after it, so the
    // headings keep plan order without moving an already correct row.
    let at = anchor;
    for (let i = placed.length; i--; ) {
      before(placed[i].node, cards, at);
      at = placed[i].node;
    }
  }
  return {
    place,
    restore() {
      flatten();
      active = false;
      signature = '';
    }
  };
}
