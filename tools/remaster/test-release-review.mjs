import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { approvalBuild, checkRelease, evidencePins, hashBytes, hashJson, playabilityDraft, reviewTiers, verdictDraft } from './release-review.mjs';
import { checkAudition } from './audition.mjs';
import { checkFoliageAudit } from './foliage-audit.mjs';
import { diagnosticBoard, diagnosticViews } from './scene-diagnostics-board.mjs';

test('default-on requires both current technical evidence and explicit visual acceptance', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'remaster-verdict-'));
  try {
    const recipe = { job: 'job', stamp: 'candidate', donors: ['grit'], detail: { seed: 10 }, scenery: {} };
    const promoted = { ...recipe, release: true, stamp: 'promoted' }, terrain = { approvalStamp: 'art-and-brief' };
    assert.equal(approvalBuild(recipe, terrain), approvalBuild(promoted, terrain));
    assert.notEqual(approvalBuild(recipe, terrain), approvalBuild({ ...recipe, detail: { seed: 11 } }, terrain));
    const input=f=>fs.readFileSync(new URL('../../'+f,import.meta.url));
    assert.notEqual(approvalBuild(recipe,terrain),approvalBuild(recipe,terrain,f=>f.endsWith('/terrain.js')?'changed shader':input(f)));
    assert.equal(approvalBuild(recipe,terrain),approvalBuild(recipe,terrain,f=>f.endsWith('/dantooine-recipe.js')?'other map':input(f)));
    const boards = Object.fromEntries(reviewTiers.map(tier => [tier, path.join(dir, tier + '.html')]));
    for (const file of Object.values(boards)) fs.writeFileSync(file, 'review');
    const tasks=[...reviewTiers,'original','fallback','scenery-fallback'];
    const capture=path.join(dir,'capture.png'),route=path.join(dir,'route.jpg');
    fs.writeFileSync(capture,'stock/candidate');fs.writeFileSync(route,'matched movement');
    const matrix = {
      kind:'verification-matrix',reviewVersion:2,job:recipe.job,state:'needs-visual-review',review:{technical:'passed'},run:'run-fixture',failures:[],boards,
      approval:{build:approvalBuild(recipe,terrain),scene:'a'.repeat(64),audition:'b'.repeat(64),route:'c'.repeat(64)},
      checkpoints:['squad','command','crossing','reverse','return'],
      evidence:{...Object.fromEntries(tasks.map(t=>[t,evidencePins([capture])])),audition:evidencePins([capture]),route:evidencePins([route])},
      tasks:Object.fromEntries(tasks.map(t=>[t,{state:'passed'}])),
      boardHashes: Object.fromEntries(reviewTiers.map(tier => [tier, hashBytes('review')]))
    };
    const matrixFile=path.join(dir,'matrix.json'),verdictFile=path.join(dir,'verdict.json'),playFile=path.join(dir,'playability.json');
    const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data));
    const verdict = verdictDraft(matrix);
    const play=playabilityDraft(matrix);
    const check = () => checkRelease(promoted, terrain, matrixFile, verdictFile, playFile);
    assert.throws(() => checkRelease(promoted, terrain), /Default-on requires/);
    write(matrixFile, matrix); write(verdictFile, verdict);
    assert.throws(check, /Visual review incomplete/);
    for (const area of Object.values(verdict.areas)) for (const row of Object.values(area)) Object.assign(row, { status: 'accept', note: 'Visible match in both named views.' });
    verdict.areas['open-control'].grass.status = 'not-present';
    write(verdictFile, verdict);
    Object.assign(verdict,{reviewer:'visual reviewer',stockWin:'Stock preserves the broad open lane.',compromise:'A little grain is lost on the slope.',secondReview:{status:'not-available',note:'No independent reviewer available for this fixture.'}});
    write(verdictFile,verdict);
    assert.throws(check,/Missing playability verdict/i);
    write(playFile,play);assert.throws(check,/Playability review incomplete/);
    Object.assign(play,{status:'accept',reviewer:'route reviewer',note:'The deployed squad remains easy to track.',risk:{checkpoint:'reverse',note:'Crossing remains distinguishable from the foothill.'}});
    write(playFile,play);assert.doesNotThrow(check);
    write(playFile,{...play,route:'d'.repeat(64)});assert.throws(check,/Playability review incomplete/);
    write(playFile,play);
    for(const [f,text,pattern] of [[route,'matched movement',/changed route evidence/],[capture,'stock/candidate',/changed audition evidence/]]){
      fs.writeFileSync(f,'swapped image');assert.throws(check,pattern);fs.writeFileSync(f,text);
    }
    verdict.areas.signature.grass.status='rework';write(verdictFile,verdict);assert.throws(check,/Visual review incomplete/);
    verdict.areas.signature.grass.status='accept';write(verdictFile,verdict);
    write(verdictFile, { ...verdict, matrix: 'run-other' });
    assert.throws(check, /not pinned/);
    write(verdictFile, verdict);
    assert.throws(() => checkRelease(promoted, { approvalStamp: 'changed brief' }, matrixFile, verdictFile, playFile), /exact binding/);
    write(matrixFile, { ...matrix, tasks: { ...matrix.tasks, 'webgl-low': { state: 'blocked' } } });
    assert.throws(check, /incomplete or blocked/);
    write(matrixFile, matrix);
    fs.writeFileSync(boards.webgpu, 'changed');
    assert.throws(check, /changed fit board/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('diagnostic subsets keep the intended controls and reject mismatched view metadata', () => {
  const scene = { areas:[{id:'signature',low:'ruin-low',command:'ruin-command'},{id:'open-control',low:'open-low',command:'open-command'}] };
  assert.deepEqual(diagnosticViews(scene,'landform'), ['ruin-low','ruin-command']);
  assert.deepEqual(diagnosticViews(scene,'foliage'), ['ruin-low','ruin-command','open-command']);
  assert.equal(diagnosticViews(scene,'materials').length,4);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'diag-readback-'));
  try {
    const view='ruin-low', file=`${view}-diagnostics.json`;
    const meta={job:'job',stamp:'binding',backend:'webgpu',tier:2048,sky:'clear',time:4,phase:['clear',0,0,0],camera:[1,2,3,4,5]};
    fs.writeFileSync(path.join(dir,file),JSON.stringify({meta}));
    const frames=Object.fromEntries(['original','remaster','ground','silhouette','atmosphere','pan','restored'].map(state=>[state,{...meta,state}]));
    const report={kind:'scene-diagnostics',job:meta.job,terrainSources:{stamp:meta.stamp},backend:meta.backend,stats:{width:meta.tier},sky:meta.sky,
      views:{[view]:{diagnostics:{file,rollback:0,frames}}}};
    frames.ground.phase=['rain',0,0,0];
    assert.throws(()=>diagnosticBoard(dir,report,[view],path.join(dir,'audition.html')),/frame mismatch/);
    assert(!fs.existsSync(path.join(dir,'scene-diagnostics.html')));
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});

