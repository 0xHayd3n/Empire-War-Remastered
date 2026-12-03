// Serializable for Playwright: same checks against a live mounted DB and the
// original EaW archive. Find candidates independently of their badge or icon.
export async function auditPortraitRoster({ js, mounted = false }) {
  const { db, skirmishFactions } = await import(js + 'gamedata.js');
  const { portraitClass } = await import(js + 'game/portraitclass.js');
  const { symbols } = await import(js + 'game/tacticalsymbols.js');
  const candidates = new Set(), members = new Set(), products = new Set(), bad = [], gaps = [], roles = new Set();
  const unitTag = /^(?:groundinfantry|groundvehicle|groundcompany|spaceunit|squadron|starship|uniqueunit|herounit|genericherounit|herocompany|transportunit|landbombingunit|indigenous_unit|mobile_defense_unit|slave_unit|slavecompany|corvette|freighter|captureableship|underconstructionship|genericcommander(?:company)?|flagshipunit|skirmish(?:spaceunit|unit|squadron)|survivalspaceunit|groundwar(?:company|formation)|spacefauna|starbase|groundbase|groundstructure|spacestructure|groundbuildable|spacebuildable|secondarystructure|specialstructure|spaceturret|indigenous_structure|tactical_structure|tactical_capturable)$/i;
  const actorBehavior = /^(?:DUMMY_(?:GROUND_COMPANY|SPACE_FIGHTER_SQUADRON|STARSHIP|GROUND_STRUCTURE|ORBITAL_STRUCTURE|STAR_BASE|GROUND_BASE)|(?:STARSHIP|FIGHTER|SIMPLE_SPACE|WALKER|HOVER|WHEELED|TRACKED|INFANTRY)_LOCOMOTOR)$/i;
  const nonUnit = t => /upgrade|projectile|ability|hardpoint|particle|planet|faction|death_clone/i.test(t.tag) ||
    t.ownCategories().has('UPGRADE') || t.behaviors().has('DUMMY_UPGRADE') || /^(UPGRADE_CLASS|TEXT_TOOLTIP_CLASS_INFORMATION)$/i.test(t.str('Encyclopedia_Unit_Class').trim());
  const bodyOrGroup = t => ['Icon_Name','Land_Model_Name','Space_Model_Name','Company_Units','Squadron_Units'].some(k => t.has(k));
  for (const t of db.types.values()) {
    if (nonUnit(t)) {
      if (portraitClass(t)) bad.push(t.name);
      continue;
    }
    for (const field of ['Company_Units','Squadron_Units']) for (const name of t.list(field)) {
      const member = db.type(name);
      if (member && !nonUnit(member) && bodyOrGroup(member)) members.add(member);
    }
    // Retired, empty aliases and visuals masquerading as buildables aren't units.
    if (!bodyOrGroup(t) || (t.has('Death_Persistence_Duration') && !t.has('Icon_Name') && !t.has('Affiliation') && !t.behaviors().size && !t.has('LandBehavior') && !t.has('Tactical_Health'))) continue;
    if (/prop|cinematic|marker|^cin_|template|^container$|skydome/i.test(t.tag)) continue;
    if (unitTag.test(t.tag) || [...t.behaviors(), ...t.list('LandBehavior')].some(b => actorBehavior.test(b)) || t.has('Company_Units') || t.has('Squadron_Units')) candidates.add(t);
  }
  if (mounted) {
    // Check real purchasable fleet rows as well, even if we didn't recognize a
    // mod's XML tag, and even when a row doesn't resolve to a portrait texture.
    const { instantRoster } = await import(js + 'game/instantbattle.js');
    for (const faction of skirmishFactions()) for (const row of instantRoster(faction)) {
      if (!nonUnit(row.type)) products.add(row.type);
    }
  }
  for (const t of [...members, ...products]) candidates.add(t);
  let generic = 0, weighted = 0;
  for (const t of candidates) {
    const key = portraitClass(t);
    if (!Object.hasOwn(symbols, key)) { gaps.push([t.tag, t.name]); continue; }
    roles.add(key);
    if (key === 'unit' || key === 'ship') generic++;
    if (symbols[key].grade) weighted++;
  }
  if (!candidates.size || bad.length || gaps.length) throw Error(JSON.stringify({ total: candidates.size, unmarked: gaps.slice(0, 24), nonUnitsMarked: bad.slice(0, 12) }));
  return { total: candidates.size, generic, weighted, distinct: roles.size, members: members.size, ...(mounted ? { products: products.size } : {}) };
}
