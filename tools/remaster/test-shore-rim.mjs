import test from 'node:test';
import assert from 'node:assert/strict';
import {shoreBranch,shoreLeads,checkShorePair} from './surface-audit.mjs';
import {checkReverseRim} from './outskirts.mjs';

test('only liquid runs the shore sheet comparison; dry, lava and ice are distinct',()=>{
  assert.deepEqual([0,1,2,3].map(shoreBranch),['dry','liquid','lava','ice']);
  assert.throws(()=>shoreBranch(7),/Unknown/);
});
const clear={changed:{bed:0,shallows:14,'wet-band':0,'dry-bank':0},tested:{bed:40,shallows:40,'wet-band':40,'dry-bank':40},mirror:{shown:3,hidden:0},bands:{bed:18,shallows:12,'wet-band':8,'dry-bank':22}};
test('a visible seam already present in the bed differs from one introduced by the sheet',()=>{
  assert.deepEqual(shoreLeads({...clear,seam:{bed:true,sheet:true}}).map(f=>f.code),['seam-in-bed']);
  assert.deepEqual(shoreLeads({...clear,seam:{bed:false,sheet:true}}).map(f=>f.code),['seam-with-sheet']);
});
test('a dry bank hit, missing ground band and mirror submission while hidden are distinguished',()=>{
  const a={...clear,changed:{...clear.changed,'dry-bank':30},mirror:{shown:3,hidden:1},bands:{...clear.bands,'wet-band':0}};
  assert.deepEqual(shoreLeads(a).map(f=>f.code),['dry-bank-change','shore-band-missing','false-mirror']);
});
test('sheet-only controls keep the authored gameplay digest, water height and camera fixed',()=>{
  const pin={camera:[0,0,1,1,0],guard:'unchanged',level:-8,phase:['clear',0,0],hud:true};
  const a={sheet:{...pin,visible:true},bed:{...pin,visible:false},restored:{...pin,visible:true}};
  assert.doesNotThrow(()=>checkShorePair(a));
  assert.throws(()=>checkShorePair({...a,bed:{...a.bed,level:-9}}),/level/);
});
test('reverse-horizon guard requires the same bounds and opposite view, and never hides an exposed join',()=>{
  const base={maximum:900, samples:[{view:'nw',band:'maximum',c:[20,100,900,.95,-.8]}]};
  const rev={view:'nw',c:[20,100,900,.95,-.8+Math.PI],exposed:0,tested:600,boundsUnchanged:true};
  assert.doesNotThrow(()=>checkReverseRim(base,[rev],['nw']));
  assert.throws(()=>checkReverseRim(base,[{...rev,c:base.samples[0].c}],['nw']),/Reverse/);
  assert.throws(()=>checkReverseRim(base,[{...rev,exposed:60}],['nw']),/exposed/);
});
