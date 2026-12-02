import test from 'node:test';
import assert from 'node:assert/strict';
import { foliagePatch, foliageContinuity } from './foliage-audit.mjs';

const grid=rows=>({width:4,height:4,cells:rows.flat().map((roots,i)=>({roots,zone:i<4?'edge':'interior'}))});
test('equal ground cover can be uniform scatter or connected groups with open gaps',()=>{
  const a=foliagePatch(grid([[1,0,1,0],[0,1,0,1],[1,0,1,0],[0,1,0,1]]));
  const b=foliagePatch(grid([[1,1,0,0],[1,1,0,0],[1,1,0,0],[1,1,0,0]]));
  assert.equal(a.occupied,b.occupied);
  assert.equal(a.largestGap,1);
  assert.equal(b.largestGap,8);
  assert.equal(a.groups,8);
  assert.equal(b.groups,1);
});
test('bare rock gaining roots is a placement finding even when overall coverage is low',()=>{
  const patch=grid(Array.from({length:4},()=>[0,0,0,0]));
  patch.cells[0]={roots:1,zone:'exclude'};
  assert.equal(foliagePatch(patch).excludedRoots,1);
});
const round=Array.from({length:16},(_,i)=>[Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)]);
const pair=(shape)=>({root:[4,6],near:round,far:shape});
test('an overhead card or thin shadow witness is distinct from a disappearing crown',()=>{
  assert.deepEqual(foliageContinuity(pair(round)),[]);
  const blade=[[-2,-.15],[2,-.15],[2,.15],[-2,.15]];
  assert(foliageContinuity(pair(blade)).includes('angular-footprint'));
  assert.deepEqual(foliageContinuity(pair(round.map(p=>p.map(n=>n*.4)))),['crown-collapse']);
});
