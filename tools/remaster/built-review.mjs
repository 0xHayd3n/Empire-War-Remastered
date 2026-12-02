// Private construction/scenery comparison. It cannot satisfy fit or release.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {requireDirection} from './direction.mjs';
import {completeTerrain,checkMountedTerrain} from './terrain-policy.mjs';
import {hashBytes,hashJson,readJson} from './release-review.mjs';
import {parseDDS} from '../../public/js/dds.js';

const root=fileURLToPath(new URL('../../',import.meta.url)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const hex=/^[a-f0-9]{64}$/;
const isInt=n=>Number.isInteger(n)&&n>=0;
export function checkBuiltUse(g,regions){
  if(!g||![g.checked,g.natural,g.built,g.rerouted,g.oldIllegal].every(isInt)||!g.natural||g.natural+g.built!==g.checked||g.illegal!==0||g.oldIllegal!==g.rerouted||regions.some(r=>r.role==='wild'&&r.built!==0))
    throw Error('Missing drawn evidence or unauthorized built ground');
  if(regions.some(r=>r.role==='apron'&&(!(r.built>0)||!(r.natural>0))))throw Error('Need both sides of an authorized apron');
}
export function checkPropPair(stock,modern){
  if(stock.id!==modern.id||!stock.geometry||stock.geometry!==modern.geometry||!same(stock.matrix,modern.matrix))throw Error('Prop placement or silhouette changed');
  if(!same(stock.identity,modern.identity))throw Error('Prop identity surface changed');
  if(stock.foot.length<3||stock.foot.length!==modern.foot.length||stock.foot.some((z,i)=>!Number.isFinite(z)||!Number.isFinite(modern.foot[i])||Math.abs(z-modern.foot[i])>2))throw Error('Prop contact changed or could not be measured');
}
export function checkScanSource(asset,source){
  if(!/^[a-z0-9_]+$/.test(asset)||source?.page!==`https://polyhaven.com/a/${asset}`||source.api!==`https://api.polyhaven.com/files/${asset}`||source.license!=='https://polyhaven.com/license')throw Error('Missing official donor provenance');
  for(const k of ['color','height','normal','roughness']){
    const row=source.inputs?.[k],url=row?.url;
    if(typeof url!=='string'||!new RegExp(`^https://dl\\.polyhaven\\.org/file/ph-assets/Textures/(png|jpg)/2k/${asset}/[\\w.-]+$`).test(url)||!Number.isInteger(row.size)||row.size<=0||!hex.test(row.sha256)||!/^[a-f0-9]{32}$/.test(row.md5))throw Error('Missing locked native 2K source: '+k);
  }
}
function sceneryProvenance(job,recipe){
  if(!recipe.scenery)return [];
  const ledger=readJson(path.join(root,'tools','remaster','terrain',`${job.id}.scenery.json`));
  if(!same(ledger,recipe.scenery))throw Error('Stale compiled scenery ledger');
  return Object.entries(ledger.donors).map(([family,row])=>{
    if(![row.pack,row.id].every(k=>/^[a-z0-9-]+$/.test(k)))throw Error('Invalid scenery donor path');
    const dir=path.join(root,'public','art',row.pack), index=readJson(path.join(dir,'materials.json')).find(x=>x.id===row.id),
      sources=readJson(path.join(dir,'sources.json')), source=sources[index?.asset];
    checkScanSource(index?.asset,source);
    for(const k of ['color','surface']){
      const bytes=fs.readFileSync(path.join(dir,`${row.id}-${k}.dds`)), d=parseDDS(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
      if(row[k+'Hash']!==index[k+'Hash']||hashBytes(bytes)!==row[k+'Hash']||d.width!==2048||d.height!==2048||d.mipmaps.length!==12||bytes.toString('ascii',84,88)!=='DXT5')throw Error('Changed or incomplete scenery donor '+row.id);
    }
    return {family,id:row.id,asset:index.asset,repeat:row.tileMeters,license:source.license,page:source.page};
  });
}
const id=s=>typeof s==='string'&&/^[a-z][a-z0-9-]{1,45}$/.test(s);
function planFor(p,job,recipe,brief){
  if(p.job!==job.id||p.map!==job.file||p.stamp!==recipe.stamp||recipe.job!==job.id||job.scope.edition!=='foc'||job.scope.order?.length!==0)throw Error('Built plan needs the exact stock FoC job and binding');
  const themes=['walls','steps','apron','foundations','wear','identity'];
  if(!p.title?.trim()||!Array.isArray(p.references)||new Set(p.references).size<2||p.references.some(h=>!brief.views.some(v=>v.sha256===h))||!themes.every(s=>p.assembly?.[s]?.trim())||
    !p.models?.length||p.models.some(m=>!/^W_[A-Z0-9_]+\.ALO$/.test(m))||!p.views?.length||p.views.length>5||new Set(p.views.map(v=>v.id)).size!==p.views.length||
    !p.views.some(v=>v.role==='wild')||!p.views.some(v=>['apron','ruin'].includes(v.role))||p.views.some(v=>!id(v.id)||!['apron','ruin','wild','pan'].includes(v.role)||!v.note?.trim()||v.camera?.length!==5||!v.camera.every(Number.isFinite)))throw Error('Need architecture references, retained assembly and matched natural/built cameras');
  return p;
}
const labels={stock:'Original',candidate:'Mounted candidate',restored:'Restored stock'};
export function builtBoard(dir,home,p,r,brief,terrain,donors){
  if(r.kind!=='built-review'||r.job!==p.job||r.map!==p.map||r.terrainSources?.stamp!==p.stamp||r.hud!==true||!r.firstBattlefield)throw Error('Need the exact mounted built receipt');
  checkMountedTerrain(terrain,r);
  const read=(f,hash)=>{const b=fs.readFileSync(path.join(dir,f));if(hashBytes(b)!==hash)throw Error('Changed built evidence: '+f);return b;};
  const sites=[], ranks=new Map();
  const panels=p.views.map(v=>{
    const row=r.views[v.id], d=JSON.parse(read(`${v.id}.json`,row.hash));
    if(!isInt(row.rollback)||row.rollback>40||!same(d.stock.pin,d.candidate.pin)||!same(d.stock.pin,d.restored.pin)||!same(d.stock.pin.camera,v.camera)||d.stock.pin.sky!==r.sky||d.stock.guard!==d.candidate.guard||d.stock.guard!==d.restored.guard)
      throw Error('Unmatched construction camera or gameplay state: '+v.id);
    if(d.stock.props.length!==d.candidate.props.length||d.stock.props.length!==d.restored.props.length||(['apron','ruin'].includes(v.role)&&!d.stock.props.length))throw Error('No matched prop in the scoped built camera');
    d.stock.props.forEach((a,i)=>{const b=d.candidate.props[i],c=d.restored.props[i];checkPropPair(a,b);checkPropPair(a,c);if(!same(a.slots,c.slots))throw Error('Prop materials did not restore');
      if(b.area>(ranks.get(b.id)?.area||0))ranks.set(b.id,{id:b.id,area:b.area,view:v.id,scan:b.scan});});
    if(v.role==='ruin'&&!d.candidate.props.some(a=>a.scan>0))throw Error('Ruins did not draw their bound scan');
    sites.push({view:v.id,role:v.role,rollback:row.rollback,...d.cover});
    const shots=Object.entries(labels).map(([s,label])=>{const f=`${v.id}-${s}.png`;read(f,row.images[s]);return `<figure><a href="${f}"><img src="${f}" loading="lazy" alt="${esc(v.id+' '+label)}"></a><figcaption>${label}</figcaption></figure>`;}).join('');
    const props=d.candidate.props.map(q=>`<li>${esc(q.id)} · ${q.scan} scan part(s) · ${q.identity.length} pinned retained role(s) · footing samples ${q.foot.map(n=>n.toFixed(2)).join(', ')} u</li>`).join('');
    return `<section><h2>${esc(v.id)}</h2><p>${esc(v.note)} ${esc(d.stock.pin.sky)} · ${esc(d.stock.pin.phase[0])}.</p><p>${d.cover.built} authorized and ${d.cover.natural} natural sampled ground cells in the camera frustum. Not a screen mask.</p><ul>${props}</ul><div class="frames">${shots}</div></section>`;
  }).join('');
  checkBuiltUse(r.groundUse,sites);
  const order=[...ranks.values()].sort((a,b)=>b.area-a.area), refs=p.references.map(h=>{
    const v=brief.views.find(x=>x.sha256===h), f=path.join(home,'references','reviewed-images',h);
    const ok=fs.existsSync(f)&&hashBytes(fs.readFileSync(f))===h;
    return `<figure>${ok?`<img src="${esc(pathToFileURL(f).href)}" alt="Private architecture reference">`:''}<figcaption><a href="${esc(v.page)}">${esc(v.visible)}</a><br>${esc(v.settingCue)}</figcaption></figure>`;
  }).join('');
  r.built={plan:hashJson(p),sites,order,donors};
  const file=path.join(dir,'built-review.html');
  fs.writeFileSync(file,`<!doctype html><meta charset="utf-8"><title>${esc(p.title)}</title><style>body{background:#171e28;color:#edf3fa;font:16px system-ui;max-width:1460px;margin:auto;padding:24px}a{color:#a6d9ff}.frames{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:8px}figure{background:#243245;margin:0;padding:9px}img{width:100%;height:auto;display:block}section{margin:34px 0}</style><h1>${esc(p.title)}</h1><p>Stock FoC mounted review · ${esc(r.backend)} ${r.stats.width}px. <a href="report.json">Private receipt</a>. No meshes, placed props, collision or paths changed. Projected bounds rank review priority from these cameras, not player frequency or an occlusion measurement. Contact measures the lower mesh envelope of the sampled placement, not a path or a building footprint.</p><div class="frames">${refs}</div><dl>${Object.entries(p.assembly).map(([k,x])=>`<dt><b>${esc(k)}</b></dt><dd>${esc(x)}</dd>`).join('')}</dl><h2>Scenery and materials</h2><p>Authored stock models and retained surfaces remain original game assets, not redistributable reference images or Poly Haven assets. No new mesh. ${donors.length?'Candidate surface-only donors:':'No replacement scenery donor on this binding.'}</p><ul>${donors.map(d=>`<li>${esc(d.id)} · <a href="${esc(d.page)}">${esc(d.asset)}</a> · <a href="${esc(d.license)}">license</a> · ${d.repeat} m projection</li>`).join('')}${terrain.donors.filter(d=>d.regular).map(d=>`<li>${esc(d.id)} · <a href="https://polyhaven.com/a/${esc(d.asset)}">${esc(d.asset)}</a> · <a href="https://polyhaven.com/license">license</a> · ${d.tileMeters} m aligned terrain repeat</li>`).join('')}</ul><h2>Mounted landmark priority</h2><ol>${order.map(r=>`<li>${esc(r.id)} · ${(100*r.area).toFixed(1)}% projected viewport bounds (${esc(r.view)})</li>`).join('')}</ol><p>${r.groundUse.built} authorized built vertices, ${r.groundUse.illegal} unauthorized, ${r.groundUse.rerouted} stock-painted vertices rerouted to natural.</p>${panels}`);
  return file;
}
export async function reviewBuilt(job,home,file,backend){
  const planet=job.file.match(/^_MP_LAND_(DANTOOINE|NABOO)\.TED$/)?.[1]?.toLowerCase();if(!planet)throw Error('Register the exact built review mount first');
  const recipe=(await import(`../../public/js/${planet}-recipe.js`))[planet+'Recipe'], brief=requireDirection(job),p=planFor(readJson(file),job,recipe,brief),terrain=completeTerrain(job,brief),donors=sceneryProvenance(job,recipe);
  const base=path.join(home,'built',job.id);fs.mkdirSync(base,{recursive:true});
  const dir=fs.mkdtempSync(path.join(base,'run-')),copy=path.join(dir,'plan.json'),launch=path.join(dir,'launch.json');fs.writeFileSync(copy,JSON.stringify(p));
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(REMASTER_|YAVIN_|LOOK_BACKEND$)/i.test(k)));
  const run=spawnSync(process.execPath,['tools/check-yavin-remaster.cjs'],{cwd:root,stdio:'inherit',env:{...env,LOOK_BACKEND:backend,REMASTER_RUN_DIR:dir,REMASTER_MAP:planet,REMASTER_BUILT_FILE:copy,REMASTER_CHECK:'look',REMASTER_SCENE_AUDITION:'1'}});
  if(run.error)throw run.error;if(run.status!==0)throw Error('Built review blocked. Launch receipt: '+launch);
  const folder=path.join(dir,`universal-${planet}-look`,backend), files=fs.readdirSync(folder).map(n=>path.join(folder,n,'report.json')).filter(fs.existsSync);
  if(files.length!==1)throw Error('Missing fresh built review report');
  const report=files[0],r=readJson(report);if(r.backend!==backend)throw Error('Wrong mounted renderer');
  const board=builtBoard(path.dirname(report),home,p,r,brief,terrain,donors);fs.writeFileSync(report,JSON.stringify(r,null,2)+'\n');return {board,report,launch};
}
