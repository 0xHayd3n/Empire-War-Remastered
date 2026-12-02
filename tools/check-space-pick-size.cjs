// The screen circle used by space picking, hover retention and the corner marks must cover the
// pixels a ship actually occupies. Perspective size depends on view depth, so an off-axis ship
// near the screen edge (a 40-degree bearing here) is drawn larger than its straight-line
// distance suggests; a distance-based radius leaves its outer hull unclickable.
const assert = require('node:assert/strict');
const { launchBrave, useReviewCheckout } = require('./review-tactical-brave.cjs');

(async () => {
  const brave = await launchBrave({ headless: true });
  try {
    const page = await (await brave.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })).newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await useReviewCheckout(page);
    await page.goto('http://127.0.0.1:8590/');
    const frame = page.frameLocator('#game');
    await frame.locator('[data-id="TITLE_PLAY"]:visible').waitFor({ timeout: 120000 });
    await require('./mounted-space-roster.cjs')(frame, 30);
    const out = await frame.locator('body').evaluate(async () => {
      const tick = () => new Promise(requestAnimationFrame);
      const deadline = performance.now() + 180000;
      while (!(window.game?.world?.time > 6 && game.ui && game.world.units.length)) {
        if (performance.now() > deadline) return { failed: 'no live space battle' };
        await tick();
      }
      const g = game,
        w = g.world,
        ui = g.ui,
        cam = g.renderer.camera;
      g.paused = true;
      await tick();
      const { Vector3 } = await import('three');
      const right = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
      const rows = [];
      for (const e of w.selectablesInto([])) {
        if (e.isPad || e.dead || e.hyper) continue;
        const at = ui.iconAt(e);
        const p = ui.screenOf(e, {});
        if (p.behind || p.x < 0 || p.y < 0 || p.x > innerWidth || p.y > innerHeight) continue;
        const centre = new Vector3(at.x, at.y, at.z);
        const edge = centre
          .clone()
          .addScaledVector(right, e.isSquad ? 80 : e.visualRadius)
          .project(cam);
        const radius = Math.max(12, Math.abs(edge.x - centre.project(cam).x) * g.renderer.width * 0.5);
        const pick = ui.screenRadius(e);
        rows.push({ name: e.type?.name, pick: Math.round(pick), projected: Math.round(radius), ratio: +(pick / radius).toFixed(3) });
      }
      rows.sort((a, b) => a.ratio - b.ratio);
      const r = g.renderer.renderer;
      const fiber =
        r.isFiberRenderer === true && r.getContext() instanceof WebGL2RenderingContext && r.fiberFrames > 0 && r.info.render.calls > 0;
      return { n: rows.length, worst: rows.slice(0, 5), min: rows[0]?.ratio ?? null, fiber };
    });
    if (out.failed) throw Error(out.failed);
    console.log('on-screen selectables', out.n, 'worst pick/projected ratio', out.min, JSON.stringify(out.worst.slice(0, 3)));
    assert(out.fiber, 'The mounted window must draw on the default Fiber renderer');
    assert(out.n >= 8, 'Expected on-screen space selectables');
    // Allow a pixel of rounding at the 12px floor; the base build measures 0.79 at the edge.
    assert(out.min >= 0.9, 'The pick circle must cover the projected radius of the ship');
    assert.deepEqual(errors, []);
    console.log('PASS: space pick circle matches the projected ship radius for on-screen ships at every bearing');
  } finally {
    await brave.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
