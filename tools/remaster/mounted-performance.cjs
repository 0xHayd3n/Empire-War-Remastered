// Isolated mounted capture; there is no production frame-loop or preference change.
const path = require('node:path');
const {createHash}=require('node:crypto');
const {observeReveal,checkReveal,readReveal}=require('./first-battlefield.cjs');
const canvas={width:1440,height:810};

async function sample(_, {on,view,script,c,count,warm,identity,tier}) {
  const g=game,w=g.world,t=g.terrain, {gfx}=await import('/js/gfx.js'), {digest}=await import('/js/texture-showcase/recipes.js');
  const R=g.gpuOn?g.gpu:g.renderer, hud=document.getElementById('hud');
  if(!g.modeSuspended||!g.setup.instant||g.setup.type!=='instant'||g.netRole||w.units.length<2||document.hidden)throw Error('Expected a visible mounted battle with deployed units');
  const wait=()=>new Promise(requestAnimationFrame), settle=async()=>{await g.gpu?.settle?.();await g.gpu?.device.queue.onSubmittedWorkDone();};
  const hashJson=o=>digest(new TextEncoder().encode(JSON.stringify(o)).buffer);
  const clock=()=>[w.time,w.weather.name,w.weather.i,w.weather.level,w.weather.left,g.groundRain.amount];
  const scene=()=>hashJson([w.units.map(u=>[u.id,u.x,u.y,u.z,u.hp,u.h,u.holder?.visible]),g.props.map(p=>[p.x,p.y,p.modelFile]),g.setup.fog]);
  const gpu=g.gpu?.device.adapterInfo;
  const gl=g.renderer.getContext?.(), ext=gl?.getExtension('WEBGL_debug_renderer_info');
  const adapter=g.gpuOn?{description:gpu?.description,vendor:gpu?.vendor,architecture:gpu?.architecture,fallback:gpu?.isFallbackAdapter}:
    {description:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),vendor:ext&&gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)};
  if(!adapter.description&&!adapter.vendor)throw Error('No observable active adapter identity');
  const pin={scenario:identity,backend:g.gpuOn?'webgpu':'webgl',tier,device:Object.values(adapter).filter(x=>x!=null).join(' / '),
    canvas:[R.domElement.width,R.domElement.height],timing:'paused-raf-v1',view,scene:await scene(),clock:clock(),sky:g.map.environment.name,
    gfx:Object.fromEntries(Object.entries(gfx).filter(([k,v])=>k!==reviewRecipe.option&&['boolean','string','number'].includes(typeof v))),camera:await hashJson(script)};
  const old={paused:g.paused,gate:g.frameGate,clock:g.last,raf:window.requestAnimationFrame};
  const pass={}, wrap=(obj,key,label)=>{
    const fn=obj?.[key];if(typeof fn!=='function')return ()=>{};
    const row=pass[label]={calls:0,cpuMs:0};
    obj[key]=function(...args){const at=performance.now();try{return fn.apply(this,args);}finally{row.calls++;row.cpuMs+=performance.now()-at;}};
    return ()=>{obj[key]=fn;};
  };
  const cpu=[],raf=[];
  const draw=cam=>{
    cameraKeysLocal.forEach((k,i)=>{g.view[k]=cam[i];});
    const begin=performance.now();g.modeSuspended=false;
    const suppress=fn=>fn===g.frame?0:old.raf.call(window,fn);
    window.requestAnimationFrame=suppress;
    try{g.frame(g.last+1000/60);}finally{window.requestAnimationFrame=old.raf;g.modeSuspended=true;}
    return performance.now()-begin;
  };
  const cameraKeysLocal=['x','y','dist','pitch','yaw'];
  // Warm target-specific pipelines at this checkpoint. Do not charge it to steady draws.
  await yavinDraw({c,on,warmFrames:warm});
  g.paused=true;g.frameGate={skip:()=>false};
  const undo=[];
  try {
    for(let i=0;i<warm;i++){await wait();draw(script[Math.floor(i*script.length/warm)]);}
    await settle();
    undo.push(wrap(g,'castShadows','shadows'),wrap(g.water?.userData,'mirror','reflection'));
    let last=await wait();
    for(const cam of script){cpu.push(draw(cam));const next=await wait();raf.push(next-last);last=next;}
    if(count!==raf.length)throw Error('Incomplete frame window');
    await settle();
  }finally{for(const f of undo)f();g.paused=old.paused;g.frameGate=old.gate;g.last=old.clock;}
  if(JSON.stringify(pin.clock)!==JSON.stringify(clock())||pin.scene!==await scene())throw Error('Timing changed the battle tick, weather or deployed army');
  return {pin,adapter,active:g.ground.userData.reviewedLandscape.active,hud:!!hud?.getClientRects().length&&!hud.classList.contains('hidden'),
    raf,cpu,pass,gpuPassMs:null};
}

