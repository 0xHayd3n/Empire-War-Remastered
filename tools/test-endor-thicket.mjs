import assert from 'node:assert/strict';
import {forestPlan, prepareStandUndergrowth, standCandidates} from '../public/js/game/endor-thicket.js';
const size=65,n=size*size,t={size,heights:new Float32Array(n),layerIndex:new Uint8Array(n),water:{mode:0}},ids=[0,3,7];
// A path goes NORTH-SOUTH through every row; an adjacent construction strip and a reserved site.
for(let j=0;j<size;j++)for(let i=29;i<=34;i++)t.layerIndex[j*size+i]=i===34?2:1;
const before=t.layerIndex.slice(),safe=[{x:180,y:540,r:55}],a=forestPlan(t,ids,safe),b=forestPlan(t,ids,safe);
assert.deepEqual(a,b);assert.deepEqual(t.layerIndex,before);assert(a.quadrants.every(n=>n>20));assert(a.totals.bracken>a.totals.redwood);
for(const c of a.chunks)for(const p of c.plants){assert(p.x<29*20||p.x>34*20);assert(Math.hypot(p.x-180,p.y-540)>55);assert.equal(p.z,0);}
t.layerIndex.fill(2);assert(forestPlan(t,ids,safe).chunks.length===0);
// Independently walk the old per-root rule and compare selected IDs/order after
// an exact boundary, a cut beyond the margin, a landmarks-only view and reentry.
const plants = [
  { id: 1, kind: 'redwood', x: 0, y: 0, tone: 0 },
  { id: 2, kind: 'bracken', x: 0, y: 0, tone: 0.5 },
  { id: 3, kind: 'stone', x: 1, y: 0, tone: 0 },
  { id: 4, kind: 'brush', x: 4, y: 0, tone: 0.5 }
];
const chunk = rows => ({ plants: rows, landmarks: rows.filter(p => p.kind === 'redwood' || p.kind === 'stone') });
const baseline = chunk(structuredClone(plants)), trial = chunk(structuredClone(plants));
prepareStandUndergrowth(trial);
const step = (rows, x, reach) => rows.filter(p => {
  if (p.kind !== 'bracken' && p.kind !== 'brush') return true;
  const limit = reach * (0.88 + 0.24 * p.tone) + (p.inBrush ? 12 : 0);
  return (p.inBrush = (p.x - x) ** 2 <= limit * limit);
}).map(p => p.id);
for (const [x, full, expected] of [
  [0, true, [1, 2, 3, 4]],
  [112, true, [1, 2, 3, 4]],  // Exact outer boundary of hysteresis for root 2.
  [117, false, [1, 3]],       // Baseline landmarks-only must not clear old hysteresis.
  [112, true, [1, 2, 3, 4]],
  [117, true, [1, 3]],       // Whole bucket is out: skip and clear before rapid reentry.
  [112, true, [1, 3]],
  [100, true, [1, 2, 3, 4]]
]) {
  const candidates = full ? standCandidates(trial, x, 0, 100) : trial.landmarks;
  if (x === 117 && full) assert.equal(candidates, trial.landmarks, 'no per-root work outside the bucket on subsequent frames');
  assert.deepEqual(step(candidates, x, 100), expected);
  assert.deepEqual(step(full ? baseline.plants : baseline.landmarks, x, 100), expected);
}
// The highest-tone root reaches farther than the nominal brush distance.
// A camera on the other side of the bucket also exercises the Y lower bound.
const tall = { id: 5, kind: 'bracken', x: 0, y: 0, tone: 1 };
const edge = chunk([tall]);
prepareStandUndergrowth(edge);
assert.equal(standCandidates(edge, 0, -111, 100), edge.plants);
tall.inBrush = true;
assert.equal(standCandidates(edge, 0, -123, 100), edge.plants);
assert.equal(standCandidates(edge, 0, -125, 100), edge.landmarks);
assert.equal(tall.inBrush, false);
assert.equal(standCandidates(edge, 0, -125, 115), edge.plants, 'current zoom reach can readmit the bucket');
console.log('PASS forest population, repaint and conservative undergrowth bucket selection');