test('a retained class with the same counted roots but no visible far proxy cannot pass', () => {
  const direction = { foliage:{review:{status:'reviewed', disposition:'retain', forms:[{id:'grass',disposition:'retain'}]}} };
  const report = { foliageAudit: { mode:'retained-draws',maximum:900,roles:['grass'],
    samples:[120,260,440,900,120].map(d=>({role:'grass',d,same:true,roots:2})),
    controls:[{role:'grass',d:120,pixels:50,stem:'grass-near'},{role:'grass',d:900,pixels:0,stem:'grass-far'}] } };
  assert.throws(()=>checkFoliageAudit(direction,report),/visibility control/);
  report.foliageAudit.controls[1].pixels=35;
  assert.doesNotThrow(()=>checkFoliageAudit(direction,report));
});

test('a different or edited audition cannot start the promotion matrix', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'remaster-audition-'));
  try {
    const scene = { areas: [{ low: 'low', command: 'command' }, { low: 'squad', command: 'open' }] },
      views = Object.fromEntries(scene.areas.flatMap(a => [a.low, a.command]).map(v => [v, { scene: {}, rollback: 0 }])),
      imageHashes = {};
    const report = path.join(dir, 'report.json');
    for (const v of Object.keys(views)) for (const s of ['original', 'silhouette', 'ground', 'remaster', 'atmosphere', 'pan', 'restored']) {
      const f = `${v}-${s}.png`;
      fs.writeFileSync(path.join(dir, f), f);
      imageHashes[f] = hashBytes(f);
    }
    const r = { kind: 'scene-audition', job: 'job', terrainSources: { stamp: 'candidate' }, views,
      look: { scene: hashJson(scene), hud: { visible: true }, imageHashes } };
    fs.writeFileSync(report, JSON.stringify(r));
    assert.equal(checkAudition({ id: 'job' }, { stamp: 'candidate' }, scene, report), hashJson(r));
    for (const kind of ['scene-diagnostics','scene-experiment', 'partial-look']) {
      fs.writeFileSync(report, JSON.stringify({ ...r, kind }));
      assert.throws(() => checkAudition({ id: 'job' }, { stamp: 'candidate' }, scene, report), /Need a mounted scene audition/);
    }
    fs.writeFileSync(report, JSON.stringify(r));
    assert.throws(() => checkAudition({ id: 'job' }, { stamp: 'different' }, scene, report), /exact binding/);
    fs.writeFileSync(path.join(dir, 'squad-ground.png'), 'wrong scene');
    assert.throws(() => checkAudition({ id: 'job' }, { stamp: 'candidate' }, scene, report), /Changed audition capture/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
