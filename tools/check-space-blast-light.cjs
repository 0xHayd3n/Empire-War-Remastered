// The space blast light from Cinematic Lighting (with "Explosion light on hulls"
// off) is world-space presentation like the blast field beside it: it must freeze
// while the battle is paused and fade in presentation time, never in wall time.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { useCheckout } = require('./use-checkout-universal.cjs');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/Shader Error|GL_INVALID|GPUValidationError|Error while (?:validating|parsing)/.test(m.text())) errors.push(m.text().slice(0, 300));
  });
  try {
    await useCheckout(page, { fiber: true });
    await page.goto('http://127.0.0.1:8590/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    const frame = page.frameLocator('#game');
    // Real stock Forces of Corruption Abregado Rae space battle through the Universal setup.
    await frame.locator('.title-menu [data-id="TITLE_PLAY"]').waitFor({ state: 'attached', timeout: 120000 });
    await require('./mounted-space-roster.cjs')(frame, 8);
    const report = await frame.locator('body').evaluate(async () => {
      const raf = () => new Promise(requestAnimationFrame);
      const end = performance.now() + 180000;
      while ((!window.game?.ui?.bar || !window.game?.world?.projectiles) && performance.now() < end) await raf();
      const g = window.game,
        R = g.renderer;
      const { boltLights } = await import('/js/model.js');
      const { gfx } = await import('/js/gfx.js');
      const prefs = (await import('/js/battlerealism.js')).battlePrefs(gfx);
      globalThis.extraFx = true;
      gfx.hullBlastLight = false; // This light belongs to the no-hull-light branch.
      g.paused = true;
      // Only this branch tints a blast (1, 0.7, 0.4); bolt lights use others.
      const read = () => {
        const T = boltLights.boltTint.value,
          n = boltLights.boltN.value;
        let blast = 0;
        for (let i = 0; i < n; i++) {
          const t = T[i];
          if (Math.abs(t.y - 0.7) < 0.02 && Math.abs(t.z - 0.4) < 0.02) blast = Math.max(blast, t.w);
        }
        return { lit: n, blast: +blast.toFixed(3) };
      };
      const draw = () => {
        R.render(g.world, 0, null);
        return read();
      };
      const samples = [];
      const note = tag => samples.push({ tag, ...draw(), listed: R.blasts ? R.blasts.length : 0, worldTime: +g.world.time.toFixed(3) });
      draw();
      note('paused-idle');
      R.explosion(R.rig.x, R.rig.y, 0, 260, false);
      note('paused-emit');
      await new Promise(res => setTimeout(res, 600));
      note('paused-600ms');
      g.paused = false;
      const deadline = performance.now() + 8000;
      while (R.blasts && R.blasts.length && performance.now() < deadline) await raf();
      note('resumed-expired');
      return {
        fiber: R.renderer?.isFiberRenderer === true,
        fiberFrames: R.renderer?.fiberFrames || 0,
        webgl2: R.renderer?.getContext?.() instanceof WebGL2RenderingContext,
        map: g.world?.map?.file || g.setup?.mapFile,
        samples
      };
    });
    const [idle, emit, paused, expired] = report.samples;
    assert.equal(report.fiber, true, 'The mounted window must use the Fiber renderer');
    assert.ok(report.fiberFrames > 0, 'Genuine Fiber draws: ' + report.fiberFrames);
    assert.equal(report.webgl2, true, 'Fiber must be drawing through WebGL2');
    assert.equal(idle.blast, 0, 'No blast light before the explosion');
    assert.ok(emit.blast > 2, 'The explosion lights the space around it: ' + JSON.stringify(emit));
    assert.ok(paused.blast > 2, 'The light stays lit while the battle clock is paused: ' + JSON.stringify(paused));
    assert.equal(paused.worldTime, emit.worldTime, 'The paused battle clock did not advance');
    assert.equal(paused.listed, 1, 'The blast is still pending after 600 ms of wall time');
    assert.equal(expired.blast, 0, 'The light expires after the battle resumes: ' + JSON.stringify(expired));
    assert.deepEqual(errors, [], 'No page or shader errors');
    console.log(JSON.stringify({ ...report, errors }));
  } finally {
    await page.close().catch(() => {});
    await browser.close().catch(() => {});
  }
})();
