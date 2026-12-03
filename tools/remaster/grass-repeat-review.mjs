// Private, framebuffer-based diagnostic. Never accepted as release evidence.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {PNG} from 'pngjs';
import {hashBytes,hashJson,readJson} from './release-review.mjs';
import {renderedRepeat} from './rendered-repeat.mjs';
import {overlay} from './scene-diagnostics-board.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const labels={combined:'Composed candidate',ground:'Terrain, painted blades off', 'neutral-blades':'Painted blades over neutral terrain', 'neutral-ground':'Same neutral terrain, blades off',restored:'Restored candidate'};
const pct=n=>(n*100).toFixed(1)+'%';

function checkPlan(plan,job,recipe){
  if(plan.job!==job.id||plan.map!==job.file||plan.stamp!==recipe.stamp||recipe.job!==job.id||job.scope.edition!=='foc'||job.scope.order?.length!==0)
    throw Error('Grass review needs the exact bound stock FoC job and stamp');
  if(!Array.isArray(plan.views)||!plan.views.length||plan.views.length>8||new Set(plan.views.map(v=>v.id)).size!==plan.views.length||
    plan.views.some(v=>!(/^[a-z][a-z0-9-]{1,40}$/).test(v.id)||!['turf','control','aligned'].includes(v.role)||v.camera?.length!==5||!v.camera.every(Number.isFinite)||
      v.patch?.length!==3||!v.patch.every(Number.isFinite)||v.patch[2]<48||v.patch[2]>360||!v.note?.trim()))throw Error('Need named camera stops and measured field patches');
  const turf=plan.views.filter(v=>v.role==='turf');
  if(recipe.detail?.grassPaint){
    if(turf.length<3||!turf.every(v=>same(v.patch,turf[0].patch))||new Set(turf.map(v=>v.camera[4])).size<2||new Set(turf.map(v=>v.camera[2])).size<2||!plan.views.some(v=>v.role==='control'))
      throw Error('Use the same turf patch at multiple yaws and zooms, with a contrasting control');
  }else if(plan.views.some(v=>v.role!=='aligned'))throw Error('No painted grass on this binding; use an aligned control only');
}

function pixel(image,point){
  const {width,height,data}=image;
  const x=Math.round(point[0]*(width-1)),y=Math.round(point[1]*(height-1));
  const i=4*(x+y*width);
  return [data[i],data[i+1],data[i+2]];
}
const lum=p=>.2126*p[0]+.7152*p[1]+.0722*p[2];
const distance=(p,q)=>p.reduce((n,v,i)=>n+Math.abs(v-q[i])/3,0);

