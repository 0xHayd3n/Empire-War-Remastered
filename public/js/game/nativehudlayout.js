import { edition } from '../edition.js';
import { contentNow } from '../content.js';
import { hudOrigin, hudPanelLabels, readHudPositions, writeHudPositions } from './hudplacement.js';
import { activeHudWindow, hudTargets } from './hudtargets.js';
import { HudFaceplates } from './hudfaceplates.js';

const owners = [];
export const activeHudLayout = () => owners.at(-1);
const selection = '.hslot,.hbar.hp,.hbar.sh,.hborder,.hqueue,.hscroll,.galactic-build';
const landSidebar = '.land-route-preview,.land-tactical-utility,.land-doctrine,.field-repair,.tactical-desk';
const radar = '#minimap,.scan,.galactic-radar,.galactic-radar-scan';
const external = { reserves: '#reinforceWin', research: '#sidebar', allies: '#hero_good', enemies: '#hero_evil' };
const attached = ['radar', 'selection', 'resources', 'orders', 'utilities'];
const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
const union = boxes => {
  if (!boxes.length) return null;
  const left = Math.min(...boxes.map(r => r.left)), right = Math.max(...boxes.map(r => r.right));
  const top = Math.min(...boxes.map(r => r.top)), bottom = Math.max(...boxes.map(r => r.bottom));
  return rect(left, top, right - left, bottom - top);
};
const visibleBox = node => {
  const r = node.getBoundingClientRect();
  return r.width && r.height && getComputedStyle(node).visibility === 'visible' ? r : null;
};

