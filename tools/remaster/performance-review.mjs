// Private performance screening, not a verification matrix or release receipt.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readRoutePlan } from './scene-route.mjs';
import { hashJson, hashBytes, readJson, reviewTiers } from './release-review.mjs';

const keys=['scenario','backend','tier','device','canvas','timing','view','scene','clock','sky','gfx','camera'];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const fmt=n=>n.toFixed(1);
export function frameStats(samples) {
  if(!samples?.length||samples.some(n=>!Number.isFinite(n)||n<0))throw Error('Invalid frame samples');
  const s=[...samples].sort((a,b)=>a-b), q=p=>s[Math.ceil(p*s.length)-1];
  return {count:s.length,p50:q(.50),p95:q(.95),p99:q(.99),max:s.at(-1),over33:s.filter(n=>n>1000/30).length};
}
export function compareWarm(a,b,count){
  if(a?.active!==false||b?.active!==true)throw Error('Wrong active binding for timing');
  if(a.hud!==true||b.hud!==true)throw Error('Performance views require visible HUD');
  for(const k of keys)if(a.pin?.[k]==null||!same(a.pin[k],b.pin?.[k]))throw Error('Unmatched performance '+k);
  const summary={};
  for(const field of ['raf','cpu']){
    if(!Number.isInteger(count)||count<120||a[field]?.length!==count||b[field]?.length!==count)throw Error('Incomplete frame samples');
    summary[field]={stock:frameStats(a[field]),remaster:frameStats(b[field])};
  }
  return {state:'matched',...summary};
}
const here=fileURLToPath(new URL('../../',import.meta.url));
const encodeTier=key=>({backend:key==='webgpu'?'webgpu':'webgl',tier:key==='webgl-low'?512:2048});
const cases={dantooine:{hold:'other-bank',cue:'Waterline, shore grass and open muster; compare the grass tier during zoom.'},geonosis:{hold:'scarp',cue:'Scarp foot and bare wash; compare near grain, infantry and the skyline.'}};
export async function performanceReview(job,home,routeFile,tiers=reviewTiers,sky){
  const planet=job.file.match(/^_MP_LAND_(DANTOOINE|GEONOSIS)\.TED$/i)?.[1].toLowerCase();
  if(!planet)throw Error('Register an exact pilot performance route first');
  if(sky!==undefined&&(planet!=='dantooine'||sky!=='Sunrise_Rain'||!job.environments.some(e=>e.name===sky&&e.weather)))
    throw Error('Only the authored Dantooine Sunrise_Rain is registered for the optional wet screen');
  if(!tiers.length||new Set(tiers).size!==tiers.length||tiers.some(t=>!reviewTiers.includes(t)))throw Error('Use webgpu, webgl or webgl-low');
  const recipe=(await import(`../../public/js/${planet}-recipe.js`))[planet+'Recipe'];
  const route=readRoutePlan(routeFile,job,recipe);
  if(recipe.job!==job.id)throw Error('Wrong performance binding');
  const parent=path.join(home,'performance',job.id);fs.mkdirSync(parent,{recursive:true});
  const dir=fs.mkdtempSync(path.join(parent,'run-'));
  const plan={route,hold:cases[planet].hold,frames:120,warm:24,...(sky?{sky}:{})};
  const planFile=path.join(dir,'plan.json');fs.writeFileSync(planFile,JSON.stringify(plan,null,2));
  const runs=[];
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(REMASTER_|YAVIN_|LOOK_BACKEND$)/i.test(k)));
  for(const key of tiers){
    const {backend,tier}=encodeTier(key), runDir=path.join(dir,key);fs.mkdirSync(runDir);
    const log=path.join(runDir,'checker.log'), fd=fs.openSync(log,'w');
    const run=spawnSync(process.execPath,['tools/check-yavin-remaster.cjs'],{cwd:here,stdio:['ignore',fd,fd],env:{...env,
      LOOK_BACKEND:backend,YAVIN_LOW:tier===512?'1':'0',REMASTER_RUN_DIR:runDir,REMASTER_MAP:planet,
      REMASTER_CHECK:'look',REMASTER_SCENE_AUDITION:'1',REMASTER_PERFORMANCE_FILE:planFile,...(sky?{REMASTER_SKY:sky}:{})}});
    fs.closeSync(fd);
    try{
      if(run.error)throw run.error;
      if(run.status!==0)throw Error('Mounted checker exited '+run.status);
      const folder=path.join(runDir,`universal-${planet}-look`,key), files=fs.readdirSync(folder).map(n=>path.join(folder,n,'report.json')).filter(fs.existsSync);
      if(files.length!==1)throw Error('Missing unique performance receipt');
      const report=files[0], r=readJson(report);
      if(r.kind!=='land-performance'||r.job!==job.id||r.map!==job.file||r.stamp!==recipe.stamp||r.backend!==backend||r.tier!==tier||r.plan!==hashJson(plan)||r.firstBattlefield.active!==true||!r.firstBattlefield.donors||!r.teardown?.cleared||!r.teardown?.aborted)throw Error('Wrong performance receipt');
      const base=path.dirname(report);
      const summary=Object.fromEntries(['hold','pan-zoom'].map(view=>{
        const {stock,remaster}=r.warm[view];
        if(stock.pin.view!==view||stock.pin.backend!==backend||stock.pin.tier!==tier||stock.pin.scenario!==r.plan)throw Error('Timing pins do not match the case');
        if(sky&&(stock.pin.sky!==sky||stock.pin.clock[1]!=='rain'||stock.pin.clock[3]<.5))throw Error('Wrong authored wet phase');
        for(const [side,row] of Object.entries({stock,remaster}))if(hashBytes(fs.readFileSync(path.join(base,`${view}-${side}.png`)))!==row.image)throw Error('Changed mounted comparison capture');
        return [view,compareWarm(stock,remaster,plan.frames)];
      }));
      runs.push({key,state:'matched',report,summary,cold:r.cold,teardown:r.teardown,device:r.warm.hold.stock.pin.device});
    }catch(e){runs.push({key,state:'blocked',log,error:e.message});}
    console.log(key,runs.at(-1).state);
  }
  const report=path.join(dir,'performance.json');fs.writeFileSync(report,JSON.stringify({kind:'performance-screening',job:job.id,stamp:recipe.stamp,plan:hashJson(plan),runs},null,2)+'\n');
  const table=runs.map(r=>r.state==='blocked'?`<p>${esc(r.key)} · blocked: ${esc(r.error)} · <a href="${esc(pathToFileURL(r.log).href)}">log</a></p>`:
    `<h2>${esc(r.key)} · ${esc(r.device)}</h2><p>First visible battlefield, fresh Chrome context (not a clean OS or driver cache): stock ${r.cold.stock?.ms??'unknown'} ms (${esc(r.cold.stock?.sky??'not observed')}) · remaster ${r.cold.remaster.ms} ms (${esc(r.cold.remaster.sky)}). Same-context remount: ${r.cold.remount?.ms??'unknown'} ms (${esc(r.cold.remount?.sky??'not observed')}). Explicit disposal: ${r.teardown?.ms??'unknown'} ms (JS return only).</p><p><a href="${esc(pathToFileURL(r.report).href)}">Raw report and pass observations</a></p>`+
    Object.entries(r.summary).map(([view,s])=>`<section><h3>${view}</h3><p>rAF p50 / p95 / p99 / max, ms: ${metric(s.raf.stock)} → ${metric(s.raf.remaster)}. Frames &gt;33.3 ms: ${s.raf.stock.over33} → ${s.raf.remaster.over33}. CPU call p95: ${fmt(s.cpu.stock.p95)} → ${fmt(s.cpu.remaster.p95)} ms.</p><div class="pair">${['stock','remaster'].map(side=>{const url=pathToFileURL(path.join(path.dirname(r.report),`${view}-${side}.png`)).href;return `<figure><a href="${esc(url)}"><img src="${esc(url)}" alt="${side}"></a><figcaption>${side}</figcaption></figure>`;}).join('')}</div></section>`).join('')).join('');
  const board=path.join(dir,'performance.html');fs.writeFileSync(board,`<!doctype html><meta charset="utf-8"><title>${planet} performance screening</title><style>body{font:16px system-ui;background:#19202b;color:#eaf3fa;padding:16px}a{color:#a7dcff}.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,25rem),1fr));gap:10px}img{width:100%}figure{margin:0}</style><h1>${planet} performance screening</h1><p>${cases[planet].cue}</p><p>Each warm pair renders the same mounted battle tick and camera script. This measures uncapped browser cadence during manual draws and synchronous frame CPU call time, not GPU time or normal real-time combat. The timing camera is scripted; the supplied route's playability witness is separate. Do not pool tiers, compare unmatched cold skies, or infer hardware budgets from a single pair.</p>${table}<p><a href="performance.json">Screening receipt</a> · no art or release approval.</p>`);
  return {board,report,runs};
}
const metric=s=>[s.p50,s.p95,s.p99,s.max].map(fmt).join(' / ');
