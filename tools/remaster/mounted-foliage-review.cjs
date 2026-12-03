const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {PNG}=require('pngjs'), {createHash}=require('node:crypto');
const barrenAudit=require('./mounted-barren.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex');

// Read the mounted meshes, not the planned grass counts. Only the current LOD
// is sampled; generated and authored plants are kept separate in the receipt.
async function habitatRead(_, {site,barren}){
  const g=game,t=g.terrain,r=reviewRecipe,w=g.world,{Vector3,Matrix4}=await import('three');
  const model=g.scene.getObjectByName('Reviewed habitat detail'), mat=new Matrix4(),v=new Vector3();
  const pin={camera:['x','y','dist','pitch','yaw'].map(k=>g.view[k]),phase:[w.weather.name,w.weather.i,w.weather.level,w.weather.left],time:w.time,sky:g.map.environment.name};
  if(barren){
    if(model?.children.length||g.ground.userData.reviewedLandscape.detail||g.scene.getObjectByName('Yavin broadleaf canopy'))throw Error('Unexpected generated foliage on barren control');
    return {pin};
  }
  if(!model?.visible||!r.detail?.grassPaint)throw Error('Missing mounted habitat');
  const {habitatSampler}=await import('/js/game/habitat-detail.js'),{heightAt}=await import('/js/game/terrain.js');
  const sample=habitatSampler(t,t.paint.floorLayout,g.map.playMin,g.map.playMax,g.props,[...(w.sites||[]),...(w.points||[])],r.detail);
  const [x,y,width,height,step]=site.grid, classes=['ground-cover','understory','canopy'];
  const inside=(a,b)=>a>=x&&b>=y&&a<x+width*step&&b<y+height*step;
  const kind=k=>({'ground-cover':'grass',understory:'reeds',canopy:'tree'})[k];
  const inClear=(a,b)=>site.clear?.some(([xx,yy,rad])=>Math.hypot(a-xx,b-yy)<rad);
  function eligible(a,b,k){const s=sample(a,b,kind(k));return !!(s&&(k!=='ground-cover'||s.grade<=r.detail.grassPaint.grade&&s.fit>0)&&(k!=='canopy'||s.fit>=.62));}
  const patches=Object.fromEntries(classes.map(k=>[k,{width,height,cells:Array.from({length:width*height},(_,i)=>{
    const a=x+(i%width+.5)*step,b=y+(Math.floor(i/width)+.5)*step;
    return {zone:!eligible(a,b,k)||inClear(a,b)?'exclude':i%width<2||i%width>=width-2||i<2*width||i>=(height-2)*width?'edge':'interior',roots:0,rejected:0};
  })}]));
  const roots=Object.fromEntries(classes.map(k=>[k,[]])),anchor=site.anchor, forms={};
  for(const mesh of model.children){
    if(!mesh.isInstancedMesh||!mesh.visible||mesh.material.visible===false)continue;
    const data=mesh.userData,k=data.habitatKind==='grass'?'ground-cover':data.habitatKind==='reeds'?'understory':data.skylineAnchors?'canopy':null;
    if(!k)continue;
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,mat);v.setFromMatrixPosition(mat).applyMatrix4(mesh.matrixWorld);
      if(!inside(v.x,v.y))continue;
      const [xx,yy,zz]=v.toArray(), cell=patches[k].cells[Math.floor((xx-x)/step)+Math.floor((yy-y)/step)*width],support=heightAt(t,xx,yy,true);
      const ok=eligible(xx,yy,k)&&!inClear(xx,yy),bias=k==='canopy'?1.8:k==='ground-cover'?.10:.12;
      cell.roots++;if(!ok||Math.abs(support-(zz+bias))>.8)cell.rejected++;
      roots[k].push([xx,yy,zz]);
      if(k==='canopy'&&anchor&&Math.hypot(anchor[0]-xx,anchor[1]-yy)<.1){
        const pos=mesh.geometry.attributes.position;mesh.geometry.computeBoundingBox();const box=mesh.geometry.boundingBox;
        const xy=[];let maxZ=-Infinity;
        for(let j=0;j<pos.count;j++){
          v.fromBufferAttribute(pos,j).applyMatrix4(mat).applyMatrix4(mesh.matrixWorld);maxZ=Math.max(maxZ,v.z);
          if(pos.getZ(j)>=box.min.z+.40*(box.max.z-box.min.z))xy.push([v.x-xx,v.y-yy]);
        }
        forms.canopy={xy,root:[xx,yy],height:maxZ-zz,tier:mesh===model.children.filter(m=>m.userData.skylineAnchors)[0]?'detail':'silhouette'};
      }
    }
  }
  const counts={};
  for(const k of classes){
    roots[k].sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);
    const rows=roots[k].map(p=>p.join('/'));
    if(new Set(rows).size!==rows.length)throw Error('Duplicate foliage root in '+k);
    const {digest}=await import('/js/texture-showcase/recipes.js');
    counts[k]={count:rows.length,digest:await digest(new TextEncoder().encode(rows.join('|')).buffer)};
    // A flagged coarse cell can contain both soil and rock. Keep actual invalid
    // roots separate and do not classify an eligible root by its cell centre.
    for(const c of patches[k].cells)if(c.zone==='exclude'&&c.roots>c.rejected)c.zone='edge';
  }
  const retained=Object.fromEntries(Object.entries(r.retainedPlants||{}).map(([id,models])=>[id,g.props.filter(p=>models.includes(p.modelFile.toUpperCase())&&inside(p.x,p.y)).length]));
  const hud=document.getElementById('hud');
  return {pin,patches,counts,retained,forms,hud:!!hud?.getClientRects().length&&!hud.classList.contains('hidden')};
}

