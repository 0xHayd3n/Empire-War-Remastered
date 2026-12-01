import test from 'node:test';
import assert from 'node:assert/strict';
import { auditMaterialUse } from './composition-audit.mjs';

const make = (built = false) => ({
  role: built ? 'built-edge' : 'natural-edge',
  use: {checked:51,built:built ? 5 : 0,natural:built ? 46 : 51,illegal:0,rerouted:0,oldIllegal:0},
  sample: {width:5,height:1,origin:[100,200],step:20,channels:[{id:0,use:'natural'}, {id:1,use:'natural'}],
    cells:[255,235,140,20,0].map(a=>({surface:true,framed:true,builtSlot:null,aligned:false,weights:[a,255-a]}))},
  region: {area:[{slots:[0],share:[.25,.75]}],edge:{slots:[[0],[1]],transect:[[100,200],[180,200]],maxMixed:20,minContrast:.12,keepStock:.7}},
  contrast: {original:.24,ground:.2,albedo:.22,atmosphere:.21}
});
const codes = input => auditMaterialUse(input).findings.map(f=>f.code);

test('sharp paving in the wrong place fails the use check independently of grain and contrast', () => {
  const input = make();
  input.use.illegal=1;
  assert.throws(()=>codes(input),/unauthorized paving/);
});

test('albedo separation does not excuse a palette that collapses under the mounted light', () => {
  const input=make();
  input.contrast.ground=.06;
  assert.deepEqual(codes(input),['palette-collapse']);
});

test('a broad shoulder blend flags grain loss for inspection even if the endpoint colors differ', () => {
  const input=make();
  for (const [i,a] of [[1,170],[3,85]]) input.sample.cells[i].weights=[a,255-a];
  assert.deepEqual(codes(input),['wide-blend']);
});

test('authorized aligned masonry is an intentional edge, not a natural projection or blend defect', () => {
  const input=make(true);
  input.sample.cells[0].builtSlot=7;input.sample.cells[0].aligned=true;
  assert.deepEqual(codes(input),[]);
  input.sample.cells[0].aligned=false;
  assert.throws(()=>codes(input),/aligned.*authorized/);
});
