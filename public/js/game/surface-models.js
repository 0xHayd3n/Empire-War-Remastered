import { db } from '../gamedata.js';

// Presentation only. A miniature represents one mounted body; the strategic
// formation, tactical marker and order always keep their original identities.
const cache = { building: new WeakMap(), unit: new WeakMap() };
const empty = { files: [], bodies: [], file: '', kind: 'unit' };
const fileOf = t => t?.str('Land_Model_Name').trim() || '';
const marker = /(?:^|[\\/_-])(?:flag(?:_marker)?|banner|dummy|placeholder)(?:[_.-]|$)/i;

function infantry(t) {
  const cats = t.categories(),
    move = t.str('MovementClass');
  if (/vehicle|structure/i.test(t.tag) || cats.has('VEHICLE') || cats.has('STRUCTURE') || /walker|tracked|wheeled|hover|flying/i.test(move))
    return false;
  return /infantry/i.test(t.tag + ' ' + move) || cats.has('INFANTRY') || cats.has('INFANTRYHERO');
}

function formationMembers(type) {
  const leaves = new Map(),
    path = new Set();
  function visit(t, count) {
    if (!t || path.has(t)) return;
    path.add(t);
    const members = new Map();
    for (const n of t.list('Company_Units')) members.set(n, (members.get(n) || 0) + 1);
    const body = db.type(t.str('Unique_Ground_Unit').trim());
    if (members.size) {
      for (const [n, multiplicity] of members) visit(db.type(n), count * multiplicity);
    } else if (body && body !== t) {
      visit(body, count);
    } else if (/^(?:.*[\\/])?company_spawner(?:_vehicles\d*)?(?:\.lua)?$/i.test(t.str('Lua_Script').trim()) && /_spawner$/i.test(t.name)) {
      // The Company_Spawner scripts in Awakening and Remake map their own
      // type this way. Accept only a mounted formation with declared members.
      const team = db.type(t.name.replace(/_spawner$/i, '_Dummy'));
      if (team?.has('Company_Units')) visit(team, count);
    } else {
      const file = fileOf(t);
      if (file && !marker.test(file) && !/^(none|null)$/i.test(file)) leaves.set(t, (leaves.get(t) || 0) + count);
    }
    path.delete(t);
  }
  visit(type, 1);
  const hero = t => Number(t.bool('Is_Named_Hero') || t.categories().has('HERO'));
  // A named leader represents their team. Otherwise use the most numerous
  // member, breaking ties in the mod's order; keep alternatives for map art.
  return [...leaves.keys()].sort((a, b) => hero(b) - hero(a) || leaves.get(b) - leaves.get(a));
}

export function surfaceSubject(type, kind) {
  if (!type) return empty;
  const building = kind === 'building',
    stored = building ? cache.building : cache.unit;
  if (stored.has(type)) return stored.get(type);
  const subjects = building ? [db.type(type.str('Place_Other_Type_At_Every_Specific_Marker_Position')) || type] : formationMembers(type);
  // A political company may have no tactical actor but the mounted game can
  // still supply that exact character as a cinematic actor. Presentation only:
  // don't add the actor to the formation, production rules or campaign state.
  if (!building && !subjects.length && /^Mon_Mothma(?:_Team)?$/i.test(type.name)) {
    const actor = db.type('MOV_Mothma');
    if (fileOf(actor).toUpperCase() === 'MOV_MOTHMA.ALO') subjects.push(actor);
  }
  const files = [...new Set(subjects.map(fileOf).filter(Boolean))];
  const result = { files, bodies: subjects, file: files[0] || '', kind: building ? 'building' : subjects[0] && infantry(subjects[0]) ? 'infantry' : 'unit' };
  stored.set(type, result);
  return result;
}
export const surfaceModelBody = (type, kind, file) => surfaceSubject(type, kind).bodies.find(body => fileOf(body) === file);
export const surfaceModelFiles = (type, kind) => surfaceSubject(type, kind).files;
export const surfaceModel = (type, kind) => surfaceSubject(type, kind).file;
