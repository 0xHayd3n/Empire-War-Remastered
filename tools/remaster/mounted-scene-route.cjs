// Private capture adapter. One isolated mounted FoC Instant Battle; each pair
// is drawn at one frozen simulation tick before the real land world advances.
const path = require('node:path');
const { createHash } = require('node:crypto');
const image = (i, side) => `route-${String(i).padStart(2,'0')}-${side}.jpg`;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function install(_, { plan, cameras }) {
  const g=game,w=g.world,t=g.terrain, recipe=reviewRecipe;
  const { gfx }=await import('/js/gfx.js'), { digest }=await import('/js/texture-showcase/recipes.js'), { edition }=await import('/js/edition.js');
  const T=1/30, wait=()=>new Promise(requestAnimationFrame);
  if(g.lock||g.netRole||!g.setup.instant||g.setup.type!=='instant'||edition()!=='foc'||!g.modeSuspended)
    throw Error('Register this real mounted route separately: '+JSON.stringify({type:g.setup.type,hasInstant:!!g.setup.instant,net:!!(g.lock||g.netRole),suspended:g.modeSuspended}));
  const unit=w.units.find(u=>u.foot&&u.side===g.me&&!u.dead&&u.squad?.members?.length&&u.holder?.visible);
  if(!unit)throw Error('No deployed squad for the route');
  const q=unit.squad, at=()=>[unit.x,unit.y], from=at();
  const stops=plan.stops.map(id=>{
    const c=id==='return'?cameras.squad:id==='reverse'?cameras[plan.stops[2]]?.map((v,i)=>i===4?v+2.4:v):cameras[id];
    if(!c||c.length!==5)throw Error('Unknown mounted route stop '+id);
    return c;
  });
  // Stage no units. Give this deployed squad a short normal move in the
  // direction of the scoped approach. The game resolves an open waypoint.
  const approach=stops[2], dx=approach[0]-from[0],dy=approach[1]-from[1], d=Math.hypot(dx,dy)||1;
  const open=w.nearestOpen(from[0]+dx/d*300,from[1]+dy/d*300);
  if(!open||Math.hypot(open.x-from[0],open.y-from[1])<60)throw Error('No safe opening waypoint in the mounted route');
  const now=g.last, baseline=await guard();
  const lossBefore=w.units.filter(u=>u.dead).length;
  let order;
  async function guard(){
    const bytes = a => digest(a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength));
    const map=[await bytes(t.heights),await bytes(t.passability),await bytes(t.layerIndex),
      t.fogSeen ? await bytes(t.fogSeen) : null,g.setup.fog,w.sites.map(s=>[s.x,s.y,s.structure?.id??null]),g.props.map(p=>[p.x,p.y,p.modelFile])];
    return digest(new TextEncoder().encode(JSON.stringify(map)).buffer);
  }
  async function draw(camera,on){
    gfx[recipe.option]=on;
    Object.assign(g.view,{x:camera[0],y:camera[1],dist:camera[2],pitch:camera[3],yaw:camera[4]});
    for(let i=0;i<5;i++){
      g.warming=true;g.modeSuspended=false;
      try{g.frame(now);}finally{g.warming=false;g.modeSuspended=true;}
      await wait();
    }
    await g.gpu?.settle?.();
    const hud=document.getElementById('hud');
    return {active:g.ground.userData.reviewedLandscape.active,time:w.time,phase:[w.weather.name,w.weather.i,w.weather.level,w.weather.left],
      camera:['x','y','dist','pitch','yaw'].map(k=>g.view[k]),
      units:await digest(new TextEncoder().encode(JSON.stringify(w.units.map(u=>[u.id,u.side,u.type?.name,u.x,u.y,u.z,u.h,u.hp,u.dead,u.holder.visible,
        u.holder.position.toArray(),u.holder.quaternion.toArray()]))).buffer),guard:await guard(),
      hud:!!hud&&!hud.classList.contains('hidden')&&hud.getClientRects().length>0};
  }
  window.sceneRoute={
    advance(i){
      if(!i){g.ui.select([q]);return;}
      if(i===1)order=g.command({c:'move',u:[q.id],x:open.x,y:open.y});
      // Use real world ticks, not writes to unit positions, time or weather.
      // A capture pair has zero dt; steps occur once between pairs only.
      for(let j=0;j<18&&!g.over;j++) {
        w.lerpOut(); w.update(T); g.cinematicTransports?.update(); g.scripts?.update(T); g.landRetreat?.step(T);
        g.stepCommanders(T); g.stepEnd(T); g.scripts?.host.updateStory(T);
      }
      w.poseQueued();g.ui.refresh();
    },
    draw,
    finish(){return {order:{accepted:!!order&&!order.why,unit:q.id,from,goal:[open.x,open.y],last:at(),tick:T},
      // Loss is reported as an observation, never inferred to be a dense fight.
      battle:{hostileExchange:false,additionalLosses:w.units.filter(u=>u.dead).length-lossBefore}};}
  };
  return {stops,baseline,mount:{edition:edition(),order:[],mode:g.setup.type}};
}

module.exports = async function mountedRoute(body,page,dir,plan,report){
  const route=await body.evaluate(install,{plan,cameras:report.cameras}), frames=[], step=plan.between+1;
  const capture=async (i,side)=>hash(await page.screenshot({type:'jpeg',quality:85,path:path.join(dir,image(i,side))}));
  const frame=(camera,on)=>body.evaluate((_,{camera,on})=>sceneRoute.draw(camera,on),{camera,on});
  try{
    for(let i=0;i<=step*(route.stops.length-1);i++){
      const segment=Math.min(route.stops.length-2,Math.floor(i/step)), t=(i-segment*step)/step;
      const camera=route.stops[segment].map((v,j)=>v+(route.stops[segment+1][j]-v)*t);
      await body.evaluate((_,i)=>sceneRoute.advance(i),i);
      const a=await frame(camera,false), aHash=await capture(i,'stock');
      const b=await frame(camera,true), bHash=await capture(i,'candidate');
      if(a.guard!==route.baseline||b.guard!==route.baseline)throw Error('The mounted route changed the simulation-owned board');
      frames.push({index:i,a,b,aHash,bHash});
    }
    const end=await body.evaluate(()=>sceneRoute.finish());
    return {kind:'scene-route',job:report.job,map:report.map,stamp:report.terrainSources.stamp,mount:route.mount,backend:report.backend,tier:report.stats.width,
      firstBattlefield:report.firstBattlefield,checkpoints:plan.stops.map((id,i)=>({id,index:i*step,camera:frames[i*step].a.camera})),frames,...end};
  }finally{await body.evaluate(()=>{delete window.sceneRoute;});}
};
