// Private material iteration, never a composed-landscape or release receipt.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { requireDirection } from './direction.mjs';
import { checkMountedTerrain, completeTerrain } from './terrain-policy.mjs';
import { auditMaterialUse } from './composition-audit.mjs';
import { hashBytes, hashJson, readJson } from './release-review.mjs';
import { overlay } from './scene-diagnostics-board.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const viewKey=/^[a-z][a-z0-9-]{1,47}$/;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const text=s=>typeof s==='string'&&s.trim().length>=12;
const states={original:'Stock · authored daylight/phase',remaster:'Composed candidate',ground:'Candidate · generated planting hidden',albedo:'Albedo at matched light · flat texture height & surface',surface:'Flattened albedo · live texture normals, roughness & height',atmosphere:'Candidate · shipping atmosphere',pan:'Candidate · short side pan',restored:'Restored stock'};
const profile=['original','ground','albedo','atmosphere'];

function planFor(file,job,terrain){
  const p=readJson(file), roles=['natural-edge','built-edge','open-control'];
  if(p.job!==job.id||p.map!==job.file||p.stamp!==terrain.stamp||job.scope.edition!=='foc'||job.scope.order?.length!==0)
    throw Error('Material plan needs the exact stock FoC map and candidate stamp');
  if(!p.regions?.some(r=>r.role!=='open-control')||!p.regions?.some(r=>r.role==='open-control')||
    new Set(p.regions.map(r=>r.view)).size!==p.regions.length||p.regions.some(r=>!viewKey.test(r.view)||!roles.includes(r.role)||!text(r.cause)||!text(r.scale)))
    throw Error('Plan needs an edge plus a named open control and an inspection at scale');
  if (p.mode!==undefined && (p.mode!=='placement' || !p.regions.some(r=>r.role==='built-edge') || p.regions.some(r=>r.role==='natural-edge'||r.edge)))
    throw Error('Placement-only review needs a built edge and an open control');
  const names=terrain.donors.map(d=>d.id);
  if(Object.keys(p.legend||{}).length!==names.length||names.some(n=>!['neighbors','forbid','near','mid','broad'].every(k=>text(p.legend[n]?.[k]))))
    throw Error('Describe neighbors, exclusions and three viewing scales for every bound donor');
  return p;
}

// Display color distance at the reviewer-pinned on-ground locations; this includes
// lighting and haze. Not a BRDF measurement, screen mask, or standalone verdict.
function contrastAt(image,points){
  const {width,height,data}=PNG.sync.read(image);
  const pair=points.map(([u,v])=>{
    const x=Math.round(u*(width-1)),y=Math.round(v*(height-1)),r=6;
    if(!Number.isFinite(u)||!Number.isFinite(v)||x-r<0||y-r<0||x+r>=width||y+r>=height)throw Error('Palette sample outside image');
    const rgb=[[],[],[]];
    for(let j=y-r;j<=y+r;j++)for(let i=x-r;i<=x+r;i++)for(let k=0;k<3;k++)rgb[k].push(data[4*(j*width+i)+k]);
    return rgb.map(a=>a.sort((x,y)=>x-y)[a.length>>1]);
  });
  if(pair.flat().some(n=>n<=5||n>=250))return null;
  return Math.hypot(...pair[0].map((n,k)=>n-pair[1][k]))/(255*Math.sqrt(3));
}

