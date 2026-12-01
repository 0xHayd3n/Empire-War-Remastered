import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnoseLandform, requireLandformIntegrity } from './landform-profile.mjs';

const profile=(id,z,y=0)=>({id,points:z.map((height,i)=>({xy:[20*i,y],base:height,drawn:height,open:true}))});
const main=[0,8,28,48,61,62,52,41,15,0], different=[2,6,12,29,53,75,49,19,10,2];
const treatment=(options={})=>({profiles:[profile('crest',main),profile('neighbor',different)],joins:[],limits:{flatFraction:.32,repeatError:.025,joinGap:4},...options});
const codes=r=>diagnoseLandform(r).map(x=>x.code);
test('a broad flattened cap is distinct from a short natural shoulder',()=>{
  assert.deepEqual(codes(treatment()),[]);
  assert.deepEqual(codes(treatment({profiles:[profile('flat',[0,5,40,60,60,60,60,40,5,0])]})),['flat-cap']);
});
test('a second ridge with the same normalized profile flags repetition, not a cap',()=>{
  const scaled=main.map(n=>n*.85+35);
  assert.deepEqual(codes(treatment({profiles:[profile('a',main),profile('b',scaled,280)]})),['repeated-profile']);
});
test('positive gap across rock foot samples flags the join; embedded or unmeasured roots do not',()=>{
  assert.deepEqual(codes(treatment({joins:[{model:'rock',gaps:[7,9,12],span:24},{model:'embedded',gaps:[-8,-5,3],span:20},{model:'unmeasured',gaps:[],span:6}]})),['rock-gap']);
});
const play=(open=true,body=40)=>({guard:'same',points:[{xy:[0,0],open,base:40,drawn:40}],units:[{id:3,xy:[0,0],base:40,foot:body,drawn:40}]});
test('refuse a false shortcut and a change in existing unit-to-ground contact',()=>{
  assert.doesNotThrow(()=>requireLandformIntegrity(play(),play()));
  assert.throws(()=>requireLandformIntegrity(play(false),play(false),{looksOpen:[[0,0]]}),/false shortcut/);
  assert.throws(()=>requireLandformIntegrity(play(),play(true,49)),/troop contact/);
  const lifted=play();lifted.units[0].drawn=46;
  assert.throws(()=>requireLandformIntegrity(play(),lifted),/troop contact/);
  assert.throws(()=>requireLandformIntegrity(play(),{...play(),guard:'different'}),/play surface/);
});
