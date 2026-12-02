import { deckBindings } from './deckbindings.js';
import { keyOf, standardSurfaces, targetSelector } from './elementtargets.js';

export const geometryDefaults = { x: 0, y: 0, size: 100, opacity: 100 };
export const geometryRanges = { x: [-4096, 4096], y: [-4096, 4096], size: [20, 400], opacity: [10, 100] };
export const portableGeometry = new Map(
  [...deckBindings.keys()]
    .map(id => [id, keyOf('hud', id.toUpperCase())])
    .concat(standardSurfaces.map(k => ['panel-' + k, keyOf('surface', k)]))
);
const byItem = new Map([...portableGeometry].map(([f, k]) => [k, f]));
export const geometryKey = mode => 'swr-ui-geometry-v1-' + mode;
const privateKey = mode => 'swr-ui-private-geometry-v1-' + mode;
const isMode = m => ['space', 'land', 'galaxy'].includes(m);
export const validGeometry = v =>
  typeof v === 'string' &&
  /^-?\d{1,4},-?\d{1,4},\d{1,3},\d{1,3}$/.test(v) &&
  v.split(',').every((s, i) => {
    const [min, max] = Object.values(geometryRanges)[i];
    return +s >= min && +s <= max;
  });
const decode = s => Object.fromEntries(Object.keys(geometryDefaults).map((k, i) => [k, Number(s.split(',')[i])]));
function bag(storage, k) {
  try {
    const b = JSON.parse(storage.getItem(k));
    return new Map(Object.entries(b && typeof b === 'object' && !Array.isArray(b) ? b : {}));
  } catch {
    return new Map();
  }
}
export function readGeometry(mode, storage) {
  const items = new Map();
  if (!isMode(mode)) return items;
  try {
    storage ??= localStorage;
    for (const [k, v] of bag(storage, privateKey(mode)))
      if (k.length <= 4096 && !byItem.has(k) && validGeometry(v)) items.set(k, decode(v));
    for (const [f, v] of bag(storage, geometryKey(mode)))
      if (portableGeometry.has(f) && validGeometry(v)) items.set(portableGeometry.get(f), decode(v));
  } catch {}
  return items;
}
export function saveGeometry(mode, key, value, storage) {
  if (!isMode(mode) || typeof key !== 'string' || key.length > 4096) return;
  const str = Object.keys(geometryDefaults)
    .map(k => value?.[k] ?? geometryDefaults[k])
    .join(',');
  if (!validGeometry(str)) return;
  try {
    storage ??= localStorage;
    const f = byItem.get(key),
      k = f ? geometryKey(mode) : privateKey(mode),
      b = bag(storage, k);
    if (str === '0,0,100,100') b.delete(f || key);
    else b.set(f || key, str);
    if (b.size) storage.setItem(k, JSON.stringify(Object.fromEntries(b)));
    else storage.removeItem(k);
  } catch {}
  updateMode(mode);
}
export function clearGeometry(mode, storage) {
  if (!isMode(mode)) return;
  try {
    storage ??= localStorage;
    storage.removeItem(geometryKey(mode));
    storage.removeItem(privateKey(mode));
  } catch {}
  updateMode(mode);
}

let owners = [],
  runtime,
  preview;
