import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {PNG} from 'pngjs';
import {requireDirection} from './direction.mjs';
import {atmosphereLeads,atmosphereSignals,checkAtmospherePair} from './climate.mjs';
import {hashBytes,hashJson,readJson} from './release-review.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const states=['authored','shipping','restored'], phases=['rain','easing','clear'];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const uv=a=>Array.isArray(a)&&a.length===2&&a.every(n=>Number.isFinite(n)&&n>.01&&n<.99);
const mounts={
  '_MP_LAND_DANTOOINE.TED':{key:'dantooine',label:'Dantooine',skies:['Sunrise_Clear','Sunrise_Rain','Dantooine_Morning'],views:['squad','ruin-crossing','other-bank'],motion:'other-bank',error:'Need clear, rain and morning plus squad, command and bank controls'},
  '_MP_LAND_GEONOSIS.TED':{key:'geonosis',label:'Geonosis',skies:['Geo_CLear','Sunrise_Clear','Noon_Clear'],views:['squad','scarp','scarp-reverse'],dry:true,error:'Need the dry authored clear mount plus squad, scarp and reverse controls'}
};
export function validateAtmospherePlan(p,job,recipe,brief){
  const m=mounts[job.file];
  if(!m||p.job!==job.id||p.map!==job.file||p.stamp!==recipe.stamp||job.id!==recipe.job||job.scope.edition!=='foc'||job.scope.order?.length!==0)throw Error('Need the exact authored atmosphere mount and binding');
  if(!same(p.skies,m.skies)||p.skies.some(n=>!job.environments.some(e=>e.name===n&&(!m.dry||e.weather==='')))||p.references?.length<2||p.references.some(h=>!brief.views.some(v=>v.sha256===h))||
    p.views?.length!==m.views.length||!m.views.every(id=>p.views.some(v=>v.id===id))||p.motion!==m.motion)throw Error(m.error);
  for(const {note,probes:a} of p.views){
    if(!note?.trim()||!a||['near','unit'].some(k=>a[k]&&(a[k].length!==2||!a[k].every(uv)))||
      (a.wet&&(a.wet.length!==4||!a.wet.every(n=>Number.isFinite(n)&&n>0&&n<1)||a.wet[0]+a.wet[2]>=1||a.wet[1]+a.wet[3]>=1)))throw Error('Invalid local screen probe');
  }
  return p;
}
function sampling(image,p){
  const {data,width:w,height:h}=image;
  const window=([x,y],r)=>{const X=Math.round(x*w),Y=Math.round(y*h),s=[[],[],[]];for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++)for(let k=0;k<3;k++)s[k].push(data[4*(X+i+(Y+j)*w)+k]);return s.map(a=>a.sort((m,n)=>m-n)[a.length>>1]);};
  const read={near:p.near?.map(a=>window(a,6)),unit:p.unit?.map(a=>window(a,2))};
  if(p.wet){
    const [x,y,width,height]=p.wet,l=[];
    for(let j=Math.round(y*h);j<(y+height)*h;j+=2)for(let i=Math.round(x*w);i<(x+width)*w;i+=2){const o=4*(i+j*w);l.push(.2126*data[o]+.7152*data[o+1]+.0722*data[o+2]);}
    l.sort((a,b)=>a-b);read.wet={median:l[Math.floor(.5*l.length)],highlight:l[Math.floor(.95*l.length)]};
  }
  return read;
}
const shot=(file,label)=>`<figure><a href="${file}"><img loading="lazy" src="${file}" alt="${esc(label)}"></a><figcaption>${esc(label)}</figcaption></figure>`;
export function atmosphereBoard(dir,p,r,sky){
  const m=mounts[p.map];
  if(!m||r.kind!=='atmosphere-review'||r.job!==p.job||r.map!==p.map||r.stamp!==p.stamp||r.sky!==sky||!p.skies.includes(sky)||!r.firstBattlefield)throw Error('Unmatched mounted atmosphere receipt');
  const check=(file,hash)=>{const b=fs.readFileSync(path.join(dir,file));if(hashBytes(b)!==hash)throw Error('Changed atmosphere evidence: '+file);return b;};
  const results=[];
  const panels=p.views.map(v=>{
    const row=r.views[v.id];checkAtmospherePair(row.states);const pin=row.states.authored;
    if(pin.sky!==sky||pin.phase[0]!== (sky==='Sunrise_Rain'?'rain':'clear')||pin.phase[2]<(sky==='Sunrise_Rain'?.5:0)||!Number.isInteger(row.rollback)||row.rollback<0||row.rollback>40||!states.every(s=>same(row.states[s].forecast,pin.forecast)))throw Error('Wrong phase, forecast or restore: '+v.id);
    if(v.id==='other-bank'&&states.some(s=>row.states[s].water!==true))throw Error('Missing mounted bank/water witness');
    if(m.dry&&states.some(s=>row.states[s].water!==false||row.states[s].weatherScenario!==''))throw Error('Expected the mounted dry clear scene: '+v.id);
    const images=Object.fromEntries(states.map(s=>[s,PNG.sync.read(check(`${v.id}-${s}.png`,row.images[s]))]));
    const auth=sampling(images.authored,v.probes), ship=sampling(images.shipping,v.probes), a=atmosphereSignals(auth),b=atmosphereSignals(ship),findings=atmosphereLeads(auth,ship,{wet:sky==='Sunrise_Rain'});
    results.push({view:v.id,authored:a,shipping:b,findings,rollback:row.rollback});
    const scores=Object.entries(a).filter(([k,n])=>n!==null&&b[k]!==null).map(([k,n])=>`${esc(({near:'near material distance',unit:'unit/ground luma distance',wet:'bright tail above local median'})[k])} ${n.toFixed(1)} → ${b[k].toFixed(1)}`).join(' · ');
    return `<section><h2>${esc(v.id)}</h2><p>${esc(v.note)}</p><p>${esc(pin.phase[0])} strength ${pin.phase[2].toFixed(2)} · wet ground input ${Number(pin.wetUniform).toFixed(3)} · ${esc(pin.camera.join(', '))} · ${row.rollback} changed restore pixels in comparison area</p>${scores?`<p>${scores} (display units). <code>${esc(JSON.stringify(v.probes))}</code></p>`:''}<ul>${findings.map(f=>`<li>${esc(f.message)}</li>`).join('')}</ul><div class="cards">${states.map(s=>shot(`${v.id}-${s}.png`,s)).join('')}</div></section>`;
  }).join('');
  let motion='';
  if(r.motion){
    const m=r.motion;if(m.view!==p.motion||sky!=='Sunrise_Rain'||!['incomplete','observed'].includes(m.status)||m.frames.some((f,i)=>!phases.includes(f.id)||f.pin.sky!==sky||i&&f.pin.time<=m.frames[i-1].pin.time)||(m.status==='observed'&&!same(m.frames.map(f=>f.id),phases)))throw Error('Invalid authored sequence');
    motion=`<section><h2>Natural forecast chronology · ${esc(m.status)}</h2><p>Separate live sample, not an A/B. The battle and rain advanced normally. Approximate time nearest capture; compare water, rain easing and leftover ground wetness independently.</p><div class="cards">${m.frames.map(f=>{const file=`weather-${f.id}.png`;check(file,f.hash);return shot(file,`${f.id} · ${f.pin.time.toFixed(1)} s · saturation ${f.pin.phase[5].toFixed(3)}`);}).join('')}</div></section>`;
  }
  r.atmosphere={plan:hashJson(p),results};
  const file=path.join(dir,'atmosphere-review.html');fs.writeFileSync(file,`<!doctype html><meta charset="utf-8"><title>${m.label} atmosphere · ${esc(sky)}</title><style>body{background:#181f29;color:#edf3fa;font:16px system-ui;max-width:1490px;margin:auto;padding:22px}a{color:#a6d9ff}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:9px}img{width:100%;height:auto;display:block}figure{margin:0;background:#263244;padding:8px}section{margin:34px 0}</style><h1>${m.label} · ${esc(sky)}</h1><p>Private matched ${esc(r.backend)} comparison. <a href="report.json">Receipt</a>. The terrain, authored forecast, troops and camera are fixed within a row. Only the per-session atmosphere look is changed; no preference is saved. Near ground, units and hazy distance are visible witnesses; the bank adds a water control where applicable. The probes are inspection leads, not albedo, reflectance, shadow or artistic approval measurements.</p>${panels}${motion}`);return file;
}
export async function reviewAtmosphere(job,home,planFile,backend){
  const m=mounts[job.file];
  if(!m)throw Error('Register an exact atmosphere mount first');
  const recipe=(await import(`../../public/js/${m.key}-recipe.js`))[`${m.key}Recipe`],brief=requireDirection(job),p=validateAtmospherePlan(readJson(planFile),job,recipe,brief);
  const base=path.join(home,'atmosphere',job.id);fs.mkdirSync(base,{recursive:true});
  const dir=fs.mkdtempSync(path.join(base,'run-')),copy=path.join(dir,'plan.json');fs.writeFileSync(copy,JSON.stringify(p));
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(REMASTER_|YAVIN_|LOOK_BACKEND$)/i.test(k))), links=[];
  // The stock Geonosis preview selects an authored clear sky normally. Record
  // the landed sky; do not force an environment or file a Noon receipt as Sunrise.
  for(const sky of m.dry?[null]:p.skies){
    const runDir=path.join(dir,sky??'authored-clear'), launch=path.join(runDir,'launch.json');
    const run=spawnSync(process.execPath,['tools/check-yavin-remaster.cjs'],{cwd:root,stdio:'inherit',env:{...env,LOOK_BACKEND:backend,REMASTER_RUN_DIR:runDir,REMASTER_MAP:m.key,...(m.dry?{}:{REMASTER_SKY:sky}),REMASTER_ATMOSPHERE_FILE:copy,REMASTER_CHECK:'look',REMASTER_SCENE_AUDITION:'1'}});
    if(run.error)throw run.error;
    if(run.status!==0)throw Error('Atmosphere review blocked. Launch receipt: '+launch);
    const folder=path.join(runDir,`universal-${m.key}-look`,backend), reports=fs.readdirSync(folder).map(n=>path.join(folder,n,'report.json')).filter(fs.existsSync);
    if(reports.length!==1)throw Error('Missing unique atmosphere receipt');
    const report=reports[0],r=readJson(report);if(r.backend!==backend)throw Error('Wrong atmosphere renderer');
    const observed=sky??r.sky;
    const board=atmosphereBoard(path.dirname(report),p,r,observed);fs.writeFileSync(report,JSON.stringify(r,null,2)+'\n');
    links.push({sky:observed,board,report,launch});
  }
  const board=path.join(dir,'atmosphere.html'), references=p.references.map(h=>{
    const ref=brief.views.find(v=>v.sha256===h);return `<li><a href="${esc(ref.page)}">${esc(ref.visible)}</a> — ${esc(ref.settingCue)}</li>`;
  });
  fs.writeFileSync(board,`<!doctype html><meta charset="utf-8"><title>Mounted atmosphere review</title><style>body{background:#181f29;color:#edf3fa;font:18px system-ui;margin:2em}a{color:#a6d9ff}li{margin:.75em 0}</style><h1>${m.label} · mounted atmosphere</h1><p>${m.dry?'One naturally selected authored clear environment; no wet or storm comparison.':'Separate authored launches; compare only modes within a board, not across these battles. Morning is an authored alternate, not a forced night or dim control.'}</p><ul>${links.map(l=>`<li><a href="${esc(pathToFileURL(l.board).href)}">${esc(l.sky)}</a></li>`).join('')}</ul><h2>Place cues</h2><ul>${references.join('')}</ul>`);
  return {board,links};
}
