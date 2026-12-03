import assert from 'node:assert/strict';
import test from 'node:test';
import scout from './scout-inventory.cjs';
import { buildPlaySurvey, renderPlaySurvey } from './play-space-survey.mjs';

const job = { id: 'a'.repeat(64), file: '_MP_LAND_TEST.TED', scope: { edition: 'foc', order: [] }, environments: [], slots: [
  { index: 0, vertices: 4, texture: { name: 'Earth.tga' } }, { index: 1, vertices: 2, texture: { name: 'Apron.tga' } },
  { index: 2, vertices: 0, texture: { name: 'Pad.tga' } }
] };
const stock = () => ({ job: job.id, state: 'baseline-only', cameras: { squad: { x: 10, y: 13, yaw: -1.5 } }, inventory: scout.scoutInventory(null, {
  terrain: { width: 3, height: 2, size: 4, heights: [0, 10, 30, 9999, 0, 10, 30, 9999],
    layerIndex: [0, 0, 1, 255, 0, 0, 1, 255], passability: [0, 256, 0, 256, 0, 0, 0, 256],
    layers: [{texture:'Earth.tga'},{texture:'Apron.tga'},{texture:'Pad.tga'}], paint: { slot: new Map([[0,0],[1,1],[2,2]]) } },
  map: { playMin: [0, 0], playMax: [32, 16], objects: [], zones: [{ name: 'Approach', x: 10, y: 5 }] },
  world: { sites: [{x: 10,y: 5}], units: [{foot:true,side:0,x:4,y:6}] },
  props: [{modelFile:'TestRuin',x:6,y:7}]
}) });

test('survey separates authored ground, bare deployment, suspected paint misuse, and dynamic-only paint', () => {
  const report = stock();
  const s = buildPlaySurvey(job, report, {job:job.id, annotations:[
    {kind:'keep-clear',label:'Bare muster',rect:[0,0,9,9],evidence:'Stock deployed squad and visible bare ground.'},
    {kind:'material',label:'Apron crosses the natural track',rect:[23,0,36,15],slot:1,evidence:'Stock view shows a built-looking strip outside the pad.'}
  ]});
  assert.deepEqual(s.grid.extent, [40,20]); // No square scratch padding or render-only skirt.
  assert.deepEqual(s.grid.cells.map(c=>c[0]), [0,0,1,0,0,1]);
  assert.equal(s.grid.cells[1][2] & 1, 1);
  assert.deepEqual(s.slots.map(a=>a.use), ['authored', 'authored', 'live-unpainted']);
  assert.equal(s.cameras[0].frequency, 'unknown');
  const html = renderPlaySurvey(s);
  for (const phrase of ['Bare muster','Apron crosses the natural track','live-unpainted','TestRuin','Simulation-owned','No render-only skirt']) assert(html.includes(phrase), phrase);
});

test('dry terrain does not suggest liquid/shore/reflection; a reviewer can retain, add or clear risks', () => {
  const report = stock();
  const s = buildPlaySurvey(job, report, {job:job.id, risks:[
    {tag:'landform',action:'retain',evidence:'Steep shelf visible in the sampled terrain.'},
    {tag:'horizon',action:'clear',evidence:'Pan matched authored horizon at all useful stops.'},
    {tag:'weather',action:'add',evidence:'Inspect haze depth over the dry wash.'}
  ]});
  assert.equal(s.water.kind,'dry');
  assert.equal(s.risks.find(r=>r.tag==='landform').state,'retain');
  assert.equal(s.risks.find(r=>r.tag==='horizon').state,'clear');
  assert.equal(s.risks.find(r=>r.tag==='weather').state,'add');
  assert(!s.risks.some(r=>['liquid','ice/lava','grass','woodland'].includes(r.tag)));
  assert.throws(()=>buildPlaySurvey(job,report,{job:'wrong'}),/wrong job|another job/i);
});
