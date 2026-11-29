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
    abilities = row('abilities'),
    queue = row('queue');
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
  for (const slot of bar.slots) {
    move(slot.el || slot, cells);
    if (slot.el) {
      move(slot.hp, slot.el);
      move(slot.sh, slot.el);
    }
  }
  move(bar.buildBar?.track, cells);
  move(bar.abilityLayer, abilities);
  for (const el of bar.queueSlots) move(el, queue);
  bar.root.append(strip);
  bar.root.setAttribute('data-shared-context', '');
  return {
    strip,
    restore() {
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
