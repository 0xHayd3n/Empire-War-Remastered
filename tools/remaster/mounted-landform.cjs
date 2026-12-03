// Frozen mounted battle readback. Never writes to TED, pathing, units or props.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{PNG}=require('pngjs');
const sha=b=>createHash('sha256').update(b).digest('hex');
const captureScene=require('./mounted-scene-audition.cjs');
const readDiagnostics=require('./mounted-scene-diagnostics.cjs');

async function readShape(_, {plan,view}){
  const g=game,t=g.terrain,w=g.world,{heightAt}=await import('/js/game/terrain.js'),
    {Vector3,Raycaster,Box3}=await import('three'),{digest}=await import('/js/texture-showcase/recipes.js');
  const relief=g.ground.getObjectByName('Endor displaced ground'),ray=new Raycaster(), down=new Vector3(0,0,-1);
  const base=(x,y)=>heightAt(t,x,y,true);
  const drawn=(x,y)=>{
    const z=base(x,y);
    if(!relief?.visible)return z;
    const b=relief.material.uniforms.reliefPatch.value;
    if(x<b.x||y<b.y||x>=b.z||y>=b.w)return z;
    ray.set(new Vector3(x,y,z+16),down);
    return ray.intersectObject(relief,false)[0]?.point.z??null;
  };
  const point=xy=>({xy,base:base(...xy),drawn:drawn(...xy),open:w.isOpen(...xy,1)});
  const bytes=a=>digest(a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength));
  const guard=await digest(new TextEncoder().encode(JSON.stringify([await bytes(t.heights),await bytes(t.passability),await bytes(t.layerIndex),
    w.sites.map(s=>[s.x,s.y,s.structure?.id??null]),g.props.map(p=>[p.x,p.y,p.z,p.modelFile]),w.units.map(u=>[u.id,u.x,u.y,u.z,u.hp,u.dead]),w.time])).buffer);
  const units=w.units.filter(u=>u.side===g.me&&u.foot&&!u.dead&&u.holder?.visible).slice(0,8).map(u=>({...point([u.x,u.y]),id:u.id,foot:u.z,
    framed:(()=>{const p=new Vector3(u.x,u.y,u.z+4).project(g.camera);return Math.abs(p.x)<1&&Math.abs(p.y)<1&&Math.abs(p.z)<1;})()}));
  const pin={camera:['x','y','dist','pitch','yaw'].map(k=>g.view[k]),sky:g.map.environment.name,time:w.time,
    phase:[w.weather.name,w.weather.i,w.weather.level,w.weather.left]};
  const profiles=plan.lines.map(line=>({id:line.id,points:Array.from({length:line.samples},(_,i)=>point(line.ends[0].map((x,k)=>x+(line.ends[1][k]-x)*i/(line.samples-1))))}));
  const points=profiles.flatMap(p=>p.points);
  if(view.role!=='command')return {guard,units,points,profiles,pin};
  const [x,y,width,height]=plan.window,step=20,heights=[];
  for(let j=0;j<=height;j++)for(let i=0;i<=width;i++)heights.push(base(x+i*step,y+j*step));
  const joins=[];
  for(const prop of g.props.filter(p=>/ROCK|BOULDER|SPIRE|GEO.*TOWER/i.test(p.modelFile)&&p.x>=x&&p.x<=x+width*step&&p.y>=y&&p.y<=y+height*step).slice(0,28)){
    const box=new Box3().setFromObject(prop.grp), size=box.getSize(new Vector3()), span=Math.max(size.x,size.y);
    if(box.isEmpty()||!Number.isFinite(span)||span<=0)continue;
    // Vertical test rays through the lower authored mesh envelope, not the ALO pivot.
    let gaps=[];
    for(const [sx,sy] of [[.33,.33],[.5,.33],[.67,.33],[.33,.5],[.5,.5],[.67,.5],[.33,.67],[.5,.67],[.67,.67]]){
      const px=box.min.x+size.x*sx,py=box.min.y+size.y*sy;
      ray.set(new Vector3(px,py,box.max.z+4),down);
      // Front-facing mesh hits alone cannot establish an underside. Project the
      // lower mesh vertices instead; a sparse or undecoded envelope is unmeasured.
      const close=new Vector3();let low=Infinity;
      prop.grp.traverse(m=>{const p=m.geometry?.attributes?.position;if(!m.isMesh||!m.visible||!p)return;
        for(let i=0;i<p.count;i++){close.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld);
          if(Math.abs(close.x-px)<=size.x*.14&&Math.abs(close.y-py)<=size.y*.14)low=Math.min(low,close.z-base(close.x,close.y));}
      });
      if(Number.isFinite(low))gaps.push(low);
    }
    joins.push({model:prop.modelFile,xy:[prop.x,prop.y],span,height:size.z,gaps});
  }
  return {guard,units,points,profiles,pin,grid:{x,y,width,height,step,heights},joins};
}

