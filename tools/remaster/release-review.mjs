// Workflow receipts, not runtime state or an automatic judgement of the art.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
export const hashBytes = bytes => createHash('sha256').update(bytes).digest('hex');
export const hashJson = data => hashBytes(JSON.stringify(data));
export const reviewTiers = ['webgl-low', 'webgpu', 'webgl'];
const sha = /^[a-f0-9]{64}$/;
const checks = ['materials', 'grass', 'landforms', 'foliage', 'atmosphere'];
const areas = ['signature', 'open-control'];

const renderContracts = [
  'public/js/game/terrain.js', 'public/js/game/reviewed-landscape.js', 'public/js/game/endor-landscape.js',
  'public/js/game/endor-relief.js', 'public/js/game/scenic-outskirts.js',
  'public/js/landlight.js', 'public/js/immersive-weather.js', 'public/js/dds.js',
  'tools/remaster/cook-polyhaven.py'
];
const biomeContracts = {
  'river-steppe': ['game/steppe-cover.js','game/habitat-detail.js','game/habitat-scatter.js','game/painted-grass.js',
    'game/painted-grass-render.js','game/stock-scenery-scan.js','groundrain.js','game/liquid-sheet.js'],
  'eroded-badlands': ['game/badland-cover.js']
};
export function approvalBuild(recipe, terrain, read = f => fs.readFileSync(new URL('../../'+f,import.meta.url))) {
  const { release, stamp, ...art } = recipe;
  const contracts=[...renderContracts,...(biomeContracts[recipe.composition?.kind]||[]).map(f=>'public/js/'+f)];
  return hashJson([art, terrain.approvalStamp, contracts.map(f=>[f,hashBytes(read(f))])]);
}

// File pins cover the bytes reviewers actually open, not just the HTML shell.
export function evidencePins(files) {
  return [...new Set(files.map(f=>path.resolve(f)))].sort().map(file=>({file,sha256:hashBytes(fs.readFileSync(file))}));
}
export function checkEvidence(pins,label) {
  if(!Array.isArray(pins)||!pins.length)throw Error('Missing pinned '+label+' evidence');
  for(const {file,sha256} of pins)if(!path.isAbsolute(file)||!sha.test(sha256)||!fs.existsSync(file)||hashBytes(fs.readFileSync(file))!==sha256)
    throw Error('Missing or changed '+label+' evidence: '+file);
}
const note = v => typeof v === 'string' && v.trim().length >= 12;
function seal(matrix){return {job:matrix.job,...matrix.approval,matrix:matrix.run,receipt:hashJson(matrix)};}

export function verdictDraft(matrix) {
  return {
    kind: 'landscape-visual-verdict', ...seal(matrix),
    stockWin:'', compromise:'', reviewer:'', secondReview:{status:'not-available',note:''},
    areas: Object.fromEntries(areas.map(area => [area,
      Object.fromEntries(checks.map(check => [check, { status: null, note: '' }]))
    ]))
  };
}

export function playabilityDraft(matrix){
  return {kind:'landscape-playability-verdict',...seal(matrix),status:null,reviewer:'',note:'',risk:{checkpoint:null,note:''}};
}

export function checkRelease(recipe, terrain, matrixFile, verdictFile, playabilityFile) {
  if (!matrixFile || !verdictFile || !playabilityFile) throw Error('Default-on requires --matrix, --verdict and --playability-verdict');
  const matrix = readJson(matrixFile), verdict = readJson(verdictFile);
  const build = approvalBuild(recipe, terrain);
  if (matrix.kind !== 'verification-matrix' || matrix.reviewVersion !== 2 || matrix.job !== recipe.job || matrix.state !== 'needs-visual-review' ||
      matrix.approval?.build !== build || !sha.test(matrix.approval?.scene) || !sha.test(matrix.approval?.audition) ||
      !/^[a-z0-9-]+$/i.test(matrix.run || '') || matrix.failures?.length !== 0)
    throw Error('Need a complete scene verification matrix for this exact binding');
  const tasks = [...reviewTiers, 'original', 'fallback', ...(recipe.scenery ? ['scenery-fallback'] : [])];
  if (tasks.some(t => matrix.tasks?.[t]?.state !== 'passed') || Object.values(matrix.tasks).some(t => t.state !== 'passed'))
    throw Error('Mounted matrix incomplete or blocked');
  const root = path.dirname(path.resolve(matrixFile)), seen = new Set();
  for (const tier of reviewTiers) {
    const f = matrix.boards?.[tier], rel = typeof f === 'string' && path.relative(root, path.resolve(f));
    if (!rel || seen.has(rel) || path.isAbsolute(rel) || rel.split(path.sep).includes('..') || !fs.existsSync(f) ||
        hashBytes(fs.readFileSync(f)) !== matrix.boardHashes?.[tier])
      throw Error('Missing or changed fit board for ' + tier);
    seen.add(rel);
  }
  const pinned=seal(matrix), matches=v=>Object.keys(pinned).every(k=>v[k]===pinned[k]);
  if (verdict.kind !== 'landscape-visual-verdict' || !matches(verdict))
    throw Error('Visual verdict is not pinned to this matrix, scene and audition');
  for (const area of areas) for (const check of checks) {
    const row = verdict.areas?.[area]?.[check];
    const ok = row?.status === 'accept' || (row?.status === 'not-present' && !['materials', 'atmosphere'].includes(check));
    if (!ok || !note(row.note))
      throw Error(`Visual review incomplete: ${area} / ${check}`);
  }
  if(!note(verdict.stockWin)||!note(verdict.compromise)||!verdict.reviewer?.trim()||
    !['reviewed','not-available'].includes(verdict.secondReview?.status)||!note(verdict.secondReview.note))
    throw Error('Record a visual reviewer, stock win, compromise and second-review disposition');
  if(!sha.test(matrix.approval.route)||!Array.isArray(matrix.checkpoints))throw Error('Default-on requires a matched mounted playability route');
  if(!fs.existsSync(playabilityFile))throw Error('Missing playability verdict');
  const play=readJson(playabilityFile);
  if(play.kind!=='landscape-playability-verdict'||!matches(play)||play.status!=='accept'||!play.reviewer?.trim()||
    !note(play.note)||!note(play.risk?.note)||!matrix.checkpoints.slice(2,-1).includes(play.risk?.checkpoint))
    throw Error('Playability review incomplete or not pinned to this route and matrix');
  for(const key of ['audition','route',...tasks])checkEvidence(matrix.evidence?.[key],key);
}
