// Private landform evidence, not a release receipt.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {requireDirection} from './direction.mjs';
import {diagnoseLandform,requireLandformIntegrity} from './landform-profile.mjs';
import {hashBytes,hashJson,readJson} from './release-review.mjs';
import {overlay} from './scene-diagnostics-board.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const id=s=>typeof s==='string'&&/^[a-z][a-z0-9-]{1,40}$/.test(s);
const nums=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
const labels={original:'Stock',silhouette:'Neutral terrain · authored light',terrain:'Terrain materials · dressing hidden',remaster:'Composed candidate',pan:'Composed side pan',restored:'Restored stock'};
const colors=['#f9d28a','#84c9ea','#f19bbb'];

function validatePlan(p,job,recipe,brief){
  if(p.job!==job.id||p.map!==job.file||p.stamp!==recipe.stamp||recipe.job!==job.id||job.scope.edition!=='foc'||job.scope.order?.length!==0)
    throw Error('Landform plan needs the exact stock FoC job and binding');
  if(!brief.views.some(v=>v.sha256===p.reference)||!p.feature?.trim()||!['crest','face','foot'].every(k=>p.process?.[k]?.trim()))throw Error('Need a pinned reference and geological sequence');
  if(!nums(p.window,4)||!p.window.every(Number.isInteger)||p.window.some((n,i)=>n<(i<2?0:2)||i>=2&&n>64)||
    !p.lines?.length||p.lines.length>3||new Set(p.lines.map(l=>l.id)).size!==p.lines.length||p.lines.some(l=>!id(l.id)||!Number.isInteger(l.samples)||l.samples<8||l.samples>65||l.ends?.length!==2||l.ends.some(x=>!nums(x,2)||x.some((n,i)=>n<p.window[i]||n>p.window[i]+20*p.window[i+2]))||same(...l.ends)))
    throw Error('Need a bounded world window and one to three distinct transects');
  if(!Array.isArray(p.looksOpen)||p.looksOpen.some(x=>!nums(x,2))||!p.limits||!['flatFraction','repeatError','joinGap'].every(k=>Number.isFinite(p.limits[k])&&p.limits[k]>0)||p.limits.flatFraction>=1||p.limits.repeatError>=1)
    throw Error('Invalid passability claim or diagnostic limits');
  const profile=p.views?.filter(v=>v.role==='profile')||[];
  if(p.views?.length!==4||new Set(p.views.map(v=>v.id)).size!==4||profile.length!==2||p.views.filter(v=>v.role==='command').length!==1||p.views.filter(v=>v.role==='troops').length!==1||
    p.views.some(v=>!id(v.id)||(v.role==='troops'?v.camera!=null:!nums(v.camera,5)))||Math.cos(profile[0].camera[4]-profile[1].camera[4])>.5)
    throw Error('Need two contrasting profile azimuths, command and deployed troop witness');
}

function directional(grid,profiles,az){
  const {x,y,width:w,height:h,heights:z,step}=grid;
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<2||h<2||w>64||h>64||step!==20||!nums(z,(w+1)*(h+1)))throw Error('Missing mounted height field');
  const at=(a,b)=>z[b*(w+1)+a], shade=new Map();
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const dx=(at(i+1,j)+at(i+1,j+1)-at(i,j)-at(i,j+1))/(2*step),dy=(at(i,j+1)+at(i+1,j+1)-at(i,j)-at(i+1,j))/(2*step);
    const k=Math.round(42+200*Math.max(0,(.56-.82*(dx*Math.cos(az)+dy*Math.sin(az)))/Math.hypot(1,dx,dy)));
    shade.set(k,(shade.get(k)||'')+`M${i} ${h-1-j}h1v1h-1z`);
  }
  const lines=profiles.map((p,i)=>`<polyline fill="none" stroke="${colors[i]}" stroke-width=".25" points="${p.points.map(q=>`${(q.xy[0]-x)/step},${h-(q.xy[1]-y)/step}`).join(' ')}"/>`);
  return `<svg role="img" aria-label="Directional shading from mounted base heights" viewBox="0 0 ${w} ${h}">${[...shade].map(([k,d])=>`<path d="${d}" fill="rgb(${k},${k},${k})"/>`).join('')}${lines.join('')}</svg>`;
}

