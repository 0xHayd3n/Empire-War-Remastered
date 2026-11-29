// Live acceptance: parent Universal window, disposable storage. --4k checks
// the actual draw buffer, not a rescaled screenshot. Optional private captures.
const assert = require('node:assert/strict'),
  { mkdirSync } = require('node:fs'),
  { join } = require('node:path');
const { chromium } = require('playwright-core');
(async () => {
  const mod = process.argv.includes('--thrawn'),
    gl = process.argv.includes('--webgl'),
    uhd = process.argv.includes('--4k');
  const width = uhd ? 3840 : 1440,
    height = uhd ? 2160 : 900;
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await b.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' }),
      errors = [];
    page.setDefaultTimeout(90000);
    page.on('pageerror', e => {
      console.error('page:', e.message);
      errors.push(e.message);
    });
    page.on('console', m => {
      if (/Error while parsing WGSL|WebGLProgram: Shader Error|GPUValidationError|Galaxy (preview|backdrop):/.test(m.text())) {
        console.error(m.text());
        errors.push(m.text());
      }
    });
    const shot = async k => {
      if (process.env.GALAXY_SHOTS) {
        mkdirSync(process.env.GALAXY_SHOTS, { recursive: true });
        await page.screenshot({ path: join(process.env.GALAXY_SHOTS, `${mod ? 'thrawn' : 'stock'}-${width}-${k}.jpg`), quality: 90 });
      }
    };
    if (process.argv.includes('--no-sky'))
      await page.route(/(?:w_galaxy00\.alo|w_galaxy_map\.(?:tga|dds)|milky-way\.webp)(?:[?#]|$)/i, route =>
        route.fulfill({ status: 404, body: '' })
      );
    if (gl) await page.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped', '1'));
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const f = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_CUSTOM_CAMPAIGN_BUTTON'])
      await f.locator(`[data-id="${id}"]`).click();
    const board = f.locator('.uc-atlas');
    if (mod) {
      await board.getByRole('button', { name: 'New Republic', exact: true }).click();
      const row = board.locator('[data-family="KnownSmall_Era_1_Rebel"]');
      if (!(await row.isVisible()))
        await board.locator(`[aria-controls~="${await row.locator('xpath=ancestor::tr').getAttribute('id')}"]`).click();
      await row.click();
    } else await board.getByRole('button', { name: /Equal Footing/ }).click();
    const plate = board.locator('.uc-canvas[data-scene="native"] .uc-backplate');
    await plate.waitFor();
    console.log('chooser', await plate.evaluate(e => [e.width, e.height]));
    await shot('chooser');
    const map = board.locator('.uc-map');
    await map.focus();
    await map.press('Home');
    for (let i = 0; i < 6; i++) await map.press('+');
    await board.locator('.uc-route-detail:not([hidden])').waitFor();
    await shot('crop');
    await board.locator('.uc-start').click();
    await f.locator('#cmdbar [data-component="B_PLAY_PAUSE"]').waitFor({ timeout: 150000 });
    const r = page.frames().find(fr => fr.parentFrame() === page.mainFrame());
    await r.waitForFunction(() => window.game?.story && game.exposure?.spiral?.root.visible);
    await f.locator('.galactic-story-summary [data-id="IDC_SUMMARY_DIALOG_CLOSE_BUTTON"]:visible').click();
    await r.waitForFunction(() => !game.controlsLocked && !game.galacticPauseCount);
    const before = await r.evaluate(() => {
      game.setUserPaused(true);
      const s = game.exposure.spiral.root,
        canvas = game.renderer.domElement;
      return {
        campaign: game.galaxy.campaign.name,
        arms: game.exposure.frame.arms,
        backend: game.renderer.constructor.name,
        buffer: [canvas.width, canvas.height],
        sources: s.children[1].geometry.instanceCount,
        hidden: game.exposure.nativeLayers.every(l => !l.visible),
        time: game.galaxy.time,
        routes: game.routes.length,
        point: game.galaxy.planets
          .filter(p => p.selectable && !p.background)
          .map(p => ({ ...game.overlayPoint(p.pos), i: p.index }))
          .find(p => p.x > 70 && p.x < innerWidth - 70 && p.y > 80 && p.y < innerHeight * 0.57 && game.pick(p.x, p.y) === p.i)
      };
    });
    console.log(before);
    assert(before.hidden && before.sources > 30000 && before.routes && before.point);
    assert.equal(before.arms, mod ? 4 : 2, 'Live scene must use the mounted galaxy registration');
    if (uhd) assert.deepEqual(before.buffer, [3840, 2160]);
    if (gl) assert.match(before.backend, /WebGL/);
    await page.mouse.click(before.point.x, before.point.y);
    await r.waitForFunction(i => game.selected === i, before.point.i);
    await shot('map');
    for (const mode of ['authored', 'cinematic']) {
      await r.evaluate(async mode => (await import('/js/game/viewpreferences.js')).setViewOption('galaxyLook', mode), mode);
      await r.waitForFunction(
        on => game.exposure.spiral.root.visible === on && game.exposure.nativeLayers.every(l => l.visible !== on),
        mode === 'cinematic'
      );
      assert.deepEqual(await r.evaluate(() => [game.galaxy.time, game.routes.length, game.selected]), [
        before.time,
        before.routes,
        before.point.i
      ]);
    }
    await r.evaluate(() => {
      game.view.yaw += 0.23;
      game.view.x += 40;
    });
    await page.waitForTimeout(180);
    await shot('turn');
    await page.setViewportSize({ width: 390, height: 844 });
    await r.waitForFunction(() => innerWidth === 390);
    await shot('narrow');
    await page.setViewportSize({ width: 1440, height: 900 });
    await r.evaluate(() =>
      game.zoomIn(game.galaxy.planets.find(p => p.owner === game.me && p.selectable && p.type.str('Land_Tactical_Map')).index)
    );
    await r.waitForFunction(() => game.view.zoom === 1 && game.surfaceCommand?.active);
    // Sample the actual presented frame, including the reduced-motion plate. A
    // stale frozen orbit can have the right uniforms and still show the old light.
    const patch = async () => {
      const png = await page.screenshot({type:'png'});
      return page.evaluate(async data => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], {type:'image/png'}));
        const c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
        const ctx = c.getContext('2d'); ctx.drawImage(image,0,0); image.close();
        const radius = Math.min(.38*c.height,.255*c.width);
        const median = offset => {
          const {data} = ctx.getImageData(Math.round(c.width/2+offset*radius),Math.round(c.height/2-.16*radius),22,22);
          const l=[]; for(let i=0;i<data.length;i+=4) l.push(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2]);
          return Math.round(l.sort((a,b)=>a-b)[l.length>>1]);
        };
        return { day:median(-.74), night:median(.67) };
      }, png.toString('base64'));
    };
    await page.mouse.move(2,2);
    assert.equal(await r.evaluate(()=>getComputedStyle(game.surfaceCommand.frameUI.lens).display),'none','no idle magnifier on the planet');
    const natural = await patch();
    await r.evaluate(async()=> (await import('/js/game/viewpreferences.js')).setViewOption('planetNightFill',.075));
    await r.waitForFunction(async()=> (await import('/js/model.js')).planetFinish.value.x === .075);
    await page.waitForTimeout(250);
    const lifted = await patch();
    console.log('Orbit luminance (0–255)',{natural,lifted});
    assert(natural.day > 3 * natural.night && lifted.night >= natural.night + 7, 'dark hemisphere and live shadow adjustment');
    await r.evaluate(async()=> (await import('/js/game/viewpreferences.js')).setViewOption('planetNightFill',.006));
    for (const mode of ['cinematic', 'authored']) {
      await r.evaluate(async m => (await import('/js/game/viewpreferences.js')).setViewOption('galaxyLook', m), mode);
      await r.waitForFunction(on => {
        const e = game.exposure;
        return e.cinematic === on && e.chartLight.value === 0 && !e.spiral.medium.visible && e.spiral.root.visible &&
          e.spiral.stars.material.uniforms.stellarLight.value.equals({ x: 0, y: 1 }) && e.nativeLayers.every(l => !l.visible);
      }, mode === 'cinematic');
      assert(await r.evaluate(() => [...game.exposure.glows].every(m=>m.visible !== game.exposure.cinematic)), 'baked glow follows appearance');
      await shot(`orbit-${mode}`);
    }
    await r.evaluate(() => game.zoomOut());
    await r.waitForFunction(() => game.view.zoom === 0 && !game.surfaceCommand?.active && !game.exposure.spiral.root.visible &&
      game.exposure.chartLight.value === 1 && game.exposure.nativeLayers.every(l => l.visible));
    await r.evaluate(async () => (await import('/js/game/viewpreferences.js')).setViewOption('galaxyLook', 'cinematic'));
    await r.waitForFunction(() => game.exposure.spiral.root.visible && game.exposure.spiral.medium.visible &&
      game.exposure.spiral.medium.material.uniforms.diskLight.value === 1);
    assert.deepEqual(errors, []);
    console.log('PASS: chooser/crop, live selection, orbit, rotated and narrow map, reversible scene and unchanged paused campaign.');
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
