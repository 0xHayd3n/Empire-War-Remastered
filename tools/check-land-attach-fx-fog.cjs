// Mounted Fiber check: a projectile-mod attach effect (burning, corrosion, ...) is
// drawn on a land unit. When the owner's shroud covers that unit, its model is not
// drawn, so the attached emitter must not keep drawing either.
//
//   node tools/check-land-attach-fx-fog.cjs
//
// The shroud is set through the real LandWorld.viewFogged fixture fields (the same
// cells the sight pass fills), not by replacing the method. Before the fix the
// spawned system stays visible after the unit is fogged; after it, the system is
// suppressed while the emitter and the battle keep drawing.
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
      const gl = r.getContext();
      if (!(gl instanceof WebGL2RenderingContext)) throw Error('Fiber must draw on WebGL2');
      g.paused = true;
      // A real render must reach the Fiber canvas, not just advance a counter.
      const draw = r.render;
      let draws = 0;
      r.render = function (...args) {
        draws++;
        return draw.apply(this, args);
      };
      const frames = r.fiberFrames;
      const started = performance.now();
      while ((performance.now() - started < 1500 || draws === 0) && performance.now() < until) await tick();
      r.render = draw;

      // Use an emitter the live battle already loaded; otherwise wait for one.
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
      if (!file) throw Error('No loadable land attach emitter');
      fx.state(file);
      while (fx.state(file) !== 'ready' && performance.now() < until) await tick();
      if (fx.state(file) !== 'ready') throw Error('Attach emitter never loaded: ' + file);

      const u = w.units.find(x => !x.dead && x.inst && x.holder);
      if (!u) throw Error('No live land unit');
      const before = fx.systems.length;
      w.onAttachFx(u, file, 120);
      let handle = null;
      for (let i = 0; i < 120 && !handle; i++) {
        handle = fx.systems.slice(before).find(h => h && !h.gone);
        if (!handle) await new Promise(done => setTimeout(done, 50));
      }
      if (!handle) throw Error('Attach effect did not spawn');
      // Draw one unfogged frame: the system must be a real, visible emitter.
      fx.update(1 / 60);
      const visibleBefore = handle.visible;
      const particlesBefore = fx.total;

      // Use the real shroud predicate: cells entirely outside the map are fogged.
      w.viewSide = g.me;
      w.fowCell ||= 15;
      w.fowRegrow ||= 6;
      const saved = w.viewCells;
      w.viewCells = { all: false, x0: 1e6, y0: 1e6, w: 1, h: 1, at: new Float32Array(1) };
      const fogged = w.viewFogged(u.x, u.y);
      fx.update(1 / 60);
      const visibleWhileFogged = handle.visible;

      // Confirm the battle still draws on the same Fiber canvas while fogged.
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
        file,
        draws,
        drawsWhileFogged,
        framesGrew: framesAfter > frames,
        shattered: fogged,
        spawned: fx.systems.includes(handle),
        visibleBefore,
        particlesBefore,
        visibleWhileFogged,
        unit: u.type.name
      };
    });
    assert.deepEqual(errors, []);
    assert.equal(report.fiber, true, 'the mounted checkout must draw with Fiber');
    assert.equal(report.webgl2, true, 'Fiber must draw on WebGL2');
    assert(report.draws > 0 && report.drawsWhileFogged > 0, 'no real Fiber draw reached the canvas');
    assert(report.framesGrew, 'the Fiber frame counter did not advance');
    assert(report.spawned, 'the attach effect system must exist');
    assert.equal(report.visibleBefore, true, 'an unfogged attach effect must draw');
    assert.equal(report.shattered, true, 'the fixture must actually fog the unit');
    assert.equal(report.visibleWhileFogged, false, 'a fogged unit must not keep drawing its attach effect');
    console.log(JSON.stringify(report));
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
