import assert from 'node:assert/strict';
import { db, ObjType } from '../public/js/gamedata.js';
import { portraitClass, setDonorPortraitClass } from '../public/js/game/portraitclass.js';
import { roles, symbols } from '../public/js/game/tacticalsymbols.js';
import { dies } from '../public/js/game/databankglyphs.js';
import { pictures } from '../public/js/game/rolepictograms.js';
import { frames } from '../public/js/game/roleatlasframes.js';
import { precisionRoles } from '../public/js/game/precisionroles.js';
import { solidRoles } from '../public/js/game/solidroles.js';
import { TacticalPortraits, tacticalPortraitModel } from '../public/js/game/tactical-portrait.js';
assert.deepEqual(Object.keys(solidRoles).sort(),Object.keys(roles).sort());
assert.deepEqual(Object.keys(precisionRoles).sort(),Object.keys(roles).sort());
assert.deepEqual(frames, Object.keys(pictures).sort(), 'Rebake the artwork when the picture set changes');
assert.deepEqual(Object.keys(pictures).sort(),Object.keys(roles).sort());
assert.deepEqual(Object.keys(dies).sort(),Object.keys(roles).sort());
assert.equal(new Set(Object.values(dies)).size,Object.keys(roles).length);

function object(tag, name, fields = {}, parent = null) {
  const t = new ObjType(tag, name);
  t.parent = parent;
  for (const [k, v] of Object.entries(fields)) t.props.set(k.toLowerCase(), [v]);
  db.types.set(name.toUpperCase(), t);
  return t;
}
const gun = object('SpaceUnit', 'A', { Icon_Name: 'shared.tga', Ship_Class: 'Class_Corvette' }),
  soldier = object('GroundInfantry', 'B', { MovementClass: 'Infantry', Icon_Name: 'shared.tga' }),
  walker = object('GroundVehicle', 'C', { MovementClass: 'Walker', CategoryMask: 'Vehicle' }),
  structure = object('GameObject', 'D', { Behavior: 'DUMMY_ORBITAL_STRUCTURE' }),
  parent = object('Unit', 'E', { CategoryMask: 'BOMBER' });
assert.equal(portraitClass(gun), 'corvette');
assert.equal(portraitClass(soldier), 'infantry');
assert.equal(portraitClass(walker), 'walker');
assert.equal(portraitClass(structure), 'station');
assert.equal(portraitClass(object('SpaceUnit', 'E2', {}, parent)), 'bomber');
assert.equal(portraitClass(object('GroundCompany', 'F', { Company_Units: 'B,B' })), 'infantry');
assert.equal(portraitClass(object('GroundCompany', 'G', { Company_Units: 'B,C' })), 'company');
assert.equal(portraitClass(object('Squadron', 'H', { Squadron_Units: 'E2' })), 'bomber');
assert.equal(portraitClass(object('Squadron', 'I', { Squadron_Units: 'I' })), 'squadron');
assert.equal(portraitClass(object('HeroUnit', 'J', { MovementClass: 'Infantry' })), 'hero');
assert.equal(portraitClass(object('GroundCompany', 'K', { Company_Units: 'B,J' })), 'hero');
assert.equal(portraitClass(object('GroundStructure', 'L', { CategoryMask: 'Vehicle' })), 'structure');
for (const tag of ['UpgradeObject', 'Planet', 'Projectile', 'HardPoint', 'UnitAbility'])
  assert.equal(portraitClass(object(tag, tag, { CategoryMask: 'FIGHTER', Icon_Name: 'shared.tga' })), '');
assert.equal(portraitClass(null), '');
assert.equal(portraitClass(object('SpaceUnit', 'unspecified')), 'ship');
const cls = Encyclopedia_Unit_Class => ({ Encyclopedia_Unit_Class });
const ground = (name,fields) => object('GroundVehicle',name,fields);
const light=ground('Light',cls('TEXT_ENCYCLOPEDIA_CLASS_LIGHT_TANK'));
assert.equal(portraitClass(light),'tank:1');
assert.equal(portraitClass(object('GroundVehicle','Inherited',{},light)),'tank:1');
assert.equal(portraitClass(ground('Heavy',cls('TEXT_ENCYCLOPEDIA_CLASS_HEAVY_TANK'))),'tank:3');
assert.equal(portraitClass(ground('Armoured', {MovementClass:'Walker',Armor_Type:'Armor_Land_Vehicle_Super_Heavy'})),'walker:4');
assert.equal(portraitClass(ground('Ambiguous',{CategoryMask:'Vehicle | AntiHeavy', MovementClass:'LargeHover', Mass:'99999',Icon_Name:'Heavy_Tank.tga'})),'hover');
assert.equal(portraitClass(ground('Wheel',{MovementClass:'Wheeled',Armor_Type:'Armor_Ground_Vehicle_Medium'})),'wheeled:2');
assert.equal(portraitClass(ground('Tread',{MovementClass:'Tracked',...cls('AOTR_LAND_CLASS_SML_VEHICLE')})),'tracked:1');
assert.equal(portraitClass(ground('Generic',{CategoryMask:'Vehicle | AntiHeavy'})),'vehicle');
assert.equal(portraitClass(ground('Mod size',cls('AOTR_LAND_CLASS_MED_VEHICLE'))),'vehicle:2');
assert.equal(portraitClass(ground('Support',{...cls('TEXT_ENCYCLOPEDIA_CLASS_MEDIUM_ARTILLERY'), MovementClass:'Walker'})),'artillery:2');
assert.equal(portraitClass(object('GroundCompany','Mixed weights',{Company_Units:'Light,Heavy'})),'tank');
assert.equal(portraitClass(object('GroundCompany','Mixed hero',{Company_Units:'Light,J',...cls('LIGHT_TANK')})),'hero');
assert.equal(portraitClass(object('SpaceUnit','Inter',{Ship_Class:'fighter',...cls('TEXT_ENCYCLOPEDIA_CLASS_SMALLCRAFT_INTERCEPTORHEAVY')})),'interceptor:3');
assert.equal(portraitClass(object('SpaceUnit','Authored Cruiser',{Ship_Class:'frigate', CategoryMask:'Cruiser | AntiCapital'})),'cruiser');
assert.equal(portraitClass(object('GroundInfantry','HeavyInf',cls('AOTR_LAND_CLASS_INF_HEAVY'))),'infantry:3');
assert.equal(portraitClass(object('GroundStructure','Emplaced',cls('TEXT_ENCYCLOPEDIA_CLASS_TURRET'))),'turret');
assert.equal(portraitClass(ground('Lift',{MovementClass:'Lancet',...cls('HEAVY_TRANSPORT')})),'airlift:3');
assert.equal(portraitClass(object('GroundCompany','Lift company',{Company_Units:'Lift',...cls('HEAVY_TRANSPORT')})),'airlift:3');
assert.equal(portraitClass(object('GroundVehicle','Lock',{CategoryMask:'Upgrade',...cls('HEAVY_VEHICLE')})), '');
assert.equal(portraitClass(object('GameObject','Flavor text',cls('RECON'))), '');
for (const field of ['UPGRADE_CLASS','TEXT_TOOLTIP_CLASS_INFORMATION'])
  assert.equal(portraitClass(object('SpaceUnit', field,{...cls(field), Behavior:'DUMMY_STARSHIP'})), '');
