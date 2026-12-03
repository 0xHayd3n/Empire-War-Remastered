// A shot's thickness is decided when it is fired, not on every displayed frame.
// The space beam loop re-rolled its 0.8-1.2 width jitter each render, so a bolt
// visibly pulsed in thickness during its short life and a paused bolt kept
// flickering while every other frozen element held still.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { useCheckout } = require('./use-checkout-universal.cjs');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/Shader Error|GL_INVALID|GPUValidationError|Error while (?:validating|parsing)/.test(m.text())) errors.push(m.text().slice(0, 300));
  });
  try {
    await useCheckout(page, { fiber: true });
    await page.goto('http://127.0.0.1:8590/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    const frame = page.frameLocator('#game');
    await frame.locator('.title-menu [data-id="TITLE_PLAY"]').waitFor({ state: 'attached', timeout: 120000 });
    await require('./mounted-space-roster.cjs')(frame, 8);
    const report = await frame.locator('body').evaluate(async () => {
      const raf = () => new Promise(requestAnimationFrame);
      const end = performance.now() + 180000;
      while ((!window.game?.world?.units?.length || window.game.warming) && performance.now() < end) await raf();
      const g = window.game,
        w = g.world,
        R = g.renderer;
      g.paused = true;
      w.fog = false;
      const a = w.units.find(u => !u.dead && u.player.id >= 0);
      if (!a) throw Error('No hull to fire a beam from');
      a.obj.visible = true;
      for (let i = 0; i < 3; i++) await raf();
      // One real beam event, exactly what a laser shot pushes into world.beams.
      w.beams.length = 0;
      w.beam(a, { x: a.x + 420, y: a.y + 40, z: (a.z || 0) + 10 }, [1, 1, 1], 6);
      const width = () => {
        R.render(w, 0, null);
        return R.bolts.count ? +R.bolts.a[3].toFixed(5) : null;
      };
      const frozenClock = w.time;
      const widths = [];
      for (let i = 0; i < 6; i++) widths.push(width());
      return {
        fiber: R.renderer?.isFiberRenderer === true,
        fiberFrames: R.renderer?.fiberFrames || 0,
        webgl2: R.renderer?.getContext?.() instanceof WebGL2RenderingContext,
        map: w.map?.file || g.setup?.mapFile,
        clock: +frozenClock.toFixed(3),
        frozen: +w.time.toFixed(3),
        count: R.bolts.count,
        widths
      };
    });
    assert.equal(report.fiber, true, 'The mounted window must use the Fiber renderer');
    assert.ok(report.fiberFrames > 0, 'Genuine Fiber draws: ' + report.fiberFrames);
    assert.equal(report.webgl2, true, 'Fiber must be drawing through WebGL2');
    assert.equal(report.count, 1, 'The paused beam is drawn: ' + report.count);
    assert.ok(report.widths.every(v => v > 0), 'The beam keeps its declared width: ' + JSON.stringify(report.widths));
    assert.equal(report.frozen, report.clock, 'The paused battle clock did not advance');
    assert.equal(new Set(report.widths).size, 1, 'A frozen beam keeps one thickness: ' + JSON.stringify(report.widths));
    assert.deepEqual(errors, [], 'No page or shader errors');
    console.log(JSON.stringify({ ...report, errors }));
  } finally {
    await page.close().catch(() => {});
    await browser.close().catch(() => {});
  }
})();