async function mountCold(page,{url,planet,backend,tier,on,reload=false}){
  const start=Date.now();
  const response=reload?await page.reload({waitUntil:'domcontentloaded'}):await page.goto(url,{waitUntil:'domcontentloaded'});
  if(!response?.ok())throw Error('Universal launch did not return a document');
  const frame=page.frameLocator('#game'),body=frame.locator('body');
  await frame.locator('meta[name="swr-universal"]').waitFor({state:'attached'});
  const first=await readReveal(body);
  checkReveal(first,{planet,mode:on?'remaster':'original',backend,width:tier});
  const actual=await body.evaluate(()=>({at:window.firstBattlefieldAt,sky:game.map.environment.name,type:game.setup.type,units:game.world.units.length,
    gpu:game.gpuOn,edition:localStorage.getItem('swr.game')}));
  if(actual.type!=='instant'||actual.edition!=='eaw'||!actual.units||!(actual.at>=start))throw Error('Invalid cold mounted receipt');
  return {ms:actual.at-start,sky:actual.sky,units:actual.units,first};
}

module.exports=async function mountedPerformance(body,page,browser,out,plan,report,launch){
  const {hashJson}=await import('./release-review.mjs');
  const {cameras,backend}=report, tier=report.stats.width, planet=launch.planet;
  if(report.job!==plan.route.job||report.terrainSources.stamp!==plan.route.stamp)throw Error('Wrong performance route');
  const stops=plan.route.stops.map(id=>id==='return'?cameras.squad:id==='reverse'?cameras[plan.route.stops[2]].map((v,i)=>i===4?v+2.4:v):cameras[id]);
  if(!cameras[plan.hold]||stops.some(c=>c?.length!==5||c.some(n=>!Number.isFinite(n))))throw Error('Missing pinned performance camera');
  const pan=Array.from({length:plan.frames},(_,i)=>{
    const n=(i/(plan.frames-1))*(stops.length-1), j=Math.min(Math.floor(n),stops.length-2);
    return stops[j].map((v,k)=>v+(stops[j+1][k]-v)*(n-j));
  });
  const warm={}, identity=hashJson(plan);
  for(const [view,script,c] of [['hold',Array(plan.frames).fill(cameras[plan.hold]),cameras[plan.hold]],['pan-zoom',pan,stops[2]]]){
    const row={};
    for(const on of view==='hold'?[false,true]:[true,false]){
      const side=on?'remaster':'stock';
      row[side]=await body.evaluate(sample,{on,view,script,c,count:plan.frames,warm:plan.warm,identity,tier});
      await body.evaluate((_,{c,on})=>yavinDraw({c,on,warmFrames:6}),{c,on});
      const image=await page.screenshot({path:path.join(out,`${view}-${side}.png`)});
      row[side].image=createHash('sha256').update(image).digest('hex');
    }
    warm[view]=row;
  }
  const teardown=await body.evaluate(()=>{
    const g=game,a=performance.now();g.dispose();return {ms:+(performance.now()-a).toFixed(2),cleared:window.game===null,aborted:g.life.signal.aborted};
  });
  if(!teardown.cleared||!teardown.aborted)throw Error('LandGame did not dispose');
  const settings={url:launch.href,planet,backend,tier,on:true};
  const cold={remaster:{ms:launch.firstMs,sky:report.sky,first:report.firstBattlefield}};
  try{cold.remount=await mountCold(page,{...settings,reload:true});}catch(e){cold.remount={unknown:e.message};}
  const stock=await browser.newPage({viewport:canvas});
  try{
    await stock.addInitScript(observeReveal);
    await stock.addInitScript(({backend,tier})=>{
      localStorage.setItem('swr.game','eaw');
      if(backend==='webgl')sessionStorage.setItem('swr-webgpu-dropped','1');
      if(tier===512&&window!==parent)document.addEventListener('DOMContentLoaded',async()=>{
        if(document.querySelector('meta[name="swr-universal"]'))(await import('/js/gfx.js')).gfx.texMip=2;
      },{once:true});
    },{backend,tier});
    const url=new URL(launch.href);url.hash=url.hash.replace(`${planet}-remaster`,`${planet}-original`);
    cold.stock=await mountCold(stock,{...settings,on:false,url:url.href});
  }catch(e){cold.stock={unknown:e.message};}finally{await stock.close();}
  return {kind:'land-performance',job:report.job,map:report.map,stamp:report.terrainSources.stamp,backend,tier,plan:identity,
    firstBattlefield:report.firstBattlefield,warm,cold,teardown};
};
