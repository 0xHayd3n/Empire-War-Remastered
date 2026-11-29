// Seed the *visible* roster first, then verify the same planet in a brand-new
// campaign window. PNGs remain in the private local library, never the checkout.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
(async()=>{
 const base=process.env.BASE_URL || 'http://127.0.0.1:8590/',mod=process.argv.includes('--coruscant');
 const {surfaceStillStore}=await import('./surface-still-store.mjs'),{stillKey}=await import('../public/js/game/surface-still-key.js');
 const store=surfaceStillStore(), b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 async function visit(read){const page=await b.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 try{
  await page.goto(base);const ui=page.frameLocator('#game');const live=()=>page.frames().find(f=>f.parentFrame()===page.mainFrame());
  await ui.locator('[data-id="TITLE_PLAY"]').waitFor({timeout:90000});
  if(mod){await live().evaluate(async()=>{const {profiles}=await(await fetch('/api/universal/atlas?language=0')).json();const p=profiles.find(p=>p.id==='1976399102'),r=p.rows.find(r=>r.id==='Known_Galaxy_Small_Republic');const res=await fetch('/api/universal/atlas/start',{method:'POST',body:JSON.stringify({profile:p.id,row:r.id,target:r.variants[r.initial].id,language:0,difficulty:'medium',settings:{}})});if(!res.ok)throw Error(await res.text());parent.postMessage({kind:'universal-start',id:p.id,ticket:(await res.json()).ticket},new URL(document.referrer).origin);});}
  else{for(const id of ['TITLE_PLAY','IDC_MAIN_MENU_SINGLE_PLAYER_GAMES','IDC_CUSTOM_CAMPAIGN_BUTTON'])await ui.locator(`.title-menu [data-id="${id}"]`).click();const board=ui.locator('.uc-atlas');await board.getByRole('button',{name:/Equal Footing/}).click();await board.locator('.uc-start').click();}
  await ui.locator('#cmdbar [data-component="B_PLAY_PAUSE"]').waitFor({timeout:150000});const f=live();
  await f.waitForFunction(()=>{if(!window.game?.story||game.warming)return false;game.storyDialog?.close();return !game.controlsLocked&&!game.busy&&!game.scriptUI?.modal;},null,{timeout:120000});
  await f.evaluate(async ({mod,read})=>{game.setUserPaused(true);if(!read)(await import('/js/game/viewpreferences.js')).setViewOption('rosterPortraits','live');const a=game.surfaceCommand.build.portraits;window._rosterJobs=[];const still=a.still.bind(a);a.still=job=>{window._rosterJobs.push(job.key);return still(job)};if(read && a.libraryState==='off')throw Error('Restart the Universal launcher to enable its local still library');const p=game.galaxy.planets.find(p=>p.owner===game.me&&(mod?/^coruscant$/i.test(p.name):p.garrison.length&&p.groundStructures.length&&p.type.str('Land_Tactical_Map')));game.zoomIn(p.index);},{mod,read});
  await f.waitForFunction(()=>game.surfaceCommand.field?.detailReady&&game.view.zoom===1,null,{timeout:120000});
  const result=await f.evaluate(async read=>{const s=game.surfaceCommand,a=s.build.portraits;await a.openLibrary();await a.whenIdle();const scope=await (await import('/js/game/surface-still-library.js')).stillScope(), entries=new Map(), requested=new Set();let fallback=0;
   for(const [tile,rec]of a.records){if(!tile.isConnected||!tile.getClientRects().length)continue;const {img,url,key}=rec;if(key)requested.add(key);if(!img||!url){fallback++;continue;}await img.decode();if(!entries.has(key)){const bytes=!read&&url.startsWith('blob:')?new Uint8Array(await(await fetch(url)).arrayBuffer()):null;let chars='';if(bytes)for(let k=0;k<bytes.length;k+=8192)chars+=String.fromCharCode(...bytes.subarray(k,k+8192));entries.set(key,{key,url,png:chars?btoa(chars):null});}}
   return {world:s.planet.name,scope,fallback,requested:[...requested],items:[...entries.values()],bakes:window._rosterJobs};},read);
  if(process.env.GC_SHOT && read)await ui.locator('.sc-roster').screenshot({path:process.env.GC_SHOT});return result;
 }finally{await page.close();}}
 try{const first=await visit(false);for(const {key,png} of first.items)if(png)store.put(first.scope,stillKey(key),Buffer.from(png,'base64'));assert(first.items.length,'expected actual mounted portraits');
 // Workshop scripts can roll a different starting garrison between campaigns.
 const second=await visit(true),keys=new Set(first.items.map(i=>i.key)),expected=second.requested.filter(k=>keys.has(k)),known=second.items.filter(i=>keys.has(i.key));assert(expected.length>0,'campaigns must share mounted subjects');if(!mod)assert.equal(expected.length,keys.size,'fixed stock roster changed');assert.deepEqual(known.map(i=>i.key).sort(),expected.sort(),'all requested, previously captured portraits must paint');assert(known.every(i=>i.url.includes('/api/universal/stills/')),'every captured model must paint directly from private disk');assert(!second.bakes.some(k=>keys.has(k)),'fresh campaign rebaked a captured model');console.log('PASS',second.world,{uniqueCaptured:keys.size,freshDiskHits:known.length,uncapturedTiles:second.fallback,bakedInFreshCampaign:second.bakes.length});}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
