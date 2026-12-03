// Identity comes from the mounted object, never its icon filename or translated name.
// In particular two units can share a portrait, and an upgrade can reuse a ship icon.
import { db } from '../gamedata.js';
import { roles, symbols } from './tacticalsymbols.js';

// Shared class labels and the original 16×16 monochrome cuts (the Classic choice).
// The remastered art in holotableinsignia.js uses these same class IDs.
export const insignia = {
  infantry: ['Infantry', 'M3 2h3v7H3zm7 0h3v7h-3zM2 11h5v3H2zm7 0h5v3H9z'],
  vehicle: ['Vehicle', 'M3 4h7v2h4v2H2V6h1zM3 9h10l2 2-2 2H3l-2-2z'],
  walker: ['Walker', 'M2 3h10v5h-2l3 5h-3L7 8H6l-2 5H1l3-6H2z'],
  artillery: ['Artillery', 'M2 10l10-9 2 2-9 9zM2 12h10l2 2H1z'],
  aircraft: ['Aircraft', 'M7 1h2l1 5 5 4v2l-6-2v2l2 2H5l2-2v-2l-6 2v-2l5-4z'],
  structure: ['Building', 'M1 7l7-6 7 6v2h-2v5H9v-4H7v4H3V9H1z'],
  station: ['Space station', 'M6 1h4v3l2 2h3v4h-3l-2 2v3H6v-3l-2-2H1V6h3zm0 5v4h4V6z'],
  fighter: ['Fighter', 'M8 1l7 12-7-4-7 4z'],
  bomber: ['Bomber', 'M8 1l7 8v4l-7-4-7 4V9zM6 12h4v3H6z'],
  transport: ['Transport', 'M5 2h6l3 5v6H2V7zm0 6v3h6V8z'],
  corvette: ['Corvette', 'M1 6h9l5 2-5 3H1l2-2z'],
  frigate: ['Frigate', 'M8 1l7 11-7-4-7 4zm0 9 6 3v2l-6-2-6 2v-2z'],
  capital: ['Capital ship', 'M8 1l6 7-6-3-6 3zm0 6 6 3v2l-6-3-6 3v-2zm0 5 6 2v2l-6-2-6 2v-2z'],
  super: ['Supercapital', 'M8 1l7 13-7-3-7 3zm-1 5v4h2V6z'],
  hero: ['Hero', 'M8 1l2 4 5 1-3.6 3.5.8 5L8 12l-4.2 2.5.8-5L1 6l5-1z'],
  company: ['Company', 'M2 2h5v5H2zm7 0h5v5H9zm-7 7h5v5H2zm7 0h5v5H9z'],
  squadron: ['Squadron', 'M8 1l4 6H4zM4 8l4 6H0zm8 0 4 6H8z'],
  ship: ['Ship · unspecified class', 'M8 1l5 7-2 6H5L3 8z'],
  unit: ['Unit · unspecified class', 'M8 1l7 7-7 7-7-7zm0 4L5 8l3 3 3-3z']
};
const hulls = ['super', 'capital', 'cruiser', 'frigate', 'corvette', 'bomber', 'fighter', 'transport'];
// Closed vocabulary. Match whole authored class fields, never the unit's proper
// name, shape, cost, mass or anti-target masks (AntiHeavy is NOT a heavy unit).
const classRoles = {
  VEHICLE:'vehicle', TRACKED_VEHICLE:'tracked', WHEELED_VEHICLE:'wheeled', HOVER_VEHICLE:'hover', TANK:'tank', WALKER:'walker', ARTILLERY:'artillery', ANTI_AIR:'airDefense', AIR_DEFENSE:'airDefense',
  SPEEDER:'speeder', SPEEDER_BIKE:'speeder', SKIFF:'skiff', AIRCRAFT:'aircraft', AIRSPEEDER:'airspeeder', GUNSHIP:'gunship',
  INTERCEPTOR:'interceptor', FIGHTER:'fighter', BOMBER:'bomber', FB:'fighterBomber', FIGHTER_BOMBER:'fighterBomber', GUNBOAT:'gunboat',
  TRANSPORT:'transport', FREIGHTER:'freighter', CRUISER:'cruiser', BATTLECRUISER:'battlecruiser', CARRIER:'carrier', SSD:'super', STAR_DREADNOUGHT:'super',
  ENGINEER:'engineer', REGIMENT:'regiment',
  COMMANDO:'commando', ELITE_COMMANDO:'commando', RECON:'recon', SCOUT:'recon', PROBE:'recon', DROID:'droid', INF_DROID:'droid',
  INFANTRY:'infantry', TURRET:'turret', EMPLACEMENT:'turret',
  STRUCTURE_SECONDARY_DEFENSE:'defense', STRUCTURE_SECONDARY_CONSTRUCTION:'production', STRUCTURE_SECONDARY_ECONOMIC:'economy'
};
const tier = {LIGHT:1,SML:1,MEDIUM:2,MED:2,HEAVY:3,LRG:3,SUPERHEAVY:4,SUPER_HEAVY:4};
function designation(value) {
  const key = value.toUpperCase().trim().replace(/^.*(?:ENCYCLOPEDIA_CLASS_|LAND_CLASS_|SPACE_CLASS_|UNIT_CLASS_)/,'');
  if (key === 'INF_HEAVY') return ['infantry',3];
  if (Object.hasOwn(classRoles,key)) return [classRoles[key],0];
  const s = key.replace(/^SMALLCRAFT_/, '');
  const prefix = /^(SUPER_?HEAVY|LIGHT|MEDIUM|HEAVY|SML|MED|LRG)_(.+)$/.exec(s);
  const suffix = /^([A-Z_]+?)_?(LIGHT|MEDIUM|HEAVY)$/.exec(s);
  const role = classRoles[prefix ? prefix[2] : suffix ? suffix[1] : s];
  return [role, tier[prefix?.[1] || suffix?.[2]] || 0];
}
function weighted(role,grade) { return symbols[`${role}:${grade}`] ? `${role}:${grade}` : role; }
function armorGrade(t) {
  const a=t.str('Armor_Type').toUpperCase().replace(/_/g,'');
  const m=/^ARMOU?R(?:LAND|GROUND|G)?(?:(SUPERHEAVY|LIGHT|MEDIUM|HEAVY)VEHICLE|VEHICLE(SUPERHEAVY|LIGHT|MEDIUM|HEAVY|LT))$/.exec(a);
  return m ? tier[m[1] || m[2]] || 1 : 0;
}
// Cross-era detachments carry only this validated classification from their source
// DB. Never resolve a donor's unscoped name against the current mount.
const donors = new WeakMap(), cache = new WeakMap();
export function setDonorPortraitClass(t, key) {
  // An explicit empty class means the source deliberately left it unmarked.
  // Undefined means an older kit: classify its locally available fields instead.
  if (t && (key === '' || Object.hasOwn(symbols, key))) {
    donors.set(t, key);
    cache.delete(t);
  }
}
export function portraitClass(t) {
  if (!t || typeof t.ownCategories !== 'function') return '';
  if (!cache.has(t)) cache.set(t, classify(t, new Set()));
  return cache.get(t);
}
function classify(t, seen) {
  if (!t || seen.has(t)) return '';
  // Track ancestors only: two wrappers may legitimately reference the same leaf.
  seen = new Set(seen).add(t);
  const tag = t.tag.toLowerCase(),
    cats = t.ownCategories(),
    move = t.str('MovementClass').toUpperCase();
  const behavior = t.behaviors();
  const classField = t.str('Encyclopedia_Unit_Class').trim();
  if (/upgrade|projectile|ability|hardpoint|particle|planet|faction|death_clone/.test(tag) || cats.has('UPGRADE') || behavior.has('DUMMY_UPGRADE') || /^(UPGRADE_CLASS|TEXT_TOOLTIP_CLASS_INFORMATION)$/i.test(classField)) return '';
  if (donors.has(t)) return donors.get(t);
  if (/hero/.test(tag) || t.bool('Is_Named_Hero') || t.bool('Is_Generic_Hero') || ['HERO', 'LANDHERO', 'SPACEHERO', 'INFANTRYHERO', 'VEHICLEHERO', 'NONCOMBATHERO'].some(c => cats.has(c)))
    return 'hero';
  const [declared,grade] = designation(classField);
  if (declared === 'turret' && cats.has('WALL') && t.has('Land_Model_Name')) return 'defense';
  const site = /structure|starbase/.test(tag) || cats.has('STRUCTURE') || cats.has('SPACESTRUCTURE') ||
    ['DUMMY_GROUND_STRUCTURE','DUMMY_ORBITAL_STRUCTURE','DUMMY_STAR_BASE','DUMMY_GROUND_BASE'].some(b=>behavior.has(b));
  if (site && ['turret','defense','production','economy'].includes(declared)) return declared;
  if (site && /^TEXT_ENCYCLOPEDIA_CLASS_(DEFENSE|ECONOMY)$/i.test(t.str('Encyclopedia_Unit_Class'))) return /ECONOMY$/i.test(t.str('Encyclopedia_Unit_Class')) ? 'economy' : 'defense';
  if (cats.has('SPACESTRUCTURE')) return 'station';
  if (tag === 'starbase' || tag === 'spacestructure' || behavior.has('DUMMY_STAR_BASE') || behavior.has('DUMMY_ORBITAL_STRUCTURE'))
    return 'station';
  if (tag === 'groundstructure' || behavior.has('DUMMY_GROUND_STRUCTURE') || behavior.has('DUMMY_GROUND_BASE')) return 'structure';
  if (/structure/.test(tag) || cats.has('STRUCTURE'))
    return t.has('Space_Model_Name') && !t.has('Land_Model_Name') ? 'station' : 'structure';
  const hull = t
    .str('Ship_Class')
    .toLowerCase()
    .replace(/^class_/, '');
  const ground = /ground/.test(tag) || behavior.has('DUMMY_GROUND_COMPANY');
  const air = /^(FLYING|LANCET|BOMBINGRUN)$/.test(move) || ['AIR','AIRCRAFT','AIRGUNSHIP','AIRSPEEDER'].some(c=>cats.has(c));
  const transport = !ground ? 'transport' : air ? 'airlift' : 'landTransport';
  const mobile = /unit|infantry|vehicle|company|squadron|fighter|starship/.test(tag) || ground ||
    ['DUMMY_STARSHIP','DUMMY_SPACE_FIGHTER_SQUADRON'].some(b=>behavior.has(b)) ||
    ['VEHICLE','INFANTRY','AIR','FIGHTER','TRANSPORT'].some(c=>cats.has(c));
  const mobility = move.includes('WALKER') || cats.has('WALKERVEHICLE') ? 'walker' : move.includes('TRACKED') || cats.has('TRACKEDVEHICLE') ? 'tracked' : move.includes('WHEEL') || cats.has('WHEELEDVEHICLE') ? 'wheeled' : move.includes('HOVER') || cats.has('HOVERVEHICLE') ? 'hover' : 'vehicle';
  const armorRoles = ['vehicle','tank','walker','tracked','wheeled','hover'];
  const typed = declared === 'transport' ? transport : declared === 'vehicle' ? mobility : declared;
  // SmallVehicle/BigVehicle are size classes in AotR. AntiLight/AntiHeavy describe targets, never this unit.
  const weight = grade || (cats.has('SMALLVEHICLE') ? 1 : cats.has('BIGVEHICLE') ? 3 : armorGrade(t));
  const declaredKey = mobile && typed && !['turret','defense','production','economy'].includes(typed) ?
    weighted(typed,grade || (armorRoles.includes(typed) ? weight : 0)) : '';
  const company = t.list('Company_Units'),
    squad = t.list('Squadron_Units');
  if (company.length || squad.length) {
    const kinds = new Set([...new Set([...company, ...squad])].map(n => classify(db.type(n), seen)).filter(Boolean));
    if (kinds.has('hero')) return 'hero';
    if (typed === 'regiment' || cats.has('REGIMENT')) return 'regiment';
    const families = new Set([...kinds].map(k=>symbols[k].role));
    if (families.size > 1) return company.length ? 'company' : 'squadron';
    if (kinds.size === 1) {
      const [member] = kinds, family = symbols[member].role;
      // Ground carriers can fly: use the actual member's mobility with the wrapper's published grade.
      if (typed === 'landTransport' && family === 'airlift') return grade ? weighted(family,grade) : member;
      if (declaredKey && typed !== 'vehicle' && !(typed === family && !grade)) return declaredKey;
      if (typed === 'vehicle' && (armorRoles.includes(family) || ['speeder','skiff'].includes(family)) && grade) return weighted(family,grade);
      return member;
    }
    if (families.size === 1) return [...families][0]; // Mixed weights: do not advertise one member's weight for all.
  }
  if (declaredKey) return declaredKey;
  for (const cat of cats) {
    const [role, weight] = designation(cat);
    if (weight && role && roles[role][5]) return weighted(role === 'vehicle' ? mobility : role, weight);
  }
  if (cats.has('REGIMENT')) return 'regiment';
  if (cats.has('FREIGHTER')) return 'freighter';
  if (cats.has('SPEEDER')) return 'speeder';
  if (cats.has('CRUISER')) return 'cruiser';
  if (cats.has('SUPERCAPITAL')) return 'super';
  if (cats.has('AIRSPEEDER')) return 'airspeeder';
  if (cats.has('AIRGUNSHIP') || cats.has('GUNSHIP')) return 'gunship';
  const size = hulls.find(c => hull.startsWith(c));
  if (size) return size === 'transport' ? transport : size;
  for (const c of hulls) if (cats.has(c.toUpperCase())) return c === 'transport' ? transport : c;
  if (cats.has('ARTILLERY') || hull === 'artillery') return 'artillery';
  if (move.includes('WALKER') || hull === 'walker') return weighted('walker',weight);
  if (hull === 'tank') return weighted('tank',weight);
  if (air) return 'aircraft';
  if (cats.has('DROID')) return 'droid';
  if (move.includes('INFANTRY') || cats.has('INFANTRY')) return 'infantry';
  if (/vehicle/.test(tag) || cats.has('VEHICLE') || mobility !== 'vehicle') return weighted(mobility,weight);
  if (squad.length || behavior.has('DUMMY_SPACE_FIGHTER_SQUADRON')) return 'squadron';
  if (company.length || behavior.has('DUMMY_GROUND_COMPANY')) return 'company';
  if (/spaceunit|starship/.test(tag) || ['DUMMY_STARSHIP','SIMPLE_SPACE_LOCOMOTOR','STARSHIP_LOCOMOTOR','FIGHTER_LOCOMOTOR'].some(b=>behavior.has(b))) return 'ship';
  if (t.has('Land_Model_Name') && [...behavior,...t.list('LandBehavior')].some(b=>/^(?:WALKER|HOVER|WHEELED|TRACKED|INFANTRY)_LOCOMOTOR$/i.test(b))) return 'unit';
  if (/unit|infantry|vehicle|company|squadron/.test(tag)) return /infantry|vehicle|company|squadron/.exec(tag)?.[0] || 'unit';
  return '';
}
