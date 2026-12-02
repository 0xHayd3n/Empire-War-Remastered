// Portable layout values describe a position within the panel's available travel,
// not offsets from one mod's art or one monitor's resolution.
export const hudPanelLabels = Object.freeze({
  command: 'Command bar', radar: 'Minimap', selection: 'Unit selection and production',
  reserves: 'Reinforcements', research: 'Research and weather',
  allies: 'Allied heroes', enemies: 'Enemy heroes', status: 'Campaign status bar',
  resources: 'Planet and resources', orders: 'Unit orders', utilities: 'Battle controls',
  'battle-sidebar': 'Battle sidebar'
});
const modes = new Set(['space', 'land', 'galaxy']);
const max = 10000;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const hudPlacementKey = mode => `swr-hud-placement-v1-${mode}`;
const privateKey = (mode, profile) => `${hudPlacementKey(mode)}:${profile}`;
// Dynamic UI keys describe a mounted surface, never a selector or localized text.
export const validHudPanel = id => Object.hasOwn(hudPanelLabels, id) || /^(?:hud|window|overlay)-[\w-]{1,65}$/.test(id);
export function hudPanelKey(kind, token) {
  const clean = String(token).toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  if (clean.length <= 65) return `${kind}-${clean}`;
  let hash = 2166136261;
  for (const c of clean) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return `${kind}-${clean.slice(0, 55)}-${(hash >>> 0).toString(36)}`;
}
function readRecord(storage, key) {
  try {
    const record = JSON.parse(storage.getItem(key));
    return record && !Array.isArray(record) && typeof record === 'object' ? record : {};
  } catch { return {}; }
}
// Earlier builds exposed these parts of the land tool cluster individually.
// A saved placement now anchors the whole group, preferring its existing tools.
const sidebarAliases = ['hud-tactical-desk', 'hud-land-route-preview', 'hud-land-tactical-utility', 'hud-land-doctrine', 'hud-field-repair'];
function groupedPositions(mode, raw) {
  const result = Object.fromEntries(Object.entries(raw).filter(([id, v]) => validHudPanel(id) && validHudPosition(v)));
  if (mode === 'land') {
    const legacy = sidebarAliases.find(id => Object.hasOwn(result, id));
    if (legacy && !result['battle-sidebar']) result['battle-sidebar'] = result[legacy];
    for (const id of sidebarAliases) delete result[id];
  }
  return result;
}
const axis = pattern => `(?:${pattern}|0|[1-9]\\d{0,3}|10000)`;
const positionPattern = new RegExp(`^${axis('[lr]')},${axis('[tb]')}$`);
export const validHudPosition = value => typeof value === 'string' && positionPattern.test(value);

export function readHudPositions(mode, profile, storage, scope = 'effective') {
  function read(key) {
    try {
      return groupedPositions(mode, readRecord(storage ?? localStorage, key));
    } catch { return {}; }
  }
  if (!modes.has(mode)) return {};
  const shared = read(hudPlacementKey(mode));
  return scope === 'shared' ? shared : { ...shared, ...read(privateKey(mode, profile)) };
}

export function writeHudPositions(mode, profile, scope, patch, storage) {
  if (!modes.has(mode) || !['shared', 'profile'].includes(scope)) return;
  try {
    storage ??= localStorage;
    const key = scope === 'shared' ? hudPlacementKey(mode) : privateKey(mode, profile);
    const raw = patch ? { ...groupedPositions(mode, readRecord(storage, key)), ...patch } : {};
    const result = groupedPositions(mode, raw);
    if (Object.keys(result).length) storage.setItem(key, JSON.stringify(result));
    else storage.removeItem(key);
  } catch { /* preference storage may be disabled */ }
}

const travel = (extent, size) => Math.max(0, extent - size);
function encodeAxis(at, room, near, far, snap) {
  if (!room) return '0';
  const pos = clamp(at, 0, room);
  if (snap && Math.min(pos, room - pos) <= Math.min(18, room / 3)) return pos <= room / 2 ? near : far;
  return String(Math.round(max * pos / room));
}
export const hudPositionAt = (left, top, box, width, height, snap = true) => [
  encodeAxis(left, travel(width, box.width), 'l', 'r', snap),
  encodeAxis(top, travel(height, box.height), 't', 'b', snap)
].join(',');

export function hudOrigin(value, box, width, height) {
  const [x, y] = value.split(',');
  const onAxis = (token, room, near, far) => token === near ? 0 : token === far ? room : room * Number(token) / max;
  return {
    left: onAxis(x, travel(width, box.width), 'l', 'r'),
    top: onAxis(y, travel(height, box.height), 't', 'b'),
    topDocked: y === 't'
  };
}
