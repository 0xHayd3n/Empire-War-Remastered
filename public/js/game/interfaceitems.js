import { deckBindings } from './deckbindings.js';

const modes = new Set(['land', 'space', 'galaxy']);
export const commonItemKey = mode => `swr-ui-commands-v1-${mode}`;
const localKey = mode => `swr-ui-items-v1-${mode}`;
const validName = s => typeof s === 'string' && !!s.length && s.length <= 180 && !/[\u0000-\u001f]/.test(s);
export const itemKey = (kind, ...names) => JSON.stringify([kind, ...names.map(n => n.toUpperCase())]);
function parts(key) {
  try {
    const p = JSON.parse(key);
    if (
      Array.isArray(p) &&
      ['hud', 'dialog', 'field'].includes(p[0]) &&
      p.length === (p[0] === 'field' ? 3 : 2) &&
      p.slice(1).every(validName)
    )
      return p;
  } catch {}
  return [];
}
export const validCommandChoice = v => ['mark', 'pin', 'strip'].includes(v);
const valid = (kind, v) =>
  kind === 'hud' ? validCommandChoice(v) : (kind === 'dialog' ? ['small', 'large', 'center', 'left', 'right'] : ['mark']).includes(v);
function entries(storage, key) {
  try {
    const obj = JSON.parse(storage.getItem(key));
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return Object.entries(obj);
  } catch {}
  return [];
}
export function readItems(mode, storage) {
  const items = new Map();
  if (!modes.has(mode)) return items;
  try {
    storage ??= localStorage;
    for (const [k, v] of entries(storage, localKey(mode))) {
      const [kind] = parts(k);
      if (kind && valid(kind, v)) items.set(k, v);
    }
    for (const [k, v] of entries(storage, commonItemKey(mode))) if (deckBindings.has(k) && valid('hud', v)) items.set(itemKey('hud', k), v);
  } catch {}
  return items;
}
export function saveItem(mode, key, value, storage) {
  const [kind, id] = parts(key);
  if (!modes.has(mode) || !kind || (value !== 'default' && !valid(kind, value))) return;
  const common = kind === 'hud' && deckBindings.has(id.toLowerCase()),
    bucket = common ? commonItemKey(mode) : localKey(mode),
    field = common ? id.toLowerCase() : key;
  try {
    storage ??= localStorage;
    const bag = new Map(entries(storage, bucket));
    if (value === 'default') bag.delete(field);
    else bag.set(field, value);
    if (bag.size) storage.setItem(bucket, JSON.stringify(Object.fromEntries(bag)));
    else storage.removeItem(bucket);
  } catch {}
}
export function resetItems(mode, storage) {
  if (!modes.has(mode)) return;
  try {
    storage ??= localStorage;
    storage.removeItem(commonItemKey(mode));
    storage.removeItem(localKey(mode));
  } catch {}
}
// CSS reaches controls created later by the game without observing the simulation,
// reparenting script-owned hit regions, or ever overriding hidden/disabled state.
export function markedControlsCSS(items) {
  const rules = [];
  for (const [key, v] of items) {
    if (v !== 'mark') continue;
    const [kind, a, b] = parts(key);
    if (!a) continue;
    const q = CSS.escape(a),
      selector =
        kind === 'field'
          ? `.dlg[data-layout-dialog="${q}" i] [data-id="${CSS.escape(b)}" i]`
          : `:is(:is(#hud,.native-panel,.script-shell,.tactical-weapon-hud) :is([data-component="${q}" i],[data-control="${q}" i]),.script-shell[data-control="${q}" i])`;
    rules.push(`${selector}:not(:focus-visible) { outline: 2px solid var(--brief-amber, #e4b776) !important; outline-offset:-2px; }`);
  }
  return rules.join('\n');
}
