import assert from 'node:assert/strict';
import test from 'node:test';
import { matchExperimentFrames, validateExperiment } from './scene-experiment.mjs';
import { sceneChoice } from './decisions.mjs';

const frame = {mount:['stock','foc','sha'],backend:'webgpu',tier:2048,sky:'Sunrise_Clear',phase:['clear',0,0],time:1.6,units:'pose',camera:[1,2,3,.4,.5]};
const job = {id:'job',width:150,height:150};
const recipe = {stamp:'stamp',composition:{channels:[14,4,24]},slots:{14:{use:'natural'},4:{use:'natural'},24:{use:'natural'}}};
const scene = {areas:[{id:'signature',low:'low',command:'high'},{id:'open-control',low:'open-low',command:'open-high'}]};
const plan = {job:'job',stamp:'stamp',question:'Does exposed loam make the crossing easier to read?',alternative:{id:'dry-shoulder', label:'Dry shoulder', notes:'Shift native sward to loam on the worn shoulder.',rect:[20,20,220,220],from:[14,4],to:24,share:.65}};

test('a visual comparison names incompatible controls instead of treating them as art differences', () => {
  assert.deepEqual(matchExperimentFrames(frame,structuredClone(frame)), {state:'matched', fields:[]});
  for(const [key,value] of Object.entries({camera:[1,2,4,.4,.5],units:'different pose',phase:['rain',1,.3],sky:'noon',backend:'webgl',tier:512,mount:['other','foc','sha']})){
    assert.deepEqual(matchExperimentFrames(frame,{...frame,[key]:value}),{state:'unmatched',fields:[key]});
  }
  assert.equal(matchExperimentFrames({},{}).state,'unmatched');
});

test('one local material treatment must cite the exact job, build and bound natural channels', () => {
  assert.equal(validateExperiment(plan,job,recipe,scene).alternative.id,'dry-shoulder');
  assert.throws(()=>validateExperiment({...plan,stamp:'another'},job,recipe,scene),/exact job and binding/);
  assert.throws(()=>validateExperiment({...plan,alternative:{...plan.alternative,to:88}},job,recipe,scene),/natural material channels/);
  assert.throws(()=>validateExperiment({...plan,alternative:{...plan.alternative,rect:[20,20,9000,220]}},job,recipe,scene),/bounded/);
});

test('rooted pasture profile is restricted to Dantooine and cannot silently become an unmasked recolor', () => {
  const rooted={...plan,alternative:{...plan.alternative,profile:'rooted-shoulder'}};
  const terrain={...recipe,detail:{grassPaint:{}},composition:{...recipe.composition,approach:{rect:[20,20,220,220],trail:[[40,40],[150,150]],halfWidth:29}}};
  const dantooine={...job,file:'_MP_LAND_DANTOOINE.TED'};
  const p={...rooted,alternative:{...rooted.alternative,from:[24],to:14}};
  assert.throws(()=>validateExperiment(p,job,terrain,scene),/rooted shoulder/i);
  assert.throws(()=>validateExperiment(rooted,dantooine,terrain,scene),/rooted shoulder/i);
  assert.throws(()=>validateExperiment({...p,alternative:{...p.alternative,rect:[0,0,220,220]}},dantooine,terrain,scene),/rooted shoulder/i);
  assert.equal(validateExperiment(p,dantooine,terrain,scene).alternative.profile,'rooted-shoulder');
  assert.throws(()=>validateExperiment({...p,alternative:{...p.alternative,profile:'unprotected'}},dantooine,terrain,scene),/profile/i);
});

test('a private decision cannot advance an unmatched or partial comparison', () => {
 const r = {kind:'scene-experiment',job:'job',experiment:plan,comparison:{state:'matched'},look:{views:['low','high','open-low','open-high']}};
 const review = {selected:'bound',rejected:'dry-shoulder',reason:'The low frame shows exposed soil below the remaining blades.',stockWin:'Stock retains legible bare ground under deployed infantry.',reopen:'Repeat after changing blade coverage at command height.'};
 assert.equal(sceneChoice(r,review).state,'iteration-only');
 assert.throws(()=>sceneChoice({...r,comparison:{state:'unmatched'}},review),/matched full/);
 assert.throws(()=>sceneChoice({...r,comparison:{state:'matched',subset:true}},review),/matched full/);
 assert.throws(()=>sceneChoice(r,{...review,rejected:'bound'}),/different treatments/);
});
