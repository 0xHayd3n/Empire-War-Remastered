// A disposable mounted Kuat Instant Battle. No installed files or personal drafts are modified.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');

(async () => {
  const stock = process.argv.includes('--stock'), native = process.argv.includes('--native'),
    move = process.argv.includes('--move'), missing = process.argv.includes('--missing-art');
  const id = stock ? 'stock' : '1976399102';
  const map = stock ? '_MP_SPACE_KUAT.TED' : '_MOD_SPACE_KUAT_OCEANFOREST_01_LOW_SHIPYARD_RING_AN.ted';
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(25000);
    const errors = [];
    page.on('pageerror', e => { errors.push(e.message); console.error('Page error:', e.message); });
    if (!process.env.KUAT_BASE) await useCheckout(page, { fiber: true });
    await page.goto(`${process.env.KUAT_BASE || 'http://127.0.0.1:8590/'}${native ? '#native' : ''}`);
    const ui = page.frameLocator('#game');
    const frame = () => page.frames().find(f => f.parentFrame() === page.mainFrame());
    await ui.locator('[data-id="TITLE_PLAY"]:visible').waitFor();
    if (!stock) {
      await frame().evaluate(id => parent.postMessage({ kind: 'universal-select', id, mode: 'title' }, document.querySelector('meta[name="swr-universal"]').content), id);
      await ui.locator(`meta[name="swr-still-scope"][content^="${id}:"]`).waitFor({ state: 'attached' });
    }
    await ui.locator('[data-id="TITLE_PLAY"]:visible').waitFor();
    await frame().evaluate(async () => {
      const { instantRoster, shipsOf, INSTANT_BUDGET_MAX: budget } = await import('/js/game/instantbattle.js');
      const players = ['Empire', 'Rebel'].map((faction, team) => {
        const roster = instantRoster(faction);
        const squadrons = roster.filter(r => !r.hero && shipsOf(r.type).every(t => t.has('Squadron_Units')));
        const ships = roster.filter(r => !r.hero && r.cls >= 2 && r.cls <= 4 && shipsOf(r.type).every(t => !t.has('Squadron_Units')));
        const heroes = roster.filter(r => r.hero && shipsOf(r.type).some(t => t.list('CategoryMask').some(c => /^spacehero$/i.test(c))));
        // Repeat a few mounted hull/wing types so this stresses occupancy,
        // not first-time streaming of a different model for every entry.
        const pick = (arr, n) => Array.from({ length:n }, (_, i) => arr[i % Math.min(arr.length, 3)].name);
        const army = team ? [...pick(squadrons, 3), ...pick(ships, 4)] : [
          ...pick(squadrons, 3), ...pick(ships, 3), ...heroes.slice(0, 5).map(r => r.name)
        ];
        return { faction, team, budget, kind: team ? 'medium' : 'you', color: team ? '#ff4444' : '#4488ff', army };
      });
      localStorage.setItem('swr-instant-setup', JSON.stringify({ turn: Math.PI, budget, players }));
    });
    if (stock) {
      await ui.locator('[data-id="TITLE_PLAY"]:visible').click();
      await ui.locator('[data-id="IDC_INSTANT_BATTLE_BUTTON"]:visible').click();
    } else {
      await frame().evaluate(id => parent.postMessage({ kind: 'universal-select', id, mode: 'instant' }, document.querySelector('meta[name="swr-universal"]').content), id);
    }
    const board = ui.locator(`.op-setup[data-profile="${id}"]`);
    await board.getByRole('searchbox', { name:'Search battlefields' }).fill('Kuat space');
    await board.locator(`[data-source="${id}"][data-domain="space"][data-file="${map}" i]`).first().click();
    await board.locator('.op-go:enabled').click();
    console.log('Battle launched');
    const f = frame();
    await f.waitForFunction(() => window.game?.ui?.bar && game.setup?.instant && game.world?.time >= 7 && document.querySelector('#loading.hidden'), null, { timeout: 65000 }).catch(async e => {
      console.error(await f.evaluate(() => ({ time:window.game?.world?.time, mode:window.game?.setup?.type, loading:document.querySelector('#loading')?.innerText?.slice(0, 350), ready:!!window.game?.ui?.bar, paused:window.game?.paused })).catch(() => 'unresponsive'));
      throw e;
    });
    console.log('Battle ready');
    const hud = await f.evaluate(async missing => {
      if (game.cine?.on) game.cine.stop();
      game.paused = true;
      game.settle();
      const { world: w, ui, renderer: v } = game;
      const fleet = [...w.selectables()].filter(e => !e.dead && !e.hyper && e.player === game.human && (e.isSquad || e.isMobile));
      if (!fleet.length) throw Error('Missing controllable fleet');
      const x = fleet.reduce((n,e)=>n+e.x,0) / fleet.length, y = fleet.reduce((n,e)=>n+e.y,0) / fleet.length;
      Object.assign(v.rig, { x, y, dist: v.rig.home.dist, shake: 0 });
      v.rig.apply(0);
      if (missing) {
        // Reproduce a missing atlas entry without altering the mount. Drop the
        // icon only: same entities, ownership, layout, camera and game rules.
        const { iconCanvasRect } = await import('/js/icons.js');
        const { iconNameFor } = await import('/js/game/hud.js');
        const types = new Set([...fleet.map(e => e.type), ...[...document.querySelectorAll('.heroslot')].map(n => n._h?.type).filter(Boolean)]);
        if (![...types].some(t => iconCanvasRect(iconNameFor(t)))) throw Error('The authored-art control is missing');
        for (const type of types) {
          type.props.set('icon_name', ['__missing_kuat_fixture__.tga']);
          type._raw?.delete('Icon_Name');
        }
        for (const e of fleet) delete e._iconName;
        for (const bar of Object.values(ui.bar.heroBars)) bar.sig = null;
      }
      ui.select(fleet);
      await new Promise(r => setTimeout(r, 350));
      async function art(node) {
        const css = getComputedStyle(node).backgroundImage, url = node.querySelector('img.surface-portrait')?.src || /^url\("(.*)"\)$/.exec(css)?.[1];
        if (!url || !node.getBoundingClientRect().width) return false;
        const image = new Image(); image.src = url;
        try { await image.decode(); } catch { return false; }
        const c = document.createElement('canvas'); c.width = image.naturalWidth; c.height = image.naturalHeight;
        const g = c.getContext('2d'); g.drawImage(image, 0, 0);
        return g.getImageData(0, 0, c.width, c.height).data.some((n,i) => i % 4 === 3 && n > 50);
      }
      const selection = ui.bar.slots.filter(s => s.item?.unit).map(s => s.el.querySelector('.ic'));
      const heroes = [...document.querySelectorAll('.heroslot .face')];
      const radar = ui.radar.iconCanvas;
      const receipt = {
        edition: (await import('/js/edition.js')).edition(), mounted: (await (await import('/js/content.js')).loadContent()).mods.map(x => x.workshop),
        map: game.setup.mapFile, mode: game.setup.type, fiber: v.renderer.isFiberRenderer === true, mirror: !!game.mirror,
        armies:game.setup.instant.armies, fleet: fleet.length, selection: await Promise.all(selection.map(art)), heroes: await Promise.all(heroes.map(art)),
        markers: fleet.filter(e => e._iconFrame === ui.overlayFrame && e._iconSize > 0).length,
        radar: radar.getContext('2d').getImageData(0,0,radar.width,radar.height).data.some((n,i)=>i % 4 === 3 && n > 50),
        retreat: !!game.retreat
      };
      window.fleetCheck = { fleet, x, y };
      return receipt;
    }, missing);
    const { armies: mountedArmies, ...hudReport } = hud;
    console.log('HUD:', { ...hudReport, armySizes: mountedArmies.map(a => a.length) });
    assert.equal(hud.retreat, false, 'Instant Battle does not have campaign fleet retreat');
    assert.equal(hud.edition, 'foc');
    assert.deepEqual(hud.mounted, stock ? [] : [id]);
    assert.equal(hud.map.toUpperCase(), map.toUpperCase());
    assert.equal(hud.mode, 'instant');
    assert.equal(hud.fiber, !native);
    assert(hud.fleet >= 6, 'Expected a mixed fleet of native ships and squadrons');
    assert(hud.selection.length && hud.selection.every(Boolean), 'Selected units must have actual portrait pixels');
    assert(hud.heroes.length && hud.heroes.every(Boolean), 'Hero slots must have actual portrait pixels');
    assert(hud.markers > 0 && hud.radar, 'Ship markers and minimap contacts must draw');
    if (!move) { assert.deepEqual(errors, []); return; }
    const orders = await f.evaluate(() => {
      const { fleet, x, y } = window.fleetCheck;
      window.fleetCheck.before = fleet.map(e => ({ entity: e, x: e.x, y: e.y }));
      game.command({ c:'move', u:fleet.map(e => e.id), x:x*0.62, y:y*0.62, fast:true });
      game.paused = false;
      return game.world.time;
    });
    console.log('Move issued at', orders);
    await f.waitForFunction(t=>game.world.time >= t, orders + 9, { timeout: 55000 });
    const movement = await f.evaluate(() => {
      game.paused = true;
      const survivors = window.fleetCheck.before.filter(({entity:e})=>!e.dead), distances = survivors.map(({entity:e,x,y})=>({ name:e.type.name, id:e.id, kind:e.order.kind, d:Math.round(Math.hypot(e.x-x,e.y-y)) }));
      return { survivors: survivors.length, moved:distances.filter(e=>e.d>=20).length, stuck:distances.filter(e=>e.d<20) };
    });
    console.log('Movement:', movement);
    assert.deepEqual(errors, []);
    assert(movement.survivors && movement.stuck.length === 0, 'Every surviving selected unit must move off its starting spot');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
