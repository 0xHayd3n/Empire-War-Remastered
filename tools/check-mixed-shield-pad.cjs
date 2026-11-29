// AotR places both shutter and base generators on the very same authored pad.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if (/Surface portrait/i.test(m.text()))console.log(m.text());});
    await page.goto('http://127.0.0.1:8590/');
    const ui=page.frameLocator('#game');
    for(const id of ['TITLE_PLAY','IDC_MAIN_MENU_SINGLE_PLAYER_GAMES','IDC_CUSTOM_CAMPAIGN_BUTTON'])await ui.locator(`.title-menu [data-id="${id}"]`).click();
    const board=ui.locator('.uc-atlas');
    await board.getByRole('button',{name:'Galactic Civil War',exact:true}).first().click();
    const row=board.locator('tr[data-profile="1397421866"] [data-family="Liberation_Of_MonCala_Rebel"]').first();
    if (!await row.isVisible()) await board.getByRole('tab',{name:'Sandbox',exact:true}).click();
    if (!await row.isVisible()) {
      const id=await row.locator('xpath=ancestor::tr').getAttribute('id');
      await board.locator(`[aria-controls~="${id}"]`).click();
    }
    await row.click();await board.locator('.uc-start').click();
    await ui.locator('.galactic-build').first().waitFor({state:'attached',timeout:150000});
    const f=page.frames().find(f=>f.parentFrame()===page.mainFrame());
    await f.waitForFunction(()=>window.game?.story && game.view && game.galactic,null,{timeout:120000});
    // Mod entry can queue its briefing after the game object already exists.
    // Wait until it can be dismissed instead of testing behind the opening movie.
    await f.waitForFunction(()=>game.storyDialog?.opened || game.storyMovie?.active,null,{timeout:15000}).catch(()=>{});
    await f.evaluate(()=>{ if(game.storyMovie?.skippable) game.storyMovie.finish(); game.storyDialog?.close(); });
    const name=await f.evaluate(async()=>{
      game.storyDialog?.close();game.userPaused=game.paused=true;
      const {loadMapLayoutHeader}=await import('/js/ted.js');
      for(const p of game.galaxy.planets.filter(p=>p.owner===game.me && p.type.str('Land_Tactical_Map'))){
        const map=await loadMapLayoutHeader(p.type.str('Land_Tactical_Map'));
        if(map?.markers?.some(m=>m.type.list('Marker_For_Specific_Object_Type').some(id=>id.endsWith('_Ground_Shutter_Shield')))) {
          game.zoomIn(p.index);return p.type.name;
        }
      }
    });assert(name,'owned planet with real mixed shield position');
    await f.waitForFunction(()=>{ if(game.storyMovie?.skippable)game.storyMovie.finish(); if(game.storyDialog?.opened)game.storyDialog.close(); return game.surfaceCommand.field && game.view.zoom===1;},null,{timeout:60000}).catch(async e=>{console.error(name,await f.evaluate(()=>({zoom:game.view.zoom,view:game.view.planet,active:game.surfaceCommand.active,allowed:game.surfaceCommand.canOpen(game.view.planet),story:game.storyDialog?.opened,locked:game.controlsLocked,errors:game.surfaceCommand.failed})));throw e;});
    await f.evaluate(()=>game.surfaceCommand.setGround(true));
    const pin=f.locator('.sc-pin[data-glyph="shieldPair"]').first();await pin.waitFor();await pin.hover({timeout:90000});
    const card=f.locator('.sc-reservation:visible');await card.waitFor();
    await f.waitForFunction(()=>['shutter','shield'].every(k=>[...document.querySelectorAll('.sc-res-entry')].some(n=>n.choice.symbol===k && n.querySelector('.sc-res-model img')?.naturalWidth && n.querySelector('.sc-res-icon img')?.naturalWidth && n.querySelector('.sc-res-icon .portrait-insignia')))).catch(async e=>{console.error(await f.evaluate(()=>{const p=game.surfaceCommand.build.portraits;return {busy:p.busy?.file,jobs:p.jobs.size,records:p.records.size,broken:p.brokenUntil,now:performance.now(),retry:[...p.retry.keys()].slice(-4),cached:p.cache.size};}));console.error(await f.locator('.sc-res-entry').evaluateAll(ns=>ns.map(n=>[n.innerText,n.choice.file,n.choice.icon,n.choice.symbol,n.querySelector('.sc-res-model img')?.naturalWidth,n.querySelector('.sc-res-icon img')?.naturalWidth])));throw e;});
    console.log('PASS AotR',name,await card.locator('.sc-res-entry b').allTextContents());
    assert(await card.evaluate(n=>{const b=n.getBoundingClientRect();return n.contains(document.elementFromPoint(b.x+10,b.y+10));}),'no opening movie or dialog covering the card');
    await page.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'surface-reservation-shields.png')});
    await page.keyboard.press('Escape');assert(!await card.isVisible());assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
