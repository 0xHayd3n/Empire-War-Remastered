import { rosterAbilities } from './battleline-actions.js';
import { mountRosterGroups } from './battleline-roster-groups.js';
import { mountShipStacks } from './battleline-ship-stacks.js';

// Reflow the live slots, not copies of their contents. Selection, ability targeting,
// production, queue cancellation and tooltips still run through the mounted bar.
export function mountCommandContext(bar) {
  const strip = document.createElement('section'),
    homes = [];
  strip.className = 'shared-command-context';
  strip.setAttribute('aria-label', 'Selection and production');
  const row = cls => {
    const el = document.createElement('div');
    el.className = 'deck-' + cls;
    strip.append(el);
    return el;
  };
  const move = (el, dest) => {
    if (!el?.parentNode) return;
    const home = document.createComment('context position');
    el.before(home);
    homes.push([home, el]);
    dest.append(el);
  };
  const stats = row('stats'),
    tabs = row('tabs'),
    cells = row('cells'),
    cards = document.createElement('div'),
    abilities = row('abilities'),
    queue = row('queue');
  cards.className = 'deck-cards';
  cells.append(cards);
  const fields = bar.readouts
    ? Object.entries(bar.readouts)
    : [
        ['planet', bar.tPlanet],
        ['tech', bar.tTech],
        ['population', bar.tPop],
        ['credits', bar.tCredits]
      ];
  for (const [key, el] of fields) {
    move(el, stats);
    if (key === 'population' || key === 'Text_Pop_Cap') el.dataset.deckPrefix = 'Pop ';
    if (key === 'credits') el.dataset.deckPrefix = '¢ ';
  }
  if (bar.pips?.length) {
    const meter = document.createElement('span');
    meter.className = 'deck-cycle';
    meter.title = 'Progress to next income payment';
    stats.append(meter);
    for (const pip of bar.pips) move(pip, meter);
  }
  for (const [kind, el] of Object.entries(bar.tabs || {})) {
    move(el, tabs);
    el.dataset.deckLabel = kind === 'space' ? 'Space production' : 'Land production';
  }
  const wrappers = bar.slots.map(slot => {
    const wrapper = slot.el ? document.createElement('div') : null;
    if (wrapper) {
      wrapper.className = 'deck-card-slot';
      cards.append(wrapper);
    }
    move(slot.el || slot, wrapper || cards);
    if (slot.el) {
      move(slot.hp, slot.el);
      move(slot.sh, slot.el);
    }
    return wrapper;
  });
  const groups = mountRosterGroups(cards, wrappers, bar.slots);
  const stacks = bar.game.land !== true ? mountShipStacks(bar, cards, wrappers) : null;
  move(bar.buildBar?.track, cells);
  move(bar.abilityLayer, abilities);
  for (const el of bar.queueSlots) move(el, queue);
  const place = (el, dest) => {
    if (el && el.parentNode !== dest) dest.append(el);
  };
  bar.root.append(strip);
  bar.root.setAttribute('data-shared-context', '');
  return {
    strip,
    cards,
    placeAbilities: bar.abilityLayer ? rosterAbilities(bar, wrappers, bar.abilityLayer) : () => {},
    // Battle line groups selected cards by class. Same wrappers, same racks.
    placeRosterGroups(enabled) {
      groups.place(enabled);
      stacks?.update(enabled);
    },
    placeBattleLine(header, resources) {
      place(bar.tPlanet, header || stats);
      place(bar.tTech, header || stats);
      place(bar.tCredits, resources?.credits || stats);
      place(bar.tPop, resources?.population || stats);
      if (resources) place(queue, cards);
      else if (queue.parentNode !== strip) {
        place(queue, strip);
        // Keep the Compact stats' existing order when leaving Battle line.
        for (const [, el] of fields) if (el) stats.append(el);
      }
    },
    restore() {
      stacks?.restore();
      groups.restore();
      for (const [home, el] of homes.reverse()) {
        home.replaceWith(el);
        delete el.dataset.deckPrefix;
        delete el.dataset.deckLabel;
      }
      strip.remove();
      bar.root.removeAttribute('data-shared-context');
    }
  };
}
