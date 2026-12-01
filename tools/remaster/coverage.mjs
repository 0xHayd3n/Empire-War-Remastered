// Read-only join of a catalog and a land plan. A checked-in recipe is a binding, not a fresh visual approval.
import { reviewedEndor } from '../../public/js/forestfloor.js';
import { primaries } from '../universal-library.mjs';
import { fingerprint } from './survey.mjs';
import { landRecipes } from '../../public/js/landscape-recipes.js';

// Keep credit for the previously reviewed opt-in bindings. New draft recipes
// are not counted until explicitly released in the registry.
const legacyOptions = new Set(['geonosisLandscape','hothLandscape','nabooLandscape','tatooineLandscape','utapauLandscape','yavinLandscape']);
const recipes = landRecipes.filter(recipe => recipe.release === true || legacyOptions.has(recipe.option));
const mapKey = value =>
  String(value || '')
    .replaceAll('/', '\\')
    .toUpperCase();
const scopePin = s => JSON.stringify([s.key, s.edition, s.order]);
const stateOf = (map, scope, job) => {
  if (map.domain !== 'land') return map.domain === 'space' ? 'space-workflow' : 'unknown-domain';
  if (!job) return 'unplanned';
  const stock = !scope.order.length;
  if (stock && recipes.some(r => r.job === job.id && r.edition === scope.edition && mapKey(r.path) === mapKey(map.key)))
    return 'existing-binding';
  if (stock && mapKey(map.key) === 'DATA\\ART\\MAPS\\_MP_LAND_ENDOR.TED' && reviewedEndor(scope.edition, job.identity.ted))
    return 'existing-legacy-binding';
  return 'land-backlog';
};

const reasons = new Set(['reference','donor-license','unsupported-mount','playability','visual','technical','other']);
const priorities = ['impact','uncertainty','sharedRisk'];
function cohortReview(review, scopes) {
  const rows = new Map(scopes.flatMap(({scope,maps}) => maps.filter(m=>m.job).map(m=>[m.job,{...m,scope:scope.key}])));
  const seen=new Set(), receipts=new Set();
  if(review?.format!==1||!Array.isArray(review.cases)||review.cases.length<2||review.cases.length>8)
    throw Error('Cohort needs a small set of exact reviewed jobs');
  const cases=review.cases.map(c=>{
    const row=rows.get(c?.job);
    if(!row||seen.has(c.job)||!['representative','exception'].includes(c.role)||
      !['retained','blocked'].includes(c.state)||!reasons.has(c.reason)||
      typeof c.receipt!=='string'||!/^[a-z0-9-]{6,60}$/i.test(c.receipt)||receipts.has(c.receipt)||
      typeof c.next!=='string'||c.next.trim().length<12||c.next.length>400||
      priorities.some(k=>![1,2,3].includes(c.priority?.[k])))
      throw Error('Cohort cases need a distinct job and receipt, reason, priority and next check');
    seen.add(c.job);receipts.add(c.receipt);
    return {job:c.job,scope:row.scope,path:row.path,route:row.route,inventory:row.state,role:c.role,state:c.state,reason:c.reason,
      receipt:c.receipt,next:c.next.trim(),priority:Object.fromEntries(priorities.map(k=>[k,c.priority[k]]))};
  });
  if(cases.filter(c=>c.role==='representative').length!==1)throw Error('Cohort needs one representative and separate exceptions');
  cases.sort((a,b)=>priorities.map(k=>b.priority[k]-a.priority[k]).find(Boolean)||a.job.localeCompare(b.job));
  return {kind:'research-only',cases};
}

export function coverage(catalog, plan, readJob, installed = [], cohort) {
  if (
    catalog?.format !== 1 ||
    plan?.format !== 1 ||
    !Array.isArray(catalog.scopes) ||
    !Array.isArray(plan.scopes) ||
    !Array.isArray(plan.queue)
  )
    throw Error('Supply an existing catalog and land plan');
  const planned = new Map();
  for (const row of plan.scopes) {
    const pin = scopePin(row.scope),
      byMap = new Map();
    if (planned.has(pin)) throw Error('Duplicate plan scope: ' + row.scope.key);
    for (const id of row.jobs) {
      if (!/^[a-f0-9]{64}$/.test(id)) throw Error('Invalid plan job ID');
      const job = readJob(id),
        identity = job?.identity,
        key = mapKey(identity?.path);
      if (
        !key ||
        job.id !== id ||
        job.domain !== 'land' ||
        fingerprint(identity) !== id ||
        scopePin(job.scope) !== pin ||
        identity.edition !== row.scope.edition ||
        JSON.stringify(identity.order) !== JSON.stringify(row.scope.order)
      )
        throw Error('Job does not match plan scope: ' + id);
      if (byMap.has(key)) throw Error('Duplicate plan map: ' + key);
      byMap.set(key, job);
    }
    planned.set(pin, byMap);
  }
  const scopes = [],
    seenScopes = new Set();
  const totals = { land: 0, space: 0, unknown: 0, bound: 0, backlog: 0, unplanned: 0 };
  for (const { scope, maps } of catalog.scopes) {
    const pin = scopePin(scope),
      jobs = planned.get(pin),
      seen = new Set();
    if (seenScopes.has(pin)) throw Error('Duplicate catalog scope: ' + scope.key);
    seenScopes.add(pin);
    planned.delete(pin);
    const rows = [],
      counts = Object.fromEntries(Object.keys(totals).map(k => [k, 0]));
    for (const map of maps) {
      const key = mapKey(map.key),
        job = jobs?.get(key);
      if (!key || seen.has(key)) throw Error('Duplicate or missing catalog map: ' + key);
      seen.add(key);
      jobs?.delete(key);
      const state = stateOf(map, scope, job);
      counts[map.domain === 'land' || map.domain === 'space' ? map.domain : 'unknown']++;
      if (state === 'existing-binding' || state === 'existing-legacy-binding') counts.bound++;
      if (state === 'unplanned') counts.unplanned++;
      if (state === 'land-backlog') counts.backlog++;
      const playset = scope.order.length > 1 || (scope.order.length === 1 && !primaries.has(scope.order[0]));
      const route = playset
        ? 'exact-workshop-order'
        : !map.headerEligible
          ? 'mission-or-custom'
          : map.domain === 'space'
            ? 'space'
            : 'instant-land';
      rows.push({
        path: key,
        planet: map.planet ?? null,
        domain: map.domain,
        route,
        state,
        job: job?.id ?? null,
        ...(job?.direction ? { direction: job.direction } : {})
      });
    }
    if (jobs?.size) throw Error('Plan map missing from its catalog: ' + jobs.keys().next().value);
    for (const k of Object.keys(totals)) totals[k] += counts[k];
    scopes.push({ scope, counts, maps: rows });
  }
  if (planned.size) throw Error('Plan scope missing from catalog');
  const ordered = new Set(scopes.flatMap(s => s.scope.order));
  return {
    format: 1,
    kind: 'map-remaster-coverage',
    totals,
    scopes,
    ...(cohort===undefined?{}:{cohort:cohortReview(cohort,scopes)}),
    scanFailures: { catalog: catalog.failures ?? [], plan: plan.failures ?? [] },
    // Never invent a parent or permutation for a disabled or otherwise unscoped mod.
    installedOutsideCatalog: installed.filter(m => !ordered.has(m.id)).map(({ id, name }) => ({ id, name }))
  };
}
