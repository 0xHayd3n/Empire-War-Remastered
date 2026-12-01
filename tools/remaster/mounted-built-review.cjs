// Capture-only stock/candidate/restore. Never edits placement or simulation.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{PNG}=require('pngjs');
const groundUse=require('./mounted-ground-zones.cjs'), readDiagnostics=require('./mounted-scene-diagnostics.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex');

async function readAssembly(_, {models}){
  const g=game,t=g.terrain,w=g.world,r=reviewRecipe,{Vector3,Box3,Raycaster}=await import('three'),
    {heightAt}=await import('/js/game/terrain.js'),{digest}=await import('/js/texture-showcase/recipes.js'),{sceneryInputs}=await import('/js/model.js');
  const bytes=a=>digest(a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength));
  const pack=x=>digest(new TextEncoder().encode(JSON.stringify(x)).buffer);
  const guard=await pack([await bytes(t.heights),await bytes(t.layerIndex),await bytes(t.passability),w.sites.map(p=>[p.x,p.y,p.structure?.id??null]),
    g.props.map(p=>[p.modelFile,p.grp.matrix.toArray()]),w.units.map(u=>[u.id,u.x,u.y,u.z,u.hp,u.dead])]);
  const pin={camera:['x','y','dist','pitch','yaw'].map(k=>g.view[k]),sky:g.map.environment.name,time:w.time,phase:[w.weather.name,w.weather.i,w.weather.level,w.weather.left]};
  const relief=g.ground.getObjectByName('Endor displaced ground'),ray=new Raycaster(),down=new Vector3(0,0,-1),q=new Vector3();
  const surface=(x,y)=>{
    const z=heightAt(t,x,y,true), b=relief?.material.uniforms.reliefPatch.value;
    if(!relief?.visible||x<b.x||y<b.y||x>=b.z||y>=b.w)return z;
    ray.set(new Vector3(x,y,z+12),down);
    return ray.intersectObject(relief,false)[0]?.point.z??z;
  };
  const eligible=[];
  for(const p of g.props){
    if(!models.includes(p.modelFile.toUpperCase())||!p.grp.visible)continue;
    const box=new Box3().setFromObject(p.grp);if(box.isEmpty())continue;
    let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity, complete=true;
    for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
      q.set(x,y,z).project(g.camera);
      // Bounds split by a clip plane can project to the entire viewport even
      // when the mesh is nowhere in view. Treat those bounds as unranked.
      if(q.z>1||q.z< -1)complete=false;
      xmin=Math.min(xmin,q.x);xmax=Math.max(xmax,q.x);ymin=Math.min(ymin,q.y);ymax=Math.max(ymax,q.y);
    }
    const area=Math.max(0,Math.min(1,xmax)-Math.max(-1,xmin))*Math.max(0,Math.min(1,ymax)-Math.max(-1,ymin))/4;
    if(complete&&area>=.001)eligible.push({p,box,area});
  }
  const props=[];
  for(const {p,box,area} of eligible.sort((a,b)=>b.area-a.area).slice(0,5)){
    const sections=[], slots=[], identity=[], foot=[], low=new Map(), size=box.getSize(new Vector3());let scan=0;
    const parts=[];p.grp.traverse(m=>{if(m.isMesh&&m.geometry?.attributes.position&&m.visible)parts.push(m);});
    const key=s=>String(s||'').replace(/\.(DDS|TGA)$/i,'').toUpperCase();
    for(const m of parts){
      const src=sceneryInputs(m.reviewedScenery?.original??m.material), slot=src?`${key(src.color)}:${key(src.normal)}`:m.material?.name||'(untextured)';
      const base=m.reviewedScenery?.original??m.material, def=r.scenery?.targets[p.modelFile.toUpperCase()];
      const mapped=def?.slots[slot]&&!['ALPHA','SKINNED','ADDITIVE','UNLIT'].some(k=>base?.defines?.[k]);
      if(!mapped)identity.push([slot,m.material?.name,m.material?.uuid]);
      if(m.material?.defines?.SCENERY_SCAN)scan++;
      slots.push([slot,m.material?.name,m.material?.defines?.SCENERY_SCAN?1:0]);
      const pos=m.geometry.attributes.position, index=m.geometry.index;
      sections.push([m.matrixWorld.toArray(),await bytes(pos.array),index?await bytes(index.array):null]);
      for(let i=0;i<pos.count;i++){
        q.fromBufferAttribute(pos,i).applyMatrix4(m.matrixWorld);
        const cell=Math.min(3,Math.max(0,Math.floor((q.x-box.min.x)/Math.max(.001,size.x)*4)))+4*Math.min(3,Math.max(0,Math.floor((q.y-box.min.y)/Math.max(.001,size.y)*4)));
        if(!low.has(cell)||q.z<low.get(cell)[2])low.set(cell,q.toArray());
      }
    }
    for(const [k,[x,y,z]] of [...low].sort((a,b)=>a[0]-b[0]))foot.push(z-surface(x,y));
    props.push({id:`${p.modelFile.toUpperCase()}@${p.x.toFixed(1)}/${p.y.toFixed(1)}`,matrix:p.grp.matrixWorld.toArray(),geometry:await pack(sections),foot,identity,slots,scan,area});
  }
  return {guard,pin,props:props.sort((a,b)=>a.id.localeCompare(b.id))};
}
module.exports=async function(body,page,out,plan,report){
  assert.equal(report.job,plan.job);assert.equal(report.map,plan.map);assert.equal(report.terrainSources.stamp,plan.stamp);
  const hud=await body.evaluate(()=>{const h=document.getElementById('hud');return !!h?.getClientRects().length&&!h.classList.contains('hidden');});assert(hud,'Missing battle HUD');
  await page.locator('#game').contentFrame().locator('#messages > *').first().waitFor({state:'detached',timeout:20000});
  const use=await body.evaluate(groundUse),views={};
  for(const view of plan.views){
    const {id,camera}=view,draw=on=>body.evaluate((_,args)=>yavinDraw(args),{c:camera,on,warmFrames:32});
    const data={},shots={};let cover;
    // Compare stock frames after the same camera arrival and binding history.
    // Otherwise a first-arrival foliage/shadow LOD change can spoil rollback.
    await draw(true);
    for(const state of ['stock','candidate','restored']){
      await draw(state==='candidate');
      shots[state]=await page.screenshot({path:path.join(out,`${id}-${state}.png`)});
      data[state]=await body.evaluate(readAssembly,{models:plan.models});
      if(state==='candidate'){
        const sample=await body.evaluate(readDiagnostics,camera),cells=sample.cells.filter(x=>x?.surface&&x.framed);
        const built=cells.filter(x=>x.builtSlot!==null).length;
        cover={built,natural:cells.length-built};
      }
    }
    let rollback=0;const a=PNG.sync.read(shots.stock),b=PNG.sync.read(shots.restored);
    for(let y=90;y<550;y++)for(let x=100;x<1340;x++){
      const i=4*(x+y*a.width);if([0,1,2].reduce((n,k)=>n+Math.abs(a.data[i+k]-b.data[i+k]),0)>12)rollback++;
    }
    assert(rollback<=40,`Built review did not restore stock ${id}: ${rollback}`);
    const s=JSON.stringify({...data,cover});fs.writeFileSync(path.join(out,`${id}.json`),s);
    views[id]={hash:sha(s),rollback,images:Object.fromEntries(Object.entries(shots).map(([k,b])=>[k,sha(b)]))};
  }
  return {kind:'built-review',job:report.job,map:report.map,backend:report.backend,stats:report.stats,sky:report.sky,hud,
    firstBattlefield:report.firstBattlefield,terrainSources:report.terrainSources,groundUse:use,views};
};
