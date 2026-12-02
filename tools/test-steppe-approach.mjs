// Renderer-only pilot: before/after weights, a blocked path control, and a
// retained surrounding landscape. No installed data or runtime mount needed.
import assert from 'node:assert/strict';
import { steppeCover, rootSteppeGround } from '../public/js/game/steppe-cover.js';
import { TERRAIN } from '../public/js/game/landtables.js';
import { dantooineRecipe } from '../public/js/dantooine-recipe.js';
import { defaultLandscapeOptions, selectStockLandscape } from '../public/js/landscape-recipes.js';
import { planPaintedGrass, grassWind } from '../public/js/game/painted-grass.js';
import { checkPlantScale } from './remaster/plant-scale.mjs';

const n = 40, t = {
  size: n, width: n, height: n, heights: new Float32Array(n*n),
  layerIndex: new Int32Array(n*n).fill(14), passability: new Uint32Array(n*n).fill(TERRAIN.CLEAR), water: { level: -80 }
};
// Synthetic existing ledge, never altered by the test recipe.
for (let y=0;y<n;y++) for (let x=0;x<n;x++) t.heights[y*n+x]=Math.max(0,200-20*x) * .67;
const blocked = 16*n+21;
t.passability[blocked]=TERRAIN.IMPASSABLE;
const heights=t.heights.slice(), layers=t.layerIndex.slice(), pathing=t.passability.slice();
const {approach: _, ...base} = dantooineRecipe.composition;
const approach = { rect:[30,60,680,690], trail:[[420,150],[420,625]], halfWidth:38, ledge:[[150,150],[150,600]] };
const ramp=(a,b,v)=>{const s=Math.max(0,Math.min(1,(v-a)/(b-a)));return s*s*(3-2*s);};
const [old]=steppeCover(t,base,base.channels,a=>a,ramp);
const [next]=steppeCover(t,{...base,approach},base.channels,a=>a,ramp);
const cell=(b,x,y)=>Array.from({length:7},(_,q)=>b[8*y*n+4*x+(q<4?q:4*n+q-4)]);
const wear=(b,x,y)=>cell(b,x,y)[2];
assert(wear(next,21,18)>210 && wear(old,21,18)<30, 'show a worn center on the existing route');
assert.equal(wear(next,21,16),wear(old,21,16), 'do not mark an impassable cell as a new route');
assert(wear(next,27,18)<35 && cell(next,27,18)[0]>=cell(old,27,18)[0], 'keep the margin quiet');
const rock=(b,x,y)=>cell(b,x,y).slice(4).reduce((s,v)=>s+v,0);
assert(rock(next,8,14)>rock(old,8,14), 'connect the existing slope with a ledge material');
assert.equal(rock(next,14,14),rock(old,14,14), 'never invent a shelf on level ground');
for(let y=0;y<n;y++)for(let x=0;x<n;x++) {
  const q=cell(next,x,y);
  assert.equal(q.reduce((a,b)=>a+b,0),255);
  if (20*x<=30||20*x>=680||20*y<=60||20*y>=690) assert.deepEqual(q,cell(old,x,y));
}
const planted=next.slice(), slots=[...base.channels], dims={width:n,height:n,bytes:planted,dominant:new Uint8Array(n*n),slots};
const offsets=(x,y)=>8*y*n+4*x+4*n+3;
const rootAudit=rootSteppeGround(dims,{dirtControl:[420,360,34,42]},Array.from({length:50},()=>({x:540,y:360})));
assert.deepEqual(rootAudit,{rooted:1,unrooted:0});
assert.equal(planted[offsets(21,18)],0);
assert.deepEqual(cell(planted,21,18),cell(next,21,18),'preserve the reviewed dirt control exactly');
assert.equal(cell(planted,26,18).slice(0,2).reduce((s,v)=>s+v),0,'unrooted ground is never sward');
assert(cell(planted,27,18)[0]+cell(planted,27,18)[1]>0,'rooted soil retains some sward');
for(let y=0;y<n;y++)for(let x=0;x<n;x++) {
  assert.equal(cell(planted,x,y).reduce((s,v)=>s+v)+planted[offsets(x,y)],255);
  assert.deepEqual(cell(planted,x,y).slice(2),cell(next,x,y).slice(2),'no change to crossing, river or ledge weights');
}
assert.deepEqual(t.heights,heights);
assert.deepEqual(t.layerIndex,layers);
assert.deepEqual(t.passability,pathing);
assert(dantooineRecipe.detail.zones.every(z=>z.kind==='grass'||z.kind==='reeds'));
const {anchors, grassPaint}=dantooineRecipe.detail;
assert(anchors?.roots.length >= 6 && anchors.models.length === 2 && anchors.models[0].triangles > anchors.models[1].triangles);
assert(grassPaint.zones.some(z=>z.id==='ruin-bench') && grassPaint.spacing < 3);
const square=(a,b,c,d)=>[[a,b],[c,b],[c,d],[a,d]],
  mask={...grassPaint,zones:[{id:'one',points:square(0,0,70,70),density:1,feather:3},{id:'two',points:square(20,10,90,55),density:.5,feather:7}],keepClear:[square(30,30,50,50)]},
  sample=(x,y)=>y<55&&x>10?{z:x*.01,fit:1,grade:y>52?1:0}:null,
  plot=planPaintedGrass(mask,sample), roots=plot.tiles.flatMap(t=>t.rows);
