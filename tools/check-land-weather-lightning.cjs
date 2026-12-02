// Weather lightning is battle presentation like the rain, dust and the land
// lightning bolts beside it: it must freeze with a paused battle and slow down
// with the speed control. It advanced on wall time instead, so pausing a storm
// left the sky flashing while the weather around it stood still.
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
    await page.goto('http://127.0.0.1:8590/#endor-showers', { waitUntil: 'domcontentloaded', timeout: 60000 });
    const frame = page.frameLocator('#game');
    await frame.locator('#loading.hidden').waitFor({ state: 'attached', timeout: 180000 });
    const report = await frame.locator('body').evaluate(async () => {
      const raf = () => new Promise(requestAnimationFrame);
      const end = performance.now() + 120000;
      while ((!window.game?.world?.units?.length || window.game.warming) && performance.now() < end) await raf();
      const g = window.game,
        w = g.world;
      // The mounted Endor map authors Rain_Random, which contains real lightning phases.
      const phases = w.weather?.phases || [];
      const storm = phases.filter(p => (p.lightning || 0) > 0).sort((a, b) => b.lightning - a.lightning)[0];
      if (!storm) throw Error('The mounted map has no authored lightning phase');
      const { lighting } = await import('/js/model.js');
      // Jump to the authored storm phase the weather clock reaches on its own.
      w.weatherPhase(storm);
      g.paused = true;
      const ready = performance.now() + 5000;
      while (!g.lightningNow && performance.now() < ready) await raf();
      if (!g.lightningNow) throw Error('Weather lightning never initialised');
      const signature = () => {
        const s = g.lightningNow;
        const tint = lighting.fillColor2.value;
        return s
          ? [s.wait, s.flash, s.light ? 'lit' : 'dark', +s.step.toFixed(4), +(tint.r + tint.g + tint.b).toFixed(4)].join('|')
          : 'none';
      };
      const clock = w.time;
      const paused = [];
      for (let i = 0; i < 90; i++) {
        await raf();
        if (i % 15 === 0) paused.push(signature());
      }
      const frozen = w.time;
      g.paused = false;
      const resumed = [];
      for (let i = 0; i < 90 && new Set(resumed).size < 2; i++) {
        await raf();
        if (i % 5 === 0) resumed.push(signature());
      }
      return {
        fiber: g.renderer?.isFiberRenderer === true,
        fiberFrames: g.renderer?.fiberFrames || 0,
        webgl2: g.renderer?.getContext?.() instanceof WebGL2RenderingContext,
        map: g.map?.file || g.setup?.mapFile,
        lightning: +w.weather.lightning,
        authored: phases.length,
        storm: storm.lightning,
        clock: +clock.toFixed(3),
        frozen: +frozen.toFixed(3),
        paused,
        resumed: [...new Set(resumed)]
      };
    });
    assert.equal(report.fiber, true, 'The mounted window must use the Fiber renderer');
    assert.ok(report.fiberFrames > 0, 'Genuine Fiber draws: ' + report.fiberFrames);
    assert.equal(report.webgl2, true, 'Fiber must be drawing through WebGL2');
    assert.ok(report.authored > 0 && report.storm > 0, 'The map authors a real lightning phase: ' + JSON.stringify(report));
    assert.equal(report.frozen, report.clock, 'The paused battle clock did not advance');
    assert.equal(new Set(report.paused).size, 1, 'No new lightning while the battle clock is paused: ' + JSON.stringify(report.paused));
    assert.ok(report.resumed.some(s => s !== report.paused[0]), 'Lightning resumes with the battle: ' + JSON.stringify(report.resumed));
    assert.deepEqual(errors, [], 'No page or shader errors');
    console.log(JSON.stringify({ ...report, errors }));
  } finally {
    await page.close().catch(() => {});
    await browser.close().catch(() => {});
  }
})();
