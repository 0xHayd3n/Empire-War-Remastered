// The projected ground blast light must follow the battle presentation clock: it
// freezes with a paused battle and fades in presentation time, like the blast
// field, the impact ring and the smoke beside it. Wall time made it vanish while
// the battle clock stood still.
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
    await page.goto('http://127.0.0.1:8590/#vehicle-wrecks', { waitUntil: 'domcontentloaded', timeout: 60000 });
    const frame = page.frameLocator('#game');
    await frame.locator('#loading.hidden').waitFor({ state: 'attached', timeout: 180000 });
    const report = await frame.locator('body').evaluate(async () => {
      const raf = () => new Promise(requestAnimationFrame);
      const end = performance.now() + 120000;
      while ((!window.game?.world?.units?.length || window.game.warming) && performance.now() < end) await raf();
      const g = window.game,
        r = g.renderer;
      globalThis.extraFx = true; // Cinematic Lighting owns this light.
      const { categoryOf, CAT } = await import('/js/game/projflight.js');
      const { db } = await import('/js/gamedata.js');
      const wanted = new Set([CAT.ROCKET, CAT.MPTL_ROCKET, CAT.MISSILE, CAT.GRENADE, CAT.BOMB]);
      let proj = null,
        def = '';
      for (const t of db.types.values())
        if (t.has?.('Projectile_Category') && wanted.has(categoryOf(t))) {
          proj = t;
          def = t.name;
          break;
        }
      if (!proj) throw Error('No rocket/grenade projectile type in the mounted data');
      // The exact uniforms the terrain fragment shader reads for ground glow.
      const glow = () => {
        const u = g.groundGlow(),
          A = u.glowAt.value,
          T = u.glowTint.value;
        let blast = 0,
          live = 0;
        for (let i = 0; i < A.length; i++) {
          if (!(A[i].w > 0)) continue;
          live++;
          if (Math.abs(A[i].w - 110) < 1) blast = Math.max(blast, T[i].w);
        }
        return { live, blast: +blast.toFixed(3) };
      };
      const draw = () => {
        g.extraBolts(g.camera);
        return glow();
      };
      const samples = [];
      const note = tag => samples.push({ tag, ...draw(), listed: g.blasts ? g.blasts.length : 0, worldTime: +g.world.time.toFixed(3) });
      g.paused = true;
      for (let i = 0; i < 3; i++) await raf();
      g.extraBolts(g.camera);
      note('paused-idle');
      g.blastAt({ ax: g.view.x, ay: g.view.y, z: undefined, w: { proj } });
      note('paused-emit');
      await new Promise(res => setTimeout(res, 400));
      note('paused-400ms');
      g.paused = false;
      const deadline = performance.now() + 6000;
      while (g.blasts && g.blasts.length && performance.now() < deadline) await raf();
      note('resumed-expired');
      return {
        fiber: r.isFiberRenderer === true,
        fiberFrames: r.fiberFrames || 0,
        webgl2: r.getContext() instanceof WebGL2RenderingContext,
        map: g.map?.file,
        def,
        samples
      };
    });
    const [idle, emit, paused, expired] = report.samples;
    assert.equal(report.fiber, true, 'The mounted window must use the Fiber renderer');
    assert.ok(report.fiberFrames > 0, 'Genuine Fiber draws: ' + report.fiberFrames);
    assert.equal(report.webgl2, true, 'Fiber must be drawing through WebGL2');
    assert.equal(idle.live, 0, 'No ground blast light before the blast');
    assert.ok(emit.blast > 1.4, 'The rocket blast lights the ground: ' + JSON.stringify(emit));
    assert.ok(paused.blast > 1.4, 'The light stays lit while the battle clock is paused: ' + JSON.stringify(paused));
    assert.equal(paused.worldTime, emit.worldTime, 'The paused battle clock did not advance');
    assert.equal(paused.listed, 1, 'The blast is still pending after 400 ms of wall time');
    assert.equal(expired.blast, 0, 'The light expires after the battle resumes: ' + JSON.stringify(expired));
    assert.equal(expired.listed, 0, 'No blast stays listed after it expired');
    assert.deepEqual(errors, [], 'No page or shader errors');
    console.log(JSON.stringify({ ...report, errors }));
  } finally {
    await page.close().catch(() => {});
    await browser.close().catch(() => {});
  }
})();
