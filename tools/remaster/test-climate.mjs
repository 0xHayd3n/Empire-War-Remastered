import assert from 'node:assert/strict';
import fs from 'node:fs';
import {climatePlan,sandPair,verifyClimate,checkAtmospherePair,atmosphereLeads} from './climate.mjs';
import {validateAtmospherePlan} from './atmosphere-review.mjs';
import {geonosisRecipe} from '../../public/js/geonosis-recipe.js';
const file=new URL('./directions/801c35a32439b92bb81d9f45c3aa6b405dc260362096156eb42e25ae84acd9e5.json',import.meta.url),d=JSON.parse(fs.readFileSync(file)),job={id:d.job,environments:d.climate.skies.map(name=>({name,weather:'SANDSTORM_RANDOM'}))};
climatePlan(job,d);for(const patch of [{skies:d.climate.skies.slice(1)},{exceptions:''},{evidence:['not an inspected reference']},{pairs:[d.climate.pairs[0],d.climate.pairs[0]]}])assert.throws(()=>climatePlan(job,{...d,climate:{...d.climate,...patch}}));
const im=(left,right)=>{const data=new Uint8Array(96*64*4);for(let y=0;y<64;y++)for(let x=0;x<96;x++)data.set([...(x<48?left:right),255],4*(96*y+x));return {width:96,height:64,data};},pts=[[20,30],[70,30]];
// The neutral-diffuse control keeps true warm light / shade. The previous mounted western sand did not.
const light=im([149,121,70],[156,127,73]),old=im([188,127,65],[153,126,83]);assert(sandPair(old,light,pts).residual>.19);assert(sandPair(light,light,pts).residual===0);assert(sandPair(im([108,84,63],[180,144,108]),im([90,70,50],[150,120,85]),pts).residual<.02);assert.throws(()=>sandPair(old,light,[[3,3],pts[1]]));assert.throws(()=>sandPair(im([0,0,0],[70,70,70]),light,pts),/Clipped/);
await assert.rejects(verifyClimate(job,d,{job:d.job},'.'),/Missing matching/);
const pin={camera:[2,4,400,.7,1],time:10,sky:'Sunrise_Rain',phase:['rain',1,.5,4,false,0],scene:'same-terrain-and-army',hud:true};
const states={authored:{...pin,mode:'off',procedural:false},shipping:{...pin,mode:'all',procedural:true},restored:{...pin,mode:'off',procedural:false}};
assert.doesNotThrow(()=>checkAtmospherePair(states));
assert.throws(()=>checkAtmospherePair({...states,shipping:{...states.shipping,phase:['rain',1,.7,3,true,.2]}}),/Unmatched.*phase/);
const gray=x=>[x,x,x];
assert.deepEqual(atmosphereLeads({near:[[110,63,22],[85,108,43]],unit:[gray(160),gray(80)],wet:{median:60,highlight:100}},
  {near:[[115,102,82],[116,103,84]],unit:[gray(90),gray(84)],wet:{median:54,highlight:160}},{wet:true}).map(x=>x.code),
  ['near-separation','wet-highlight','unit-separation']);
assert.deepEqual(atmosphereLeads({near:[gray(12),gray(30)],unit:[gray(45),gray(15)]},{near:[gray(9),gray(25)],unit:[gray(40),gray(12)]},{wet:false}),[]);
const read=name=>JSON.parse(fs.readFileSync(new URL(name,import.meta.url)));
const geo=read('./scenes/geonosis-atmosphere.json'), brief=read(`./directions/${geo.job}.json`);
const geojob={id:geo.job,file:geo.map,scope:{edition:'foc',order:[]},environments:geo.skies.map(name=>({name,weather:''}))};
assert.equal(validateAtmospherePlan(geo,geojob,geonosisRecipe,brief).views.at(-1).id,'scarp-reverse');
assert.throws(()=>validateAtmospherePlan({...geo,motion:'scarp'},geojob,geonosisRecipe,brief),/dry.*reverse/i);
assert.throws(()=>validateAtmospherePlan(geo,{...geojob,environments:geojob.environments.map(e=>e.name==='Sunrise_Clear'?{...e,weather:'SANDSTORM_RANDOM'}:e)},geonosisRecipe,brief),/dry.*reverse/i);
assert.throws(()=>validateAtmospherePlan({...geo,views:[...geo.views.slice(0,2),{...geo.views[2],id:'command'}]},geojob,geonosisRecipe,brief),/dry.*reverse/i);
console.log('PASS climate: authored forecast pins, local separation, wet highlight, dim control and existing substrate checks');
