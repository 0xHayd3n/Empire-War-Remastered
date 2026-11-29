import { db } from '../gamedata.js';
import { typeIcon } from './nativepanel.js';
import { surfaceModel } from './surface-models.js';
import { portraitClass } from './portraitclass.js';
import { portraitClassLabel } from './portraitbadge.js';

// These are identifiers on the *permitted structure*, not an interpretation of
// a marker's editor model, its icon filename, or its translated display name.
const families = [
  ['tower', /^(?:(?:E|R|U|MINOR|TEMPLATE)_)?(?:GROUND_)?TURBOLASER_TOWER(?:_(?:BUILD_PAD|REPUBLIC|CIS))?$/],
  ['shutter', /^(?:(?:EMPIRE|REBEL|UNDERWORLD|MINOR|TEMPLATE)_)?GROUND_SHUTTER_SHIELD(?:_BUILD_PAD)?$/],
  ['shield', /^(?:(?:E|R|U|P|MINOR|TEMPLATE)_)?(?:SMALL_)?(?:GROUND_)?(?:BASE|UMBRELLA)_SHIELD(?:_(?:PRIMARY|SECONDARY|SMALL))?(?:_BUILD_PAD)?$/],
  ['power', /^POWER_GENERATOR(?:_(?:E|R|P|U|MINOR|TEMPLATE))?(?:_BUILD_PAD)?$/]
];
function family(type) {
  const seen = new Set();
  for (let t = type; t && !seen.has(t); t = t.parent) {
    seen.add(t);
    const match = families.find(([,pattern]) => pattern.test(t.name.toUpperCase()));
    if (match) return match[0];
  }
  return '';
}
const cache = new WeakMap();
const display = t => t && (db.t(t.str('Text_ID')) || t.name.replaceAll('_', ' '));
export function padReservation(markerType, faction) {
  let byFaction = cache.get(markerType);
  if (!byFaction) cache.set(markerType, byFaction = new Map());
  const own = String(faction).toUpperCase();
  if (byFaction.has(own)) return byFaction.get(own);
  const groups = new Map(), targets = markerType.list('Marker_For_Specific_Object_Type');
  for (const id of targets) {
    const type = db.type(id);
    if (!type) continue; // A disabled/absent mod alias is not a permitted build in this mount.
    const name = display(type),
      file = surfaceModel(type, 'building'), icon = typeIcon(type),
      className = db.text.get(type.str('Encyclopedia_Unit_Class').trim().toUpperCase()) || portraitClassLabel(type),
      symbol = family(type),
      key = JSON.stringify([name, file.toUpperCase(), icon.toUpperCase(), className, portraitClass(type), symbol]);
    let item = groups.get(key);
    if (!item) groups.set(key, item = { type, ids: [], name, file, icon, className, symbol, factions: new Set(), mine: false });
    if (!item.ids.includes(id)) item.ids.push(id);
    for (const f of type.list('Affiliation')) {
      item.mine ||= f.toUpperCase() === own;
      item.factions.add(display(db.faction(f)) || f);
    }
  }
  // Keep every authored alternative. Identical art/name/class from several
  // factions takes one row; distinct variants stay separate even if names match.
  const choices = [...groups.values()].sort((a,b) => Number(b.mine) - Number(a.mine));
  const kinds = new Set(choices.map(c => c.symbol));
  const symbol = kinds.size === 2 && kinds.has('shutter') && kinds.has('shield') ? 'shieldPair' :
    kinds.size === 1 && choices[0].symbol || 'reserved';
  const info = targets.length ? { choices, symbol, label: [...new Set(choices.map(c => c.name))].join(', ') || 'Structure definition unavailable' } : null;
  byFaction.set(own, info);
  return info;
}