module.exports=async function(body,page,out,plan,report){
  assert.equal(report.map,plan.map);assert.equal(report.job,plan.job);assert.equal(report.terrainSources.stamp,plan.stamp);
  await page.locator('#game').contentFrame().locator('#messages > *').first().waitFor({state:'detached',timeout:20000});
  const max=await body.evaluate(()=>game.cam.steps.at(-1)[0]);
  const hud=await body.evaluate(()=>{const h=document.getElementById('hud');return !!h?.getClientRects().length&&!h.classList.contains('hidden');});
  assert(hud,'Missing mounted HUD');
  const draw=(c,on)=>body.evaluate((_,args)=>yavinDraw(args),{c,on,warmFrames:10});
  const states={};
  const diff=(a,b)=>{
    const p=PNG.sync.read(a),q=PNG.sync.read(b);let n=0;
    for(let y=90;y<550;y++)for(let x=100;x<1340;x++){
      const k=4*(x+p.width*y);if([0,1,2].reduce((s,j)=>s+Math.abs(p.data[k+j]-q.data[k+j]),0)>12)n++;
    }return n;
  };
  let absence;
  for(const site of plan.sites){
    const [x,y,yaw]=site.camera,near=[x,y,140,.50,yaw];
    const cuts=site.role==='barren'?[['low',near],['command',[x,y,650,.94,yaw]]]:[
      ['low',near],['detail-overhead',[x,y,430,1.18,yaw]],['proxy-overhead',[x,y,455,1.18,yaw]],['command',[x,y,660,.96,yaw]],['maximum',[x,y,max,1.01,yaw]],['return',near]
    ];
    const shot=(id)=>page.screenshot({path:path.join(out,`${site.id}-${id}.png`)});
    await draw(near,false);const stock=await shot('stock'),records=[];
    // Retained props have a hysteretic LOD. Approach both low candidate
    // comparisons from the same far camera before checking pixel restoration.
    if(site.role!=='barren')await draw(cuts.find(([id])=>id==='maximum')[1],true);
    for(const [id,camera] of cuts){
      await draw(camera,true);
      const read=await body.evaluate(habitatRead,{site,barren:site.role==='barren'});
      if(records.length){const pin=records[0].read.pin;assert.equal(read.pin.time,pin.time);assert.deepEqual(read.pin.phase,pin.phase);assert.equal(read.pin.sky,pin.sky);}
      assert.deepEqual(read.pin.camera,camera);
      const png=await shot(id);records.push({id,read,hash:sha(png)});
      if (site.role==='barren'&&id==='command')absence=await body.evaluate(barrenAudit);
    }
    const repeated=site.role==='barren'?null:diff(fs.readFileSync(path.join(out,`${site.id}-low.png`)),fs.readFileSync(path.join(out,`${site.id}-return.png`)));
    await draw(near,false);const restore=await shot('restored'),rollback=diff(stock,restore);
    assert(rollback<=40&&!(repeated>40),`Foliage restoration drift at ${site.id}: stock ${rollback}, near ${repeated}`);
    const data=JSON.stringify({max,records,rollback,repeated});fs.writeFileSync(path.join(out,`${site.id}.json`),data);
    states[site.id]={hash:sha(data),stock:sha(stock),restored:sha(restore)};
  }
  return {kind:'foliage-continuity',job:report.job,map:report.map,stamp:report.terrainSources.stamp,backend:report.backend,tier:report.stats.width,sky:report.sky,hud,
    firstBattlefield:report.firstBattlefield,states,absence};
};
