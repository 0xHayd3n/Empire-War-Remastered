import assert from 'node:assert/strict';
import { companyOptions, instantForces, packArmy, unpackArmy } from '../public/js/game/instantforces.js';
import { COMBAT_KIT, guestRefs } from '../public/js/game/tacticalroster.js';
import { db, ObjType, guestObjects } from '../public/js/gamedata.js';
import { portraitClass } from '../public/js/game/portraitclass.js';
import { prepareDetachments } from '../public/js/game/skirmishdetachments.js';

const companyRows = [
  ['AA5_Company', 'A-A5 Transport'], ['AA5_Single_Basic_Company', 'A-A5 Transport'],
  ['AA5_Single_Trained_Assault_Company', 'A-A5 Transport'], ['AAC_Company', 'AAC-1 Missile Platform Company']
].map(([sourceUnit, label]) => ({ sourceUnit, label, name:`UXF_1770851727__Rebel__GROUP__${sourceUnit}` }));
assert.deepEqual(companyOptions(companyRows), [
  ['Default companies', ''],
  ['A-A5 Transport — AA5 Company', companyRows[0].name],
  ['A-A5 Transport — AA5 Single Basic Company', companyRows[1].name],
  ['A-A5 Transport — AA5 Single Trained Assault Company', companyRows[2].name],
  ['AAC-1 Missile Platform Company', companyRows[3].name]
]);
assert.equal(new Set(companyOptions([{ sourceUnit:'default', label:'Default companies', name:'default' }]).map(([label])=>label)).size, 2);

const faction = 'Rebel',
  revision = 'a'.repeat(64);
const profile = (id, revision, space) => ({
  id,
  revision,
  name: id,
  skirmishFactions: [faction],
  availability: { Rebel: { land: true, space, nativespace: true, nativeland: true } }
});
const sources = [profile('stock', 'stock', true), profile('123', revision, true), profile('124', revision, false)];
const kits = instantForces(sources, 'stock', [faction]);
const ref = { profile: '123', revision, faction },
  value = 'UXF_123__Rebel';
assert.equal(kits.resolve('land', ref), value);
assert.equal(kits.resolve('space', { ...ref, profile: '124' }), null);
assert.equal(kits.resolve('space', { ...ref, revision: 'b'.repeat(64) }), null);
assert.equal(kits.resolve('space', { profile: 'stock', revision: 'stock', faction }), 'Rebel');
// The Remake-shaped case: native space defaults, but land is offered only as
// a revision-pinned detachment from the very same battlefield host.
const self = profile('123', revision, true);
self.availability.Rebel.nativeland = false;
const remake = instantForces([self, sources[0]], '123', [faction]);
assert.equal(remake.localGround(faction), value);
assert.equal(remake.localGround('Unknown'), null, 'never silently pick a different source');
assert.equal(remake.resolve('space', ref), 'Rebel');
assert.equal(kits.localGround(faction), 'Rebel', 'retain the normal stock starting army');
assert.deepEqual(guestRefs([ref, ref]), [ref]);
assert.throws(() => guestRefs([ref, { ...ref, revision: 'x' }]));
let schema = COMBAT_KIT - 1,
  calls = 0;
