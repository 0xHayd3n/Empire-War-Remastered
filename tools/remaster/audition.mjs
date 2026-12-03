import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { requireDirection } from './direction.mjs';
import { readSceneReview, sceneCss, scenePanels } from './scene-review.mjs';
import { approvalBuild, hashBytes, hashJson, readJson } from './release-review.mjs';
import { matchExperimentFrames, validateExperiment } from './scene-experiment.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const sceneViews = scene => scene.areas.flatMap(a => [a.low, a.command]);
const states = {
  original: 'Stock · authored sky', silhouette: 'Untextured landform', ground: 'Material with planting hidden',
  remaster: 'Candidate · authored sky', atmosphere: 'Candidate · shipping atmosphere', pan: 'Candidate · short camera pan',
  restored: 'Restored stock'
};

export function checkAudition(job, recipe, scene, reportFile, build) {
  const r = readJson(reportFile), names = sceneViews(scene);
  if (r.kind !== 'scene-audition' || r.job !== job.id || r.terrainSources?.stamp !== recipe.stamp ||
      r.look?.scene !== hashJson(scene) || r.look?.hud?.visible !== true || (build && r.look.build!==build) ||
      names.some(v => !r.views?.[v]?.scene || !Number.isFinite(r.views?.[v]?.rollback) || r.views[v].rollback > 40))
    throw Error('Need a mounted scene audition of both areas on this exact binding and reference plan');
  const dir = path.dirname(path.resolve(reportFile));
  for (const v of names) for (const s of Object.keys(states)) {
    const f = `${v}-${s}.png`;
    if (hashBytes(fs.readFileSync(path.join(dir, f))) !== r.look.imageHashes?.[f]) throw Error('Changed audition capture: ' + f);
  }
  return hashJson(r);
}

