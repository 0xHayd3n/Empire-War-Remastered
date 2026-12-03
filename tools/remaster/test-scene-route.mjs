import assert from 'node:assert/strict';
import test from 'node:test';
import { checkRoute, routeArtRisk } from './scene-route.mjs';

const plan = {job:'job',map:'_MP_LAND_TEST.TED',edition:'foc',order:[],mode:'instant',stamp:'stamp',stops:['squad','command','approach','landmark','return'],between:2};
const camera = i => [100+i*8,200+i*2,160+i*5,.4+i*.01,-1.4+i*.02];
const observed = () => ({kind:'scene-route',job:'job',map:plan.map,stamp:'stamp',mount:{edition:'foc',order:[],mode:'instant'},backend:'webgpu',tier:2048,
  firstBattlefield:{map:plan.map,active:true,draw:1,state:'ready',width:2048,backend:'webgpu',shader:true,donors:true},
  order:{accepted:true,unit:2,from:[100,200],goal:[260,230],last:[210,223]},
  checkpoints:plan.stops.map((id,i)=>({id,camera:camera(i)})),
  frames:Array.from({length:13},(_,i)=>{const state={time:1+i/3,phase:['clear',0,0,1],camera:camera(i),units:`units-${i}`,guard:'same',hud:true};
    return {index:i,a:{...state,active:false},b:{...state,active:true},aHash:`${(i+32).toString(16)}`.repeat(32),bHash:`${(i+80).toString(16)}`.repeat(32)};
  }), battle:{hostileExchange:false}});

test('matched motion is separate from combat and release evidence',()=>{
 const r=observed();
 for(let i=0;i<r.checkpoints.length;i++) r.checkpoints[i].camera=camera(i*3);
 assert.deepEqual(checkRoute(plan,r),{state:'matched',combat:'not-observed',release:false});
});

test('a route receipt needs motion, real reveal, exact mount, matched troops, weather and HUD',()=>{
 const run = mutate=>{const r=observed();for(let i=0;i<r.checkpoints.length;i++)r.checkpoints[i].camera=camera(i*3);mutate(r);return ()=>checkRoute(plan,r);};
 assert.throws(run(r=>r.frames=r.frames.filter((_,i)=>i%3===0)),/motion frames/);
 assert.throws(run(r=>r.frames.forEach(f=>f.b.phase=['rain',0,1,0])),/phase/);
 assert.throws(run(r=>r.frames[4].b.units='different pose'),/units/);
 assert.throws(run(r=>r.frames[4].a.hud=false),/HUD/);
 assert.throws(run(r=>r.mount.mode='mission'),/route identity/);
 assert.throws(run(r=>r.firstBattlefield.active=false),/first visible battlefield/i);
 assert.throws(run(r=>r.order.last=r.order.from),/movement order/);
 assert.throws(run(r=>r.frames.forEach(f=>f.bHash=r.frames[0].bHash)),/motion frames/);
});

test('a painted shortcut over non-traversable ground is a review risk, not a usable route',()=>{
 assert.equal(routeArtRisk({looksTraversable:true,traversable:false}),'possible-fake-shortcut');
 assert.equal(routeArtRisk({looksTraversable:false,traversable:false}),null);
 assert.equal(routeArtRisk({looksTraversable:true,traversable:true}),null);
});