export function grassRepeatBoard(dir,plan,r,recipe,sky){
  if(r.kind!=='rendered-grass-repeat'||r.job!==plan.job||r.map!==plan.map||r.stamp!==plan.stamp||r.hud!==true||r.sky!==sky)throw Error('Unmatched grass receipt');
  const read=(name,digest)=>{const b=fs.readFileSync(path.join(dir,name));if(hashBytes(b)!==digest)throw Error('Changed grass evidence: '+name);return b;};
  const results=[], panels=plan.views.map(({id,role,patch,camera,note})=>{
    const row=r.views[id];if(!Number.isInteger(row?.changed)||row.changed>40||row.changed<0)throw Error('Missing restored grass control: '+id);
    const {sample,projection}=JSON.parse(read(id+'-sample.json',row.sample)), {meta:m}=sample, {width,points,pin}=projection;
    if(!same(camera,pin.camera)||!same(camera,m.camera)||!same(pin.phase,m.phase)||pin.time!==m.time||m.job!==r.job||m.stamp!==r.stamp||m.backend!==r.backend||m.tier!==r.tier||m.sky!==sky||
      points.length!==width*width||points.some(p=>p!==null&&(p.length!==2||p.some(n=>!Number.isFinite(n)||n<0||n>1))))throw Error('Unmatched grass readback: '+id);
    const states=Object.keys(labels).filter(s=>role!=='aligned'||['combined','restored'].includes(s));
    const images=Object.fromEntries(states.map(s=>[s,PNG.sync.read(read(`${id}-${s}.png`,row.frames[s]))]));
    const layers=Object.fromEntries(states.filter(s=>s!=='restored').map(s=>[s,points.map(p=>p?pixel(images[s],p):null)]));
    const field=s=>layers[s].map(p=>p?lum(p):null);
    const blade=role==='aligned'?null:layers['neutral-blades'].map((p,i)=>p?distance(p,layers['neutral-ground'][i]):null);
    const measure=role==='control'?()=>({state:'sparse-control'}):v=>renderedRepeat(v,width,role);
    // Compare the neutral base separately: a textured or shadowed baseline can
    // invalidate attribution from the neutral difference alone.
    const scores={combined:measure(field('combined')),...(blade?{ground:measure(field('ground')),neutral:measure(field('neutral-ground')),blades:measure(blade)}:{})};
    const changedField=blade&&blade.filter(n=>n>4).length, pointsOn=points.filter(Boolean).length;
    const patchCells=sample.cells.filter((c,i)=>{const x=sample.origin[0]+(i%sample.width+.5)*sample.step,y=sample.origin[1]+(Math.floor(i/sample.width)+.5)*sample.step;return c?.surface&&x>=patch[0]&&x<patch[0]+patch[2]&&y>=patch[1]&&y<patch[1]+patch[2];});
    const turfSlots=new Set(Object.keys(recipe.slots).map(Number).filter(i=>recipe.donors.some(d=>d.id===recipe.slots[i].family&&d.role==='grass')));
    const natural=patchCells.filter(c=>c.builtSlot===null), built=patchCells.filter(c=>c.builtSlot!==null&&c.aligned).length;
    const turfShare=role==='aligned'||!natural.length?null:natural.reduce((n,c)=>n+c.weights.reduce((s,w,i)=>s+(turfSlots.has(sample.channels[i].id)?w/255:0),0),0)/natural.length;
    if(role==='aligned'&&!built)throw Error('Aligned patch missed authorized paving');
    results.push({id,role,step:patch[2]/width,turfShare,built,pointsOn,changedField,pin,scores});
    // World-grid detail panes show exactly what was measured; full HUD-on frames remain linked.
    const grid=(name,src)=>{const img=new PNG({width,height:width});for(let i=0;i<src.length;i++){
      const j=4*((width-1-Math.floor(i/width))*width+i%width), p=src[i];
      const q=p===null?[20,28,44]:Array.isArray(p)?p:[p*2,p*2,p*2].map(a=>Math.min(255,Math.round(a)));
      q.forEach((a,k)=>img.data[j+k]=a);img.data[j+3]=255;
    }const f=`${id}-grid-${name}.png`;fs.writeFileSync(path.join(dir,f),PNG.sync.write(img));return `<figure><img class="grid" src="${f}" alt="${esc(name)} world sample"><figcaption>${esc(name)} · sampled square</figcaption></figure>`;};
    const cards=states.map(s=>`<figure><a href="${id}-${s}.png"><img loading="lazy" src="${id}-${s}.png" alt="${esc(labels[s])}"></a><figcaption>${esc(labels[s])} · open full frame</figcaption></figure>`).join('');
    const rows=Object.entries(scores).map(([key,score])=>`<li>${esc(key)}: <b>${esc(score.state)}</b>${score.offsets?' · '+score.family+' · repeat offsets '+score.offsets.map(o=>`(${o.xy.map(n=>(n*patch[2]/width).toFixed(1)).join(', ')})`).join(', ')+' world units (+X,+Y)':''}</li>`).join('');
    return `<section><h2>${esc(id)}</h2><p>${esc(note)}</p><p>${esc(pin.sky)} / ${esc(pin.phase[0])}, rain surface ${Number(pin.wet).toFixed(2)} · camera ${esc(camera.join(', '))} · ${pin.roots.detail} detail / ${pin.roots.silhouette} silhouette roots in patch · ${turfShare===null?`${built} authorized aligned cells`:`${pct(turfShare)} grass donor weight in sampled natural cells · wind power ${pin.wind?.[3]?.toFixed(2)??'unread'}`}. ${blade?`${changedField} of ${pointsOn} projected samples changed with blades over the neutral control.`:''}</p><ul>${rows}</ul><div class="cards">${cards}</div><div class="cards">${grid('combined',layers.combined)}${blade?grid('ground',layers.ground)+grid('blade-difference',blade):''}</div>
      <details><summary>Mounted eligibility and roots (world space)</summary>${overlay(sample,'habitat')}</details><details><summary>Bound substrate and slope</summary>${overlay(sample,'materials')}${overlay(sample,'slopes')}</details></section>`;
  });
  // A warning is a witness, not a diagnosis. Do not attribute it to one layer
  // just because a different period appeared there or one view missed it.
  const warnings=results.flatMap(v=>Object.entries(v.scores).filter(([,s])=>s.state==='repeat-warning').map(([s])=>`${v.id}/${s}`));
  r.repeat={plan:hashJson(plan),state:plan.views[0].role==='aligned'?'aligned-control':'not isolated',warnings,results};
  const file=path.join(dir,'grass-repeat.html');
  fs.writeFileSync(file,`<!doctype html><meta charset="utf-8"><title>Rendered grass repeat</title><style>body{background:#171d27;color:#edf4ff;font:16px system-ui;max-width:1460px;margin:auto;padding:20px}a{color:#a1d9ff}img,svg{display:block;width:100%;height:auto}svg{max-height:340px}.grid{max-width:260px;image-rendering:pixelated}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}figure,details{background:#253142;margin:0;padding:10px}section{margin:32px 0}.legend{list-style:none}.legend span{display:inline-block;width:1em;height:1em}</style><h1>Rendered repeat · ${esc(r.map)}</h1><p><b>${esc(r.repeat.state)}</b> · ${warnings.length?'Inspect '+esc(warnings.join(', ')):'No repeat warnings in scored views. This does not certify clean turf.'} · ${esc(r.backend)} ${r.tier}px. <a href="report.json">Open report</a></p><p>The same world patch is sampled through each mounted camera, not from the donor DDS. Projection uses the TED surface as an approximation and is not an occlusion mask. Only painted grass is toggled; props and other plants stay in the frame. The neutral difference includes blade pixels and any resulting shadow change; it is not a pure geometry mask. Compare with the full frames, root map and slope. A low signal, sparse control or warning never proves the cause of the original hexes.</p>${panels.join('')}`);
  return file;
}

