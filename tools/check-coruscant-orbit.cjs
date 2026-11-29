// Real cold approach, with the mounted Fall of the Republic campaign's own camera and roster.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({viewport:{width:1600,height:900}}), errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    if(process.env.SURFACE_GL) await page.addInitScript(()=>sessionStorage.setItem('swr-webgpu-dropped','1'));
    await page.goto('http://127.0.0.1:8590/');
    const ui=page.frameLocator('#game'), live=()=>page.frames().find(f=>f.parentFrame()===page.mainFrame());
    await ui.locator('[data-id="TITLE_PLAY"]').waitFor({timeout:90000});
    await live().evaluate(async rowId=>{
      const {profiles}=await(await fetch('/api/universal/atlas?language=0')).json();
      const p=profiles.find(p=>p.id==='1976399102'), r=p.rows.find(r=>r.id===rowId);
      const res=await fetch('/api/universal/atlas/start',{method:'POST',body:JSON.stringify({profile:p.id,row:r.id,target:r.variants[r.initial].id,language:0,difficulty:'medium',settings:{}})});
      if(!res.ok) throw Error(await res.text());
      parent.postMessage({kind:'universal-start',id:p.id,ticket:(await res.json()).ticket},new URL(document.referrer).origin);
    },process.env.GC_CAMPAIGN || 'Known_Galaxy_Small_Republic');
    await ui.locator('#cmdbar [data-component="B_PLAY_PAUSE"]').waitFor({timeout:150000});
    const f=live(); await f.waitForFunction(()=>window.game?.story && !game.warming && game.planetViews.some(p=>p?.inst),null,{timeout:120000});
    await f.waitForFunction(()=>{ game.storyDialog?.close(); return !game.controlsLocked && !game.busy && !game.scriptUI?.modal; },null,{timeout:90000});
    const flight=await f.evaluate(async()=>{
      const g=game,s=g.surfaceCommand,p=g.galaxy.planets.find(p=>/^coruscant$/i.test(p.name));
      if(!p || p.owner!==g.me) throw Error('Requires Republic-owned Coruscant');
      g.setUserPaused(true);
      const trace=[]; let coldCaptures=0;
      const lane=g.routes.find(rt=>(rt.r.a===p.index || rt.r.b===p.index) && rt.qw>0 && rt.look.out.some(x=>x>0));
      if(!lane) throw Error('Expected a discovered trade route at Coruscant');
      const intervals=[]; let prev=performance.now(), start=prev, otherClose=0;
      g.zoomIn(p.index);
      do { await new Promise(requestAnimationFrame); const now=performance.now(); intervals.push(Math.round(now-prev)); prev=now;
        const z=g.view.zoom,k=z*z*(3-2*z);
        if(z>0 && z<1){
          coldCaptures=Math.max(coldCaptures,s.dossier.pending.size+s.dossier.shots.size);
          const line=s.frameUI.leaders.root.querySelector('g[data-source="details"] path, g[data-source="description"] path');
          const L=lane.look, additive=L.mode.endsWith('ADDITIVE'), coverage=/MODULATE$|^OPAQUE$/.test(L.mode);
          const channel=additive ? L.out.slice(0,3).indexOf(Math.max(...L.out.slice(0,3))) : 3;
          const native=coverage?1:L.out[channel]*(1-k)+L.in[channel]*k, q=lane.quad;
          const painted=q.group.color[q.base*4+channel];
          trace.push({k, line:!!line && getComputedStyle(line).visibility==='visible', hud:Number(s.root.style.opacity),
            error:Math.abs(painted-native*(1-k))});
        }
        otherClose=Math.max(otherClose,g.planetViews.filter((v,i)=>i!==p.index && (v?.alt===1 || v?.stationView)).length);
        if(now-start>10000) throw Error('Approach did not finish');
      } while (g.view.zoom!==1 || !s.active);
      return {trace,coldCaptures,renderer:g.renderer.constructor.name,worlds:g.galaxy.planets.length,otherClose,hiddenHulls:s.air.hulls.size,frames:intervals.length,ms:Math.round(prev-start),maxMs:Math.max(...intervals),over50:intervals.filter(t=>t>50).length,intervals};
    }); const {trace, ...timing}=flight; console.log('Flight',timing);
    assert(flight.trace.some(t=>t.k>.05 && t.k<.95 && t.line), 'dossier connectors hidden during camera flight');
    assert(flight.trace.every(t=>Math.abs(t.hud-t.k)<.001 && t.error<.001), 'incident routes and HUD must crossfade on the same camera clock');
    assert.equal(flight.coldCaptures,0,'secondary globe readback started during the cold flight');
    if(process.env.MAX_FRAME_MS) assert(flight.maxMs<=Number(process.env.MAX_FRAME_MS),'cold focus exceeded this machine’s frame budget');
    assert.equal(flight.otherClose,0,'flight promoted unrelated worlds to close-orbit models');
    assert.equal(flight.hiddenHulls,0,'clean approach loaded decorative fleet models');
    await f.waitForFunction(()=>game.surfaceCommand.field?.detailReady && game.surfaceCommand.field.printKind === 'relief',null,{timeout:90000});
    const check=async()=>f.evaluate(()=>{
      const b=game.surfaceCommand.build;
      return [b.unitTiles,b.sites].map(root=>{const buttons=[...root.querySelectorAll('button')];return {heading:root.previousElementSibling?.textContent,total:buttons.length,visible:buttons.filter(b=>b.getClientRects().length).length,filled:buttons.filter(b=>b.dataset.empty==='false').length};});
    });
    await ui.locator('.sc-fleet .sc-card[data-type] > .portrait-insignia').first().waitFor();
    assert.equal(await ui.locator('.sc-fleet img[data-portrait-image]').count(),0,'fleet badges must not encode a composite portrait during approach');
    const badges=await ui.locator(':is(.sc-roster,.sc-fleets) .portrait-insignia').evaluateAll(gs=>gs.map(g=>({key:g.dataset.glyph,size:getComputedStyle(g).backgroundSize,repeat:getComputedStyle(g).backgroundRepeat,art:getComputedStyle(g).backgroundImage.startsWith('url(')})));
    console.log('Class marks:',[...new Set(badges.map(b=>b.key))]); assert(badges.length && badges.every(g=>g.art && g.size==='contain' && g.repeat==='no-repeat'),'paint entire class symbol in its corner');
    const pads=await ui.locator('.sc-roster .sc-sites button').evaluateAll(bs=>bs.map(b=>{
      const pad=getComputedStyle(b,'::before'); return [pad.backgroundImage,pad.backdropFilter,pad.borderTopStyle];
    }));
    assert(pads.length && pads.every(([art,filter])=>art.includes('/art/surface-glass-pad.png') && filter==='none'),'all roster pads share the static glass lens');
    assert(['dashed','double'].every(edge=>pads.some(p=>p[2]===edge)), 'vacant units and buildings keep distinct edges');
    const desktop=await check(); console.log('Desktop',desktop);
    if(process.env.GC_SHOT){ await f.evaluate(()=>game.surfaceCommand.build.portraits.whenIdle()); await ui.locator('.sc-roster').screenshot({path:process.env.GC_SHOT}); }
    await page.setViewportSize({width:390,height:844}); const mobile=await check(); console.log('Mobile',mobile);
    for(const r of [...desktop,...mobile]) assert(r.total>1 && r.visible===r.total,'all actual planet slots should be visible');
    // Choosing Full in a live orbit still shows its fleet models; going back to Clean releases them.
    await f.evaluate(async()=> (await import('/js/game/viewpreferences.js')).setViewOption('galaxyAnnotations','full'));
    await f.waitForFunction(()=>game.surfaceCommand.air.scene.children.length>0,null,{timeout:60000});
    await f.evaluate(async()=> (await import('/js/game/viewpreferences.js')).setViewOption('galaxyAnnotations','clean'));
    await f.waitForFunction(()=>!game.surfaceCommand.air.hulls.size);
    // Back out again: the map must regain its full lanes and occupied targets.
    await f.evaluate(()=>game.zoomOut());
    await f.waitForFunction(()=>!game.view.zoom && !game.view.dir && game.lastSpots?.some(s=>s.p!==game.selected));
    assert(await f.evaluate(()=>game.routes.filter(rt=>rt.r.a===game.selected || rt.r.b===game.selected).every(rt=>{
      const expected=rt.look.out.slice(); if(/MODULATE$|^OPAQUE$/.test(rt.look.mode)) expected[3]=1;
      return expected.every((v,i)=>Math.abs(rt.quad.group.color[rt.quad.base*4+i]-v)<.001);
    })), 'leaving orbit must restore the original connected routes');
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
