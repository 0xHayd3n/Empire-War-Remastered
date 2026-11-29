// Watch the actual canvas draw source (including cached composites), not just
// requests or a populated PNG index. No fixture art, mods or campaign saves.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({channel:'chrome', args:['--enable-unsafe-swiftshader']});
  try {
    for (const profile of process.argv.slice(2).length ? process.argv.slice(2) : ['stock','1976399102']) {
      const page = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
      try {
        const errors=[];page.on('pageerror', e=>errors.push(e.message));
        await page.addInitScript(()=>{
          const sources=window.drawnPortraits=new WeakMap(), draw=CanvasRenderingContext2D.prototype.drawImage;
          CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
            const url=source.currentSrc || source.src || sources.get(source);
            if(typeof url==='string' && url.includes('/api/universal/stills/'))sources.set(this.canvas,url);
            return draw.call(this,source,...args);
          };
        });
        await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/',{waitUntil:'domcontentloaded'});
        const ui=page.frameLocator('#game'),frame=()=>page.frames().find(f=>f.parentFrame()===page.mainFrame());
        await ui.locator('[data-id="TITLE_PLAY"]').waitFor({timeout:90000});
        await frame().evaluate(async id=>{
          const {profiles}=await(await fetch('/api/universal/atlas?language=0')).json();const p=profiles.find(p=>p.id===id);
          const row=p.rows.find(r=>r.id==='Known_Galaxy_Small_Republic') || p.rows.find(r=>/Equal_Footing/i.test(r.id)) || p.rows.find(r=>!r.scripted && r.variants.length);
          const res=await fetch('/api/universal/atlas/start',{method:'POST',body:JSON.stringify({profile:id,row:row.id,target:row.variants[row.initial].id,language:0,difficulty:'medium',settings:{}})});
          if(!res.ok) throw Error(await res.text());parent.postMessage({kind:'universal-start',id,ticket:(await res.json()).ticket},new URL(document.referrer).origin);
        },profile);
        await ui.locator('#cmdbar [data-component="B_PLAY_PAUSE"]').waitFor({timeout:150000});
        const f=frame();await f.waitForFunction(()=>window.game?.story&&!game.warming&&game.lastSpots?.length,null,{timeout:120000});
        if(profile==='1976399102') {
          await f.waitForFunction(()=>{game.storyDialog?.close();return !game.controlsLocked&&!game.busy&&!game.scriptUI?.modal;},null,{timeout:120000});
          await ui.locator('#hero_good .heroslot .face').first().waitFor({timeout:90000});
        }
        const result=await f.evaluate(async()=>{
          const { heroProfile, rosterSubject } = await import('/js/game/surface-roster-subject.js');
          const { forceKind } = await import('/js/game/galaxy.js');
          const { iconNameFor } = await import('/js/game/hud.js');
          const { iconUrl } = await import('/js/icons.js');
          const g=game;g.storyDialog?.close();g.setUserPaused(true);const until=performance.now()+5500;
          let hits;do {
            await new Promise(resolve=>setTimeout(resolve,100));g.drawNames(0);
            const count=(spots,ground)=>{const seen=new Set(),painted=new Set(),miss=new Set();for(const s of spots){const units=s.units||s.f?.units||[],owner=ground?g.galaxy.planets[s.p].owner:s.f?.owner;
              if(!units.length||!owner)continue;const type=g.representativeType(units,owner);if(!type)continue;
              const cv=g.stackPicture(units,owner,ground?g.groundComp:g.fleetComp);seen.add(type.name);if(window.drawnPortraits.has(cv))painted.add(type.name);else miss.add(type.name);}
              return {distinct:seen.size,rendered:painted.size,missing:[...miss].slice(0,8)};};
            const faces=[...document.querySelectorAll('#hero_good .heroslot .face')];
            const roles = faces.map(n=>{
              const h=n.parentNode._h;
              const domain=forceKind(h.product)==='company'?'unit':h.domain;
              const profile=heroProfile(h.product,domain,rosterSubject(h.product,domain),h.type);
              const art=n.style.backgroundImage;
              return {name:h.product.name, domain, profile:!!profile, saved:art.includes('/api/universal/stills/'), native:art.includes(iconUrl(iconNameFor(h.type))||'missing-icon')};
            });
            hits={fleet:count(g.lastSpots,false),ground:count(g.lastSurfaceSpots,true),heroes:roles};
          }while(performance.now()<until && (hits.fleet.rendered<hits.fleet.distinct||hits.ground.rendered<hits.ground.distinct||hits.heroes.some(h=>!h.profile && !h.saved)));
          return hits;
        });
        console.log(profile,JSON.stringify(result));
        if(process.env.GALAXY_PORTRAIT_SHOT) await page.screenshot({path:process.env.GALAXY_PORTRAIT_SHOT+'-'+profile+'.jpg'});
        assert(result.fleet.rendered || result.ground.rendered, 'draw the mounted PNGs on reported stacks before opening any planet');
        if(profile==='1976399102' || profile==='stock') assert(result.fleet.rendered && result.ground.rendered, 'check both a garrison and a fleet');
        if(profile==='1976399102') {
          assert(result.heroes.some(h=>!h.profile && h.saved),'prepared character render still reaches the hero bar');
          for (const domain of ['unit','space']) {
            const examples=result.heroes.filter(h=>h.profile && h.domain===domain);
            assert(examples.length && examples.every(h=>h.native && !h.saved),`known ${domain} vehicle heroes use the old face, not their vehicle model`);
          }
        }
        const original=await f.evaluate(async()=>{
          const {setViewOption}=await import('/js/game/viewpreferences.js');
          setViewOption('galaxyUnitPortraits',false);game.ui.refresh();game.drawNames(0);
          const s=game.lastSpots.find(s=>s.f && (s.units||s.f.units).length);
          return {map:!!s && window.drawnPortraits.has(game.stackPicture(s.units||s.f.units,s.f.owner,game.fleetComp)),
            hud:[...document.querySelectorAll('#hero_good .face')].some(el=>el.style.backgroundImage.includes('/api/universal/stills/'))};
        });assert.deepEqual(original,{map:false,hud:false},'restore original artwork without changing campaign');
        if (profile==='1976399102') {
          const tested = result.heroes.filter(h=>h.profile && h.domain==='unit').map(h=>h.name);
          const planet = await f.evaluate(names=>{
            const p=game.galaxy.planets.find(p=>p.owner===game.me && p.garrison.some(r=>names.includes(r.type.name)));
            if (!p) return null;
            game.zoomIn(p.index);
            return p.index;
          },tested);
          assert.notEqual(planet,null,'a vehicle hero is on an owned planet');
          await f.waitForFunction(i=>game.surfaceCommand.planet?.index===i && game.surfaceCommand.build.unitTiles.children.length,planet);
          const rosterSharesFace=await f.evaluate(async names=>{
            const {typeIcon}=await import('/js/game/nativepanel.js'), {iconUrl}=await import('/js/icons.js');
            const b=game.surfaceCommand.build;
            return b.garrisonBerths().filter(s=>names.includes(s.record?.type.name)).map(s=>{
              const tile=b.unitTiles.children[s.slot], native=iconUrl(typeIcon(s.record.type));
              return !!native && [...tile.querySelectorAll('img')].some(i=>i.src===native && getComputedStyle(i).visibility==='visible') &&
                !b.portraits.records.get(tile)?.job;
            });
          },tested);
          assert(rosterSharesFace.length && rosterSharesFace.every(Boolean),'garrison cards retain the native vehicle hero profile and never queue a vehicle still');
        }
        assert.deepEqual(errors,[]);
      } finally {await page.close();}
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