export async function audition(job, home, sceneFile, backend, { experiment: experimentFile, views, diagnostics, layer } = {}) {
  if (!['webgl','webgpu'].includes(backend)) throw Error('Use --backend webgl or webgpu');
  const planet = job.file.match(/^_MP_LAND_(YAVIN|DANTOOINE|GEONOSIS|HOTH|NABOO|TATOOINE|UTAPAU)\.TED$/i)?.[1]?.toLowerCase();
  if (!planet) throw Error('Register a mounted scene checker for this exact map');
  const recipe = (await import(`../../public/js/${planet}-recipe.js`))[planet + 'Recipe'];
  if (recipe.job !== job.id) throw Error('Unregistered mount or changed map identity');
  const brief = requireDirection(job), scene = readSceneReview(sceneFile, job, brief), all = sceneViews(scene);
  const experiment = experimentFile && validateExperiment(readJson(experimentFile), job, recipe, scene);
  if ((layer && !diagnostics) || (diagnostics && experiment)) throw Error('--layer needs --diagnostics; run experiments separately');
  const tools = diagnostics && await import('./scene-diagnostics-board.mjs');
  const terrain = !experiment && !diagnostics && (await import('./terrain-policy.mjs')).completeTerrain(job, brief);
  if(terrain && terrain.stamp!==recipe.stamp)throw Error('Rebind the reviewed terrain before a normal audition');
  const build = terrain && approvalBuild(recipe,terrain);
  const names = views ? views.split(',').map(v=>v.trim()) : tools ? tools.diagnosticViews(scene, layer) : all;
  if (views && (layer || !(experiment || diagnostics) || names.some(v=>!all.includes(v)) || new Set(names).size !== names.length))
    throw Error('--views needs an experiment or diagnostics and distinct cameras from the scene plan; use --layer or --views, not both');
  const parent = path.join(home, 'audition', job.id);
  fs.mkdirSync(parent, { recursive: true });
  const dir = fs.mkdtempSync(path.join(parent, 'run-'));
  const experimentPath = path.join(dir, 'experiment.json');
  if (experiment) fs.writeFileSync(experimentPath, JSON.stringify(experiment, null, 2) + '\n', { flag: 'wx' });
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^(REMASTER_|YAVIN_|LOOK_BACKEND$)/i.test(k)) delete env[k];
  const run = spawnSync(process.execPath, ['tools/check-yavin-remaster.cjs'], {
    cwd: root, stdio: 'inherit', env: { ...env, LOOK_BACKEND: backend, REMASTER_RUN_DIR: dir, REMASTER_MAP: planet,
      REMASTER_CHECK: 'look', REMASTER_SCENE_AUDITION: '1', REMASTER_LOOK_VIEWS: names.join(','),
      ...(experiment ? { REMASTER_EXPERIMENT_FILE: experimentPath } : {}), ...(diagnostics ? { REMASTER_SCENE_DIAGNOSTICS:'1' } : {}) }
  });
  const launch = path.join(dir, 'launch.json');
  if (run.error) throw run.error;
  if (run.status !== 0) {
    const receipt = fs.existsSync(launch) ? readJson(launch) : null;
    if (receipt) throw Error(`Scene audition blocked at ${receipt.stage}: ${receipt.error || 'checker stopped'}\nLaunch receipt: ${launch}`);
    throw Error('Scene audition could not start the mounted checker: ' + dir);
  }
  const base = path.join(dir, `universal-${planet}-look`, backend);
  const reports = fs.readdirSync(base).map(f => path.join(base, f, 'report.json')).filter(f => fs.existsSync(f));
  if (reports.length !== 1) throw Error('Expected one fresh mounted scene report: ' + base);
  const report = reports[0], r = readJson(report), shots = path.dirname(report);
  r.look.scene = hashJson(scene);
  if(build){
    if(approvalBuild(recipe,(await import('./terrain-policy.mjs')).completeTerrain(job,requireDirection(job)))!==build)
      throw Error('Reviewed art or renderer changed during the audition');
    r.look.build=build;
  }
  const displayedStates = experiment ? { original: states.original, remaster: 'Bound candidate', alternative: experiment.alternative.label,
    ground: states.ground, silhouette: states.silhouette, atmosphere: states.atmosphere, pan: states.pan, restored: states.restored } : states;
  r.look.imageHashes = Object.fromEntries(names.flatMap(v => Object.keys(displayedStates).map(s => {
    const f = `${v}-${s}.png`;
    return [f, hashBytes(fs.readFileSync(path.join(shots, f)))];
  })));
  let summary = '';
  if (experiment) {
    if (r.kind !== 'scene-experiment' || r.job !== job.id || r.terrainSources?.stamp !== recipe.stamp || !r.look.hud?.visible)
      throw Error('Wrong mounted experiment');
    const control = experiment.areas.find(a=>a.id==='open-control').views;
    const compared = names.map(view => {
      const v = r.views[view]?.experiment;
      const { fields } = matchExperimentFrames(v?.before, v?.alternative);
      const unchanged = control.includes(view);
      if (!v || v.boundDrift > 40 || v.restored > 40 || r.views[view]?.rollback > 40) fields.push('restore');
      if (v && (unchanged ? v.changed > 40 : v.changed <= 40)) fields.push(unchanged ? 'control-drift' : 'no-visible-treatment');
      return { view, changed: v?.changed ?? null, fields };
    });
    r.experiment = experiment;
    r.comparison = { state: compared.some(v=>v.fields.length) ? 'unmatched' : 'matched', subset:names.length < all.length, views:compared };
    const esc = t => String(t).replace(/[&<>"']/g, x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
    summary = `<h2>${esc(experiment.question)}</h2><p><b>${esc(r.comparison.state)}${r.comparison.subset?' · camera subset, not decision evidence':''}</b> · Prior candidate: bound checkout recipe. Alternative: ${esc(experiment.alternative.notes)} Same relief, planting, props and authored sky. This is a display-only test, not a recipe.</p><p>Region ${esc(experiment.alternative.rect.join(', '))}; slots ${esc(experiment.alternative.from.join(', '))} → ${esc(experiment.alternative.to)}; share ${esc(experiment.alternative.share)} with edge feather. Plan, pins and frame conditions are in report.json.</p><ul>${compared.map(v=>`<li>${esc(v.view)} · ${v.fields.length?esc(v.fields.join(', ')):`matched · ${v.changed} changed pixels`}</li>`).join('')}</ul><p>Record the selected treatment, the rejected one and why, a stock win, and when to reopen. Re-audition the composed choice before the full matrix.</p>`;
  }
  fs.writeFileSync(report, JSON.stringify(r, null, 2) + '\n');
  if (diagnostics && (r.kind !== 'scene-diagnostics' || r.job !== job.id || r.terrainSources?.stamp !== recipe.stamp || !r.look.hud?.visible))
    throw Error('Wrong mounted diagnostic candidate');
  if (!experiment && !diagnostics) checkAudition(job, recipe, scene, report);
  const board = path.join(shots, 'scene-audition.html');
  fs.writeFileSync(board, `<!doctype html><meta charset="utf-8"><title>Scene audition</title><style>${sceneCss}</style><body class="scene-review"><h1>Scene audition · ${planet}</h1><p>Private iteration board, not release evidence. See the matched phase and sky in report.json. Compare the same ground with foliage hidden, with foliage in place, and under the shipping atmosphere. Inspect the neutral silhouette before changing materials. Use the short pan to check that grain and clumps are tied to the terrain, not the camera.</p>${summary}${scenePanels(scene, brief, home, shots, displayedStates, { fragment: true, views: names })}</body>`);
  if (experiment && r.comparison.state === 'matched' && !r.comparison.subset) fs.writeFileSync(path.join(shots, 'choice-draft.json'),
    JSON.stringify({ selected:'', rejected:'', reason:'', stockWin:'', reopen:'' }, null, 2) + '\n', { flag:'wx' });
  const diagnostic = tools && tools.diagnosticBoard(shots,r,names,board);
  if (diagnostic) fs.writeFileSync(report,JSON.stringify(r,null,2)+'\n');
  return { board, report, launch, comparison: r.comparison, diagnostics: diagnostic || null };
}
