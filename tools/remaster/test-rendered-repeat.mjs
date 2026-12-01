import test from 'node:test';
import assert from 'node:assert/strict';
import { renderedRepeat } from './rendered-repeat.mjs';

const width=80;
const field=fn=>Array.from({length:width*width},(_,i)=>fn(i%width,Math.floor(i/width)));
const lattice=(x,y)=>Math.cos(2*Math.PI*x/12)+Math.cos(Math.PI*(x+Math.sqrt(3)*y)/12)+Math.cos(Math.PI*(x-Math.sqrt(3)*y)/12);
test('six-direction stamp is detected on rendered samples and reports offsets',()=>{
  const r=renderedRepeat(field((x,y)=>100+14*lattice(x,y)+x*.5),width,'turf');
  assert.equal(r.state,'repeat-warning');
  assert.equal(r.family,'six-direction');
  assert.equal(r.offsets.length,3);
});
test('irregular tufts on a lighting gradient are not a repeating field',()=>{
  let r=8191;
  assert.equal(renderedRepeat(field((x,y)=>75+x*.8+y*.14+((r=Math.imul(r,1664525)+1013904223|0)>>>24)*.18),width,'turf').state,'no-repeat-warning');
});
test('intentional paving cannot trigger an organic warning and flat samples are indeterminate',()=>{
  const tile=field((x,y)=>110+18*(Math.cos(2*Math.PI*x/12)+Math.cos(2*Math.PI*y/12)));
  assert.equal(renderedRepeat(tile,width,'turf').family,'orthogonal');
  assert.equal(renderedRepeat(tile,width,'aligned').state,'aligned-control');
  assert.equal(renderedRepeat(field(()=>80),width,'turf').state,'insufficient-signal');
});
test('holes and a tiny patch cannot quietly pass a field that was not measured',()=>{
  const small=field((x,y)=>x<20&&y<20?100+14*lattice(x,y):null);
  assert.equal(renderedRepeat(small,width,'turf').state,'insufficient-coverage');
});