function chart(profile){
  const {id,points}=profile,z=points.flatMap(p=>[p.base,p.drawn].filter(Number.isFinite)),min=Math.min(...z),max=Math.max(...z);
  const x=k=>18+364*k/(points.length-1),y=n=>105-85*(n-min)/Math.max(1,max-min), xSpan=Math.hypot(...points[0].xy.map((v,i)=>v-points.at(-1).xy[i]));
  const series=(key,color)=>`<path fill="none" stroke="${color}" stroke-width="2" d="${points.map((p,k)=>Number.isFinite(p[key])?`${k&&Number.isFinite(points[k-1][key])?'L':'M'}${x(k)} ${y(p[key])}`:'').join(' ')}"/>`;
  return `<figure><svg role="img" aria-label="Stock and candidate height profile for ${esc(id)}" viewBox="0 0 400 132">${series('base','#d6c3a3')}${series('drawn','#81bee0')}${points.map((p,i)=>`<circle cx="${x(i)}" cy="114" r="2.1" fill="${p.open?'#9bc69b':'#f38a80'}"/>`).join('')}</svg><figcaption>${esc(id)} · ${xSpan.toFixed(0)} units across, ${(max-min).toFixed(1)} units of rise. Beige: stock; blue: drawn candidate; dots show sampled open (green) or blocked (red).</figcaption></figure>`;
}

export function landformBoard(dir,home,p,r,brief){
  if(r.kind!=='landform-review'||r.job!==p.job||r.map!==p.map||r.stamp!==p.stamp||!r.hud||!r.firstBattlefield)throw Error('Need the exact mounted landform receipt');
  const source=brief.views.find(v=>v.sha256===p.reference), ref=path.join(home,'references','reviewed-images',p.reference);
  const cached=fs.existsSync(ref);
  if(cached&&hashBytes(fs.readFileSync(ref))!==p.reference)throw Error('Changed landform reference cache');
  const read=(name,hash)=>{const b=fs.readFileSync(path.join(dir,name));if(hashBytes(b)!==hash)throw Error('Changed landform evidence: '+name);return b;};
  let findings=[], witnesses={};
  const panels=p.views.map(v=>{
    const row=r.views[v.id];
    if(![row?.undo,row?.rollback].every(n=>Number.isInteger(n)&&n>=0&&n<=40))throw Error('Missing restoration: '+v.id);
    const {stock,candidate,projection}=JSON.parse(read(`${v.id}-shape.json`,row.hash));
    if(!same(stock.pin,candidate.pin)||!same(candidate.pin,row.pin)||candidate.pin.sky!==r.sky||(v.camera&&!same(candidate.pin.camera,v.camera)))throw Error('Unmatched landform camera/light: '+v.id);
    requireLandformIntegrity(stock,candidate,{looksOpen:p.looksOpen});
    const states=Object.keys(labels).filter(s=>v.role!=='troops'||['original','remaster','restored'].includes(s));
    const frames=states.map(s=>{const f=`${v.id}-${s}.png`;read(f,row.frames[s]);return `<figure><a href="${f}"><img loading="lazy" src="${f}" alt="${esc(v.id+' '+labels[s])}"></a><figcaption>${esc(labels[s])}</figcaption></figure>`;}).join('');
    const stretch=projection?.cells.filter(c=>c?.surface&&c.framed&&Number.isFinite(c.projection)).map(c=>c.projection).sort((a,b)=>a-b)||[];
    const projectionNote=stretch.length?`Projected texture stretch at p90: ${stretch[Math.floor((stretch.length-1)*.9)].toFixed(2)}× across strongly assigned natural cells. Check tilted grain in the terrain-material frame; this ratio is not a screen measurement.`:'No eligible dominant natural cells for the projection estimate.';
    let plots='',replay='';
    if(v.role==='command'){
      findings=diagnoseLandform({profiles:candidate.profiles,joins:candidate.joins,limits:p.limits});
      const jrows=candidate.joins.map(j=>`<tr><td>${esc(j.model)} · ${j.xy.map(x=>x.toFixed(0)).join(', ')}</td><td>${j.span.toFixed(1)} × ${j.height.toFixed(1)}</td><td>${j.gaps.length?j.gaps.map(g=>g.toFixed(1)).join(', '):'unmeasured'}</td></tr>`).join('');
      plots=`<h3>Crest, face and foot · mounted ground cuts</h3><div class="cards">${candidate.profiles.map(chart).join('')}</div><div class="cards">${[.5,.5+Math.PI].map((a,i)=>`<figure>${directional(candidate.grid,candidate.profiles,a)}<figcaption>${i?'Opposing':'First'} neutral direction (computed from mounted base heights, not a weather change). ${candidate.profiles.map((l,j)=>`<span style="color:${colors[j]}">${esc(l.id)}</span>`).join(' / ')}</figcaption></figure>`).join('')}</div>`;
      replay=`<h3>Rock scale and join samples</h3><p>Span × height in world units. Gaps are the lower mesh envelope relative to the terrain, sampled across the footprint; small protruding or buried edges can be normal. Check the actual image and do not move an authored prop on this value alone.</p><table><thead><tr><th>Prop at world position</th><th>Span × height</th><th>Sample offsets</th></tr></thead><tbody>${jrows}</tbody></table><ul>${findings.map(f=>`<li>${esc(f.code)}: ${esc(f.profile??f.model??f.profiles.join(' / '))}</li>`).join('')}</ul>`;
      witnesses={...witnesses,joins:candidate.joins.length,profiles:candidate.profiles.map(l=>({id:l.id,points:l.points.length,blocked:l.points.filter(p=>!p.open).length}))};
    }
    if(v.role==='troops'){
      witnesses={...witnesses,troops:candidate.units.length,localReliefDelta:Math.max(...candidate.units.map((u,i)=>Math.abs(u.drawn-stock.units[i].drawn)))};
      replay='<p>Mounted deployment contact; this is not a traversal of the inspected ridge or a validation of a new route.</p>';
    }
    return `<section><h2>${esc(v.id)}</h2><p>${esc(row.pin.sky)} · ${esc(row.pin.phase[0])} · camera ${esc(row.pin.camera.join(', '))}</p><div class="cards">${frames}</div>${plots}${projection?`<details><summary>Projection and material masks (not screen masks)</summary><p>${projectionNote}</p><div class="cards">${overlay(projection,'materials')}${overlay(projection,'slopes')}</div></details>`:''}${replay}</section>`;
  }).join('');
  r.landform={plan:hashJson(p),reference:p.reference,findings,witnesses};
  const file=path.join(dir,'landform-review.html');
  fs.writeFileSync(file,`<!doctype html><meta charset="utf-8"><title>Landform review · ${esc(p.feature)}</title><style>body{background:#181f29;color:#e9f2ff;font:16px system-ui;max-width:1500px;margin:auto;padding:22px}a{color:#a5d9ff}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:9px}figure,details,td,th{background:#243141;margin:0;padding:9px;text-align:left}img,svg{display:block;max-width:100%;width:100%;height:auto;max-height:470px;object-fit:contain}section{margin-top:38px}.reference{max-width:620px}</style><h1>${esc(p.feature)}</h1><p>Private mounted diagnostic · ${esc(r.backend)} ${r.tier}px · <a href="report.json">Receipt</a>. Compare neutral silhouette before material and dressing. Profiles show geometry; the shaded diagrams are derived from mounted heights and do not reproduce the atmosphere. Sampled openings are not a navigated path.</p><h2>Reference and intended sequence</h2><p>${esc(source.visible)} ${esc(source.settingCue)}</p><a href="${esc(source.page)}">Reference source</a>${cached?`<img class="reference" alt="Pinned geological reference" src="${esc(pathToFileURL(ref).href)}">`:'<p>Pinned source image is not in the local cache; do not substitute an unreviewed image.</p>'}<ul>${Object.entries(p.process).map(([k,t])=>`<li><b>${esc(k)}</b>: ${esc(t)}</li>`).join('')}</ul>${panels}`);
  return file;
}

