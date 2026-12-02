// Mounted Fiber check: the land particle dispatch behind unit damage smoke, crash
// explosions and corpse end effects must not announce a unit through shroud.
//
//   node tools/check-land-fx-dispatch-fog.cjs
//
// A ready emitter is dispatched once in a visible cell (the positive control) and
// once under the real viewFogged fixture (the same cells the sight pass fills). The
// control must create a particle system; the fogged dispatch must not. The scrolled
// terrain scorch is a decal and is intentionally left to the fog overlay.
const assert = require('node:assert/strict');
const { launchBrave } = require('C:/Users/haydo/.pi/agent/skills/agent-browsers/browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

const ORIGIN = 'http://127.0.0.1:8590/';
(async () => {
  const browser = await launchBrave({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (/Shader Error|INVALID_OPERATION|GPUValidationError|Error while/i.test(m.text())) errors.push(m.text().slice(0, 400));
    });
    await useCheckout(page, { fiber: true });
    await page.goto(ORIGIN + '#ground-offensive');
    const frame = page.frameLocator('#game').locator('body');
    const report = await frame.evaluate(async () => {
      const tick = () => new Promise(requestAnimationFrame);
      const until = performance.now() + 120000;
      while (!(window.game?.world?.units?.length && window.game.renderer?.isFiberRenderer)) {
        if (performance.now() > until) throw Error('Mounted ground offensive never reached Fiber');
        await tick();
      }
      const g = window.game,
        w = g.world,
        fx = g.fx,
        r = g.renderer;
      if (!(r.getContext() instanceof WebGL2RenderingContext)) throw Error('Fiber must draw on WebGL2');
      g.paused = true;

      const draw = r.render;
      let draws = 0,
        maxCalls = 0;
      r.render = function (...args) {
        const out = draw.apply(this, args);
        draws++;
        maxCalls = Math.max(maxCalls, this.info?.render?.calls || 0);
        return out;
      };
      const frames0 = r.fiberFrames;
      const start = performance.now();
      while ((performance.now() - start < 1200 || draws === 0) && performance.now() < until) await tick();
      r.render = draw;

      let file = [...(fx.sent || [])].find(k => fx.state(k) === 'ready');
      if (!file) {
        const { db } = await import('/js/gamedata.js');
        for (const t of db.types.values()) {
          const e = t.str('Projectile_Combat_Mod_Effect');
          const m = e && db.type(e)?.str('Land_Model_Name');
          if (m && /\.alo$/i.test(m)) {
            file = m;
            break;
          }
        }
      }
      if (!file) throw Error('No loadable land emitter');
      while (fx.state(file) !== 'ready' && performance.now() < until) await tick();
      const u = w.units.find(x => !x.dead && x.holder);
      if (!u) throw Error('No live land unit');
      const x = u.x,
        y = u.y,
        z = u.z || 0;

      // Positive control: the same dispatch in a visible cell must spawn.
      w.viewSide = undefined;
      const visibleId = fx.nextId;
      w.onFx(file, x, y, z);
      await new Promise(done => setTimeout(done, 250));
      const spawnedVisible = fx.nextId > visibleId;

      // Real shroud predicate: cells entirely outside the map are fogged.
      w.viewSide = g.me;
      w.fowCell ||= 15;
      w.fowRegrow ||= 6;
      const saved = w.viewCells;
      w.viewCells = { all: false, x0: 1e6, y0: 1e6, w: 1, h: 1, at: new Float32Array(1) };
      const fogged = w.viewFogged(x, y);
      const fogId = fx.nextId;
      w.onFx(file, x, y, z);
      await new Promise(done => setTimeout(done, 250));
      const spawnedFogged = fx.nextId > fogId;

      let drawsWhileFogged = 0;
      r.render = function (...args) {
        drawsWhileFogged++;
        return draw.apply(this, args);
      };
      const t0 = performance.now();
      while ((performance.now() - t0 < 900 || drawsWhileFogged === 0) && performance.now() < until) await tick();
      r.render = draw;
      const framesAfter = r.fiberFrames;
      w.viewCells = saved;
      w.viewSide = undefined;
      return {
        fiber: r.isFiberRenderer === true,
        webgl2: true,
        draws,
        maxCalls,
        framesGrew: framesAfter > frames0,
        drawsWhileFogged,
        file,
        fogged,
        spawnedVisible,
        spawnedFogged,
        unit: u.type.name
      };
    });
    assert.deepEqual(errors, []);
    assert.equal(report.fiber, true, 'the mounted checkout must draw with Fiber');
    assert.equal(report.webgl2, true, 'Fiber must draw on WebGL2');
    assert(report.draws > 0 && report.maxCalls > 0, 'no real Fiber draw reached the canvas');
    assert(report.framesGrew, 'the Fiber frame counter did not advance');
    assert.equal(report.spawnedVisible, true, 'the visible positive control must dispatch particles');
    assert.equal(report.fogged, true, 'the fixture must actually fog the point');
    assert.equal(report.spawnedFogged, false, 'a fogged land FX dispatch must not spawn visible particles');
    console.log(JSON.stringify(report));
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
