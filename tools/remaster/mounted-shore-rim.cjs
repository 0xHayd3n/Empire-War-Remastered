// Capture-only sheet toggle, actual mirror callback, and dry rim review. No live changes.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{PNG}=require('pngjs');
const sha=b=>createHash('sha256').update(b).digest('hex');

async function boundsRead(){
  const g=game,t=g.terrain,w=g.world,{digest}=await import('/js/texture-showcase/recipes.js');
  const bytes=a=>digest(a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength));
  return digest(new TextEncoder().encode(JSON.stringify([await bytes(t.heights),await bytes(t.layerIndex),await bytes(t.passability),
    g.map.playMin,g.map.playMax,g.cam.steps,g.camera.far,g.props.map(p=>[p.modelFile,p.grp.position.toArray()]),
    w.units.map(u=>[u.id,u.x,u.y,u.z,u.hp]),w.time,w.weather.name,w.weather.i,w.weather.left,t.water?.level??null])).buffer);
}
async function installShore(){
  const g=game,s=g.water,{Vector3}=await import('three'),v=new Vector3();
  if(g.terrain.water?.mode!==1||!s?.visible||!s.userData.mirror)throw Error('No mounted liquid sheet to inspect');
  const mirror=s.userData.mirror, visible=s.visible;
  let calls=0, last=null;
  s.userData.mirror=function(renderer,camera,draw){
    return mirror.call(this,renderer,camera,eye=>{
      calls++;
      const names=[];
      // This uses the actual mirror eye and clip matrix, but is not a visibility or occlusion test.
      for(const p of g.props){
        if(!/(rock|ruin)/i.test(p.modelFile))continue;
        v.set(p.x,p.y,p.grp.position.z+3).project(eye);
        if(Math.abs(v.x)<=1&&Math.abs(v.y)<=1&&Math.abs(v.z)<=1)names.push(p.modelFile);
      }
      last={far:eye.far,mainFar:camera.far,sky:g.map.environment.name,eye:eye.position.toArray(),landmarks:[...new Set(names)].slice(0,12)};
      return draw(eye);
    });
  };
  window.shoreReview={mask(on){s.visible=on;calls=0;last=null;},mirror:()=>({calls,last}),restore(){s.visible=visible;s.userData.mirror=mirror;}};
}
async function pinShore(_,grid){
  const g=game,t=g.terrain,w=g.world,{heightAt}=await import('/js/game/terrain.js'), {Vector3}=await import('three');
  const h=document.getElementById('hud'),v=new Vector3(), projection=[], [ox,oy,width,height,step]=grid;
  const level=t.water.level, fade=t.water.fade||10, geo=g.water.children[0].geometry, depths=geo.attributes.depth?.array;
  const grass=g.scene.getObjectByName('Reviewed habitat detail'), roots=new Set();
  grass?.traverse(m=>{if(!m.isInstancedMesh||!m.visible||!m.userData.habitatKind)return;
    const a=m.instanceMatrix.array;for(let i=0;i<m.count;i++){
      const x=Math.floor((a[i*16+12]-ox)/step),y=Math.floor((a[i*16+13]-oy)/step);
      if(x>=0&&x<width&&y>=0&&y<height)roots.add(x+y*width);
    }
  });
  for(let i=0;i<width*height;i++){
    const x=ox+(i%width+.5)*step,y=oy+(Math.floor(i/width)+.5)*step,z=heightAt(t,x,y,true),d=z-level;
    const k=d< -fade?'bed':d<0?'shallows':d<fade?'wet-band':'dry-bank';
    // Project the column onto its visible surface. Depth bands are a world-grid
    // readback from authored height/fade, not an occlusion or rendered wetness mask.
    v.set(x,y,Math.max(z,level)).project(g.camera);
    const u=(v.x+1)/2,b=(1-v.y)/2;
    const clearOfHud=(u<.80||b>.26)&&(u>.23||b<.59);
    projection.push({k,z,roots:roots.has(i),pixel:clearOfHud&&u>.12&&u<.94&&b>.13&&b<.72&&Math.abs(v.z)<1?[u,b]:null});
  }
  return {camera:['x','y','dist','pitch','yaw'].map(k=>g.view[k]),sky:g.map.environment.name,time:w.time,
    phase:[w.weather.name,w.weather.i,w.weather.level,w.weather.left],hud:!!h?.getClientRects().length&&!h.classList.contains('hidden'),visible:g.water.visible,
    level,fade,depths:depths?{count:depths.length,dry:depths.reduce((n,x)=>n+Number(x< -1e-5),0)}:null,
    exterior:!!g.water.getObjectByName('Exterior shallows')?.visible,mirror:shoreReview.mirror(),projection};
}

