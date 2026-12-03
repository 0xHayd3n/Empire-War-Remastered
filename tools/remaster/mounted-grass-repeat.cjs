// Capture-only. Compare the actual draw with paint blades removed, and display
// their contribution over a neutral terrain draw with the same depth and light.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {createHash}=require('node:crypto'), {PNG}=require('pngjs');
const sha=b=>createHash('sha256').update(b).digest('hex');
const readDiagnostics=require('./mounted-scene-diagnostics.cjs');

module.exports=async function(body,page,out,plan,report){
  const hud=await body.evaluate(()=>{const e=document.getElementById('hud');return !!e&&e.getClientRects().length>0&&!e.classList.contains('hidden');});
  assert(hud,'Missing mounted HUD');
  // The rain announcement expires on wall time even with the battle frozen.
  // Wait for it instead of masking pixels or changing live weather.
  await page.locator('#game').contentFrame().locator('#messages > *').first().waitFor({state:'detached',timeout:20000});
  assert.equal(report.job,plan.job);assert.equal(report.map,plan.map);assert.equal(report.terrainSources.stamp,plan.stamp);
  const views={};
  for(const {id,camera,patch,role} of plan.views){
    const draw=()=>body.evaluate((_,{c,warmFrames})=>yavinDraw({c,on:true,warmFrames}),{c:camera,warmFrames:role==='aligned'?32:6});
    const shot=async state=>{const b=await page.screenshot({path:path.join(out,`${id}-${state}.png`)});return b;};
    await draw();
    const combined=await shot('combined');
    const sample=await body.evaluate(readDiagnostics,camera);
    const projection=await body.evaluate(async(_,{patch,role})=>{
      const g=game,t=g.terrain,{Vector3,CompressedArrayTexture,LinearFilter}=await import('three'),
        {heightAt}=await import('/js/game/terrain.js'), v=new Vector3();
      const group=g.scene.getObjectByName('Reviewed habitat detail'), blades=group?.children.filter(x=>x.userData.habitatKind==='grass')||[];
      const materials=[...new Set(blades.map(x=>x.material))];
      if(role!=='aligned' && (!group?.visible||!materials.length||materials.some(m=>!m.defines.TERRAIN_GRASS)))throw Error('No mounted painted grass draw');
      const initial=blades.map(x=>({x, count:x.count, active:x.visible}));
      const rootsIn=()=>{
        const tiers={detail:0,silhouette:0};
        for(const {x,count,active} of initial)if(active)for(let i=0;i<count;i++){
          const a=x.instanceMatrix.array,xx=a[i*16+12],yy=a[i*16+13];
          if(xx>=patch[0]&&yy>=patch[1]&&xx<patch[0]+patch[2]&&yy<patch[1]+patch[2])tiers[x.userData.habitatTier]++;
        }
        return tiers;
      };
      const pin=()=>({time:g.world.time,phase:[g.world.weather.name,g.world.weather.i,g.world.weather.level,g.world.weather.left],wet:g.groundRain.amount,
        sky:g.map.environment.name,camera:['x','y','dist','pitch','yaw'].map(k=>g.view[k]),roots:rootsIn(),wind:materials[0]?.uniforms.colorization.value.toArray()??null});
      const u=g.ground.material.uniforms;
      const flat=(src,word,alpha)=>{
        const data=new Uint8Array(src.image.depth*16);
        for(let j=0;j<data.length;j+=16){data[j]=data[j+1]=alpha;data[j+8]=data[j+10]=word&255;data[j+9]=data[j+11]=word>>8;}
        const tex=new CompressedArrayTexture([{data,width:4,height:4}],4,4,src.image.depth,src.format);
        for(const k of ['colorSpace','wrapS','wrapT'])tex[k]=src[k];tex.magFilter=tex.minFilter=LinearFilter;tex.needsUpdate=true;return tex;
      };
      const local=role!=='aligned', color=local&&flat(u.soilColor.value,(18<<11)|(37<<5)|18,128),surface=local&&flat(u.soilSurface.value,(16<<11)|(32<<5)|31,240);
      const fields=new Map(), visible=materials.map(m=>m.visible);
      const bind=(f,x)=>{if(f&&!fields.has(f)){fields.set(f,f.value);f.value=x;}};
      const reset=()=>{for(const [f,a] of fields)f.value=a;fields.clear();materials.forEach((m,i)=>m.visible=visible[i]);for(const {x,count} of initial)x.count=count;};
      window.grassRepeatCapture={pin, reset, visible:()=>blades.some(x=>x.count>0&&x.visible&&x.material.visible),
        set(state){reset();if(state==='ground'||state==='neutral-ground'){
            materials.forEach(m=>m.visible=false);
            // Remove instances from auxiliary passes as well as the color draw.
            for(const {x} of initial)x.count=0;
          }
          if(state.startsWith('neutral-'))for(const mesh of [g.ground,g.ground.getObjectByName('Endor displaced ground'),g.scene.getObjectByName('Exterior terrain')])if(mesh){
            const q=mesh.material.uniforms;for(const k of ['map','soilColor'])bind(q[k],color);for(const k of ['bump','soilSurface'])bind(q[k],surface);
            if(q.matSpecular)bind(q.matSpecular,q.matSpecular.value.map(()=>new Vector3(148/255,150/255,148/255)));
          }
        },dispose(){reset();if(local){color.dispose();surface.dispose();}}
      };
      const width=80, points=[];
      for(let j=0;j<width;j++)for(let i=0;i<width;i++){
        const x=patch[0]+(i+.5)*patch[2]/width,y=patch[1]+(j+.5)*patch[2]/width;
        v.set(x,y,heightAt(t,x,y)).project(g.camera);
        const sx=(v.x+1)/2,sy=(1-v.y)/2;
        // Do not sample the HUD, tactical menu or off-screen projections.
        const groundLimit=sx>=.24&&sx<=.75?.76:.59;
        points.push(sx>=.10&&sx<=.80&&sy>=.035&&sy<=groundLimit&&Math.abs(v.z)<1?[sx,sy]:null);
      }
      return {width,points,pin:pin()};
    },{patch,role});
    const frames={combined:sha(combined)};
    let restoration;
    try{
      if(role!=='aligned')for(const state of ['ground','neutral-ground','neutral-blades']){
        await body.evaluate((_,state)=>grassRepeatCapture.set(state),state);
        await draw();
        const pin=await body.evaluate(()=>grassRepeatCapture.pin());
        assert.deepEqual(pin,projection.pin,'Mounted conditions changed between grass layers');
        assert.equal(await body.evaluate(()=>grassRepeatCapture.visible()),state==='neutral-blades','Grass visibility override was not retained');
        frames[state]=sha(await shot(state));
      }
    }finally{
      await body.evaluate(()=>{grassRepeatCapture.dispose();delete window.grassRepeatCapture;});
      await draw();restoration=await shot('restored');
    }
    frames.restored=sha(restoration);
    const a=PNG.sync.read(combined),b=PNG.sync.read(restoration);
    let changed=0;
    for(let i=0;i<a.data.length;i+=4)if([0,1,2].reduce((n,k)=>n+Math.abs(a.data[i+k]-b.data[i+k]),0)>12)changed++;
    assert(changed<=40,`Grass capture failed rollback at ${id}: ${changed}`);
    const data=JSON.stringify({sample,projection});fs.writeFileSync(path.join(out,`${id}-sample.json`),data);
    views[id]={frames,sample:sha(data),changed};
  }
  return {kind:'rendered-grass-repeat',job:report.job,map:report.map,stamp:report.terrainSources.stamp,backend:report.backend,sky:report.sky,
    tier:report.stats.width,hud,firstBattlefield:report.firstBattlefield,views};
};
