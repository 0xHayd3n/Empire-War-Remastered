// Observe the first input, including the interval before any optional art arrives.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    if (process.env.SURFACE_GL) await page.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped', '1'));
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (/shader error|failed to compile|validation error/i.test(m.text())) errors.push(m.text().slice(0, 280));
    });
    await page.goto('http://127.0.0.1:8590/', { waitUntil: 'domcontentloaded' });
    const ui = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_CUSTOM_CAMPAIGN_BUTTON'])
      await ui.locator(`.title-menu [data-id="${id}"]`).click();
    const board = ui.locator('.uc-atlas');
    await board.getByRole('button', { name: /Equal Footing/ }).click();
    await board.locator('.uc-start').click();
    const f = page.frames().find(fr => fr.parentFrame() === page.mainFrame());
    await f.waitForFunction(() => window.game?.story && game.view, null, { timeout: 120000 });
    if (process.env.SURFACE_PHONE) await page.setViewportSize({width:390,height:844});
    if (process.env.SURFACE_MOTION) await page.emulateMedia({reducedMotion:'no-preference'});
    const arrival = await f.evaluate(async () => {
      game.storyDialog?.close();
      game.userPaused = game.paused = true;
      const p = game.galaxy.planets.find(p => p.owner === game.me && p.garrison.length && p.type.str('Land_Tactical_Map'));
      const t = performance.now(),
        s = game.surfaceCommand;
      game.zoomIn(p.index);
      s.setGround(true);
      let bad = 0,
        fieldMs = null,
        frameMs = null,
        detailMs = null,
        piecesMs = null,
        firstGround = null,
        first = null;
      for (let i = 0; i < 600 && performance.now() - t < 20000; i++) {
        await new Promise(requestAnimationFrame);
        const field = s.field;
        if (!first)
          first = { filter: getComputedStyle(document.querySelector('#view')).filter, groundRequested: s.zoomTarget, field: !!field };
        if (!field && getComputedStyle(document.querySelector('#view')).filter.includes('blur')) bad++;
        if (field && fieldMs == null) fieldMs = Math.round(performance.now() - t);
        if (field?.detailReady && detailMs == null) detailMs = Math.round(performance.now() - t);
        if (field?.figures.size && ![...field.figures.values()].some(a => !a.measure) && piecesMs == null)
          piecesMs = Math.round(performance.now() - t);
        if (s.ground && field?.tablet?.mesh.visible) {
          firstGround = {
            detail: !!field.detailReady,
            print: field.printKind,
            optical: field.globe.plate.material === field.optics.surface,
            missing: s.groundRows.filter(r => r.record && r.file && !field.figures.get(r.key)?.measure).map(r => r.label)
          };
          frameMs = Math.round(performance.now() - t);
          break;
        }
      }
      return {
        name: p.type.name,
        first,
        blurredColdFrames: bad,
        fieldMs,
        frameMs,
        firstGround,
        detailMs,
        piecesMs,
        shownFleets: s.fleets.panes.size,
        state: {
          goal: s.field?.goal,
          request: s.zoomTarget,
          detail: s.field?.detailReady,
          art: s.field?.artVersion,
          ticket: s.field?.landing,
          pieces: [...(s.field?.figures.values() || [])].filter(f => f.measure).length
        }
      };
    });
    console.log('Cold ground request:', arrival);
    if (!arrival.frameMs) console.log('Arrival errors:', [...new Set(errors)].slice(0, 4));
    assert.equal(arrival.blurredColdFrames, 0, 'never degrade or blank the mounted planet while the requested field streams');
    assert(arrival.frameMs !== null && arrival.shownFleets === 3, 'one early input reaches placement');
    assert.deepEqual(
      arrival.firstGround,
      { detail: true, print: 'relief', optical: true, missing: [] },
      'first placement frame is finished, lit, and occupied'
    );
    const sites = await f.evaluate(() => {
      const s = game.surfaceCommand;
      return s.groundRows
        .filter(r => r.reservation)
        .map(r => {
          const a = s.field.figures.get(r.key);
          let optical = false;
          a?.root.traverseVisible(m => {
            if (m.isMesh && m.material.transparent && m.material.name === 'Fixed-site projection') optical = true;
          });
          return {
            kind: r.reservation.symbol,
            installed: !!r.record,
            placeholder: a?.survey,
            role: a?.role,
            model: a?.resolvedFile,
            visible: a?.root.visible,
            meshes: a?.root.children.length,
            lit: optical,
            shadow: !!a?.shadow?.visible
          };
        });
    });
    console.log('Reserved structures:', sites);
    assert(sites.some(r => !r.installed && r.lit) && sites.every(r => (r.installed ? !r.lit : r.lit && !r.shadow)));
    if (process.env.SURFACE_ENTRY_ONLY) {
      console.log(
        'Prepared re-entry:',
        await f.evaluate(async () => {
          const s = game.surfaceCommand;
          s.setGround(false, false);
          while(s.ground)await new Promise(requestAnimationFrame);
          const t = performance.now();
          s.root.dispatchEvent(new WheelEvent('wheel',{deltaY:-100,bubbles:true,cancelable:true}));
          while (!s.ground) await new Promise(requestAnimationFrame);
          return Math.round(performance.now() - t) + ' ms';
        })
      );
      // The same real TED marker with a completed structure in the disposable
      // campaign record. A queue/design choice alone must never flip the paint.
      const key=await f.evaluate(()=>{const s=game.surfaceCommand,r=s.groundRows.find(r=>r.reservation?.symbol==='power'&&!r.record);if(!r)throw Error('No power reservation');const type=r.reservation.choices[0].type;s.planet.groundStructures.push({type,owner:s.planet.owner,markerId:r.marker.id});s.refresh(true);return r.key;});
      await f.waitForFunction(key=>{const s=game.surfaceCommand,r=s.byKey.get(key),a=s.field.figures.get(key);return !!r?.record&&a?.root.visible&&a.measure&&!a.signal;},key);
      console.log('Installed generator: solid on its original marker');
      assert.deepEqual(errors,[]);
      return;
    }
    const rails = await ui
      .locator('.surface-command:not([hidden]) .sc-fleets > .sc-fleet')
      .evaluateAll(ns => ns.map(n => [getComputedStyle(n).backgroundColor, getComputedStyle(n).backgroundImage]));
    assert.equal(rails.length, 3);
    assert(
      rails.every(([c, i]) => (c === 'rgba(0, 0, 0, 0)' || c === 'transparent') && i === 'none'),
      JSON.stringify(rails)
    );
    const display = style =>
      f.evaluate(async style => (await import('/js/game/viewpreferences.js')).setViewOption('groundDisplay', style), style);
    const pads = () => f.evaluate(() => game.surfaceCommand.field.pads.map(p => [p.id, ...p.pos]));
    const before = await pads();
    await display('rectangular');
    await f.waitForFunction(() => {
      const s = game.surfaceCommand;
      return !s.field.tablet.margin && s.field.tablet.mesh.visible && s.brief.hidden;
    });
    await display('terrain');
    await f.waitForFunction(() => {
      const s = game.surfaceCommand;
      return !s.field.tablet.mesh.visible && !s.brief.hidden;
    });
    await display('tablet');
    await f.waitForFunction(() => game.surfaceCommand.field.tablet.margin?.parent?.visible);
    assert.deepEqual(await pads(), before);
    await require('./check-survey-signals.cjs')(f, page);
    await require('./check-survey-water.cjs')(f);
    await require('./check-tablet-clearance.cjs')(f);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