module.exports=async function(body,page,out,plan,report){
  const {requireLandformIntegrity}=await import('./landform-profile.mjs');
  assert.equal(report.job,plan.job);assert.equal(report.map,plan.map);assert.equal(report.terrainSources.stamp,plan.stamp);
  const hud=await body.evaluate(()=>{const h=document.getElementById('hud');return !!h?.getClientRects().length&&!h.classList.contains('hidden');});
  assert(hud,'Missing battle HUD');
  await page.locator('#game').contentFrame().locator('#messages > *').first().waitFor({state:'detached',timeout:20000});
  const views={};
  for(const view of plan.views){
    const c=view.camera??report.cameras.squad,id=view.id;
    const draw=(on)=>body.evaluate((_,args)=>yavinDraw(args),{c,on,warmFrames:12});
    const file=state=>path.join(out,`${id}-${state}.png`);
    const shot=state=>page.screenshot({path:file(state)});
    await draw(false);const a=await shot('original'),stock=await body.evaluate(readShape,{plan,view});
    await draw(true);const candidate=await body.evaluate(readShape,{plan,view}), b=await shot('remaster');
    requireLandformIntegrity(stock,candidate,{looksOpen:plan.looksOpen});
    assert.deepEqual(stock.pin,candidate.pin);
    if(view.role==='troops')assert(candidate.units.some(u=>u.framed),'Troop contact control missed deployed infantry');
    const projection=view.role==='troops'?null:await body.evaluate(readDiagnostics,c);
    let scene;
    if(view.role!=='troops'){
      scene=await captureScene(body,page,out,id,c,true,false,false,true);
      for(const key of ['terrain','silhouette']){
        const {state,weatherMode,...pin}=scene.frames[key];assert.deepEqual(pin,stock.pin);
      }
    }
    const diff=(a,b)=>{
      const p=PNG.sync.read(a),q=PNG.sync.read(b);let changed=0;
      for(let y=90;y<550;y++)for(let x=100;x<1340;x++){
        const i=4*(x+y*p.width);if([0,1,2].reduce((n,k)=>n+Math.abs(p.data[i+k]-q.data[i+k]),0)>12)changed++;
      }return changed;
    };
    await draw(true);const undo=diff(b,await page.screenshot());
    await draw(false);const rollback=diff(a,await shot('restored'));
    requireLandformIntegrity(stock,await body.evaluate(readShape,{plan,view}));
    assert(undo<=40&&rollback<=40,`Landform failed visual restoration at ${id}: ${undo}/${rollback}`);
    const states=['original','remaster','restored',...(projection?['terrain','silhouette','pan']:[])];
    const readback=JSON.stringify({stock,candidate,projection});fs.writeFileSync(path.join(out,`${id}-shape.json`),readback);
    views[id]={undo,rollback,pin:candidate.pin,hash:sha(readback),frames:Object.fromEntries(states.map(s=>[s,sha(fs.readFileSync(file(s)))]))};
  }
  return {kind:'landform-review',job:report.job,map:report.map,stamp:report.terrainSources.stamp,backend:report.backend,tier:report.stats.width,sky:report.sky,
    hud,firstBattlefield:report.firstBattlefield,views};
};
