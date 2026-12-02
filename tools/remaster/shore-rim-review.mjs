// Private shore/rim inspection. Does not satisfy the release surface or outskirts matrix.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {PNG} from 'pngjs';
import {requireDirection} from './direction.mjs';
import {checkShorePair,shoreLeads} from './surface-audit.mjs';
import {checkOutskirtsAudit,checkReverseRim,rimViews} from './outskirts.mjs';
import {hashBytes,hashJson,readJson} from './release-review.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const bands={'bed':'#294767',shallows:'#5db5c6','wet-band':'#82715e','dry-bank':'#d7a66d'};
const names=Object.keys(bands);
const shot=(file,label)=>`<figure><a href="${file}"><img loading="lazy" src="${file}" alt="${esc(label)}"></a><figcaption>${esc(label)}</figcaption></figure>`;
function planFor(p,job,recipe,brief,branch){
  if(p.job!==job.id||p.map!==job.file||p.stamp!==recipe.stamp||recipe.job!==job.id||p.branch!==branch||job.scope.edition!=='foc'||job.scope.order?.length!==0||!brief.views.some(v=>v.sha256===p.reference))
    throw Error('Need the exact reviewed shore/rim branch and map binding');
  if(branch==='dry'){
    if(!Array.isArray(p.reverse)||p.reverse.length!==2||new Set(p.reverse).size!==2||p.reverse.some(v=>!rimViews.includes(v))||p.views)throw Error('Dry plans use scoped reverse rim controls, not liquid views');
  }else if(p.views?.length!==3||!same(p.views.map(v=>v.id),['bank','bank-reverse','other-bank'])||p.views.some(v=>!v.note?.trim()||v.grid?.length!==5||!v.grid.every(Number.isInteger)||v.grid.slice(2,4).some(n=>n<4||n>64)||v.grid[4]<4||v.grid[4]>40)||!p.views[1].camera?.every(Number.isFinite))throw Error('Need pinned banks and bounded shore sampling grids');
  return p;
}
function waterStats({projection},a,b){
  const init=()=>Object.fromEntries(names.map(k=>[k,0])),bands=init(),tested=init(),changed=init(),plants=init();
  if(a.width!==b.width||a.height!==b.height)throw Error('Water image sizes do not match');
  for(const {k,roots,pixel} of projection){
    if(!names.includes(k))throw Error('Unknown shoreline depth band');
    bands[k]++;if(roots)plants[k]++;
    if(!pixel)continue;
    const [x,y]=pixel,i=4*(Math.round(x*(a.width-1))+a.width*Math.round(y*(a.height-1)));
    tested[k]++;
    if([0,1,2].reduce((n,k)=>n+Math.abs(a.data[i+k]-b.data[i+k]),0)>16)changed[k]++;
  }
  return {bands,tested,changed,plants};
}
function shoreMap(projection,[,,w,h]){
  if(projection.length!==w*h)throw Error('Shore projection size changed');
  const paths=new Map(),dots=[];
  projection.forEach((p,i)=>{const x=i%w,y=h-1-Math.floor(i/w);paths.set(p.k,(paths.get(p.k)||'')+`M${x} ${y}h1v1h-1z`);if(p.roots)dots.push(`<circle cx="${x+.5}" cy="${y+.5}" r=".33" fill="#eff9a4"/>`);});
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="World-space shore bands and roots">${[...paths].map(([k,d])=>`<path d="${d}" fill="${bands[k]}"/>`).join('')}${dots.join('')}</svg>`;
}
export function shoreRimBoard(dir,home,p,r,brief){
  if(r.kind!=='shore-rim-review'||r.job!==p.job||r.map!==p.map||r.stamp!==p.stamp||r.branch!==p.branch||r.hud!==true||!r.firstBattlefield||r.hasSheet!==(p.branch==='liquid'))throw Error('Need the exact mounted shore/rim receipt');
  const read=(f,h)=>{const b=fs.readFileSync(path.join(dir,f));if(hashBytes(b)!==h)throw Error('Changed shore/rim evidence: '+f);return b;};
  let panels,summary;
  if(p.branch==='dry'){
    const a=r.outskirtsAudit;checkOutskirtsAudit(brief,r);checkReverseRim(a,a.reverse,p.reverse);
    const frame=(f,label)=>{read(f,r.frames[f]);return shot(f,label);};
    panels=`<p><b>Near:</b> retain the authored plateau and route silhouette. <b>Mid:</b> compare the point where the folded hills meet the sparse mantle. <b>Far:</b> look for a visible end strip or a uniform ring. ${esc(brief.outskirts.skyline)}</p><p>${esc(brief.outskirts.join)} ${esc(brief.outskirts.reject)}</p>`+
      rimViews.map(v=>`<section><h2>${v.toUpperCase()} camera stop</h2><div class="cards">${['maximum','oblique'].map(b=>{
        const s=a.samples.find(s=>s.view===v&&s.band===b),f=`outskirts-${v}-${b}.png`;
        return frame(f,`${b} · ${s.exposed} exposed / ${s.tested} sampled`);
      }).join('')}${p.reverse.includes(v)?frame(`outskirts-${v}-reverse.png`,'Reverse at same pivot and zoom'):''}</div></section>`).join('')+
      `<h2>Northwest positive exposure and stock controls</h2><div class="cards">${['original','previous','restored'].map(s=>frame(`outskirts-nw-maximum-${s}.png`,s==='previous'?'Candidate perimeter hidden':s)).join('')}</div>`;
    summary={state:'sampled bounds and exposed-pixel controls passed',stops:a.samples.length,reverses:a.reverse.length,control:a.control};
  }else{
    const results=[];
    panels=p.views.map(v=>{
      const row=r.views[v.id],s=JSON.parse(read(`${v.id}-shore.json`,row.hash));checkShorePair(s);
      if(!Number.isInteger(row.rollback)||row.rollback<0||row.rollback>40||s.sheet.guard!==r.guard||s.sheet.sky!==r.sky||!s.sheet.depths?.count||s.sheet.depths.dry!==0||
        (v.camera&&!same(v.camera,s.sheet.camera)))throw Error('Invalid sheet geometry, camera or rollback witness');
      const f=['sheet','bed','restored'], images=Object.fromEntries(f.map(k=>[k,PNG.sync.read(read(`${v.id}-${k}.png`,row.frames[k]))]));
      const stat=waterStats(s.sheet,images.sheet,images.bed),mirror={shown:s.sheet.mirror.calls,hidden:s.bed.mirror.calls},last=s.sheet.mirror.last;
      if(mirror.hidden!==0||(last&&(last.sky!==r.sky||last.far!==last.mainFar)))throw Error('Unmatched reflection submission at '+v.id);
      const findings=shoreLeads({...stat,mirror});
      results.push({view:v.id,rollback:row.rollback,level:s.sheet.level,fade:s.sheet.fade,...stat,mirror,findings});
      return `<section><h2>${esc(v.id)}</h2><p>${esc(v.note)} Camera ${esc(s.sheet.camera.join(', '))} · authored water height ${s.sheet.level} · shore depth span ${s.sheet.fade} world units.</p><p>Actual mirror callbacks: ${mirror.shown} shown / ${mirror.hidden} hidden. ${last?`Camera far ${last.far}; reflected-eye frustum contains ${last.landmarks.length?esc(last.landmarks.join(', ')):'no rock/ruin anchor sampled'}. This does not establish pixel identity or LOD.`:'Reflection unobserved.'}</p><div class="cards">${f.map(k=>shot(`${v.id}-${k}.png`,({sheet:'Water sheet and bed',bed:'Same bed, water hidden',restored:'Sheet restored'})[k])).join('')}</div>
      <div class="diagram">${shoreMap(s.sheet.projection,v.grid)}<table><thead><tr><th>Height band</th><th>Grid cells</th><th>Cells with roots</th><th>Changed / projected</th></tr></thead><tbody>${names.map(k=>`<tr><td style="color:${bands[k]}">${k}</td><td>${stat.bands[k]}</td><td>${stat.plants[k]}</td><td>${stat.changed[k]} / ${stat.tested[k]}</td></tr>`).join('')}</tbody></table></div><ul>${findings.map(f=>`<li>${esc(f.note)}</li>`).join('')}</ul></section>`;
    }).join('');
    if(!results.some(v=>v.changed.shallows+v.changed.bed>20&&v.mirror.shown>0))throw Error('No visible matched liquid control');
    summary={state:'matched sheet control',results};
  }
  r.shoreRim={plan:hashJson(p),...summary};
  const v=brief.views.find(v=>v.sha256===p.reference),ref=path.join(home,'references','reviewed-images',p.reference),cached=fs.existsSync(ref)&&hashBytes(fs.readFileSync(ref))===p.reference;
  const file=path.join(dir,'shore-rim.html');fs.writeFileSync(file,`<!doctype html><meta charset="utf-8"><title>Shore and rim · ${esc(r.map)}</title><style>body{background:#181f29;color:#eef4fa;font:16px system-ui;max-width:1500px;margin:auto;padding:22px}a{color:#9ed8ff}.cards,.diagram{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:8px}img,svg{display:block;width:100%;height:auto}svg{max-height:360px}figure,td,th{margin:0;padding:9px;background:#253244;text-align:left}section{margin:30px 0}.ref{max-width:500px}</style><h1>${esc(r.map)} · ${esc(p.branch==='dry'?'dry rim':'liquid shore')}</h1><p>Private matched ${esc(r.backend)} ${r.tier}px evidence, not release approval. <a href="report.json">Read receipt</a>. Bounds, heights, passability and deployed battle state stayed fixed. Backdrop tests sample the reported bands only; a clear sample does not prove the horizon looks natural. Shore grids classify authored height using the waterline and fade distance, not screen masks or measured wetness.</p><details><summary>Place reference</summary><p><a href="${esc(v.page)}">${esc(v.visible)}</a> · ${esc(v.settingCue)}</p>${cached?`<img class="ref" src="${esc(pathToFileURL(ref).href)}" alt="Pinned private reference">`:''}</details>${panels}`);return file;
}
export async function reviewShoreRim(job,home,planFile,backend){
  const planet=job.file.match(/^_MP_LAND_(DANTOOINE|GEONOSIS)\.TED$/)?.[1]?.toLowerCase();if(!planet)throw Error('Register the exact shore/rim mount first');
  const recipe=(await import(`../../public/js/${planet}-recipe.js`))[planet+'Recipe'],brief=requireDirection(job),p=planFor(readJson(planFile),job,recipe,brief,planet==='dantooine'?'liquid':'dry');
  const base=path.join(home,'shore-rim',job.id);fs.mkdirSync(base,{recursive:true});
  const dir=fs.mkdtempSync(path.join(base,'run-')),copy=path.join(dir,'plan.json'),launch=path.join(dir,'launch.json');fs.writeFileSync(copy,JSON.stringify(p));
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(REMASTER_|YAVIN_|LOOK_BACKEND$)/i.test(k)));
  const run=spawnSync(process.execPath,['tools/check-yavin-remaster.cjs'],{cwd:root,stdio:'inherit',env:{...env,LOOK_BACKEND:backend,REMASTER_RUN_DIR:dir,REMASTER_MAP:planet,
    REMASTER_SHORE_RIM_FILE:copy,REMASTER_CHECK:'look',REMASTER_SCENE_AUDITION:'1'}});
  if(run.error)throw run.error;if(run.status!==0)throw Error('Mounted shore/rim review blocked. Launch receipt: '+launch);
  const folder=path.join(dir,`universal-${planet}-look`,backend), files=fs.readdirSync(folder).map(n=>path.join(folder,n,'report.json')).filter(fs.existsSync);
  if(files.length!==1)throw Error('Missing unique shore/rim report');
  const report=files[0],r=readJson(report);if(r.backend!==backend)throw Error('Wrong shore/rim renderer');
  const board=shoreRimBoard(path.dirname(report),home,p,r,brief);fs.writeFileSync(report,JSON.stringify(r,null,2)+'\n');return {board,report,launch};
}
