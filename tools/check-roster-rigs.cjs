// Exercise the real construction job and inspect its private model at draw time.
// Use one borrowed-rig company per mounted profile. Never replace the tactical skeleton.
const assert = require('node:assert/strict');
const {chromium}=require('playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try {
  const page=await browser.newPage(); await page.goto('http://127.0.0.1:8590/');
  const ui=page.frameLocator('#game'),live=()=>page.frames().find(f=>f.parentFrame()===page.mainFrame());
  await ui.locator('[data-id="TITLE_PLAY"]').waitFor({timeout:90000});
  const ids=process.argv.slice(2); if(!ids.length)ids.push(...await live().evaluate(async()=>(await(await fetch('/api/universal/atlas?language=0')).json()).profiles.map(p=>p.id)));
  for(const id of ids){
   const rev=()=>live().evaluate(()=>document.querySelector('meta[name="swr-pack-revision"]')?.content.split(':')[0]||'stock');
   if(await rev()!==id){
    const prev=await page.locator('#game').getAttribute('src');
    await live().evaluate(id=>parent.postMessage({kind:'universal-select',id,mode:'profile-play'},new URL(document.referrer).origin),id);
    await page.waitForFunction(prev=>document.querySelector('#game').getAttribute('src')!==prev,prev);
   }
   // The host overlaps its old and new frames while mounting a profile.
   let f;
   for(let n=0; n<240 && !f; n++) {
    const fs=page.frames().filter(x=>/\/play\.html/.test(x.url()));
    if(fs.length===1 && await fs[0].evaluate(async id=>(document.querySelector('meta[name="swr-pack-revision"]')?.content.split(':')[0]||'stock')===id && (await import('/js/gamedata.js')).db.types.size>0,id).catch(()=>false)) f=fs[0];
    if(!f)await new Promise(ok=>setTimeout(ok,500));
   }
   assert(f,'Missing mounted '+id);
   const result=await f.evaluate(async id=>{
    const {db}=await import('/js/gamedata.js'),{surfaceSubject}=await import('/js/game/surface-models.js'),{SurfaceConstruction}=await import('/js/game/surface-construction.js'),{SurfacePortraits}=await import('/js/game/surface-portraits.js'),{openStudio,bakePortrait}=await import('/js/game/surface-portrait-bake.js');
    const list=[...db.types.values()].filter(t=>t.has('Company_Units')).map(t=>({t,s:surfaceSubject(t,'unit')})).filter(({s})=>s.kind==='infantry' && s.file);
    const example=list.find(({s})=>s.bodies[0].name.toUpperCase()==='PIRATE_SOLDIER' && id==='stock') || list.find(({s})=>s.bodies[0].str('Land_Model_Anim_Override_Name').trim() && /clone|stormtrooper|battle_droid/i.test(s.file)) || list.find(({s})=>s.bodies[0].str('Land_Model_Anim_Override_Name').trim()) || list[0];
    if(!example)throw Error('No infantry fixture in '+id);
    const {t,s}=example, portraits=new SurfacePortraits(),studio=openStudio({width:192,height:192}),tile=document.createElement('button');
    portraits.setDeferred(true);
    let arms=0,moved=0;
    const draw=studio.gl.render.bind(studio.gl);
    studio.gl.render=(scene,camera)=>{scene.traverse(b=>{if(b.userData.rest && /clav|arm|elbow|shoulder/i.test(b.name)){arms++; if(b.quaternion.angleTo(b.userData.rest.q)>.06)moved++;}});draw(scene,camera);};
    try{
     SurfaceConstruction.prototype.portrait.call({portraits,surface:{game:{factionColor:()=>[1,1,1]}}},tile,t,'unit');
     const job=[...portraits.jobs.values()][0]; await bakePortrait(job,studio,{width:192,height:192});
     return {type:t.name,body:s.bodies[0].name,file:job.file,arms,moved};
    }finally{portraits.dispose();studio.dispose();}
   },id);
   console.log(id,result); assert(result.arms>=2 && result.moved>=2,'portrait rendered the bind stance');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
