// Compile a reviewed, ground-led map binding without copying a planet's browser loader.
// Source jobs + reference images stay in workbench temp. Only audited tokens and pins ship.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {parseArgs} from 'node:util';
import {checkRelease} from './release-review.mjs';
import {requireDirection} from './direction.mjs';
import {climatePlan} from './climate.mjs';
import {inspectPlaceViews} from './place-evidence.mjs';
import {completeTerrain} from './terrain-policy.mjs';
import {fingerprint} from './survey.mjs';
const jobId=process.argv[2];if(!/^[0-9a-f]{64}$/.test(jobId||''))throw Error('Give a reviewed land job ID');
const job=JSON.parse(fs.readFileSync(path.join(os.tmpdir(),'universal-map-remaster-v1/jobs',jobId+'.json'))),
 review=JSON.parse(fs.readFileSync(new URL('terrain/'+jobId+'.json',import.meta.url))),contract=review.binding;
if(job.id!==jobId||fingerprint(job.identity)!==jobId||job.scope.order.length||!contract||!/^[a-z]{2,30}$/.test(contract.key))throw Error('Unsupported or stale ground binding');
const args = parseArgs({ args: process.argv.slice(3), options: { matrix: { type: 'string' }, verdict: { type: 'string' }, 'playability-verdict': { type: 'string' } } }).values;
const brief=requireDirection(job),terrain=completeTerrain(job,brief),{policy,stamp,slots,donors,zones,composition}=terrain,{key,retainedPlants,seed}=contract;
inspectPlaceViews(brief);climatePlan(job,brief);
const living=brief.foliage.review.forms.filter(f=>f.disposition!=='absent');
if(brief.foliage.review.status==='unreviewed'||living.some(f=>f.disposition!=='retain')||Object.keys(retainedPlants).sort().join()!==living.map(f=>f.id).sort().join()||Object.values(retainedPlants).flat().some(f=>!/^[A-Z0-9_]+\.ALO$/.test(f)))throw Error('Need a model list for each reviewed retained growth form');
const profiles=new Map([['arid-basin','foothills'],['glacial-basin','mountains'],['eroded-badlands','foothills'],['terraced-meadow','foothills'],['sinkhole-shelf','foothills'],['river-steppe','foothills']]);
if(!profiles.has(composition.kind)||brief.outskirts.treatment!==profiles.get(composition.kind)||brief.outskirts.foliage.length||!Number.isInteger(seed))throw Error('No supported exterior profile for this direction');
const nonLivingProps=contract.nonLivingProps;
if(brief.foliage.review.disposition==='absent'&&(!Array.isArray(nonLivingProps)||!nonLivingProps.every(f=>/^[A-Z0-9_]+\.ALO$/.test(f))))throw Error('Review the mounted nonliving prop inventory');
const detail=contract.detail;
if(detail){
  if(composition.kind!=='river-steppe'||!Array.isArray(detail.clearings)||!Array.isArray(detail.lanes)||
     detail.clearings.some(c=>!Array.isArray(c)||c.length!==3||!c.every(Number.isFinite)||c[2]<30)||
     detail.lanes.some(l=>!Array.isArray(l)||l.length!==5||!l.every(Number.isFinite)||l[4]<20)||
     !detail.zones?.every(z=>z.kind==='reeds'&&brief.views.some(v=>v.sha256===z.evidence)))
    throw Error('Detail needs reviewed habitat, lanes, clearings and reference pins');
  const {planPaintedGrass}=await import('../../public/js/game/painted-grass.js');
  planPaintedGrass(detail.grassPaint,()=>null); // Validate geometry and bounded sampling, without mounted terrain.
  if(detail.grassPaint.zones.some(z=>!brief.views.some(v=>v.sha256===z.evidence)))
    throw Error('Every painted grass zone needs ground-height reference evidence');
  if(composition.planting){
    const dirt=composition.planting.dirtControl;
    if(dirt?.length!==4||!dirt.every(Number.isFinite)||dirt.some(v=>v<=0)||composition.channels.length!==8)
      throw Error('Root-coupled ground needs its loam channel and a pinned dirt control');
  }
  const a=composition.approach, validLine=line=>Array.isArray(line)&&line.length>=2&&line.length<=16&&line.every(p=>
    p.length===2&&p.every(Number.isFinite)&&p.every((v,i)=>v>=a.rect[i]&&v<=a.rect[i+2]));
  if(a&&(!a.rect?.every(Number.isFinite)||a.rect.length!==4||
    a.rect.slice(0,2).some((v,i)=>v<0||a.rect[i+2]-v<180||a.rect[i+2]-v>1000)||
    !(a.halfWidth>=20&&a.halfWidth<=90)||!validLine(a.trail)||!validLine(a.ledge)||!brief.views.some(v=>v.sha256===a.evidence)))
    throw Error('Need scoped, referenced ruin approach');
  const {planHabitat}=await import('../../public/js/game/habitat-scatter.js');
  planHabitat(detail,()=>null); // Validate the bounded deterministic recipe without mounting the game.
  const pin = (f,folder) => createHash('sha256').update(fs.readFileSync(new URL(f,folder))).digest('hex');
  if(detail.anchors){
    const a=detail.anchors, folder=new URL('../../public/art/yavin-jungle/',import.meta.url),
      donors=JSON.parse(fs.readFileSync(new URL('models.json',folder))).slice(0,2),
      files=['jacaranda.png',...donors.map(r=>r.file)];
    if(a.pack!=='yavin-jungle'||a.asset!=='jacaranda_tree'||a.atlas!==files[0]||a.models?.length!==2||
       a.models.some((r,i)=>['file','vertices','triangles'].some(k=>r[k]!==donors[i][k]))||
       Object.keys(a.files||{}).length!==3||files.some(f=>pin(f,folder)!==a.files[f])||
       !brief.views.some(v=>v.sha256===a.evidence)||!a.roots?.length||a.roots.length>24||
       a.roots.some(r=>!Array.isArray(r)||r.length!==5||!r.every(Number.isFinite)||r[2]<1||r[2]>6||r[4]<.7||r[4]>1.5))
      throw Error('Invalid rooted broadleaf anchors or changed donor bytes');
  }
}
const sceneryURL=new URL(`terrain/${jobId}.scenery.json`,import.meta.url);
const scenery=fs.existsSync(sceneryURL)?JSON.parse(fs.readFileSync(sceneryURL)):null;
if(scenery){
  const hash=/^[a-f0-9]{64}$/;
  for(const [file,def] of Object.entries(scenery.targets))
    if(!/^[A-Z0-9_]+\.ALO$/.test(file)||!hash.test(def.hash)||!Number.isInteger(def.count)||def.count<1||
      !Object.keys(def.slots).length||Object.entries(def.slots).some(([slot,family])=>!/^[A-Z0-9_]+:[A-Z0-9_]*$/.test(slot)||!Object.hasOwn(scenery.donors,family)))
      throw Error('Invalid reviewed scenery model: '+file);
  for(const [file,pin] of Object.entries(scenery.sources))
    if(!/^Data\/Art\/Textures\/[\w-]+\.(dds|tga)$/i.test(file)||!hash.test(pin)) throw Error('Invalid scenery source: '+file);
  for(const row of Object.values(scenery.donors)){
    if(!/^[a-z0-9-]+$/.test(row.id)||!/^[a-z0-9-]+$/.test(row.pack)||!(row.tileMeters>0&&row.tileMeters<=20)) throw Error('Invalid scenery donor');
    const folder=new URL(`../../public/art/${row.pack}/`,import.meta.url);
    const manifest=JSON.parse(fs.readFileSync(new URL('materials.json',folder))).find(x=>x.id===row.id);
    for(const channel of ['color','surface']){
      const bytes=fs.readFileSync(new URL(`${row.id}-${channel}.dds`,folder)), pin=row[channel+'Hash'];
      if(manifest?.[channel+'Hash']!==pin||createHash('sha256').update(bytes).digest('hex')!==pin) throw Error('Changed scenery donor: '+row.id);
    }
  }
}
if(contract.release!==undefined&&typeof contract.release!=='boolean') throw Error('Release must be an explicit boolean');
const r={job:jobId,...(contract.release?{release:true}:{}),...(nonLivingProps?{nonLivingProps}:{}),...(detail?{detail}:{}),...(scenery?{scenery}:{}),edition:job.scope.edition,path:job.identity.path.replaceAll('\\','/'),ted:job.identity.ted,option:key+'Landscape',policy,stamp,slots,donors,zones,composition,retainedPlants,outskirts:{treatment:brief.outskirts.treatment,profile:composition.kind,treeClass:null,seed}};
if (r.release) checkRelease(r, terrain, args.matrix, args.verdict, args['playability-verdict']);
else if (args.matrix || args.verdict || args['playability-verdict'])
  throw Error('Set binding.release: true only once the matrix and both verdicts are complete');
fs.writeFileSync(new URL('../../public/js/'+key+'-recipe.js',import.meta.url),`// Generated by tools/remaster/bind-land.mjs; mounted dependency pins, no mounted art.\nexport const ${key}Recipe = ${JSON.stringify(r,null,2)};\n`);
