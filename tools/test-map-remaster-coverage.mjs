import assert from 'node:assert/strict';
import { coverage } from './remaster/coverage.mjs';
import { fingerprint, makeQueue } from './remaster/survey.mjs';
import { annotate } from './remaster/decisions.mjs';

const eaw = { key: 'eaw', edition: 'eaw', order: [] };
const stack = { key: '22,11', edition: 'foc', order: ['22', '11'] };
const endor = 'DATA\\ART\\MAPS\\_MP_LAND_ENDOR.TED';
const mission = 'DATA\\ART\\MAPS\\MISSIONS\\EM01.TED';
const orbit = 'DATA\\ART\\MAPS\\_MP_SPACE_PLANET_ENDOR_01.TED';
const ted = 'baf81f94d782a6aed6237262071b845ae70429d90f526c054f468768b8b04cf3';
const make = (scope, path, hash = ted) => {
  const identity = { edition: scope.edition, order: scope.order, path, ted: hash, slots: [] };
  return { id: fingerprint(identity), scope, identity, domain: 'land' };
};
const job = make(eaw, endor),
  mod = make(stack, endor);
const jobs = new Map([job, mod].map(j => [j.id, j]));
const read = id => jobs.get(id);
const map = (key, domain = 'land', headerEligible = true) => ({ key, domain, headerEligible });
const catalog = {
  format: 1,
  scopes: [
    { scope: eaw, maps: [map(endor), map(mission, 'land', false), map(orbit, 'space')] },
    { scope: stack, maps: [map(endor)] }
  ]
};
const plan = {
  format: 1,
  queue: [],
  scopes: [
    { scope: eaw, jobs: [job.id] },
    { scope: stack, jobs: [mod.id] }
  ]
};
const r = coverage(catalog, plan, read, [
  { id: '11', name: 'Parent' },
  { id: '33', name: 'Unscoped add-on' }
]);
assert.deepEqual(r.totals, { land: 3, space: 1, unknown: 0, bound: 1, backlog: 1, unplanned: 1 });
assert.deepEqual(
  r.scopes.flatMap(s => s.maps.map(m => [m.state, m.route])),
  [
    ['existing-legacy-binding', 'instant-land'],
    ['unplanned', 'mission-or-custom'],
    ['space-workflow', 'space'],
    ['land-backlog', 'exact-workshop-order']
  ]
);
assert.deepEqual(r.installedOutsideCatalog, [{ id: '33', name: 'Unscoped add-on' }]);
const changed = make(eaw, endor, 'f'.repeat(64));
const changedPlan = { ...plan, scopes: [{ scope: eaw, jobs: [changed.id] }, plan.scopes[1]] };
assert.equal(coverage(catalog, changedPlan, id => (id === changed.id ? changed : read(id))).totals.bound, 0);
assert.throws(
  () => coverage(catalog, plan, id => ({ ...read(id), identity: { ...read(id).identity, order: ['11', '22'] } })),
  /does not match plan scope/
);
assert.throws(() => coverage({ ...catalog, scopes: catalog.scopes.slice(0, 1) }, plan, read), /missing from catalog/);
assert.throws(
  () => coverage(catalog, { ...plan, scopes: [{ scope: eaw, jobs: [job.id, job.id] }, plan.scopes[1]] }, read),
  /Duplicate plan map/
);
const grit='a'.repeat(64), bump='b'.repeat(64), differentBump='c'.repeat(64);
const sample=(scope,name,normal=bump)=>{
  const pair=`${grit}:${normal}`, j=make(scope,`DATA\\ART\\MAPS\\${name}.TED`);
  j.identity.slots=[[2,'GRIT.DDS',grit,'GRIT_BUMP.DDS',normal]];j.id=fingerprint(j.identity);
  j.slots=[{index:2,vertices:20,pair,texture:{name:'GRIT.DDS'}}];
  return j;
};
const representative=sample(eaw,'PASTURE'), quiet=sample(eaw,'BARE_HEATH'), incompatible=sample(stack,'PASTURE',differentBump);
const all=[representative,quiet,incompatible];
const donor={id:'fan-gravel',colorHash:'d'.repeat(64),surfaceHash:'e'.repeat(64),tileMeters:4};
const trial={format:1,pair:representative.slots[0].pair,decision:'candidate',donor,reason:'Useful contrast at the edge of short pasture.',
  example:{job:representative.id,edition:eaw.edition,order:eaw.order,slot:2},palette:'olive',planting:'short-sward',approval:true};
for(const j of all)annotate(j,[trial],[donor]);
assert.equal(representative.slots[0].reviews[0].decision,'candidate');
assert.deepEqual(quiet.slots[0].reviews,[{state:'research-only',donor:'fan-gravel',example:representative.id}]);
assert.deepEqual(incompatible.slots[0].reviews,[]);
const sameBytesWorkshop=sample(stack,'OTHER'); annotate(sameBytesWorkshop,[trial],[donor]);
assert.deepEqual(sameBytesWorkshop.slots[0].reviews,[]);
annotate(quiet,[trial],[{...donor,tileMeters:2}]);assert.deepEqual(quiet.slots[0].reviews,[]);
const cp={format:1,queue:makeQueue(all),scopes:[{scope:eaw,jobs:[representative.id,quiet.id]},{scope:stack,jobs:[incompatible.id]}]};
assert.deepEqual(cp.queue.find(q=>q.maps===2).jobs,[representative.id,quiet.id]);
const cc={format:1,scopes:[{scope:eaw,maps:[map(representative.identity.path),map(quiet.identity.path)]},{scope:stack,maps:[map(incompatible.identity.path)]}]};
const reader=id=>all.find(j=>j.id===id);
const row=(j,role,state,reason,receipt,impact,uncertainty,sharedRisk)=>({job:j.id,role,state,reason,receipt,
  priority:{impact,uncertainty,sharedRisk},next:'Mount this exact job before any release decision.'});
const cohort={format:1,cases:[row(quiet,'exception','retained','reference','quiet-receipt',1,1,1),
  row(incompatible,'exception','blocked','unsupported-mount','mount-receipt',3,3,3),
  row(representative,'representative','retained','playability','stock-receipt',3,2,2)]};
const reduced=coverage(cc,cp,reader,[],cohort);
assert.equal(reduced.cohort.kind,'research-only');
assert.deepEqual(reduced.cohort.cases.map(x=>[x.job,x.reason,x.receipt]),[[incompatible.id,'unsupported-mount','mount-receipt'],[representative.id,'playability','stock-receipt'],[quiet.id,'reference','quiet-receipt']]);
assert.equal(reduced.totals.bound,0);
assert(!JSON.stringify(reduced.cohort).includes('olive'));
for(const invalid of [{...cohort,cases:cohort.cases.map(x=>({...x,receipt:'same-receipt'}))},
  {...cohort,cases:cohort.cases.map(x=>x.job===incompatible.id?{...x,job:'f'.repeat(64)}:x)},
  {...cohort,cases:cohort.cases.map(x=>({...x,state:'accepted'}))}])assert.throws(()=>coverage(cc,cp,reader,[],invalid),/cohort/i);
console.log('Map coverage: exact mount and backlog guards, research-only shared trials, incompatible winners and distinct cohort decisions passed.');
