// The renderer must draw the mounted member's own equipment, not just a posed pair of hands.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {chromium}=require('playwright-core'),{mounted}=require('./check-portrait-waist-studio.cjs');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{const page=await browser.newPage();await page.goto('http://127.0.0.1:8590/');
 for(const id of process.argv.slice(2).length?process.argv.slice(2):['1976399102','1125571106','3387971722']){
 const frame=await mounted(page,id);
 await frame.evaluate(async()=>{const {db}=await import('/js/gamedata.js'),end=performance.now()+60000;while(!db.hardpoints.size||!db.factions.size){if(performance.now()>end)throw Error('mounted definitions did not finish');await new Promise(ok=>setTimeout(ok,100));}});
 const results=await frame.evaluate(async id=>{
  const {db}=await import('/js/gamedata.js'),{surfaceSubject}=await import('/js/game/surface-models.js'),{loadModel}=await import('/js/model.js'),{poseRig,posePlacement}=await import('/js/game/surface-placement-pose.js'),{openStudio,bakePortrait}=await import('/js/game/surface-portrait-bake.js');
  const candidates=new Map();
  for(const t of db.types.values()){
   if(!t.has('Company_Units')&&!/HeroUnit|GroundInfantry/i.test(t.tag))continue;
   const s=surfaceSubject(t,'unit'),body=s.bodies[0];if(s.kind!=='infantry'||!s.file||candidates.has(body))continue;
   const kit=body.list('HardPoints').map(k=>db.hardpoint(k)).filter(Boolean).map(h=>({file:h.str('Model_To_Attach').trim(),bone:h.str('Attachment_Bone').trim()})).filter(p=>p.file&&/HAND|WRIST|GUN|WEAPON/i.test(p.bone));
   if(kit.length)candidates.set(body,{body,s,kit});
  }
  const all=[...candidates.values()],chosen=[all.find(x=>/CODY|KAYN_SOMOS/i.test(x.body.name)),all.find(x=>/TROOPER|NOVA_GUARD/i.test(x.body.name))].filter((x,i,a)=>x&&a.indexOf(x)===i);
  if(!chosen.length&&all.length)chosen.push(all[0]);
  if(!chosen.length)throw Error(`No hand equipment in ${id}: types=${db.types.size}, hardpoints=${db.hardpoints.size}, factions=${db.factions.size}, expected profile=${document.querySelector('meta[name="swr-pack-revision"]')?.content}, samples=${[...db.types.values()].filter(t=>/^(?:Kayn_Somos|Rep_Commander_Cody_Ph1|Cody)$/i.test(t.name)).map(t=>JSON.stringify([t.name,t.tag,t.list('HardPoints'),surfaceSubject(t,'unit').kind])).join()}`);
  if(id==='1976399102'){
   const s=surfaceSubject(db.type('Clonetrooper_Phase_One_Company'),'unit');
   chosen.push({s,body:s.bodies[0],kit:[],scripted:true});
  }
  const studio=openStudio({width:192,height:192}),draw=studio.gl.render.bind(studio.gl),res=[];
  function props(root){const out=[];root.traverseVisible(o=>{if(o.userData.surfaceEquipment)out.push(o);});return out;}
  const files=roots=>roots.map(o=>(o.userData.surfaceEquipment+'@'+o.parent.name).toUpperCase());
  try{for(const {body,s,kit,scripted} of chosen){let seen=[],delta=0;
   studio.gl.render=(scene,camera)=>{const roots=props(scene);seen=files(roots);
    const ctx=Object.assign(document.createElement('canvas'),{width:192,height:192}).getContext('2d',{willReadFrequently:true});
    const snap=()=>{ctx.clearRect(0,0,192,192);ctx.drawImage(studio.gl.domElement,0,0);return ctx.getImageData(0,0,192,192).data;};
    for(const r of roots)r.visible=false;draw(scene,camera);const off=snap();for(const r of roots)r.visible=true;draw(scene,camera);const on=snap();
    for(let i=0;i<on.length;i+=4)if(Math.abs(on[i]-off[i])+Math.abs(on[i+1]-off[i+1])+Math.abs(on[i+2]-off[i+2])+Math.abs(on[i+3]-off[i+3])>25)delta++;
   };
   const blob=await bakePortrait({file:s.file,paint:[1,1,1],kind:'infantry',rig:poseRig(body)},studio,{width:192,height:192});
   const inst=await loadModel(s.file,{fresh:true});await posePlacement(inst,body,s.file,'unit');
   const expected=[...new Set(kit.filter(p=>inst.bone(p.bone)).map(p=>(p.file+'@'+p.bone).toUpperCase()))];
   const bmp=await createImageBitmap(blob),ctx=Object.assign(document.createElement('canvas'),{width:192,height:192}).getContext('2d');ctx.drawImage(bmp,0,0);bmp.close();const bytes=ctx.getImageData(0,0,192,192).data;let boundaryInk=0;for(let y=0;y<192;y++)for(let x=0;x<192;x++)if((!x||!y||x===191||y===191)&&bytes[(192*y+x)*4+3])boundaryInk++;
   const png=await new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(blob);});
   res.push({body:body.name,scripted,expected,drawn:seen,placement:files(props(inst.root)),changedPixels:delta,boundaryInk,png});
  }}finally{studio.dispose();}return res;
 },id);
 assert(results.length,`no mounted hand-equipment fixture in ${id}`);
 for(const {png,...r} of results){console.log(id,r);if(process.env.SHOT_DIR){fs.mkdirSync(process.env.SHOT_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.SHOT_DIR,`${id}-${r.body}.png`),Buffer.from(png,'base64'));}if(r.scripted){assert(r.drawn.some(s=>/DC15.*@ATTACH_HAND_RIGHT/.test(s)),'actual spawned clone squad must carry its own rifle/carbine, not ROOT boxes');assert.deepEqual(r.placement,r.drawn);}else assert(r.expected.length,'fixture must have a real hand socket');for(const p of r.expected){assert(r.drawn.includes(p),'missing portrait equipment: '+p);assert(r.placement.includes(p),'missing placement equipment: '+p);}assert(r.changedPixels>=8,'equipment must change visible portrait pixels');assert.equal(r.boundaryInk,0,'no hard crop on the final PNG');}
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