export function materialBoard(dir,plan,terrain,report){
  if(report.kind!=='material-review'||report.job!==plan.job||report.map!==plan.map||report.look?.hud?.visible!==true||
    !same(report.look.views,plan.regions.map(r=>r.view)))throw Error('Need the planned mounted material capture and visible HUD');
  checkMountedTerrain(terrain, report);
  const read=(name,hash)=>{
    const b=fs.readFileSync(path.join(dir,name));
    if(hash!==hashBytes(b))throw Error('Changed material evidence: '+name);
    return b;
  };
  const results=[], placement=plan.mode==='placement';
  const captureStates=Object.entries(states).filter(([state])=>!placement||['original','remaster','pan','restored'].includes(state));
  const panels=plan.regions.map(region=>{
    const {view,role}=region, row=report.views[view], d=row?.diagnostics;
    const rollback=[row?.rollback,d?.rollback,...(placement?[]:[row?.materialRollback])];
    if(!rollback.every(n=>Number.isInteger(n)&&n>=0&&n<=40)||d.file!==`${view}-diagnostics.json`)throw Error('Missing material rollback: '+view);
    const sample=JSON.parse(read(d.file,d.sha256)), m=sample.meta, images={};
    if(m.job!==plan.job||m.stamp!==terrain.stamp||m.map!==plan.map||m.sky!==report.sky||m.tier!==report.stats.width||m.backend!==report.backend||
      !same(m.camera,report.cameras[view]))throw Error('Wrong material readback: '+view);
    const mips=row.scene.mipChain;
    if(!Array.isArray(mips)||mips[0]!==m.tier||mips.at(-1)!==1||mips.some((n,i)=>n!==m.tier/2**i))throw Error('Missing loaded mip chain: '+view);
    for(const [state] of captureStates){
      const f=d.frames?.[state], expected=state==='pan'?[m.camera[0]+9,m.camera[1]+3,...m.camera.slice(2)]:m.camera;
      if(f?.state!==state||f.time!==m.time||f.sky!==m.sky||!same(f.phase,m.phase)||!same(f.camera,expected))throw Error('Unmatched material frame: '+view+' / '+state);
      const file=`${view}-${state}.png`;
      images[state]=read(file,report.look.imageHashes?.[file]);
    }
    const edge=region.edge;
    if(edge?.points && (edge.points.length!==2||edge.points.some(p=>p.length!==2)||!text(edge.basis)))throw Error('Palette samples need two reviewed points and a description');
    const samples=edge?.points?Object.fromEntries(profile.map(s=>[s,contrastAt(images[s],edge.points)])):null;
    const contrast=samples&&!Object.values(samples).includes(null)?samples:null;
    const audit=auditMaterialUse({role,use:report.groundUse,region,sample,contrast});
    results.push({view,role,...audit});
    const frames=captureStates.map(([state,label])=>{
      const url=esc(pathToFileURL(path.join(dir,`${view}-${state}.png`)).href);
      return `<figure><a href="${url}"><img loading="lazy" src="${url}" alt="${esc(view+' '+state)}"></a><figcaption>${esc(label)}</figcaption></figure>`;
    }).join('');
    const pct=n=>(100*n).toFixed(1)+'%';
    const projection=sample.cells.filter(c=>c?.surface&&c.framed&&!c.aligned&&c.projection!=null).map(c=>c.projection).sort((a,b)=>a-b);
    return `<section><h2>${esc(view)} · ${esc(role)}</h2><p>${esc(region.cause)} ${esc(region.scale)}</p>
      <p>${esc(m.sky)} · phase ${esc(m.phase[0])} ${placement?'· placement control only':`· shipping atmosphere ${esc(d.frames.atmosphere.weatherMode)}`} · camera ${esc(m.camera.join(', '))} · loaded mip chain ${mips.join(' / ')}</p>
      <p>${audit.visible} sampled surface cells inside frustum, ${audit.built} authorized built; natural area weights exclude built cells and non-normalized entries.</p>
      <ul>${audit.coverage.map(a=>`<li>Slots ${esc(a.slots.join(', '))}: ${pct(a.actual)} vs ${pct(a.share[0])}–${pct(a.share[1])}</li>`).join('')}</ul>
      <p>Projection stretch, natural dominant cells (p90): ${projection.length?projection[Math.floor((projection.length-1)*.9)].toFixed(2):'not sampled'}. Grid blend band: ${audit.mixed===null?'not measured':audit.mixed.toFixed(0)+' world units (coarse estimate)'}.</p>
      ${edge?.points?`<p>${esc(edge.basis)} Display contrast: ${contrast?Object.entries(contrast).map(([s,v])=>`${s} ${pct(v)}`).join(' · '):'unmeasured (clipped)'}. Sample centers ${esc(JSON.stringify(edge.points))}, normalized image coordinates.</p>`:''}
      <ul>${audit.findings.map(f=>`<li><b>${esc(f.code)}</b>: ${esc(f.message)}</li>`).join('')}</ul>
      <details open><summary>Mounted material map</summary>${overlay({...sample,cells:sample.cells.map(c=>c?.framed&&c.surface?c:null)},'materials')}</details>
      <details><summary>Blend and slope</summary>${overlay(sample,'blend')}${overlay(sample,'slopes')}</details>
      <div class="frames">${frames}</div></section>`;
  }).join('');
  report.material={plan:hashJson(plan),results};
  const legend=terrain.donors.map(d=>{
    const l=plan.legend[d.id], slots=Object.keys(terrain.slots).filter(i=>terrain.slots[i].family===d.id);
    return `<tr><th>${esc(d.id)}<br><small>slots ${esc(slots.join(', '))} · ${esc(d.tileMeters)} m ${d.regular?'aligned repeat':'source tile'}</small></th><td>${esc(l.neighbors)}<br><b>Exclude:</b> ${esc(l.forbid)}</td><td>${esc(l.near)}<br>${esc(l.mid)}<br>${esc(l.broad)}</td></tr>`;
  }).join('');
  const file=path.join(dir,'material-review.html');
  fs.writeFileSync(file,`<!doctype html><meta charset="utf-8"><title>Material review · ${esc(plan.map)}</title><style>body{background:#171c24;color:#eef4fb;font:16px system-ui;max-width:1500px;margin:auto;padding:20px}a{color:#a6dbff}td,th,details,figure{background:#202b37;padding:10px;text-align:left}th{width:19%}summary{cursor:pointer}.frames{display:grid;grid-template-columns:repeat(auto-fit,minmax(285px,1fr));gap:8px}figure{margin:0}img,svg{display:block;width:100%;height:auto}svg{max-height:350px}.legend{list-style:none}.legend span{display:inline-block;width:1em;height:1em;margin-right:8px}section{margin-top:36px}</style>
  <h1>Material review · ${esc(plan.map)}</h1><p>Private mounted controls, not release approval. Authored light, weather phase and terrain geometry remain live in the layer controls; baked displacement is not switched off. The loaded mip chain is not the GPU's per-pixel mip choice. World-space diagrams are not screen-space masks or occlusion tests.</p>
  <p>${esc(terrain.composition.design)} ${report.groundUse.checked} drawn vertices checked map-wide; ${report.groundUse.built} authorized built, ${report.groundUse.illegal} unauthorized, ${report.groundUse.rerouted} rerouted to natural. <a href="report.json">Receipt and hashes</a></p>
  <h2>Material legend</h2><table><thead><tr><th>Family / repeat</th><th>Neighbors / forbidden locations</th><th>Near / mid / broad cues</th></tr></thead><tbody>${legend}</tbody></table>${panels}`);
  return file;
}