export async function captureGrassRepeat(job,home,planFile,backend,sky='Sunrise_Clear'){
  const planet=job.file.match(/^_MP_LAND_(DANTOOINE|NABOO)\.TED$/)?.[1]?.toLowerCase();
  if(!planet||!['Sunrise_Clear','Sunrise_Rain'].includes(sky)||(planet==='naboo'&&sky!=='Sunrise_Clear'))throw Error('Register this grass route and authored sky first');
  const recipe=(await import(`../../public/js/${planet}-recipe.js`))[planet+'Recipe'], plan=readJson(planFile);
  checkPlan(plan,job,recipe);
  const base=path.join(home,'grass',job.id);fs.mkdirSync(base,{recursive:true});
  const dir=fs.mkdtempSync(path.join(base,'run-'));
  const copy=path.join(dir,'plan.json'),launch=path.join(dir,'launch.json');fs.writeFileSync(copy,JSON.stringify(plan));
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(REMASTER_|YAVIN_|LOOK_BACKEND$)/i.test(k)));
  const run=spawnSync(process.execPath,['tools/check-yavin-remaster.cjs'],{cwd:root,stdio:'inherit',env:{...env,LOOK_BACKEND:backend,REMASTER_RUN_DIR:dir,REMASTER_MAP:planet,
    REMASTER_GRASS_FILE:copy,REMASTER_CHECK:'look',REMASTER_SCENE_AUDITION:'1',...(planet==='dantooine'?{REMASTER_SKY:sky}:{})}});
  if(run.error)throw run.error;
  if(run.status!==0)throw Error('Mounted grass review blocked. Launch receipt: '+launch);
  const folder=path.join(dir,`universal-${planet}-look`,backend), files=fs.readdirSync(folder).map(d=>path.join(folder,d,'report.json')).filter(fs.existsSync);
  if(files.length!==1)throw Error('Missing fresh mounted grass report');
  const report=files[0],r=readJson(report);
  if(r.backend!==backend)throw Error('Unexpected grass renderer');
  const board=grassRepeatBoard(path.dirname(report),plan,r,recipe,planet==='naboo'?r.sky:sky);
  fs.writeFileSync(report,JSON.stringify(r,null,2)+'\n');
  return {board,report,launch};
}
