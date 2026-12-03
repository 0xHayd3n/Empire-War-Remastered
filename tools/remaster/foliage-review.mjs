// Private ecological and zoom review. Not the fit/release foliage audit.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {requireDirection} from './direction.mjs';
import {hashBytes,hashJson,readJson} from './release-review.mjs';
import {foliagePatch,foliageFootprint,foliageContinuity,checkFoliageAudit} from './foliage-audit.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const keys=['canopy','understory','ground-cover'], slug=s=>/^[a-z][a-z0-9-]{1,40}$/.test(s);
const seq=['low','detail-overhead','proxy-overhead','command','maximum','return'];
const vector=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
const restored=n=>Number.isInteger(n)&&n>=0&&n<=40;
function planFor(p,job,recipe,brief){
  if(p.job!==job.id||p.map!==job.file||p.stamp!==recipe.stamp||recipe.job!==job.id||job.scope.edition!=='foc'||job.scope.order?.length!==0)throw Error('Foliage plan needs the exact stock FoC job and binding');
  const barren=brief.foliage.review.disposition==='absent', roles=barren?['barren']:['rich','open','wet-edge'];
  if(p.sites?.length!==roles.length||!roles.every(s=>p.sites.some(v=>v.role===s))||new Set(p.sites.map(s=>s.id)).size!==p.sites.length||p.sites.some(s=>!slug(s.id)||!vector(s.camera,3)||!brief.views.some(v=>v.sha256===s.reference)||!s.basis?.trim()||!keys.every(k=>s.targets?.[k]?.trim())||(!barren&&(!vector(s.grid,5)||!s.grid.every(Number.isInteger)||s.grid.slice(2,4).some(n=>n<4||n>40)||s.grid[4]<5||s.grid[4]>40))|| (s.role==='rich'&&!vector(s.anchor,2))))
    throw Error('Need distinct habitat controls, reference pins, world grids and targets for all three layers');
  return p;
}
function occupancy(patch){
  const {width:w,height:h,cells}=patch;
  const paths=new Map(),markers=[];
  cells.forEach((c,i)=>{const x=i%w,y=h-1-Math.floor(i/w);const k=c.zone==='exclude'?'#474b5d':c.roots?'#77aa68':c.zone==='edge'?'#344e60':'#243747';
    paths.set(k,(paths.get(k)||'')+`M${x} ${y}h1v1h-1Z`);if(c.rejected)markers.push(`<circle cx="${x+.5}" cy="${y+.5}" r=".33" fill="#ee847e"/>`);});
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="World-space root occupancy">${Array.from(paths,([k,d])=>`<path fill="${k}" d="${d}"/>`).join('')}${markers.join('')}</svg>`;
}

export function foliageBoard(dir,home,p,r,brief){
  if(r.kind!=='foliage-continuity'||r.job!==p.job||r.map!==p.map||r.stamp!==p.stamp||r.hud!==true||!r.firstBattlefield)throw Error('Need the exact mounted foliage receipt');
  const read=(file,hash)=>{const b=fs.readFileSync(path.join(dir,file));if(hashBytes(b)!==hash)throw Error('Changed foliage evidence: '+file);return b;};
  const results=[];
  const panels=p.sites.map(site=>{
    const row=r.states[site.id], d=JSON.parse(read(site.id+'.json',row.hash)), {records}=d, barren=site.role==='barren';
    if(!restored(d.rollback)||(!barren&&!restored(d.repeated))||!same(records.map(v=>v.id),barren?['low','command']:seq))throw Error('Missing complete foliage zoom or restore: '+site.id);
    const pins=records.map(v=>v.read.pin), first=pins[0];
    if(pins.some(p=>p.sky!==r.sky||p.time!==first.time||!same(p.phase,first.phase)||p.camera[0]!==site.camera[0]||p.camera[1]!==site.camera[1]||p.camera[4]!==site.camera[2])||(!barren&&(pins[4].camera[2]!==d.max||!same(pins[5].camera,pins[0].camera))))throw Error('Mismatched foliage conditions');
    const frames=[['stock',row.stock],...records.map(v=>[v.id,v.hash]),['restored',row.restored]].map(([id,hash])=>{
      const f=`${site.id}-${id}.png`;read(f,hash);return `<figure><a href="${f}"><img src="${f}" loading="lazy" alt="${esc(site.id+' '+id)}"></a><figcaption>${esc(id)}</figcaption></figure>`;
    }).join('');
    const source=brief.views.find(v=>v.sha256===site.reference), local=path.join(home,'references','reviewed-images',site.reference), cached=fs.existsSync(local)&&hashBytes(fs.readFileSync(local))===site.reference;
    const baseline=records[0].read, summary={site:site.id,rollback:d.rollback,repeated:d.repeated},cards=[];
    if(barren){
      checkFoliageAudit(brief,{foliageAudit:r.absence,views:{command:true}});
      summary.absence=r.absence;
    }else{
      if(records.some(v=>v.read.hud!==true||!same(v.read.counts,baseline.counts)))throw Error('Root set changed or HUD missing during foliage zoom: '+site.id);
      summary.roots=Object.fromEntries(keys.map(k=>[k,baseline.counts[k].count]));
      summary.retained=baseline.retained;
      summary.patches={};
      for(const k of keys){
        const m=foliagePatch(baseline.patches[k]), rejected=baseline.patches[k].cells.reduce((n,c)=>n+c.rejected,0), density=g=>g.cells?`${(g.roots/g.cells).toFixed(1)} roots/cell`:'no eligible cells';
        summary.patches[k]={...m,rejected};
        cards.push(`<figure><h3>${esc(k)}</h3>${occupancy(baseline.patches[k])}<figcaption>${m.occupied} occupied cells in ${m.groups} groups; largest connected empty patch: ${m.largestGap} cells. Edge ${density(m.bands.edge)} · interior ${density(m.bands.interior)}. ${rejected} roots failed exact location or contact checks.</figcaption></figure>`);
      }
      if(site.anchor){
        const [a,b]=[records[1].read.forms.canopy,records[2].read.forms.canopy];
        if(!a||!b||!same(a.root,b.root)||a.tier!=='detail'||b.tier!=='silhouette')throw Error('Missing same-anchor canopy proxy pair');
        const near=foliageFootprint(a.xy),far=foliageFootprint(b.xy),findings=foliageContinuity({root:a.root,near:a.xy,far:b.xy});
        summary.crown={root:a.root,near,far,heights:[a.height,b.height],findings};
        cards.push(`<figure><h3>Canopy near → proxy</h3><p>Same root, envelope ${near.area.toFixed(1)} → ${far.area.toFixed(1)} square world units; height ${a.height.toFixed(1)} → ${b.height.toFixed(1)}.</p><p>${findings.length?esc(findings.join(', ')):'No envelope collapse or thin-card warning.'}</p><figcaption>Upper mesh envelope, not alpha coverage or a cast-shadow mask. Compare the matched overhead views. No isolated shadow footprint was measured.</figcaption></figure>`);
      }
    }
    results.push(summary);
    return `<section><h2>${esc(site.id)}</h2><p>${esc(site.basis)} ${esc(first.sky)} / ${esc(first.phase[0])}.</p><details><summary>Pinned habitat reference</summary><a href="${esc(source.page)}">${esc(source.visible)}</a>${cached?`<img class="ref" src="${esc(pathToFileURL(local).href)}" alt="Private source reference">`:'<p>Local reference image unavailable.</p>'}</details><ul>${keys.map(k=>`<li><b>${k}:</b> ${esc(site.targets[k])}</li>`).join('')}</ul><div class="cards">${cards.join('')}</div><div class="cards">${frames}</div></section>`;
  }).join('');
  r.foliage={plan:hashJson(p),results};
  const file=path.join(dir,'foliage-review.html');fs.writeFileSync(file,`<!doctype html><meta charset="utf-8"><title>Foliage continuity · ${esc(r.map)}</title><style>body{background:#181f29;color:#ecf4f8;font:16px system-ui;max-width:1500px;margin:auto;padding:18px}a{color:#a5dbff}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:8px}figure,details{margin:0;padding:10px;background:#253244}img,svg{display:block;width:100%;height:auto}svg{max-height:270px}.ref{max-width:500px}section{margin:30px 0}</style><h1>Foliage ecology and continuity · ${esc(r.map)}</h1><p>Matched mounted gameplay in ${esc(r.backend)} ${r.tier}px. <a href="report.json">Private receipt</a>. Root maps count active-tier instances in a fixed world patch; they are not screen cover, draw budgets or player visibility. Green: occupied. Blue: viable. Slate: unsuitable. Red: exact root/contact lead. Edge means the outer two grid cells, not a botanical habitat boundary. Generated growth and authored props are separate.</p>${panels}`);
  return file;
}
export async function reviewFoliage(job,home,planFile,backend){
  const planet=job.file.match(/^_MP_LAND_(DANTOOINE|GEONOSIS)\.TED$/)?.[1]?.toLowerCase();if(!planet)throw Error('Register the exact foliage mount first');
  const recipe=(await import(`../../public/js/${planet}-recipe.js`))[planet+'Recipe'],brief=requireDirection(job),p=planFor(readJson(planFile),job,recipe,brief);
  const base=path.join(home,'foliage',job.id);fs.mkdirSync(base,{recursive:true});
  const dir=fs.mkdtempSync(path.join(base,'run-')),copy=path.join(dir,'plan.json'),launch=path.join(dir,'launch.json');fs.writeFileSync(copy,JSON.stringify(p));
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(REMASTER_|YAVIN_|LOOK_BACKEND$)/i.test(k)));
  const run=spawnSync(process.execPath,['tools/check-yavin-remaster.cjs'],{cwd:root,stdio:'inherit',env:{...env,LOOK_BACKEND:backend,REMASTER_RUN_DIR:dir,REMASTER_MAP:planet,REMASTER_FOLIAGE_FILE:copy,REMASTER_CHECK:'look',REMASTER_SCENE_AUDITION:'1'}});
  if(run.error)throw run.error;
  if(run.status!==0)throw Error('Mounted foliage review blocked. Launch receipt: '+launch);
  const folder=path.join(dir,`universal-${planet}-look`,backend), files=fs.readdirSync(folder).map(n=>path.join(folder,n,'report.json')).filter(fs.existsSync);
  if(files.length!==1)throw Error('Missing fresh foliage report');
  const report=files[0],r=readJson(report);if(r.backend!==backend)throw Error('Wrong foliage renderer');
  const board=foliageBoard(path.dirname(report),home,p,r,brief);fs.writeFileSync(report,JSON.stringify(r,null,2)+'\n');return {board,report,launch};
}
