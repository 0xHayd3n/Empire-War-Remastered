// Route receipts are playability witnesses, not render approvals or performance benchmarks.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { approvalBuild, hashBytes, hashJson, readJson } from './release-review.mjs';

const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const pin = /^[a-f0-9]{64}$/;
const name = /^[a-z][a-z0-9-]{1,39}$/;
const pair = x => Array.isArray(x) && x.length===2 && x.every(Number.isFinite);
const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
export const routeArtRisk = ({looksTraversable,traversable}) => looksTraversable===true && traversable===false ? 'possible-fake-shortcut' : null;
export const routeImage = (i, side) => `route-${String(i).padStart(2,'0')}-${side}.jpg`;

export function readRoutePlan(file, job, recipe) {
  const p=readJson(file);
  if(p.job!==job.id||p.map!==job.file||p.edition!==job.scope.edition||!same(p.order,job.scope.order)||p.stamp!==recipe.stamp)
    throw Error('Plan needs the exact map, mount and candidate stamp');
  if(p.mode!=='instant'||p.edition!=='foc'||p.order.length) throw Error('This adapter is stock FoC Instant Battle only; register a separate mission or Workshop route');
  if(!Array.isArray(p.stops)||p.stops.length<5||p.stops.length>7||p.stops.slice(0,-1).some(x=>!name.test(x)||x==='return')||
    p.stops[0]!=='squad'||p.stops[1]!=='command'||p.stops.at(-1)!=='return'||new Set(p.stops).size!==p.stops.length||
    !Number.isInteger(p.between)||p.between<2||p.between>4||typeof p.question!=='string'||p.question.trim().length<20)
    throw Error('Pin a camera route: squad, command, landmark approach and return with intervening motion frames');
  return p;
}

export function checkRoute(p,r,dir) {
  if(r.kind!=='scene-route'||r.job!==p.job||r.map!==p.map||r.stamp!==p.stamp||r.mount?.edition!==p.edition||
    !same(r.mount.order,p.order)||r.mount.mode!==p.mode||!['webgpu','webgl'].includes(r.backend)||![512,1024,2048].includes(r.tier)) throw Error('Wrong route identity or renderer');
  const first=r.firstBattlefield;
  if(!first?.draw||first.map!==p.map||first.backend!==r.backend||first.width!==r.tier||first.state!=='ready'||!first.active||!first.shader||!first.donors)
    throw Error('Missing correct first visible battlefield');
  const o=r.order;
  if(o?.accepted!==true||!Number.isInteger(o.unit)||![o.from,o.goal,o.last].every(pair)||distance(o.from,o.last)<8)
    throw Error('No observed movement order through the real land simulation');
  const step=p.between+1, frames=r.frames;
  if(!Array.isArray(frames)||frames.length!==1+step*(p.stops.length-1)||!same(r.checkpoints?.map(c=>c.id),p.stops)||
    r.checkpoints.some((c,i)=>!same(c.camera,frames[i*step]?.a?.camera))||['aHash','bHash'].some(k=>new Set(frames.map(f=>f[k])).size<frames.length/2))
    throw Error('Missing motion frames at the pinned checkpoints or between them');
  const fields=['time','phase','camera','units','guard'];
  const baseline=frames[0].a.guard;
  for(const [i,f] of frames.entries()){
    if(f.index!==i||f.a?.hud!==true||f.b?.hud!==true)throw Error('Review motion needs the visible HUD in both views');
    for(const key of fields) if(f.a[key]==null||!same(f.a[key],f.b[key]))throw Error(`Mismatched route frame ${i}: ${key}`);
    if(f.a.active!==false||f.b.active!==true||f.a.guard!==baseline||!f.a.camera.every(Number.isFinite)||
      !Number.isFinite(f.a.time)||!Array.isArray(f.a.phase)||!pin.test(f.aHash)||!pin.test(f.bHash))throw Error(`Invalid mounted motion frame ${i}`);
    if(i>0&&(f.a.time<=frames[i-1].a.time||same(f.a.camera,frames[i-1].a.camera)))throw Error('Missing advancing motion frames');
    if(dir)for(const [side,key] of [['stock','aHash'],['candidate','bHash']])
      if(hashBytes(fs.readFileSync(path.join(dir,routeImage(i,side))))!==f[key])throw Error(`Changed route frame ${i} / ${side}`);
  }
  return {state:'matched',combat:r.battle?.hostileExchange===true?'observed':'not-observed',release:false};
}