export async function reviewMaterials(job,home,planFile,backend){
  const planet=job.file.match(/^_MP_LAND_(DANTOOINE|GEONOSIS|NABOO)\.TED$/i)?.[1]?.toLowerCase();
  if(!planet)throw Error('Register the exact material review mount first');
  const terrain=completeTerrain(job,requireDirection(job)), plan=planFor(planFile,job,terrain);
  const parent=path.join(home,'materials',job.id);fs.mkdirSync(parent,{recursive:true});
  const dir=fs.mkdtempSync(path.join(parent,'run-'));
  const receipt=path.join(dir,'launch.json');
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(REMASTER_|YAVIN_|LOOK_BACKEND$)/i.test(k)));
  const run=spawnSync(process.execPath,['tools/check-yavin-remaster.cjs'],{cwd:root,stdio:'inherit',env:{...env,LOOK_BACKEND:backend,
    REMASTER_RUN_DIR:dir,REMASTER_MAP:planet,REMASTER_CHECK:'look',REMASTER_SCENE_AUDITION:'1',REMASTER_MATERIALS:plan.mode==='placement'?'placement':'1',REMASTER_LOOK_VIEWS:plan.regions.map(r=>r.view).join(',')}});
  if(run.error)throw run.error;
  if(run.status!==0)throw Error('Mounted material review blocked. Launch receipt: '+receipt);
  const base=path.join(dir,`universal-${planet}-look`,backend), reports=fs.readdirSync(base).map(n=>path.join(base,n,'report.json')).filter(fs.existsSync);
  if(reports.length!==1)throw Error('Expected one fresh material report: '+base);
  const report=reports[0], r=readJson(report);
  if(r.backend!==backend)throw Error('Wrong mounted material renderer');
  const board=materialBoard(path.dirname(report),plan,terrain,r);
  fs.writeFileSync(report,JSON.stringify(r,null,2)+'\n');
  return {board,report,receipt};
}
