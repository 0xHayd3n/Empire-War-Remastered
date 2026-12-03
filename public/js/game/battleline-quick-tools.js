import { actionIllustration, lineGlyph } from './battleline-actions.js';

// Use the tactical desk's live inputs. Only the layout and the choice openers
// are new; nothing here issues an order or tracks a second setting value.
const glyphs = {
  camera: 'M3 7h12v10H3zm12 3 6-3v10l-6-3',
  'layer-objectives': 'm12 3 9 9-9 9-9-9zm0 5v5m0 3h.01',
  'layer-orders': 'M4 18V8h14m-5-5 5 5-5 5M3 18h2',
  'layer-contacts': 'M3 12a9 9 0 1 0 9-9m0 9 6-6m-6 6h.01m-5 3h.01',
  'layer-zones': 'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',
  objectives: 'M5 21V4m0 1h14l-3 4 3 4H5',
  foliage: 'foliage',
  waypoints: 'edit-waypoints'
};

const quickGlyph = (node, key) =>
  key === 'foliage' || key === 'waypoints'
    ? actionIllustration(node, 'deck-quick-glyph', glyphs[key])
    : lineGlyph(node, 'deck-quick-glyph', [glyphs[key]]);

export function mountQuickTools(rail, entries, refresh) {
  const doc = rail.ownerDocument,
    homes = [],
    records = new Map(),
    chrome = [],
    events = new AbortController();
  let active = null;
  const bank = doc.createElement('div');
  bank.className = 'deck-quick-bank';
  rail.append(bank);
  chrome.push(bank);
  const move = (node, dest) => {
    const home = doc.createComment('quick tool position');
    node.before(home);
    dest.append(node);
    homes.push([home, node]);
  };
  function close(focus = false) {
    if (!active) return;
    const { button, panel } = active;
    active = null;
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    doc.removeEventListener('pointerdown', outside, true);
    if (focus) button.focus({ preventScroll: true });
  }
  function outside(e) {
    if (!chrome.some(node => node.contains(e.target))) close();
  }
  for (const { key, label, nodes, toggle, action, dest = bank, flyout = rail } of entries) {
    if (toggle) {
      const tile = doc.createElement('label');
      tile.className = 'deck-quick-tile';
      tile.dataset.quickTool = key;
      tile.title = label;
      const name = doc.createElement('span');
      name.className = 'deck-quick-name';
      name.textContent = label;
      tile.append(quickGlyph(tile, key), name);
      move(toggle, tile);
      dest.append(tile);
      chrome.push(tile);
      continue;
    }
    const button = doc.createElement('button'),
      panel = doc.createElement('div'),
      title = doc.createElement('strong');
    button.type = 'button';
    button.className = 'deck-quick-tile';
    button.dataset.quickTool = key;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-expanded', 'false');
    button.append(quickGlyph(button, key));
    panel.className = 'deck-quick-flyout';
    panel.id = `deck-quick-${key}`;
    panel.tabIndex = -1;
    panel.hidden = true;
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', label);
    button.setAttribute('aria-controls', panel.id);
    title.textContent = label;
    panel.append(title);
    if (action) {
      const run = doc.createElement('button');
      run.type = 'button';
      run.textContent = action.label;
      run.onclick = () => {
        close();
        action.run();
      };
      panel.append(run);
    }
    for (const node of nodes) move(node, panel);
    dest.append(button);
    flyout.append(panel);
    chrome.push(button, panel);
    const rec = { button, panel };
    records.set(key, rec);
    button.onclick = () => {
      if (active === rec) return close(true);
      close();
      active = rec;
      button.setAttribute('aria-expanded', 'true');
      panel.hidden = false;
      refresh();
      if (active !== rec) return;
      (panel.querySelector('input:enabled, select:enabled, button:enabled') || panel).focus({ preventScroll: true });
      doc.addEventListener('pointerdown', outside, true);
    };
  }
  const keydown = e => {
    if (e.key === 'Escape') {
      if (!active) return;
      e.preventDefault();
      close(true);
    } else if (e.repeat && (e.key === 'Enter' || e.key === ' ') && e.target.matches('.deck-quick-tile')) e.preventDefault();
    e.stopPropagation();
  };
  const listener = { signal: events.signal };
  for (const node of chrome.slice(1)) {
    node.addEventListener('keydown', keydown, listener);
    node.addEventListener('keyup', e => e.stopPropagation(), listener);
    node.addEventListener(
      'focusout',
      e => {
        if (e.relatedTarget && !chrome.some(item => item.contains(e.relatedTarget))) close();
      },
      listener
    );
  }
  return {
    isOpen: key => !!active && (key === undefined || records.get(key) === active),
    show(on) {
      if (!on) close();
      if (!rail.querySelector('.deck-projector') && rail.hidden === on) rail.hidden = !on;
      for (const node of chrome.slice(1)) if (node.matches('.deck-quick-tile')) node.hidden = !on;
    },
    restore() {
      close();
      for (const [home, node] of homes) home.replaceWith(node);
      events.abort();
      for (const node of chrome) node.remove();
      if (!rail.querySelector('.deck-projector')) rail.hidden = true;
    }
  };
}