const esc = t => String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export function routeBoard(dir,p,r) {
  const checked=checkRoute(p,r,dir), file=path.join(dir,'scene-route.html');
  r.result=checked;
  const timeline=r.frames.map(f=>({t:+f.a.time.toFixed(2),phase:f.a.phase[0],a:routeImage(f.index,'stock'),b:routeImage(f.index,'candidate'),stop:r.checkpoints.find(c=>c.index===f.index)?.id||''}));
  fs.writeFileSync(file,`<!doctype html><meta charset="utf-8"><title>Playability route · ${esc(r.map)}</title><style>
  body{font:16px system-ui;background:#19202b;color:#f0f5fd;margin:auto;max-width:1500px;padding:20px}a{color:#a7dcff}.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}figure{margin:0}img{width:100%;height:auto}.muted{color:#bfccde}button,input{margin:8px}.row{display:flex;align-items:center;flex-wrap:wrap} input{flex:1} @media(max-width:700px){.pair{grid-template-columns:1fr}}</style>
  <h1>Playability route · ${esc(r.map)}</h1><p>Before opening the art brief, follow the route and pick out the squads, the landmark and any apparent shortcut. Does the intended approach still read after a zoom and reverse?</p>
  <p class="muted">${esc(p.mode)} · ${esc(p.edition)} · ${esc(r.backend)} ${esc(r.tier)}px · same battle ticks for each pair. Playback is sampled, not a frame-time benchmark. Dense fight: ${esc(checked.combat)}. No release approval.</p>
  <div class="row"><button id="play">Play</button><label for="step">Route position</label><input id="step" type="range" min="0" max="${r.frames.length-1}" value="0"><output id="caption" for="step"></output></div>
  <div class="pair"><figure><a id="stock-link" href="${timeline[0].a}"><img id="stock" src="${timeline[0].a}" alt="Original terrain route"></a><figcaption>Stock</figcaption></figure><figure><a id="candidate-link" href="${timeline[0].b}"><img id="candidate" src="${timeline[0].b}" alt="Candidate route"></a><figcaption>Bound candidate</figcaption></figure></div>
  <h2>Route question</h2><p>${esc(p.question)}</p><p>Move order: squad ${esc(r.order.unit)} went ${distance(r.order.from,r.order.last).toFixed(0)} world units toward an open waypoint. That witnesses movement, not traversal of every landmark shown. Look for false cover, plant/rock intrusion and lost contact through the intermediate zooms.</p><p><a href="report.json">Pinned route, input, weather and evidence hashes</a></p>
  <script>const frames=${JSON.stringify(timeline).replace(/</g,'\\u003c')}; const slider=document.querySelector('#step'), play=document.querySelector('#play');let timer;
  function show(){const f=frames[+slider.value]; for(const [id,key] of [['stock','a'],['candidate','b']]){document.getElementById(id).src=f[key];document.getElementById(id+'-link').href=f[key];}document.querySelector('#caption').textContent=(+slider.value+1)+' / '+frames.length+' · '+f.t+' s · '+f.phase+(f.stop?' · '+f.stop:'');}
  function pause(){clearInterval(timer);timer=undefined;play.textContent='Play';} slider.oninput=show;play.onclick=()=>{if(timer)return pause(); if(+slider.value===frames.length-1){slider.value=0;show();}play.textContent='Pause';timer=setInterval(()=>{if(+slider.value>=frames.length-1)return pause();slider.value=+slider.value+1;show();},190);};show();</script>`);
  return file;
}

export async function captureRoute(job,home,file,backend){
  const planet=job.file.match(/^_MP_LAND_(DANTOOINE|GEONOSIS)\.TED$/i)?.[1].toLowerCase();
  if(!planet)throw Error('Register the exact mounted route first');
  const recipe=(await import(`../../public/js/${planet}-recipe.js`))[planet+'Recipe'], plan=readRoutePlan(file,job,recipe);
  if(recipe.job!==job.id)throw Error('Unregistered map identity');
  const {requireDirection}=await import('./direction.mjs'), {completeTerrain}=await import('./terrain-policy.mjs');
  const getBuild=()=>{
    const terrain=completeTerrain(job,requireDirection(job));
    if(terrain.stamp!==recipe.stamp)throw Error('Route binding differs from the reviewed terrain');
    return approvalBuild(recipe,terrain);
  }, build=getBuild();
  const parent=path.join(home,'route',job.id);fs.mkdirSync(parent,{recursive:true});
  const dir=fs.mkdtempSync(path.join(parent,'run-')), routeFile=path.join(dir,'plan.json'), receipt=path.join(dir,'launch.json');
  fs.writeFileSync(routeFile,JSON.stringify(plan,null,2)+'\n');
  const env={...process.env};
  for(const k of Object.keys(env))if(/^(REMASTER_|YAVIN_|LOOK_BACKEND$)/i.test(k))delete env[k];
  const run=spawnSync(process.execPath,['tools/check-yavin-remaster.cjs'],{cwd:fileURLToPath(new URL('../../',import.meta.url)),stdio:'inherit',
    env:{...env,LOOK_BACKEND:backend,REMASTER_RUN_DIR:dir,REMASTER_MAP:planet,REMASTER_CHECK:'look',REMASTER_SCENE_AUDITION:'1',REMASTER_ROUTE_FILE:routeFile}});
  if(run.error)throw run.error;
  if(run.status!==0)throw Error('Mounted route blocked. Launch receipt: '+receipt);
  const base=path.join(dir,`universal-${planet}-look`,backend), candidates=fs.readdirSync(base).map(s=>path.join(base,s,'report.json')).filter(fs.existsSync);
  if(candidates.length!==1)throw Error('Missing unique mounted route report: '+base);
  const report=candidates[0], r=readJson(report);
  if(r.backend!==backend)throw Error('Wrong mounted route renderer');
  if(getBuild()!==build)throw Error('Reviewed art or renderer changed during the route');
  r.plan=hashJson(plan);r.build=build;
  const board=routeBoard(path.dirname(report),plan,r);
  fs.writeFileSync(report,JSON.stringify(r,null,2)+'\n');
  return {board,report,receipt};
}

export function checkPinnedRoute(job,recipe,planFile,reportFile,build){
  const p=readRoutePlan(planFile,job,recipe), r=readJson(reportFile);
  if(r.plan!==hashJson(p)||(build&&r.build!==build))throw Error('Route was captured from a different plan or renderer build');
  checkRoute(p,r,path.dirname(path.resolve(reportFile)));
  return hashJson(r);
}
