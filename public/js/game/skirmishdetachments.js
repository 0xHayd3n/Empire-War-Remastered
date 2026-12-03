// An away seat is a small, battle-local detachment. The host owns the TED,
// economy, production buildings and AI; a source supplies combatants and art,
// never campaign/Lua logic. Guest IDs cannot shadow a host type or TED CRC.
import { db, ObjType, guestObjects, skirmishFactions, skirmishStation } from '../gamedata.js';
import { setDonorPortraitClass } from './portraitclass.js';
import { activeLanguage } from '../language.js';
import { loadContent } from '../content.js';
import { factionKey, guestRefs, readDetachment, productName, productCost, openingProducts } from './tacticalroster.js';
export { factionKey };
const keys = ['types', 'factions', 'hardpoints'];
let installed = '',
  labels = [];
export async function prepareDetachments(setup, { restoring = !!setup.restore } = {}) {
  const refs = setup.skirmishRosters || [],
    domain = setup.mode;
  if (!Array.isArray(refs) || refs.length > 100 || (refs.length && (!['space', 'land'].includes(domain) || setup.net || setup.campaign)))
    throw Error('Invalid standalone tactical detachments.');
  const sources = guestRefs(refs),
    key = JSON.stringify([sources, domain, !!setup.instant, activeLanguage]);
  const kits = await Promise.all(sources.map(ref => readDetachment(ref, domain, activeLanguage)));
  if (setup.instant && kits.length) {
    const armies = domain === 'land' ? setup.instant.groundArmies : setup.instant.armies;
    for (const [i, p] of setup.players.entries()) {
      const side = p.skirmishFaction || setup.teamFactions[p.team];
      const kit = kits.find(k => factionKey(k.id, k.faction) === side);
      if (!kit && !side?.startsWith('UXF_')) continue;
      const allowed = new Set(kit?.roster.map(r => productName(kit, r)));
      if (restoring && kit) for (const body of kit.restoreBodies || []) allowed.add(side + '__' + body);
      if (!armies?.[i]?.length || !armies[i].every(n => allowed.has(n))) throw Error('A selected army is not provided by its faction.');
    }
  }
  if (key === installed) return;
  const next = { types: new Map(), factions: new Map(), hardpoints: new Map(), text: new Map() };
  // Compiled kits cannot reference arbitrary assets from a different mount.
  // A standalone land detachment from this exact pack can safely reuse its
  // authored sound events and projectile art through the normal host VFS.
  const localLand = setup.instant && domain === 'land' && kits.some(k => k.id === db.universalProfile)
    ? (await loadContent()).mods : [];
  const mount = localLand.length === 1 && localLand[0].source === 'mounted' ? localLand[0] : null;
  const content = domain === 'space' && kits.some(k => k.id === db.universalProfile) ? await loadContent() : null;
  for (const k of kits) {
    const exactSpaceMount = !!content && k.id === db.universalProfile && content.mods.some(m =>
      m.source === 'mounted' && m.workshop === k.id && m.packRevision === k.revision);
    install(k, next, !!setup.instant, mount?.workshop === k.id && mount.packRevision === k.revision, exactSpaceMount);
  }
  for (const k of keys) guestObjects[k] = next[k];
  for (const k of labels) db.text.delete(k);
  for (const [id, text] of next.text) db.text.set(id, text);
  labels = [...next.text.keys()];
  installed = key;
}
const unitMedia = [
  'SFXEvent_Fire', 'SFXEvent_Select', 'SFXEvent_Move', 'SFXEvent_Attack', 'SFXEvent_Die',
  'SFXEvent_Engine_Idle_Loop', 'SFXEvent_Engine_Moving_Loop'
];
const shotMedia = [
  'SFXEvent_Fire', 'Land_Model_Name', 'Space_Model_Name', 'Projectile_Custom_Render', 'Projectile_Length', 'Projectile_Width',
  'Projectile_Texture_Slot', 'Projectile_Laser_Color', 'Projectile_Object_Creation_Particle', 'Projectile_Object_Detonation_Particle',
  'Projectile_Ground_Detonation_Particle', 'Projectile_Lifetime_Detonation_Particle', 'Projectile_SFXEvent_Detonate',
  'Projectile_SFXEvent_Detonate_Reduced_By_Armor'
];