globalThis.fetch = async url => {
  const request = new URL(url, 'http://localhost');
  if (request.pathname === '/api/mounted') return Response.json([{ workshop: ref.profile, packRevision: revision }]);
  calls++;
  const domain = request.searchParams.get('domain');
  return Response.json({
    id: ref.profile,
    revision,
    faction,
    domain,
    combatSchema: schema,
    roster: [
      { name: 'Wing', portraitClass: 'interceptor:3', members: ['Fighter'], cost: 60 },
      { name: 'Cruiser', portraitClass: 'carrier', body: 'Cruiser', members: [], cost: 90 }
    ],
    defs: {
      Fighter: { tag: 'SpaceUnit', portraitClass: 'interceptor:3', props: { ship_class: 'Fighter', projectile_types: 'Bolt' } },
      Bolt: { tag: 'Projectile', props: {} },
      Cruiser: { tag: 'SpaceUnit', props: { ship_class: 'Corvette' } },
      Retired: { tag: 'SpaceUnit', props: {} }
    },
    restoreBodies: ['Retired'],
    hp: {}
  });
};
await assert.rejects(kits.load('space', value), /older combat roster/);
schema = COMBAT_KIT;
await Promise.all([kits.load('space', value), kits.load('space', value)]);
await kits.load('space', 'Rebel');
assert.equal(calls, 2);
assert.deepEqual(
  kits.roster(value).map(x => [x.name, x.cost, x.cls]),
  [
    [value + '__GROUP__Wing', 60, 0],
    [value + '__Cruiser', 90, 3]
  ]
);
assert.deepEqual(kits.roster(value).map(r => r.portraitClass), ['interceptor:3','carrier']);
await Promise.all([kits.load('land', value), remake.load('land', remake.localGround(faction))]);
assert.deepEqual(kits.ground(value), [value + '__GROUP__Wing', value + '__GROUP__Cruiser']);
assert.deepEqual(remake.ground(value), kits.ground(value));
assert.deepEqual(
  kits.groundRoster(value).map(r => r.name),
  kits.ground(value)
);
assert.deepEqual(kits.ground(value, value + '__GROUP__Cruiser'), [value + '__GROUP__Cruiser']);
assert.deepEqual(kits.ground(value, 'UXF_124__Rebel__GROUP__Cruiser'), []);
assert.deepEqual(kits.ground('Rebel', value + '__GROUP__Cruiser'), []);
assert.deepEqual(
  Object.values(guestObjects).map(m => m.size),
  [0, 0, 0],
  'preview must not install objects'
);
// Restore previously saved scoped ships, without allowing them in a fresh draft.
const home = new ObjType('Faction', 'Empire');
home.props.set('is_playable', ['Yes']);
db.factions.set('EMPIRE', home);
const old = value + '__Retired';
const saved = {
  mode: 'space',
  teamFactions: [value, 'Empire'],
  players: [{ team: 0 }, { team: 1 }],
  skirmishRosters: [ref],
  instant: { armies: [[old], ['Native']] }
};
await assert.rejects(prepareDetachments(saved), /not provided/);
await prepareDetachments({ ...saved, restore: {} });
assert(db.type(old));
for (const [id,expected] of [['GROUP__Wing','interceptor:3'],['Fighter','interceptor:3'],['Cruiser','carrier']])
  assert.equal(portraitClass(db.type(value + '__' + id)),expected);
assert(!db.faction(value).detachment.roster.includes(old));
await assert.rejects(prepareDetachments(saved), /not provided/); // even after installation was cached
const body = new ObjType('SpaceUnit', 'Fighter'), bolt = new ObjType('Projectile', 'Bolt');
body.props.set('sfxevent_fire', ['Unit_Fire']);
bolt.props.set('land_model_name', ['MountedBolt.alo']);
bolt.props.set('projectile_sfxevent_detonate', ['Unit_Impact']);
db.types.set('FIGHTER', body);
db.types.set('BOLT', bolt);
const land = { ...saved, mode: 'land', instant: { groundArmies: [[value + '__GROUP__Wing'], ['Native']] } };
await prepareDetachments(land);
assert.equal(db.type(value + '__Bolt').str('Land_Model_Name'), '', 'an away kit must not borrow host projectile art');
// The mounted battle runs in its own page/worker scope, as does the installation cache.
const isolated = await import('../public/js/game/skirmishdetachments.js?test=local');
db.universalProfile = ref.profile;
await isolated.prepareDetachments(land);
assert.equal(db.type(value + '__Fighter').str('SFXEvent_Fire'), 'Unit_Fire');
assert.equal(db.type(value + '__Bolt').str('Land_Model_Name'), 'MountedBolt.alo');
assert.equal(db.type(value + '__Bolt').str('Projectile_SFXEvent_Detonate'), 'Unit_Impact');
const army = ['ship', 'ship', 'wing', 'ship'];
assert.deepEqual(unpackArmy(packArmy(army)), army);
assert.throws(() =>
  unpackArmy([
    ['ship', 4000],
    ['wing', 1]
  ])
);
console.log(
  'Instant guest choices: source identity, domain, revision, stale schema, retry, cache, prices, classes and non-installing preview OK'
);