// Move the original controls in place. Don't change their handlers, pause owner,
// focus trap, or stacking just to edit their presentation.
export class NativeHudLayout {
  constructor(bar, mode) {
    Object.assign(this, { bar, mode, root: bar?.root, marks: new Map(), art: bar ? new HudFaceplates(bar) : null });
    activeHudLayout()?.stop();
    owners.push(this);
    const pack = document.querySelector('meta[name="swr-pack-revision"]')?.content.split(':')[0];
    const mods = (contentNow()?.mods || []).map(m => [m.source, m.workshop || m.name]);
    this.profile = JSON.stringify([edition(), pack || '', mods]);
    this.invalidate = () => {
      if (!this.frame && this.groups) this.frame = requestAnimationFrame(() => this.refresh());
    };
    this.key = e => {
      if (activeHudLayout() !== this || this.editing || e.repeat || e.code !== 'KeyL' || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
      if (document.querySelector('.universal-settings[open]')) return;
      const id = activeHudWindow(this);
      if (!id) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      import('./settingshudlayout.js').then(({ openWindowLayout }) => {
        if (activeHudLayout() === this && activeHudWindow(this) === id && !this.editing) openWindowLayout(this, id);
      });
    };
    addEventListener('keydown', this.key, true);
    this.reload();
  }
  reload() {
    this.positions = readHudPositions(this.mode, this.profile);
    this.refresh();
  }
  reset(scope) {
    writeHudPositions(this.mode, this.profile, scope, null);
    this.reload();
  }
  start(scope) {
    this.editing = true;
    this.positions = readHudPositions(this.mode, this.profile, undefined, scope);
    this.refresh();
  }
  finish(scope, patch) {
    if (patch) writeHudPositions(this.mode, this.profile, scope, patch);
    this.editing = false;
    this.reload();
  }
  original() {
    return this.bar?.commandDeck?.layout.presentation === 'original';
  }
  unmark(node) {
    delete node.dataset.hudPlaced;
    delete node.dataset.hudMirrored;
    node.style.removeProperty('--hud-place-x');
    node.style.removeProperty('--hud-place-y');
  }
  clearMarks() {
    for (const node of this.marks.keys()) this.unmark(node);
    this.marks.clear();
  }
  destroy() {
    const wasActive = activeHudLayout() === this, index = owners.indexOf(this);
    if (index >= 0) owners.splice(index, 1);
    removeEventListener('keydown', this.key, true);
    this.closeEditor?.();
    this.stop();
    if (wasActive) activeHudLayout()?.reload();
  }
  stop() {
    this.clearMarks();
    this.art?.clear();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (this.groups) {
      removeEventListener('resize', this.invalidate);
      document.removeEventListener('swr-hud-anchor', this.invalidate);
    }
    this.observer?.disconnect();
    this.sizes?.disconnect();
    this.observer = this.sizes = this.groups = null;
    this.watched = new Set();
  }
  // Use the painted mask rather than the transparent canvas rectangle to clamp a plate.
  plateBox(node, r) {
    const s = this.bar.solid;
    if (!s || !r) return null;
    if (this.mask !== s || this.maskCut !== s.cut) {
      this.mask = s;
      this.maskCut = s.cut;
      this.maskBounds = [null, null];
      const split = this.bar.plateTop ? s.cut : 0;
      for (let half = 0; half < 2; half++) {
        const start = half ? 0 : split, end = half ? split : s.mh;
        let l = s.mw, t = end, b = start, edge = 0;
        for (let y = start; y < end; y++) for (let x = 0; x < s.mw; x++) {
          if (!s.mask[y * s.mw + x]) continue;
          l = Math.min(l, x); edge = Math.max(edge, x + 1);
          t = Math.min(t, y); b = Math.max(b, y + 1);
        }
        if (edge > l && b > t) this.maskBounds[half] = [l * s.C, t * s.C, edge * s.C, b * s.C];
      }
    }
    const bounds = this.maskBounds[node === this.bar.plateTop ? 1 : 0];
    if (!bounds) return null;
    const [l, t, right, bottom] = bounds, k = this.bar.scale;
    return rect(r.left + l * k, r.top + t * k, (right - l) * k, (bottom - t) * k);
  }
  refresh() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (activeHudLayout() !== this || (!this.editing && !Object.keys(this.positions).length)) {
      if (this.groups) this.stop();
      return;
    }
    this.clearMarks();
    const groups = Object.fromEntries(Object.entries(hudPanelLabels).map(([id, label]) => [id, { label, entries: [], extents: [] }]));
    const known = new Set(), watch = new Set(this.root ? [this.root] : []);
    const root = this.root?.getBoundingClientRect(), k = this.bar?.scale || 1;
    const add = (id, node, { nested = false, art = false, extent = true } = {}) => {
      if (!node) return;
      watch.add(node);
      known.add(node);
      let box = visibleBox(node), anchor = box;
      if (nested && !box && root.height) {
        // Reserve space for authored slots even before a unit is selected.
        const [x, y, w, h] = ['left', 'bottom', 'width', 'height'].map(key => parseFloat(node.style[key]));
        if ([x, y, w, h].every(Number.isFinite) && w > 0 && h > 0)
          box = rect(root.left + x * k, root.bottom - (y + h) * k, w * k, h * k);
        if (id === 'selection') anchor = node.matches('.hslot,.galactic-build,.hqueue') ? box : null;
      }
      if (!nested && !box && !node.hidden && !node.classList.contains('hidden'))
        box = anchor = union([...node.children].map(visibleBox).filter(Boolean));
      groups[id].entries.push({ node, box, scale: nested ? k : 1, art });
      if (extent && anchor) groups[id].extents.push(anchor);
    };
    const resources = new Set([this.bar?.tPlanet, this.bar?.tTech, this.bar?.tPop, this.bar?.tCredits, this.bar?.tPopIcon, this.bar?.tCreditIcon]);
    const utilities = new Set([this.bar?.bHelp, this.bar?.bStory, this.bar?.bPause, this.bar?.bFast, this.bar?.bCamera]);
    for (const node of this.root?.children || []) {
      if (node.matches('.hud-faceplate-slice')) continue;
      if (!this.original()) {
        if (node.matches('.shared-command-deck')) add('command', node, { nested: true });
        else if (node.matches('.shared-command-context')) add('selection', node, { nested: true });
        else if (node.matches(radar)) add('radar', node, { nested: true });
        continue;
      }
      if (node.matches('.hlayer')) {
        for (const ability of node.children) add('selection', ability, { nested: true });
      } else if (node.matches(radar)) add('radar', node, { nested: true });
      else if (node.matches(selection)) add('selection', node, { nested: true });
      else if (resources.has(node)) add('resources', node, { nested: true });
      else if (utilities.has(node)) add('utilities', node, { nested: true });
      else if (node.matches('[data-component^="C_BUTTON"]')) add('orders', node, { nested: true });
      else {
        const id = node.matches('.htop') ? 'status' : 'command';
        add(id, node, { nested: true, art: node.matches('canvas.plate,canvas[data-layout-art]'), extent: !node.matches('canvas.plate') });
        if (node === this.bar.plate || node === this.bar.plateTop) {
          const box = this.plateBox(node, visibleBox(node));
          if (box) groups[id].extents.push(box);
        }
      }
    }
    for (const [id, selector] of Object.entries(external)) {
      if (this.mode === 'galaxy' && (id === 'reserves' || id === 'research')) continue;
      add(id, document.querySelector(selector));
    }
    if (this.mode === 'land') {
      for (const node of document.getElementById('hud')?.children || []) {
        if (node.matches(landSidebar)) add('battle-sidebar', node);
      }
    }
    for (const { node, id, label } of hudTargets(document, this.root, known, this.editing, this.positions)) {
      groups[id] ??= { label, entries: [], extents: [] };
      add(id, node);
    }
    for (const g of Object.values(groups)) g.box = union(g.extents);
    if (this.original()) this.art.sync(groups, this.positions, root, k, add);
    else this.art?.clear();
    if (this.original()) groups.command.box = union(['command', ...attached].map(id => groups[id].box).filter(Boolean));
    if (!this.groups) {
      this.watched = new Set();
      addEventListener('resize', this.invalidate);
      document.addEventListener('swr-hud-anchor', this.invalidate);
      this.observer = new MutationObserver(records => {
        const scopes = [document.body, this.root, this.bar?.abilityLayer, document.getElementById('hud'), ...Object.values(external).map(s => document.querySelector(s))];
        if (records.some(r => scopes.includes(r.target) && [...r.addedNodes, ...r.removedNodes].some(n => n.nodeType === 1 && !n.matches('.hud-faceplate-slice')))) this.invalidate();
      });
      this.observer.observe(document.body, { childList: true, subtree: true });
      this.sizes = new ResizeObserver(this.invalidate);
    }
    this.groups = groups;
    for (const node of this.watched) if (!watch.has(node)) this.sizes.unobserve(node);
    for (const node of watch) if (!this.watched.has(node)) this.sizes.observe(node);
    this.watched = watch;
    this.paint();
    this.onLayout?.();
  }
  ownerOf(id) {
    return this.original() && !this.positions[id] && attached.includes(id) ? 'command' : id;
  }
  paint() {
    for (const [id, group] of Object.entries(this.groups || {})) {
      const owner = this.ownerOf(id), value = this.positions[owner], box = this.groups[owner].box;
      const at = value && box && hudOrigin(value, box, innerWidth, innerHeight);
      for (const { node, scale, art, box: r } of group.entries) {
        if (!at) {
          if (this.marks.delete(node)) this.unmark(node);
          continue;
        }
        const flip = this.original() && at.topDocked && ['command', 'selection'].includes(owner);
        const x = (at.left - box.left) / scale;
        const y = (at.top - box.top + (flip && r ? box.top + box.bottom - r.top - r.bottom : 0)) / scale;
        const mirrored = flip && art, key = `${id},${x},${y},${mirrored}`;
        if (this.marks.get(node) === key) continue;
        this.marks.set(node, key);
        node.dataset.hudPlaced = id;
        node.toggleAttribute('data-hud-mirrored', mirrored);
        node.style.setProperty('--hud-place-x', `${x}px`);
        node.style.setProperty('--hud-place-y', `${y}px`);
      }
    }
  }
  place(id, value) {
    const first = !this.positions[id];
    if (value == null) delete this.positions[id];
    else this.positions[id] = value;
    if ((first || value == null) && this.original() && attached.includes(id)) this.refresh();
    else this.paint();
  }
  viewportBox(id) {
    const box = this.groups?.[id]?.box;
    if (!box) return null;
    const owner = this.ownerOf(id), value = this.positions[owner];
    if (!value) return box;
    const base = this.groups[owner].box;
    const { left, top, topDocked } = hudOrigin(value, base, innerWidth, innerHeight);
    const y = topDocked && owner === 'command' && this.original() ? base.bottom - box.bottom : box.top - base.top;
    return rect(left + box.left - base.left, top + y, box.width, box.height);
  }
}
