// Private sky comparison. Never changes the selected environment or writes to weather state.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{PNG}=require('pngjs');
const sha=b=>createHash('sha256').update(b).digest('hex');

module.exports=async function(body,page,out,plan,report){
  const {checkAtmospherePair}=await import('./climate.mjs');
  const frame=page.locator('#game').contentFrame();
  await frame.locator('#messages > *').first().waitFor({state:'detached',timeout:20000});
  assert.equal(report.job,plan.job);assert.equal(report.map,plan.map);assert.equal(report.terrainSources.stamp,plan.stamp);
  const shipping=await body.evaluate(()=>window.sceneShippingWeather);
  assert(['all','remasters'].includes(shipping),'Shipping setting does not affect this candidate');
  const set=mode=>body.evaluate(async(_,mode)=>{
    const {gfx}=await import('/js/gfx.js');gfx.immersiveWeather=mode;await game.selectLandSky();
  },mode);
  const shot=async f=>{const b=await page.screenshot({path:path.join(out,f+'.png')});return {bytes:b,hash:sha(b)};};
  const pins=()=>body.evaluate(async()=>{
    const {gfx}=await import('/js/gfx.js'),{digest}=await import('/js/texture-showcase/recipes.js'),g=game,t=g.terrain,w=g.world,wx=w.weather,
      e=g.map.environment, h=document.getElementById('hud'), hash=a=>digest(a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength));
    const scene=await digest(new TextEncoder().encode(JSON.stringify([await hash(t.heights),await hash(t.layerIndex),await hash(t.passability),
      g.props.map(p=>[p.modelFile,p.grp.position.toArray()]),w.units.map(u=>[u.id,u.x,u.y,u.z,u.hp,u.dead,u.holder?.visible]),
      w.sites.map(s=>[s.x,s.y,s.structure?.id??null]),t.water?.level??null,g.ground.userData.reviewedLandscape.active])).buffer);
    return {camera:['x','y','dist','pitch','yaw'].map(k=>g.view[k]),time:w.time,sky:e.name,phase:[wx.name,wx.i,wx.level,wx.left,wx.out,g.groundRain.amount],scene,
      hud:!!h?.getClientRects().length&&!h.classList.contains('hidden'),mode:gfx.immersiveWeather,procedural:!!g.activeSky,
      forecast:wx.phases.map(p=>[p.name,p.strength,p.seconds,p.ease]),
      weatherScenario:e.weather||'',water:!!g.water,wetUniform:g.ground.material.uniforms.groundWet?.value??null,
      authoredLight:e.lights.map(l=>[l.dir,l.color]),sessionLight:g.activeSky?{sun: g.immersiveWeather.sun?.toArray?.()??null,fill:g.immersiveWeather.fill?.toArray?.()??null}:null};
  });
  const views={};
  try{
    for(const v of plan.views){
      const {id}=v,c=report.cameras[id];if(!c)throw Error('Unknown mounted atmosphere camera: '+id);
      const draw=()=>body.evaluate((_,c)=>yavinDraw({c,on:true,warmFrames:32}),c);
      const states={},frames={};
      // Start each authored control on the same procedural-to-authored
      // transition. Fresh arrival can otherwise have a different probe history.
      await set(shipping);await draw();
      for(const [state,mode] of [['authored','off'],['shipping',shipping],['restored','off']]){
        await set(mode);await draw();const b=await shot(`${id}-${state}`);
        states[state]=await pins();frames[state]=b;
      }
      checkAtmospherePair(states);
      let rollback=0;const a=PNG.sync.read(frames.authored.bytes),b=PNG.sync.read(frames.restored.bytes);
      for(let y=100;y<550;y++)for(let x=100;x<1340;x++){
        const k=4*(x+y*a.width);if([0,1,2].reduce((n,i)=>n+Math.abs(a.data[k+i]-b.data[k+i]),0)>12)rollback++;
      }
      assert(rollback<=40,`Atmosphere did not restore ${id}: ${rollback}`);
      views[id]={states,rollback,images:Object.fromEntries(Object.entries(frames).map(([k,v])=>[k,v.hash]))};
    }
  }finally{await set('off');}
  // The paired stills above are at one frozen tick. This separate chronological
  // witness follows the real forecast and is not a matched frame comparison.
  let motion=null;
  if(plan.motion && report.sky==='Sunrise_Rain'){
    const c=report.cameras[plan.motion];
    await set(shipping);await body.evaluate((_,c)=>yavinDraw({c,on:true,warmFrames:12}),c);
    const mini=()=>body.evaluate(()=>{const w=game.world,wx=w.weather;return {time:w.time,phase:[wx.name,wx.i,wx.level,wx.left,wx.out,game.groundRain.amount],
      next:wx.phases[(wx.i+1)%wx.phases.length]?.name,sky:game.map.environment.name};});
    const speed=await body.evaluate(()=>game.speed);
    const candidates=[], time0=Date.now();
    const capture=async id=>{const pin=await mini();if(pin.sky!==report.sky)throw Error('Weather sequence changed environments');return {id,pin,hash:(await shot(`weather-${id}`)).hash};};
    try{
      candidates.push(await capture('rain'));
      // Resume the existing game loop, using the normal speed control only
      // to get through the authored 90-second plateau. Return to normal speed
      // before the actual ease-out, so its samples are not skipped.
      await body.evaluate(()=>{game.speed=8;game.modeSuspended=false;game.frame(performance.now());});
      let slowed=false;
      while(Date.now()-time0<65000){
        const m=await mini();
        if(m.phase[0]==='rain'&&m.next==='clear'&&!slowed){await body.evaluate(()=>{game.speed=1;});slowed=true;}
        if(m.phase[0]==='rain'&&m.next==='clear'&&m.phase[4]&&m.phase[2]<.19&&!candidates.some(x=>x.id==='easing'))candidates.push(await capture('easing'));
        if(m.phase[0]==='clear'&&m.phase[2]===0&&m.time>candidates[0].pin.time){candidates.push(await capture('clear'));break;}
        await new Promise(resolve=>setTimeout(resolve,250));
      }
    }finally{await body.evaluate((_,n)=>{game.modeSuspended=true;game.speed=n;},speed);await set('off');}
    motion={view:plan.motion,status:candidates.some(x=>x.id==='easing')&&candidates.at(-1)?.id==='clear'?'observed':'incomplete',frames:candidates};
  }
  return {kind:'atmosphere-review',job:report.job,map:report.map,stamp:report.terrainSources.stamp,sky:report.sky,backend:report.backend,tier:report.stats.width,
    firstBattlefield:report.firstBattlefield,views,motion};
};
