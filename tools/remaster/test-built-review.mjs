import test from 'node:test';
import assert from 'node:assert/strict';
import {checkBuiltUse,checkPropPair,checkScanSource} from './built-review.mjs';

const ground={checked:20,natural:16,built:4,illegal:0,oldIllegal:3,rerouted:3};
test('an apron permits built ground locally, not at the wilderness control',()=>{
  assert.doesNotThrow(()=>checkBuiltUse(ground,[{role:'apron',built:4,natural:6},{role:'wild',built:0,natural:7}]));
  assert.throws(()=>checkBuiltUse({...ground,illegal:1},[]),/unauthorized/);
  assert.throws(()=>checkBuiltUse(ground,[{role:'wild',built:1,natural:7}]),/unauthorized/);
});
const prop=(changes={})=>({id:'ARCH@10/20',geometry:'fixed-mesh',matrix:[10,20,0],foot:[-.6,.1,.3,.7],identity:['emblem-diffuse'],...changes});
test('an unchanged contact is safe; a newly floated base or deep burial is not',()=>{
  assert.doesNotThrow(()=>checkPropPair(prop(),prop()));
  assert.throws(()=>checkPropPair(prop(),prop({foot:[5,6,7,8]})),/contact/);
  assert.throws(()=>checkPropPair(prop(),prop({foot:[-5,-6,-7,-8]})),/contact/);
});
test('unchanged position does not excuse a lost identity mark or a new mesh',()=>{
  assert.throws(()=>checkPropPair(prop(),prop({identity:[]})),/identity/);
  assert.throws(()=>checkPropPair(prop(),prop({geometry:'cut-away'})),/silhouette/);
});
test('a place URL cannot substitute for official donor provenance',()=>{
  const asset='old_stone_wall', source={page:`https://polyhaven.com/a/${asset}`,api:`https://api.polyhaven.com/files/${asset}`,license:'https://polyhaven.com/license',inputs:{}};
  for(const k of ['color','normal','roughness','height'])source.inputs[k]={url:`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/${asset}/${k}.jpg`,size:300,sha256:'a'.repeat(64),md5:'1'.repeat(32)};
  assert.doesNotThrow(()=>checkScanSource(asset,source));
  assert.throws(()=>checkScanSource(asset,{...source,license:'https://www.starwars.com/databank/naboo'}),/provenance/);
  assert.throws(()=>checkScanSource(asset,{...source,inputs:{...source.inputs,height:null}}),/native 2K/);
});
