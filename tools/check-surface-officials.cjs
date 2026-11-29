// Actual mounted roster bindings, not redistributed mod art. An admin's native
// command icon remains the fallback; only the no-model roster picture is cut.
const assert=require('node:assert/strict'),{chromium}=require('playwright-core'),{mounted}=require('./check-portrait-waist-studio.cjs');
(async()=>{const b=await chromium.launch({channel:'chrome'});try{
 const p=await b.newPage();await p.goto('http://127.0.0.1:8590/');const f=await mounted(p,'1976399102');
 const result=await f.evaluate(async()=>{
  const {db}=await import('/js/gamedata.js'),{SurfaceConstruction}=await import('/js/game/surface-construction.js'),{surfaceSubject}=await import('/js/game/surface-models.js'),{typeIcon}=await import('/js/game/nativepanel.js'),{iconUrl,iconAtlas,loadIcons}=await import('/js/icons.js');if(!iconAtlas())await loadIcons();
  const subjects=new Map();for(const t of db.types.values()){const icon=typeIcon(t);if(!/^I_BUTTON_.+_ADMIN(?:_[A-Z]+)?\.TGA$/i.test(icon)||surfaceSubject(t,'unit').file)continue;subjects.set(icon,t);}
  const tile=document.body.appendChild(document.createElement('button')),bind=(t)=>SurfaceConstruction.prototype.portrait.call({portraits:{bind(){}},surface:{game:{factionColor:()=>[1,1,1]}}},tile,t,'unit');
  const rows=[];try{for(const [name,t] of subjects){const src=iconUrl(name);bind(t);const img=tile.querySelector('img[data-official-portrait]');if(!img){rows.push({name,ok:false});continue;}await img.decode();const w=img.naturalWidth,h=img.naturalHeight,ctx=Object.assign(document.createElement('canvas'),{width:w,height:h}).getContext('2d');ctx.drawImage(img,0,0);const bytes=ctx.getImageData(0,0,w,h).data;let ink=0,edge=0;for(let i=0;i<w*h;i++){if(bytes[i*4+3]>8)ink++;if((!(i%w)||i%w===w-1||i<w||i>=w*(h-1)) && bytes[i*4+3])edge++;}rows.push({name,ok:img.src!==src&&src===iconUrl(name)&&ink>w*h*.15&&edge===0,edge});}
  bind(db.type('Cody'));return {rows,stale:!!tile.querySelector('img[data-official-portrait]')};}finally{tile.remove();}
 });console.log(`mounted no-body portraits: ${result.rows.filter(r=>r.ok).length}/${result.rows.length}`,result.rows.filter(r=>!r.ok).slice(0,5));assert(result.rows.some(r=>/BAIL_ORGANA/.test(r.name))&&result.rows.some(r=>/ASK_AAK/.test(r.name)));assert(result.rows.every(r=>r.ok),'all bodyless admin portraits need a ring-free overlay with a clear perimeter');assert(!result.stale,'reusing tile for a modelled unit must remove the cutout');
 }finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1});
