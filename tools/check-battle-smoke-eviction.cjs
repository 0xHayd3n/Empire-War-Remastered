// Mounted Universal regression: a full layered-smoke pool must recycle the oldest
// live blast even after out-of-order expiries and free-slot reuse, and the
// retained plume must actually rasterize on the real Fiber renderer.
//
// Route: fresh temp Chromium profile -> http://127.0.0.1:8590/ (mounted Universal
// shell) -> checkout JS via useCheckout(..., { fiber: true }) -> stock FoC Instant
// Battle space (_Space_Planet_AbregadoRae_01.ted) -> production presentation hook
// `renderer.explosion()`, which is the only thing that emits into the game's own
// BattleSmokeVolume. Nothing here writes the mount, its metadata, a save or a
// persisted setting: `gfx.battleSmokeDepth` is toggled in memory only, and the
// profile is disposable.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const errors = [];
    page.setDefaultTimeout(120000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (
        /Shader Error|GL_INVALID|WebGL: INVALID_|GPUValidationError|Error while (parsing|validating)/i.test(m.text()) &&
        errors.length < 8
      )
        errors.push(m.text().slice(0, 800));
    });
    await useCheckout(page, { fiber: true });
    await page.goto('http://127.0.0.1:8590/');
    const ui = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_INSTANT_BATTLE_BUTTON'])
      await ui.locator(`.title-menu [data-id="${id}"]:visible`).first().click({ timeout: 120000 });
    const board = ui.locator('.op-setup');
    await board.getByRole('searchbox').fill('Abregado Rae Forces of Corruption space');
    await board.locator('[data-world="Abregado_Rae"][data-domain="space"][data-source="stock"]').first().click();
    await board.locator('.op-go:enabled').click();
    await ui.locator('#loading.hidden').waitFor({ state: 'attached' });

    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    const result = await frame.waitForFunction(
      // Past deploy settling: the capital ship that anchors the camera is
      // spawned and visible by the time the battle has run a few seconds.
      () => window.game?.renderer?.draw && game.world?.time > 6 && !game.warming,
      null,
      { timeout: 120000 }
    );

    const report = await frame.evaluate(async () => {
      const g = game,
        w = g.world,
        r = g.renderer;
      const { gfx } = await import('/js/gfx.js');
      const { lighting } = await import('/js/model.js');
      const backends = { fiber: !!r.renderer?.isFiberRenderer, webgpu: !!r.gpu, webgl: !r.renderer?.isFiberRenderer && !r.gpu };
      const edition = (await import('/js/edition.js')).edition();
      const order = (await import('/js/content.js')).loadContent().then(c => c.mods.map(m => m.workshop).reverse());

      // Suspend the simulation so no other emitter can touch the shared pool and
      // the only blasts are the controlled ones below.
      g.paused = true;
      g.modeSuspended = true;
      r.cameraOverride = null;
      w.aiSuspended = true;
      // The stock instant battle spawns its capital ships over the first seconds;
      // poll for one rather than sampling a single frame.
      const anchorFor = () =>
        w.units.find(u => !u.isFighter && u.player === g.human && !u.dead && u.obj?.visible && u.visualRadius > 150) ||
        w.units.find(u => !u.isFighter && !u.dead && u.obj?.visible && u.visualRadius > 150) ||
        w.units.find(u => !u.dead && u.obj?.visible);
      let anchor = anchorFor();
      for (let i = 0; i < 600 && !anchor; i++) {
        await new Promise(requestAnimationFrame);
        anchor = anchorFor();
      }
      if (!anchor) throw Error('No visible unit to anchor the camera and the blasts');
      Object.assign(r.rig, { x: anchor.x, y: anchor.y, z: anchor.z || 0, dist: 3750, pitch: 0.94, free: true, shake: 0 });
      r.render(w, 0);
      const camera = r.camera;
      const R = r.renderer;
      const W = R.domElement.width,
        H = R.domElement.height;
      const draw = () => r.draw(w, R, 0);
      // fiberFrame() runs the whole multi-pass draw synchronously inside one R3F
      // frame, so the framebuffer must be read in the same turn: a composited
      // WebGL buffer reads back empty once the browser has presented it.
      const shot = () => {
        draw();
        return read();
      };
      const context = () => {
        const ctx = R.getContext();
        return ctx;
      };
      const read = () => {
        const ctx = context(),
          raw = new Uint8Array(W * H * 4),
          pack = ctx.getParameter(ctx.PIXEL_PACK_BUFFER_BINDING);
        ctx.bindBuffer(ctx.PIXEL_PACK_BUFFER, null);
        try {
          ctx.readPixels(0, 0, W, H, ctx.RGBA, ctx.UNSIGNED_BYTE, raw);
        } finally {
          ctx.bindBuffer(ctx.PIXEL_PACK_BUFFER, pack);
        }
        return raw;
      };
      const changed = (a, b) => {
        let n = 0;
        for (let i = 0; i < a.length; i += 4)
          if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 6) n++;
        return n;
      };

      const original = gfx.battleSmokeDepth;
      gfx.battleSmokeDepth = true;
      try {
        // Place the controlled blasts in open space 900 units in front of the
        // anchoring hull, otherwise the cards sit inside a 321-radius destroyer and
        // depth-test away before they can prove they rasterize.
        const THREE = await import('three');
        const AX = anchor.x,
          AY = anchor.y,
          AZ = anchor.z || 0,
          toward = camera.position
            .clone()
            .sub(new THREE.Vector3(AX, AY, AZ))
            .setLength(900),
          BX = AX + toward.x,
          BY = AY + toward.y,
          BZ = AZ + toward.z;
        const at = i => [BX + i * 8, BY, BZ];
        // Eight blasts in emit order: the pool fills, then recycles its two oldest
        // slots. 1.2 s of presentation time (12 x 0.1 s, the module's own step cap)
        // then retires one plume whose seeded life is shortest, out of slot order.
        for (let i = 0; i <= 7; i++) r.explosion(...at(i), 60);
        const plume = r.blastSmoke;
        if (!plume) throw Error('explosion() did not build the production smoke pool');
        const slots = () => plume.plumes.map(p => (p.active ? Math.round((p.x - BX) / 8) : null));
        const filled = slots();
        for (let i = 0; i < 12; i++) plume.frame(0.1, camera, w, lighting.sunDir.value);
        const expired = slots();
        // Two refills reuse the freed slot(s), then two more overfill the pool.
        for (let i = 8; i <= 10; i++) r.explosion(...at(i), 60);
        const retained = slots();
        const live = retained.filter(v => v !== null).sort((a, b) => a - b);
        const drawnBefore = plume.drawn;

        // Real Fiber frame through the game's own draw path. The draw path hides the
        // pool and then re-shows it from frame(), so the baseline detaches the
        // production instance from the renderer instead of hiding it.
        const withSmoke = shot(),
          drawn = plume.drawn,
          visibleCards = plume.plumes
            .filter(p => p.active)
            .flatMap(p => p.cards)
            .filter(c => c.mesh.visible).length,
          groupVisible = plume.group.visible,
          inScene = plume.group.parent === r.scene,
          frameBytes = withSmoke.reduce((n, v, i) => n + (i % 4 === 3 && v > 8 ? 1 : 0), 0);
        r.blastSmoke = null;
        plume.hide();
        let withoutSmoke;
        try {
          withoutSmoke = shot();
        } finally {
          r.blastSmoke = plume;
        }
        const pixels = changed(withSmoke, withoutSmoke);
        shot();
        return {
          frameBytes,
          backends,
          edition,
          order: await order,
          map: g.setup.mapFile,
          stats: plume.stats(),
          filled,
          expired,
          retained,
          live,
          oldestRetained: live[0],
          evicted4: retained.includes(4),
          newestRetained: retained.includes(10),
          drawn: drawn > 0 ? drawn : drawnBefore,
          drawnBefore,
          visibleCards,
          groupVisible,
          inScene,
          pixels,
          cap: plume.stats().maxPlumes
        };
      } finally {
        gfx.battleSmokeDepth = original;
      }
    });

    console.log('mounted:', JSON.stringify(report, null, 1));
    assert.equal(report.edition, 'foc');
    assert.deepEqual(report.order, []);
    assert.equal(report.backends.fiber, true, 'real Fiber renderer, not WebGL/WebGPU');
    assert.match(report.map, /AbregadoRae/i);
    assert.deepEqual(report.filled, [6, 7, 2, 3, 4, 5], 'production pool filled then recycled its two oldest slots');
    assert.equal(report.expired.filter(v => v === null).length, 1, 'seeded lives retire one plume out of slot order');
    assert.deepEqual(report.retained, [6, 7, 9, 8, 10, 5], 'the newest blast takes the oldest live blast slot');
    assert.deepEqual(report.live, [5, 6, 7, 8, 9, 10], 'x=4 (oldest live) was evicted, x=8/9/10 retained');
    assert.equal(report.evicted4, false);
    assert.equal(report.newestRetained, true);
    assert.equal(report.stats.plumes, 6);
    assert.equal(report.stats.maxPlumes, 6, 'the six-plume cap is unchanged');
    assert.equal(report.stats.maxCards, 18);
    assert.equal(report.inScene, true, 'the production pool still lives in the real battle scene');
    assert.equal(report.groupVisible, true);
    assert.ok(report.drawn >= 3, 'a real frame drew smoke cards: ' + report.drawn);
    assert.ok(report.visibleCards >= 3, 'retained plumes have visible cards: ' + report.visibleCards);
    assert.ok(report.pixels > 0, 'the retained smoke changes real rendered pixels: ' + report.pixels);
    assert.deepEqual(errors, [], 'no renderer errors: ' + errors.join(' | '));
    console.log('mounted smoke eviction: OK');
  } finally {
    await browser.close();
  }
}

main().catch(e => {
  console.error('mounted smoke eviction: FAIL', e.message);
  process.exit(1);
});
