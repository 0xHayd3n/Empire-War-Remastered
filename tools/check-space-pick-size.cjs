// The screen circle used by space picking, hover retention and the corner marks must cover the
// pixels a ship actually occupies. Perspective size depends on view depth, so an off-axis ship
// near the screen edge (a 40-degree bearing here) is drawn larger than its straight-line
// distance suggests; a distance-based radius leaves its outer hull unclickable.
const assert = require('node:assert/strict');
const { launchBrave } = require('C:/Users/haydo/.pi/agent/skills/agent-browsers/browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

(async () => {
  const brave = await launchBrave({ headless: true });
  try {
    const page = await (await brave.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })).newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await useCheckout(page, { fiber: true });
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
      const g = game, w = g.world, ui = g.ui, cam = g.renderer.camera;
      g.paused = true;
      await tick();
      const rows = [];
      for (const e of w.selectablesInto([])) {
        if (e.isPad || e.dead || e.hyper) continue;
        const at = ui.iconAt(e),
          m = cam.matrixWorldInverse.elements,
          depth = -(m[2] * at.x + m[6] * at.y + m[10] * at.z + m[14]);
        if (!(depth > 0)) continue;
        const p = ui.screenOf(e, {});
        if (p.behind || p.x < 0 || p.y < 0 || p.x > innerWidth || p.y > innerHeight) continue;
        const k = innerHeight / (2 * Math.tan((cam.fov * Math.PI) / 360) * depth),
          radius = Math.max(12, (e.isSquad ? 80 : e.visualRadius) * k),
          pick = ui.screenRadius(e);
        rows.push({ name: e.type?.name, squad: !!e.isSquad, depth: Math.round(depth), pick: Math.round(pick), drawn: Math.round(radius), ratio: +(pick / radius).toFixed(3) });
      }
      rows.sort((a, b) => a.ratio - b.ratio);
      return { n: rows.length, worst: rows.slice(0, 5), min: rows.length ? rows[0].ratio : null, fiber: g.renderer.renderer.isFiberRenderer === true };
    });
    if (out.failed) throw Error(out.failed);
    console.log('on-screen selectables', out.n, 'worst pick/drawn ratio', out.min, JSON.stringify(out.worst.slice(0, 3)));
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