export async function reviewLandform(job,home,planFile,backend){
  const planet=job.file.match(/^_MP_LAND_(DANTOOINE|GEONOSIS)\.TED$/)?.[1]?.toLowerCase();
  if(!planet)throw Error('Register the exact landform mount first');
  const recipe=(await import(`../../public/js/${planet}-recipe.js`))[planet+'Recipe'], brief=requireDirection(job),p=readJson(planFile);
  validatePlan(p,job,recipe,brief);
  const base=path.join(home,'landform',job.id);fs.mkdirSync(base,{recursive:true});
  const dir=fs.mkdtempSync(path.join(base,'run-')),copy=path.join(dir,'plan.json'),launch=path.join(dir,'launch.json');fs.writeFileSync(copy,JSON.stringify(p));
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(REMASTER_|YAVIN_|LOOK_BACKEND$)/i.test(k)));
  const run=spawnSync(process.execPath,['tools/check-yavin-remaster.cjs'],{cwd:root,stdio:'inherit',env:{...env,LOOK_BACKEND:backend,REMASTER_RUN_DIR:dir,REMASTER_MAP:planet,
    REMASTER_LANDFORM_FILE:copy,REMASTER_CHECK:'look',REMASTER_SCENE_AUDITION:'1'}});
  if(run.error)throw run.error;
  if(run.status!==0)throw Error('Mounted landform review blocked. Launch receipt: '+launch);
  const folder=path.join(dir,`universal-${planet}-look`,backend), reports=fs.readdirSync(folder).map(n=>path.join(folder,n,'report.json')).filter(fs.existsSync);
  if(reports.length!==1)throw Error('Missing fresh landform report');
  const report=reports[0],r=readJson(report);
  if(r.backend!==backend)throw Error('Wrong mounted landform renderer');
  const board=landformBoard(path.dirname(report),home,p,r,brief);
  fs.writeFileSync(report,JSON.stringify(r,null,2)+'\n');
  return {board,report,launch};
}
