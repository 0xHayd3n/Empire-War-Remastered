import assert from 'node:assert/strict';
import { linkGlobes, surveyGlobes } from './planet-quality.mjs';
import { fitShell, planetShells } from '../public/js/game/planet-shell.js';
import { planetArt } from '../public/js/game/universalplanetart.js';
const world = (id,file,layer=0) => [id,'Same display label',0,0,0,file,1,layer,false,[0,0]];
const profile = (id, planets) => ({id,revision:id==='stock'?'stock':'a'.repeat(64),planets,sheets:[id+'-sheet']});
const score = (edge, tris=200, complete=true, i=0) => ({i,base:'surface.dds',pixels:edge**2,layers:0,tris,complete});
const p = profile('stock',[world('Aeten_II','low.alo'),world('Aeten_II','low.alo'),world('Aeten','low.alo'),world('Aeten_I','low.alo'),world('Aeten_II','sky.alo',1)]),
  d = profile('1',[world('AetenII_WW','high.alo')]), broken = profile('2',[world('Aeten_II','missing.alo')]);
const data = {stock:{'LOW.ALO':[score(512),score(512)]},1:{'HIGH.ALO':[score(256),score(2048,1000,true,1)]},2:{'MISSING.ALO':[score(4096,1000,false),score(4096,1000,false)]}};
const plans = linkGlobes([p,d,broken],data), key='AETEN_II|LOW.ALO';
assert.deepEqual(plans.stock[key],[null,[`UXA1_${d.revision}__high.alo`,1]]);
assert.deepEqual(Object.keys(plans.stock),[key]);
assert.deepEqual(planetArt(d,d.planets[0]),['stock-sheet',0]);
assert.deepEqual(planetArt(p,p.planets[0]),['stock-sheet',0]);
assert.equal(Object.keys(linkGlobes([p],{stock:data.stock}).stock).length,0);
assert.deepEqual(Object.keys(surveyGlobes({resolve:()=>null},['unknown.alo','../outside.alo'])),[]);
const bounds = [-1,-1,-1,1,1,1], sub = {material:{shader:'planet.fx',params:{BaseTexture:'body.dds'}},geometry:{nPrims:1,format:'rigid',indices:[0,1,2],vertices:{pos:new Float32Array([1,0,-1])}}},
  m = {name:'body',subs:[sub],bbox:bounds,bone:0}, host = {...m,bbox:[2,-2,-2,6,2,2]}, model={bones:[{}],meshes:[m]};
assert.deepEqual(planetShells(model),[0,0]);
assert.deepEqual(planetShells({...model,meshes:[{...m,name:'body_ALT0'},{...m,name:'body_ALT1'},{...m,name:'grid_ALT2'}]}),[0,1]);
assert.equal(planetShells({...model,meshes:[m,m]}),null); // don't replace a solar system with one globe
assert.equal(planetShells({...model,meshes:[{...m,bbox:[-5,-5,0,5,5,0]}]}),null);
assert.deepEqual([...fitShell(m,host)[0].geometry.vertices.pos],[6,0,-2]);
assert.deepEqual([...m.subs[0].geometry.vertices.pos],[1,0,-1]);
console.log('PASS: exact world identity, per-view ranking, missing donors, native ties, portrait source, preserved system geometry and radius.');