// Materialize an untouched artwork mesh for drag preview without persisting a
// placeholder edit (cancel must not change either storage or the authored plate).
export function previewGeometry(mode, key) {
  if (activeGeometryMode() !== mode || runtime.items.has(key)) return () => {};
  const p = (preview = { mode, key });
  activate(mode);
  return () => {
    if (preview === p) {
      preview = null;
      updateMode(mode);
    }
  };
}
export const activeGeometryMode = () => owners.at(-1)?.mode;
export const liveGeometry = () => runtime?.items;
function updateMode(mode) {
  if (mode === activeGeometryMode()) activate(mode);
}
export function mountElementGeometry(mode) {
  const owner = { mode };
  owners.push(owner);
  if (runtime?.mode !== mode) activate(mode);
  return () => {
    owners = owners.filter(o => o !== owner);
    if (activeGeometryMode() !== runtime?.mode) activate(activeGeometryMode());
  };
}
// Add offsets and scale to the existing animation stack. Never rewrite native inline
// transforms/visibility, intercept clicks, or replace an element owned by a mod.
function activate(mode) {
  const previous = runtime?.items;
  runtime?.stop();
  runtime = null;
  if (!mode) return;
  const items = readGeometry(mode),
    effects = new Map(),
    rules = [];
  if (preview?.mode === mode && !items.has(preview.key)) items.set(preview.key, geometryDefaults);
  for (const [key, v] of items) {
    const selector = targetSelector(key);
    if (selector) rules.push({ key, selector, v });
  }
  let observer,
    frame = 0;
  const dirty = new Set();
  function attach(node, rule) {
    const { x, y, size, opacity } = rule.v,
      frames = {};
    if (x || y) frames.translate = `${x}px ${y}px`;
    if (size !== 100) frames.scale = String(size / 100);
    if (opacity !== 100) frames.filter = `opacity(${opacity / 100})`;
    if (!Object.keys(frames).length) return;
    const anim = node.animate([frames, frames], { duration: 1, fill: 'both', composite: 'add' });
    anim.pause();
    anim.currentTime = 0;
    const list = effects.get(node) || new Map();
    list.set(rule, anim);
    effects.set(node, list);
    node.dataset.geometryEdited = '';
    if (getComputedStyle(node).display === 'inline') node.dataset.layoutInline = '';
  }
  function scan(root) {
    for (const rule of rules) {
      for (const n of [...(root.matches?.(rule.selector) ? [root] : []), ...root.querySelectorAll(rule.selector)])
        if (!effects.get(n)?.has(rule)) attach(n, rule);
    }
  }
  function flush() {
    frame = 0;
    for (const [n, m] of effects) {
      for (const [r, a] of m)
        if (!n.isConnected || !n.matches(r.selector)) {
          a.cancel();
          m.delete(r);
        }
      if (!m.size) {
        delete n.dataset.geometryEdited;
        delete n.dataset.layoutInline;
        effects.delete(n);
      }
    }
    for (const r of dirty) if (r.isConnected) scan(r);
    dirty.clear();
  }
  if (rules.length) {
    scan(document.body);
    observer = new MutationObserver(records => {
      for (const m of records) {
        if (m.target.closest?.('.universal-settings')) continue;
        if (![...m.addedNodes, ...m.removedNodes].some(n => n.nodeType === 1)) continue;
        // Structural slots may change ordinal on insertion/removal. Search their parent,
        // but never scan the whole simulation document for one new top-level overlay.
        if (m.target === document.body) {
          for (const n of m.addedNodes) if (n.nodeType === 1) dirty.add(n);
        } else dirty.add(m.target);
      }
      if ((dirty.size || records.some(m => m.target === document.body && m.removedNodes.length)) && !frame)
        frame = requestAnimationFrame(flush);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
  runtime = {
    mode,
    items,
    stop() {
      observer?.disconnect();
      cancelAnimationFrame(frame);
      for (const [n, m] of effects) {
        for (const a of m.values()) a.cancel();
        delete n.dataset.geometryEdited;
        delete n.dataset.layoutInline;
      }
    }
  };
  window.dispatchEvent(new Event('swr-element-geometry'));
  for (const panel of document.querySelectorAll('.native-panel[data-layout-panel]')) {
    const changed = [...(panel.layoutArtNames || [])].some(n => {
      const key = keyOf('panel-art', panel.dataset.layoutPanel, n);
      return !!previous?.has(key) !== items.has(key);
    });
    if (changed) panel.dispatchEvent(new Event('swr-panel-geometry'));
  }
}
