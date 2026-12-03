// Runs the existing mounted evidence gates; never promotes a binding. Keep each attempt isolated.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fitBoard } from './fit.mjs';
import { needsClearInterval } from './climate.mjs';
import { approvalBuild, checkEvidence, evidencePins, hashBytes, hashJson, playabilityDraft, reviewTiers, verdictDraft } from './release-review.mjs';
const root = fileURLToPath(new URL('../../', import.meta.url)),
  read = f => JSON.parse(fs.readFileSync(f));
const routes = new Set(['geonosis', 'hoth', 'tatooine', 'naboo', 'utapau', 'dantooine']);
export async function verify(job, home, { workers = 1, packet, scene: sceneFile, audition: auditionFile, routePlan, routeReport } = {}) {
  if (![1, 2].includes(workers)) throw Error('Use one or two local workers');
  const planet = job.file.match(/^_MP_LAND_([A-Z]+)\.TED$/i)?.[1]?.toLowerCase();
  if (!routes.has(planet)) throw Error('No verification matrix for this binding; register its real launch and controls first');
  const recipe = (await import(`../../public/js/${planet}-recipe.js`))[planet + 'Recipe'];
  if (job.id !== recipe.job) throw Error('Unregistered mount or changed map identity');
  const startPacket = packet && read(packet);
  if (
    startPacket &&
    (startPacket.kind !== 'scouting-only' ||
      startPacket.state !== 'needs-inspection' ||
      startPacket.job !== job.id ||
      !Number.isFinite(Date.parse(startPacket.startedAt)) ||
      Date.parse(startPacket.startedAt) > Date.now())
  )
    throw Error('Not a matching prep packet');
  if (!!sceneFile !== !!auditionFile) throw Error('Provide both --scene and --audition for promotion evidence');
  if (!!routePlan !== !!routeReport || (routePlan && !sceneFile)) throw Error('Add both --route-plan and --route-report to a scene-enabled verification');
  let approval, checkScene, checkpoints;
  const evidence={};
  if (sceneFile) {
    const { readSceneReview } = await import('./scene-review.mjs');
    const { requireResolvedSceneDirection } = await import('./scene-direction.mjs');
    const { requireDirection } = await import('./direction.mjs');
    const { completeTerrain } = await import('./terrain-policy.mjs');
    const { checkAudition } = await import('./audition.mjs');
    const brief = requireDirection(job), scene = readSceneReview(sceneFile, job, brief);
    requireResolvedSceneDirection(scene);
    const terrain = completeTerrain(job, brief);
    if (terrain.stamp !== recipe.stamp) throw Error('Rebind the current terrain review before verifying');
    const build=approvalBuild(recipe,terrain), audition=checkAudition(job,recipe,scene,auditionFile,build);
    evidence.audition=evidencePins([sceneFile,auditionFile,...Object.keys(read(auditionFile).look.imageHashes)
      .map(f=>path.join(path.dirname(auditionFile),f))]);
    let route;
    if(routePlan){
      const {checkPinnedRoute,routeImage}=await import('./scene-route.mjs');
      route=checkPinnedRoute(job,recipe,routePlan,routeReport,build);
      const r=read(routeReport);
      checkpoints=r.checkpoints.map(c=>c.id);
      evidence.route=evidencePins([routePlan,routeReport,...r.frames.flatMap(f=>['stock','candidate'].map(side=>
        path.join(path.dirname(routeReport),routeImage(f.index,side))))]);
    }
    approval={build,scene:hashJson(scene),audition,...(route?{route}:{})};
    checkScene=()=>{
      const current=requireDirection(job);
      if(approvalBuild(recipe,completeTerrain(job,current))!==build||hashJson(readSceneReview(sceneFile,job,current))!==approval.scene)
        throw Error('Reviewed scene or renderer inputs changed during verification');
    };
  }
  const parent = path.join(home, 'verify', job.id);
  fs.mkdirSync(parent, { recursive: true });
  const dir = fs.mkdtempSync(path.join(parent, 'run-'));
  const t = performance.now(),
    log = {
      kind: 'verification-matrix',
      job: job.id,
      stamp: recipe.stamp,
      workers,
      startedAt: new Date().toISOString(),
      state: 'incomplete',
      tasks: {},
      boards: {},
      ...(approval ? { reviewVersion:2, run:path.basename(dir), approval, boardHashes:{}, evidence,
        checkpoints:checkpoints??[], review:{technical:'running',visual:'needs-review',playability:approval.route?'needs-review':'missing-route'} } : {})
    };
  const save = () => {
    const f = path.join(dir, 'matrix.json');
    fs.writeFileSync(f + '.tmp', JSON.stringify(log, null, 2) + '\n');
    fs.renameSync(f + '.tmp', f);
  };
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^(REMASTER_|YAVIN_|LOOK_BACKEND$)/i.test(k)) delete env[k];
  async function run(name, options) {
    const begin = performance.now(),
      file = path.join(dir, name + '.log'),
      fd = fs.openSync(file, 'w');
    console.log('Checking', name);
    log.tasks[name] = { state: 'running', file };
    save();
    try {
      await new Promise((resolve, reject) => {
        const c = spawn(process.execPath, ['tools/check-yavin-remaster.cjs'], {
          cwd: root,
          env: { ...env, REMASTER_MAP: planet, REMASTER_RUN_DIR: dir, ...options },
          stdio: ['ignore', fd, fd]
        });
        c.once('error', reject);
        c.once('close', code => (code === 0 ? resolve() : reject(Error(`${name} failed (${code}): ${file}`))));
      });
      log.tasks[name].state = 'passed';
    } catch (e) {
      log.tasks[name].state = 'blocked';
      throw e;
    } finally {
      fs.closeSync(fd);
      log.tasks[name].seconds = +((performance.now() - begin) / 1000).toFixed(2);
      save();
    }
  }
  const base = path.join(dir, `universal-${planet}-remaster`);
  const work = reviewTiers.map(tier => async () => {
    const opts = { LOOK_BACKEND: tier === 'webgpu' ? 'webgpu' : 'webgl', YAVIN_LOW: tier === 'webgl-low' ? '1' : '0' };
    await run(tier, opts);
    const f = path.join(base, tier, 'report.json'),
      r = read(f);
    if (
      r.kind !== 'composed-landscape' ||
      r.job !== job.id ||
      r.backend !== opts.LOOK_BACKEND ||
      r.stats?.width !== (tier === 'webgl-low' ? 512 : 2048) ||
      r.terrainSources?.stamp !== recipe.stamp
    )
      throw Error(`Wrong capture in ${tier}`);
    if (needsClearInterval(r.climateAudit?.states || []))
      await run(tier + '-clear', { ...opts, REMASTER_CHECK: 'climate', REMASTER_WEATHER: 'clear' });
    if (planet==='dantooine') for (const {name,weather} of job.environments) {
      if (!weather) continue;
      const sky = { ...opts, REMASTER_CHECK:'climate', REMASTER_SKY:name };
      await run(`${tier}-${name}`, sky);
      const wet = read(path.join(dir, `universal-${planet}-climate`, tier, `climate-${name}`, 'report.json'));
      // Focused climate without a clear selector uses the climate directory, while
      // the clear phase is nested alongside that tier's composed report.
      fs.renameSync(path.join(dir, `universal-${planet}-climate`, tier, `climate-${name}`), path.join(base, tier, `climate-${name}`));
      if (needsClearInterval(wet.climateAudit.states)) await run(`${tier}-${name}-clear`, { ...sky, REMASTER_WEATHER:'clear' });
    }
    checkScene?.();
    const reviewed=[];
    log.boards[tier] = await fitBoard(job, f, home, { scene: sceneFile, onEvidence:file=>{if(approval)reviewed.push(file);} });
    if(approval){
      log.boardHashes[tier]=hashBytes(fs.readFileSync(log.boards[tier]));
      evidence[tier]=evidencePins(reviewed);
    }
    save();
  });
  for (const [name, flag] of [
    ['original', 'YAVIN_ORIGINAL'],
    ['fallback', 'YAVIN_FAIL']
  ])
    work.push(async () => {
      await run(name, { [flag]: '1' });
      const f=path.join(base, 'webgpu-' + name, 'report.json'), r=read(f);
      if(approval)evidence[name]=evidencePins([f]);
      if (r.job !== job.id || r.stats?.active || (name === 'fallback' && r.stats?.state !== 'unavailable'))
        throw Error('Wrong stock control: ' + name);
    });
  if (recipe.scenery) work.push(async () => {
    // Keep the two independent fallback captures in separate directories.
    const control = path.join(dir, 'scenery-control');
    await run('scenery-fallback', { YAVIN_FAIL: '1', YAVIN_BAD_SCENERY: '1', REMASTER_RUN_DIR: control });
    const f=path.join(control, `universal-${planet}-remaster`, 'webgpu-fallback', 'report.json'), r=read(f);
    if(approval)evidence['scenery-fallback']=evidencePins([f]);
    if (r.job !== job.id || r.stats?.active || r.stats?.state !== 'unavailable' || !r.stats?.reason?.includes('Changed scenery donor'))
      throw Error('Corrupt scenery did not restore the complete original');
  });
  console.log('Private verification:', dir);
  save();
  const failures = [];
  const worker = async () => {
    while (!failures.length && work.length) {
      try {
        await work.shift()();
      } catch (e) {
        failures.push(e.message);
      }
    }
  };
  await Promise.all(Array.from({ length: workers }, worker));
  if(approval&&!failures.length)try{
    checkScene();
    for(const [label,pins] of Object.entries(evidence))checkEvidence(pins,label);
  }catch(e){failures.push(e.message);}
  log.state = failures.length ? 'blocked' : 'needs-visual-review';
  if(approval)log.review.technical=failures.length?'blocked':'passed';
  log.failures = failures;
  log.seconds = +((performance.now() - t) / 1000).toFixed(2);
  if (startPacket) {
    log.prepPacket = path.resolve(packet);
    log.sincePrepSeconds = (Date.now() - Date.parse(startPacket.startedAt)) / 1000;
  }
  save();
  if(approval){
    fs.writeFileSync(path.join(dir,'visual-verdict.json'), JSON.stringify(verdictDraft(log),null,2)+'\n');
    fs.writeFileSync(path.join(dir,'playability-verdict.json'), JSON.stringify(playabilityDraft(log),null,2)+'\n');
  }
  if (failures.length) throw Error(`${failures.join('; ')}. Incomplete matrix: ${dir}`);
  return { dir, ...log };
}