assert.equal(portraitClass(object('SpaceUnit','Research',{Behavior:'DUMMY_UPGRADE'})), '');
assert.equal(portraitClass(object('MiscObject','Field emplacement',{...cls('TEXT_ENCYCLOPEDIA_CLASS_EMPLACEMENT'),CategoryMask:'Wall',Land_Model_Name:'sandbox.alo'})), 'defense');
const donor = object('SpaceUnit','Projected class',{Ship_Class:'Fighter'});
assert.equal(portraitClass(donor),'fighter');
setDonorPortraitClass(donor,'not-in-the-key');
assert.equal(portraitClass(donor),'fighter');
setDonorPortraitClass(donor,'');
assert.equal(portraitClass(donor),'');
assert(Object.values(symbols).every(({role})=>dies[role]));
// A child member's atlas art is only a placeholder for a formation with its
// own loose image. Check both the fallback and a late texture on a recycled slot.
const binder = new TacticalPortraits(), slot = { style: {}, dataset: {}, toggleAttribute() {} };
const recipe = { type: donor, name: 'authored.tga', memberAtlas: 'member.png', bodies: [], models: false };
let finish;
binder.texture = () => new Promise(resolve => { finish = resolve; });
binder.bind(slot, recipe);
assert.equal(slot.style.backgroundImage, 'url("member.png")');
finish('authored.png');
await Promise.resolve();
assert.equal(slot.style.backgroundImage, 'url("authored.png")');
assert.equal(slot.dataset.artSource, 'texture');
binder.bind(slot, { ...recipe, name:'missing.tga' });
finish('');
await Promise.resolve();
assert.equal(slot.style.backgroundImage, 'url("member.png")');
binder.bind(slot, { ...recipe, name:'late.tga' });
const late = finish;
binder.bind(slot, { type: gun, atlas: 'other.png' });
late('stale.png');
await Promise.resolve();
assert.equal(slot.style.backgroundImage, 'url("other.png")');
binder.dispose();

const fighter = object('SpaceUnit', 'Queue_Fighter', { Space_Model_Name: 'fighter.alo' });
const flight = object('Squadron', 'Queue_Flight', { Squadron_Units: fighter.name });
const wing = object('SpaceCompany', 'Queue_Wing', { Company_Units: flight.name });
const tank = object('GroundVehicle', 'Queue_Tank', { Land_Model_Name: 'tank.alo', MovementClass: 'Walker' });
const company = object('GroundCompany', 'Queue_Company', { Company_Units: tank.name });
assert.equal(tacticalPortraitModel(wing, false).file, 'fighter.alo');
assert.equal(tacticalPortraitModel(company, true).file, 'tank.alo');

let saved = '', bakes = 0;
const queue = new TacticalPortraits({
  url: () => saved,
  whenIdle: async () => {},
  prepare: async jobs => {
    bakes++;
    assert.equal(jobs[0].file, 'fighter.alo');
    saved = 'blob:saved-3d-still';
  }
});
const held = { style: {}, dataset: {} }, reused = { style: {}, dataset: {} };
const order = { type: wing, models: true, building: true, atlas: 'authored.png' };
queue.bind(held, order);
queue.bind(reused, order);
assert.equal(held.dataset.artSource, 'atlas', 'A cold queue tile keeps the native art until the still is ready');
queue.bind(reused, { type: gun, atlas: 'another.png' });
await queue.buildTail;
assert.equal(bakes, 1, 'Simultaneous queue tiles share one preparation');
assert.equal(held.dataset.artSource, 'prepared');
assert.equal(held.style.backgroundImage, 'url("blob:saved-3d-still")');
assert.equal(reused.style.backgroundImage, 'url("another.png")', 'Late stills cannot replace the next unit’s art');
queue.bind(reused, { type: wing, models: true, atlas: 'authored.png' });
assert.equal(reused.style.backgroundImage, held.style.backgroundImage, 'The roster can immediately reuse the same new saved still');
queue.dispose();
console.log('PASS: tactical roles, authored fallback, and shared queue/roster stills.');