assert(roots.length>300 && new Set(roots.map(r=>r.id)).size===roots.length);
assert(roots.every(p=>p.x>10 && p.y<=52 && !(p.x>30&&p.x<50&&p.y>30&&p.y<50)));
assert.deepEqual(planPaintedGrass({...mask,zones:[...mask.zones].reverse()},sample),plot);
assert.deepEqual(planPaintedGrass({...mask,height:[.9,1]},sample).tiles.flatMap(t=>t.rows.map(p=>[p.x,p.y,p.z])),roots.map(p=>[p.x,p.y,p.z]));
assert.throws(()=>planPaintedGrass({...mask,spacing:0},sample),/Invalid grass paint/);
const scale={model:'Stormtrooper',restored:true,shot:'plant-scale.png',measurements:roots.length,unitHeight:14.87,p90:3.11,max:3.35};
checkPlantScale(scale,grassPaint);
assert.throws(()=>checkPlantScale({...scale,max:8},grassPaint),/Oversized planting/);
const wind={set(...v){this.v=v;}},cloud={texture:'sky',drift:[3,4]};
grassWind(wind,cloud,12,{level:0},grassPaint.wind);const dry=wind.v;
grassWind(wind,cloud,14,{level:1},grassPaint.wind);
assert.deepEqual(wind.v.slice(0,2),dry.slice(0,2));assert(wind.v[3]>dry[3]);
grassWind(wind,{drift:[0,0]},16,{level:1},grassPaint.wind);assert.equal(wind.v[3],0);
assert.equal(defaultLandscapeOptions()[dantooineRecipe.option], true);
assert.deepEqual({...defaultLandscapeOptions(), dantooineLandscape:false}.dantooineLandscape, false);
assert.deepEqual(defaultLandscapeOptions([{option:'pilot'},{option:'wholeMap',release:true}]),{pilot:false,wholeMap:true});
const map=dantooineRecipe.path.toLowerCase().replaceAll('/','\\');
assert.equal(selectStockLandscape('stock','foc',map),dantooineRecipe);
assert.equal(selectStockLandscape('stock','eaw',map),undefined);
assert.equal(selectStockLandscape('workshop','foc',map),undefined);
assert.equal(selectStockLandscape('stock','foc','DATA/ART/MAPS/_LAND_PLANET_DANTOOINE_02.TED'),undefined);
console.log('PASS Dantooine: render-only terrain, pasture and skyline pins, scoped default and original override');
