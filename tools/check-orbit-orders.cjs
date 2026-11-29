// Real pointer/keyboard gestures against the mounted Universal stock campaign.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try {
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  if(process.env.SURFACE_GL) await page.addInitScript(()=>sessionStorage.setItem('swr-webgpu-dropped','1'));
  await page.goto('http://127.0.0.1:8590/');const ui=page.frameLocator('#game');
  for(const id of ['TITLE_PLAY','IDC_MAIN_MENU_SINGLE_PLAYER_GAMES','IDC_CUSTOM_CAMPAIGN_BUTTON'])await ui.locator(`.title-menu [data-id="${id}"]`).click();
  const board=ui.locator('.uc-atlas');await board.getByRole('button',{name:/Equal Footing/}).click();await board.locator('.uc-start').click();
  const f=page.frames().find(x=>x.parentFrame()===page.mainFrame());await f.waitForFunction(()=>window.game?.story && game.view,null,{timeout:120000});
  await f.evaluate(async()=>{game.storyDialog?.close();game.setUserPaused(true);const {carriedCompany,companyTransport}=await import('/js/game/invasion.js');const p=game.galaxy.planets.find(p=>p.owner===game.me && p.garrison.length<10 && p.garrison.some(r=>companyTransport(carriedCompany(r))) && p.type.str('Land_Tactical_Map'));game.zoomIn(p.index);});
  await f.waitForFunction(()=>game.surfaceCommand.active && game.surfaceCommand.field?.detailReady && game.surfaceCommand.canOrder(),null,{timeout:90000});
  const choose=await f.evaluate(async()=>{const s=game.surfaceCommand,{stableSlots}=await import('/js/game/planetoverview.js'),{carriedCompany,companyTransport}=await import('/js/game/invasion.js'),bs=[...s.build.unitTiles.children],slots=stableSlots(s.planet.garrison,bs.length,s.build.indices),src=slots.findIndex(x=>x&&companyTransport(carriedCompany(x.unit))),dst=slots.indexOf(null);window._orbitRecord=slots[src].unit;return {src,dst,p:s.planet.name,count:s.planet.garrison.length};});
  const pad=i=>ui.locator(`.sc-garrison [data-unit-slot="${i}"]`),fleet=ui.locator('.sc-fleet-heading').nth(2);
  const checks=[];
  async function drag(a,b){
    const source=await a.locator('img.surface-portrait').first().evaluate(n=>n.currentSrc || n.src);
    const box=await a.boundingBox(),end=await b.boundingBox(),p=r=>[r.x+r.width/2,r.y+r.height/2];
    await page.mouse.move(...p(box));
    const tip=ui.locator('.swr-interface-tip:not([hidden])');
    const hover=await a.evaluate(n=>({cursor:getComputedStyle(n).cursor,title:n.closest('[title]')?.getAttribute('title')||'', tip:n.dataset.swrTip}));
    if (!checks.length && hover.tip) assert.equal(await tip.textContent({timeout:3000}),hover.tip,'the mounted control label uses an in-game tip');
    await page.mouse.down();await page.mouse.move(...p(end),{steps:18});
    const preview=await f.evaluate(()=>{const n=game.surfaceCommand.ghost;return [...(n?.querySelectorAll('img')||[])].filter(i=>getComputedStyle(i).visibility==='visible'&&getComputedStyle(i).display!=='none').map(i=>i.currentSrc||i.src);});
    checks.push({art:preview.length===1 && preview[0]===source,images:preview.length,cursor:hover.cursor.startsWith('url('),title:hover.title,tipHidden:await tip.count()===0});
    await page.mouse.up();
  }
  const state=()=>f.evaluate(()=>{const s=game.surfaceCommand;return {slot:window._orbitRecord.guiIndex,orbit:!s.zoomTarget && !s.ground,land:s.planet.garrison.includes(window._orbitRecord),count:s.planet.garrison.length};});
  await drag(pad(choose.src),pad(choose.dst)); console.log('Moved roster company:', choose,await state());assert.deepEqual(await state(),{slot:choose.dst,orbit:true,land:true,count:choose.count},'drag company to vacant strategic slot without changing camera');
  await pad(choose.dst).focus();await page.keyboard.press('Enter');await fleet.click();
  assert.equal((await state()).land,false,'embark selected record in orbit');
  const cargo=ui.locator('.sc-fleet[data-slot="2"] .sc-card[data-company="true"]').last();await drag(cargo,pad(choose.src));assert.deepEqual(await state(),{slot:choose.src,orbit:true,land:true,count:choose.count},'fleet drag lands back on that strategic tile without zooming');
  console.log('Drag presentation:', checks);
  assert(checks.every(c=>c.art),'the only visible drag image must be the prepared portrait from the originating tile');
  assert(checks.every(c=>c.cursor && !c.title && c.tipHidden),'roster and fleet hover use the game cursor without a browser tooltip; hide the game tip on pickup');
  const checkLens=()=>f.evaluate(()=>{const s=game.surfaceCommand,b=s.cue.getBoundingClientRect(),q=s.fleets.root.getBoundingClientRect();return {visible:!s.cue.hidden&&getComputedStyle(s.frameUI.lens).display!=='none',below:b.top>=q.bottom-1,hit:s.cue.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)),line:!!s.root.querySelector('.sc-survey-line path[d]'),x:b.x,y:b.y};});
  await page.mouse.move(1,1);console.log('Survey control:',await checkLens());assert((await checkLens()).below && (await checkLens()).hit && (await checkLens()).line && (await checkLens()).visible);
  if(process.env.CHECK_GLASS) {
    await f.evaluate(async()=>(await import('/js/game/viewpreferences.js')).setViewOption('rosterGlass','liquid'));await f.waitForFunction(()=>document.querySelector('.sc-liquid-floor')?.dataset.finish==='liquid');
    const tile=ui.locator('.sc-garrison [data-empty="true"]').first();
    // Checker underneath the entire overlay, not a child of the lens: an
    // inert decal or a filter sampling transparent black cannot refract it.
    await tile.evaluate(n=>{const r=n.getBoundingClientRect(),s=document.createElement('div');s.id='orbit-test-grid';s.style.cssText=`position:fixed;pointer-events:none;z-index:4;top:${r.top-10}px;left:${r.left-10}px;width:${r.width+20}px;height:${r.height+20}px;background:repeating-linear-gradient(90deg,#222 0 3px,#eee 3px 6px)`;document.body.append(s);});
    const before=await tile.screenshot(),css=await f.addStyleTag({content:'.sc-liquid-floor i{backdrop-filter:none!important}'}),after=await tile.screenshot();await css.evaluate(n=>n.remove());
    const changed=await f.evaluate(async pair=>{const px=async s=>{const bm=await createImageBitmap(await (await fetch('data:image/png;base64,'+s)).blob()),c=new OffscreenCanvas(bm.width,bm.height),ctx=c.getContext('2d');ctx.drawImage(bm,0,0);return ctx.getImageData(0,0,c.width,c.height).data;};const a=await px(pair[0]),b=await px(pair[1]);let n=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])>12)n++;document.querySelector('#orbit-test-grid').remove();return n;},[before.toString('base64'),after.toString('base64')]);
    console.log('Changed pixels behind one empty lens:',changed);assert(changed>25,'glass must visibly sample the live background');
  }
  if(process.env.GC_SHOT)await page.screenshot({path:process.env.GC_SHOT});
  await page.setViewportSize({width:390,height:844});await f.waitForTimeout(150);console.log('Phone survey:',await checkLens());assert((await checkLens()).hit && (await checkLens()).visible);
  await ui.getByRole('button',{name:'Enter ground placement'}).click();await f.waitForFunction(()=>game.surfaceCommand.ground);assert.deepEqual(errors,[]);console.log('PASS orbit drag, keyboard embark, fleet landing and explicit survey.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
