import test from 'node:test';
import assert from 'node:assert/strict';
import { compareWarm, frameStats } from './performance-review.mjs';

const pin={scenario:'pinned-route',backend:'webgpu',tier:2048,device:'matched adapter',canvas:[1440,810],
  timing:'paused-raf-v1',view:'hold',scene:'same deployed army',clock:[0.73,'clear'],sky:'Sunrise_Clear',gfx:'same settings',camera:'same camera script'};
const row=(active,extra={})=>({active,hud:true,pin:{...pin},raf:Array(120).fill(17),cpu:Array(120).fill(5),...extra});

test('warm receipts reject different hardware, backend, tier, scenario or timing',()=>{
  const a=row(false),b=row(true);
  assert.equal(compareWarm(a,b,120).state,'matched');
  for(const [k,value] of Object.entries({device:'software',backend:'webgl',tier:512,scenario:'other',timing:'screenshot-delay',clock:[2,'rain'],camera:'other view'}))
    assert.throws(()=>compareWarm(a,{...b,pin:{...b.pin,[k]:value}},120),new RegExp(k));
  assert.throws(()=>compareWarm(a,row(true,{raf:[17]}),120),/samples/);
  assert.throws(()=>compareWarm(a,row(true,{hud:false}),120),/HUD/);
  assert.throws(()=>compareWarm(a,row(false),120),/active/);
});

test('distribution reports the tail and the worst frame, not just throughput',()=>{
  assert.deepEqual(frameStats([...Array(94).fill(16),...Array(5).fill(28),60]),{count:100,p50:16,p95:28,p99:28,max:60,over33:1});
});
