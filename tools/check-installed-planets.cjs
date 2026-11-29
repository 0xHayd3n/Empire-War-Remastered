// Installed-data acceptance; always navigate via the parent Universal window.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel:'chrome', args:['--enable-unsafe-swiftshader'] });
  try {
    const base = process.env.BASE_URL || 'http://127.0.0.1:8590/', args = process.argv.slice(2),
      fallback = args.includes('--missing'), ids = args.filter(a => !a.startsWith('--'));
    for (const id of ids.length ? ids : ['stock']) {
      const page = await browser.newPage({ viewport: { width:1280, height:800 }, reducedMotion:'reduce' });
      try {
        page.setDefaultTimeout(150000);
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        if (fallback) await page.route(/\/api\/universal\/art\/[^/]+\/[^/]+\/asset\/Data\/Art\/Textures\//i, route => route.fulfill({status:204}));
        if (args.includes('--webgl')) await page.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped','1'));
        await page.goto(base);
        const f = page.frameLocator('#game'), frame = () => page.frames().find(fr => fr.parentFrame() === page.mainFrame());
        await f.locator('[data-id="TITLE_PLAY"]').waitFor();
        await frame().evaluate(async id => {
          const {profiles} = await (await fetch('/api/universal/atlas')).json(), p = profiles.find(p => p.id === id);
          const rows = p.rows.filter(r=>!r.scripted && r.variants.some(v=>p.maps[v.map].worlds.length>1));
          const r = rows.find(r=>r.id==='KnownSmall_Era_1_Rebel') || rows.find(r=>/Equal_Footing/i.test(r.id)) || rows[0] || p.rows[0];
          const v = r.variants[r.initial] || r.variants[0];
          const result = await fetch('/api/universal/atlas/start', {method:'POST',body:JSON.stringify({profile:id,row:r.id,target:v.id,language:0,difficulty:'medium',settings:{}})});
          if (!result.ok) throw Error(await result.text());
          parent.postMessage({kind:'universal-start',id,ticket:(await result.json()).ticket},new URL(document.referrer).origin);
        },id);
        await f.locator('#cmdbar [data-component="B_PLAY_PAUSE"]').waitFor();
        await frame().waitForFunction(() => window.game?.story && game.planetViews?.some(p=>p?.inst));
        const result = await frame().evaluate(async () => {
          game.setUserPaused(true);
          const {loadALO} = await import('/js/alo.js'), {planetShells} = await import('/js/game/planet-shell.js');
          let upgraded = 0, working = 0;
          const models = await (await fetch('/api/universal/atlas/planet-models')).json();
          const rows = [];
          for (const p of game.galaxy.planets) {
            if (p.background || p.destroyed) continue;
            const file = p.type.str('Galactic_Model_Name'), inst = game.planetViews[p.index]?.inst;
            if (!inst || !models[p.name.toUpperCase()+'|'+file.toUpperCase()]) continue;
            working++; if (!inst.planetArt) continue;
            upgraded++;
            const native = await loadALO(file), slots = planetShells(inst.model);
            if (inst.model.bones !== native.bones || !slots) throw Error('Changed skeleton or invalid shell');
            const row = {name:p.name, views:[]};
            for (const [v,i] of slots.entries()) if (inst.planetArt[v]) {
              const m = inst.model.meshes[i], src = m.subs[0].material.params.BaseTexture, group = inst.meshByName.get(m.name.toUpperCase()), obj = group.children[0];
              await obj.material.userData.ready;
              const t = obj.material.uniforms.map.value;
              if (!src.startsWith('UXA') || t.image.width<=1 || t.userData.missing) throw Error('Missing donor surface');
              row.views.push({view:v,pixels:[t.image.width,t.image.height],triangles:obj.geometry.index.count/3,donor:src.split('_')[0].slice(3)});
            }
            rows.push(row);
          }
          return {campaign:game.galaxy.campaign.name,working,upgraded,example:rows.find(r=>/^Bespin/i.test(r.name)) || rows[0], backend:game.renderer.constructor.name};
        });
        console.log(id, JSON.stringify(result)); assert.deepEqual(errors,[]); assert(result.working>0);
        assert(fallback ? result.upgraded===0 : result.upgraded>0);
        if (args.includes('--orbit')) {
          const summary = f.locator('.galactic-story-summary [data-id="IDC_SUMMARY_DIALOG_CLOSE_BUTTON"]:visible');
          if (await summary.isVisible()) await summary.click();
          await frame().waitForFunction(() => !game.controlsLocked && !game.galacticPauseCount);
          const target = await frame().evaluate(() => {
            const p = game.galaxy.planets.find(p=>p.owner===game.me && p.selectable && p.type.str('Land_Tactical_Map') && game.planetViews[p.index]?.inst?.planetArt?.[1]);
            game.zoomIn(p.index); return p.name;
          });
          await frame().waitForFunction(() => game.view.zoom===1 && game.surfaceCommand?.active);
          if (process.env.PLANET_SHOT) await page.screenshot({path:process.env.PLANET_SHOT});
          console.log('Opened upgraded orbit:',target); assert.deepEqual(errors,[]);
        }
      } finally {await page.close();}
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