function install(k, next, instant, localMedia, localSpaceVoice) {
  const side = factionKey(k.id, k.faction),
    root = side + '__',
    art = `UXA${k.id}_${k.revision}__`,
    domain = k.domain;
  const add = (bucket, tag, name, label) => {
    const t = new ObjType(tag, name);
    next[bucket].set(name.toUpperCase(), t);
    const id = ('TEXT_' + name).toUpperCase();
    if (label) {
      next.text.set(id, label);
      set(t, 'Text_ID', id);
    }
    return t;
  };
  const set = (t, key, value) => t.props.set(key.toLowerCase(), [String(value)]);
  const host = instant ? skirmishFactions()[0] : skirmishFactions().find(f => skirmishStation(f));
  if (!host) throw Error('No host tactical faction.');
  const faction = add('factions', 'Faction', side, k.label);
  faction.parent = db.faction(host);
  faction.detachment = { profile: k.id, faction: k.faction, revision: k.revision, host, domain, roster: [] };
  // This synthetic faction inherits facilities, never the host's map/UI tint.
  for (const key of ['Color', 'Display_Font_Color', 'Big_Fleet_Color', 'Selection_Blob_RGBA']) set(faction, key, k.color || '160,160,160');
  for (const field of [
    'Standalone_Space_Maps_Special_Weapon_A',
    'Standalone_Space_Maps_Special_Weapon_B',
    'Space_Skirmish_AI_Default_Forces',
    'Land_Skirmish_AI_Default_Forces'
  ])
    set(faction, field, '');
  function convert(name, def, bucket) {
    const t = add(bucket, def.tag, root + name, def.label);
    set(t, 'Affiliation', side);
    for (const [key, val] of Object.entries(def.props)) {
      if (key.endsWith('_model_name') || key === 'land_model_anim_override_name') set(t, key, art + val);
      else if (['projectile_types', 'hardpoints', 'fire_projectile_type'].includes(key))
        set(
          t,
          key,
          val
            .split(',')
            .map(n => root + n)
            .join(',')
        );
      else set(t, key, val);
    }
    if (localMedia || localSpaceVoice && bucket === 'types' && !/^Projectile$/i.test(def.tag)) {
      const original = db[bucket].get(name.toUpperCase());
      const fields = localMedia ? (/^Projectile$/i.test(def.tag) ? shotMedia : unitMedia) : ['SFXEvent_Select', 'SFXEvent_Fleet_Select'];
      for (const field of fields) if (original?.has(field)) set(t, field, original.str(field));
    }
    t.sourceUnit = name;
    if (bucket === 'types') setDonorPortraitClass(t, def.portraitClass);
    return t;
  }
  for (const [name, d] of Object.entries(k.defs)) convert(name, d, 'types');
  for (const [name, d] of Object.entries(k.hp)) convert(name, d, 'hardpoints');
  const products = faction.detachment.roster;
  for (const r of k.roster) {
    const wrapper = domain === 'land' || r.members.length;
    let t;
    if (wrapper) {
      t = add('types', domain === 'land' ? 'GroundCompany' : 'Squadron', productName(k, r), r.label);
      set(
        t,
        domain === 'land' ? 'Company_Units' : 'Squadron_Units',
        (r.members.length ? r.members : [r.body]).map(n => root + n).join(',')
      );
    } else t = next.types.get(productName(k, r).toUpperCase());
    t.sourceUnit = r.name;
    if (domain === 'land' && localMedia) {
      // This is an alias for a unit from the active pack. Its original landing
      // transport and animations already belong to this VFS and can be shared.
      const transport = db.types.get(r.name.toUpperCase())?.list('Company_Transport_Unit')[0];
      if (transport && db.type(transport)) set(t, 'Company_Transport_Unit', transport);
    }
    setDonorPortraitClass(t, r.portraitClass);
    set(t, 'Affiliation', side);
    set(t, 'Tactical_Build_Cost_Multiplayer', productCost(r));
    set(t, 'Tactical_Build_Time_Seconds', Math.max(2, Math.min(60, r.time || 8)));
    products.push(t.name);
  }
  const start = openingProducts(k);
  set(faction, domain + '_Skirmish_AI_Default_Forces', start.join(','));
  if (domain === 'space' && !instant) {
    const base = skirmishStation(host),
      station = add('types', base.tag, root + 'STATION', k.label + ' · Skirmish station');
    station.parent = base;
    set(station, 'Affiliation', side);
    set(station, 'Next_Level_Base', '');
    set(station, 'Tactical_Buildable_Objects_Multiplayer', [side, ...products].join(','));
    for (let i = 0; i < 6; i++) for (const prefix of ['Starting', 'Reserve']) set(station, prefix + '_Spawned_Units_Tech_' + i, '');
    faction.detachment.station = station;
  }
}