module.exports=async function(body,page,out,plan,report){
  const {shoreBranch,checkShorePair}=await import('./surface-audit.mjs');
  const branch=shoreBranch(report.waterMode);
  if(branch!==plan.branch)throw Error('Mounted surface differs from the registered '+plan.branch+' branch');
  const guard=()=>body.evaluate(boundsRead), start=await guard();
  await page.locator('#game').contentFrame().locator('#messages > *').first().waitFor({state:'detached',timeout:20000});
  const hud=await body.evaluate(()=>{const e=document.getElementById('hud');return !!e?.getClientRects().length&&!e.classList.contains('hidden');});
  assert(hud,'Missing mounted HUD');
  const common={kind:'shore-rim-review',branch,map:report.map,job:report.job,stamp:report.terrainSources.stamp,backend:report.backend,tier:report.stats.width,sky:report.sky,hud,firstBattlefield:report.firstBattlefield};
  if(branch==='dry'){
    if(report.waterSheet)throw Error('Dry map mounted a liquid sheet');
    const audit=await require('./mounted-outskirts.cjs')(body,page,out,PNG,{reverse:plan.reverse});
    assert.equal(await guard(),start,'Rim capture changed the play surface or camera limits');
    const frames=Object.fromEntries(fs.readdirSync(out).filter(n=>/^outskirts-.*\.png$/.test(n)).map(f=>[f,sha(fs.readFileSync(path.join(out,f)))]));
    return {...common,hasSheet:false,outskirtsAudit:audit,frames,guard:start};
  }
  if(branch!=='liquid')throw Error('Lava and ice need separate optical controls');
  await body.evaluate(installShore);
  const views={};
  try{for(const v of plan.views){
    const c=v.camera??report.cameras[v.id],states={},frames={};
    if(!c)throw Error('Unknown shoreline camera '+v.id);
    const draw=()=>body.evaluate((_,c)=>yavinDraw({c,on:true,warmFrames:18}),c);
    for(const [name,on] of [['sheet',true],['bed',false],['restored',true]]){
      await body.evaluate((_,on)=>shoreReview.mask(on),on);
      await draw();
      states[name]={...(await body.evaluate(pinShore,v.grid)),guard:await guard()};
      frames[name]=await page.screenshot({path:path.join(out,`${v.id}-${name}.png`)});
    }
    checkShorePair(states);
    assert.deepEqual(states.sheet.camera,c);assert.equal(states.sheet.guard,start);
    let rollback=0;const a=PNG.sync.read(frames.sheet),b=PNG.sync.read(frames.restored);
    for(let y=90;y<550;y++)for(let x=100;x<1340;x++){
      const i=4*(x+y*a.width);if([0,1,2].reduce((n,k)=>n+Math.abs(a.data[i+k]-b.data[i+k]),0)>12)rollback++;
    }
    assert(rollback<=40,`Water sheet did not restore ${v.id}: ${rollback}`);
    const s=JSON.stringify(states);fs.writeFileSync(path.join(out,`${v.id}-shore.json`),s);
    views[v.id]={hash:sha(s),rollback,frames:Object.fromEntries(Object.entries(frames).map(([k,b])=>[k,sha(b)]))};
  }}finally{await body.evaluate(()=>{shoreReview.restore();delete window.shoreReview;});}
  assert.equal(await guard(),start,'Shore capture changed the play surface or camera limits');
  return {...common,hasSheet:true,guard:start,views};
};
