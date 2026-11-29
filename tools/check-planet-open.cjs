// Open a real planet from a fresh Universal campaign. In the delayed case keep
// its exact TED in flight: opening or using the roster must not depend on it.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }),
      errors = [];
    page.on('pageerror', e => errors.push(e.message));
    if (process.env.SURFACE_GL) await page.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped', '1'));
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const f = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_CUSTOM_CAMPAIGN_BUTTON'])
      await f.locator(`.title-menu [data-id="${id}"]`).click();
    const board = f.locator('.uc-atlas');
    await board.getByRole('button', { name: /Equal Footing/ }).click();
    await board.locator('.uc-start').click();
    const frame = page.frames().find(x => x.parentFrame() === page.mainFrame());
    await frame.waitForFunction(() => window.game?.story && game.view, null, { timeout: 150000 });
    const world = await frame.evaluate(() => {
      game.storyDialog?.close();
      game.setUserPaused(true);
      const p = game.galaxy.planets.find(
        p => p.owner === game.me && p.garrison.length && p.groundStructures.length && p.type.str('Land_Tactical_Map')
      );
      return { index: p.index, map: p.type.str('Land_Tactical_Map'), name: p.name };
    });
    const gate = Promise.withResolvers();
    let held = 0;
    if (!process.env.SURFACE_COLD)
      await page.route(
        u =>
          decodeURIComponent(u.pathname)
            .toLowerCase()
            .endsWith('/' + world.map.toLowerCase()),
        async route => {
          held++;
          await gate.promise;
          await route.continue().catch(() => {});
        }
      );
    const sample = await frame.evaluate(async index => {
      const start = performance.now();
      game.zoomIn(index);
      const ready = () => {
        const s = game.surfaceCommand;
        return (
          s.active &&
          s.planet?.index === index &&
          !!s.name.textContent &&
          !!s.fleets.root.querySelector('.sc-card')?.getClientRects().length &&
          !!s.build.unitTiles.querySelector('[data-empty="true"]')?.getClientRects().length &&
          !!s.dossier.fields.getClientRects().length
        );
      };
      const started = game.view.zoom < 1 && game.view.dir === 1,
        loading = game.surfaceCommand.loading || !!game.surfaceCommand.field;
      const steps = [];
      while (game.view.zoom < 1 && performance.now() - start < 9000) {
        steps.push([game.view.zoom, Number(game.surfaceCommand.root.style.opacity)]);
        await new Promise(requestAnimationFrame);
      }
      const immediate = ready(),
        commandMs = Math.round(performance.now() - start),
        first = await new Promise(done => requestAnimationFrame(() => done({ ready: ready(), ms: Math.round(performance.now() - start) })));
      while (!ready() && performance.now() - start < 3200) await new Promise(requestAnimationFrame);
      return {
        started,
        loading,
        flightFrames: steps.length,
        fading: steps.some(([z, a]) => z > 0.05 && z < 0.95 && a > 0 && a < 1),
        immediate,
        commandMs,
        first,
        ready: ready(),
        ms: Math.round(performance.now() - start),
        field: !!game.surfaceCommand.field
      };
    }, world.index);
    console.log(world.name, JSON.stringify(sample), 'held TED requests:', held);
    assert(
      sample.started && sample.loading && sample.flightFrames > 1 && sample.fading,
      'fly from the galaxy while the actual TED loads and the command frame fades in'
    );
    // Measure the visible physical disk, not a DOM rectangle or the map's origin.
    const disk = async early =>
      frame.evaluate(async early => {
        const T = await import('three'),
          s = game.surfaceCommand,
          scene = early ? s.opening.scene : s.field.globe.body,
          cam = early ? s.opening.camera : s.field.camera;
        scene.updateWorldMatrix(true, true);
        let mesh;
        scene.traverseVisible(m => {
          if (m.isMesh && m.material.userData.planet && !m.material.transparent) mesh = m;
        });
        if (!mesh) throw Error('missing mounted planet shell');
        const pos = mesh.geometry.attributes.position,
          v = new T.Vector3(),
          b = new T.Box3();
        for (let i = 0; i < pos.count; i++) b.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).project(cam));
        const c = b.getCenter(v);
        return { x: c.x, y: c.y, height: b.max.y - b.min.y };
      }, early);
    let firstDisk;
    try {
      if (!process.env.SURFACE_COLD) {
        await frame.waitForFunction(() => game.surfaceCommand.opening.source && !game.surfaceCommand.field && game.view.zoom===1 && !getComputedStyle(document.querySelector('#view')).filter.includes('blur'));
        firstDisk = await disk(true);
        assert(Math.hypot(firstDisk.x, firstDisk.y) < 0.025, 'the cold camera faces the physical body');
      }
      assert(sample.immediate || sample.first.ready, 'strategic controls are usable at arrival without awaiting the TED');
      const root = f.getByRole('region', { name: 'Surface command' });
      if (!process.env.SURFACE_COLD) {
        const source=root.locator('.sc-garrison [data-empty="false"]').first(), vacant=root.locator('.sc-garrison [data-empty="true"]').last();
        const slot=Number(await vacant.getAttribute('data-unit-slot'));
        await source.click(); await vacant.click();
        assert(await frame.evaluate(slot=>!game.surfaceCommand.field && !game.surfaceCommand.zoomTarget && game.surfaceCommand.planet.garrison.some(u=>u.guiIndex===slot),slot),'roster reorder requires no TED markers');
      }
      await root.locator('[data-unit-slot][data-empty="true"]').first().click();
      assert(await root.locator('.sc-catalog-title').filter({ hasText: 'Build units' }).isVisible());
      assert(await root.locator('.sc-build-cards [data-build]').count());
      assert(await frame.evaluate(() => game.surfaceCommand.planet.production.ground.length === 0));
      if (!process.env.SURFACE_COLD) assert(!sample.field, 'the real command controls did not wait for map I/O');
    } finally {
      gate.resolve();
    }
    await frame.waitForFunction(() => game.surfaceCommand.field?.printKind === 'relief' && !game.surfaceCommand.field.exposures, null, { polling: 50, timeout: 60000 });
    await frame.waitForFunction(() => game.surfaceCommand.field?.globe.source && !document.body.classList.contains('surface-art-pending'));
    const fullDisk = await disk(false);
    if (firstDisk)
      for (const k of ['x', 'y', 'height']) assert(Math.abs(firstDisk[k] - fullDisk[k]) < 0.015, `no cold-to-final change in ${k}`);
    assert(
      await f.locator('.sc-catalog-title').filter({ hasText: 'Build units' }).isVisible(),
      'loading terrain must not dismiss the catalog'
    );
    assert(
      await frame.evaluate(() => {
        const s = game.surfaceCommand,
          p = s.planet,
          field = s.field,
          other = game.galaxy.planets.find(x => x !== p && x.owner === game.me && !x.background && !x.destroyed);
        game.zoomIn(other.index);
        if (s.planet !== other) return false;
        game.zoomIn(p.index);
        return s.field === field && s.field.printKind === 'relief' && !s.field.exposures;
      }),
      'switching away and back reuses the completed terrain on the activation event'
    );
    await frame.evaluate(() => game.zoomOut());
    await frame.waitForFunction(() => game.view.zoom === 0);
    const ringed = await frame.evaluate(() => {
      const p = game.galaxy.planets.find(p => p.owner === game.me && /geonosis/i.test(p.name));
      game.select(p.index);
      return p.index;
    });
    await frame.waitForFunction(() => game.surfaceCommand.warm?.field?.detailReady, null, { polling: 50, timeout: 60000 });
    assert(
      await frame.evaluate(i => {
        const s = game.surfaceCommand,
          f = s.warm.field;
        game.zoomIn(i);
        return s.field === f && game.view.dir === 1 && !document.body.classList.contains('surface-art-pending');
      }, ringed),
      'prepared first visit has its finished field immediately'
    );
    await frame.waitForFunction(() => game.view.zoom === 1 && !!game.surfaceCommand.field?.globe.source);
    const ring = await disk(false);
    assert(Math.hypot(ring.x, ring.y) < 0.025 && Math.abs(ring.height - fullDisk.height) < 0.025, 'rings do not alter the planet framing');
    console.log('Verified native fly-in, HUD fade, map loading during approach and registered cold, detailed and preloaded ringed globes.');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
