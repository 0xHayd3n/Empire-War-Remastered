// Mounted Fiber check: a vehicle wreck has been archived (render-only pose, no
// Rapier bodies). A later projectile crater lowers the drawn terrain under one of
// its pieces. The piece must not stay frozen in the air above the new floor.
//
//   node tools/check-wreck-crater-reseat.cjs
//
// The crater is published through LandScars.apply, the same path an impact uses,
// and the layer is stepped directly while the battle is frozen. Before the fix the
// archived originals keep their floating height; after it the affected pieces
// regain bodies, fall onto the cratered ground and settle back into the archive.
const assert = require('node:assert/strict');
const { launchBrave } = require('./launch-mounted-brave.cjs');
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
      while (!(window.game?.world?.units?.length && window.game.vehicleWrecks && window.game.renderer?.isFiberRenderer)) {
        if (performance.now() > until) throw Error('Mounted ground offensive never reached Fiber');
        await tick();
      }
      const g = window.game,
        w = g.world,
        layer = g.vehicleWrecks,
        r = g.renderer;
      if (!(r.getContext() instanceof WebGL2RenderingContext)) throw Error('Fiber must draw on WebGL2');
      g.paused = true;

      // A real Fiber draw must reach the canvas while we inspect the layer.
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

      const u = w.units.find(x => !x.dead && x.kind === 'VEHICLE' && !x.foot && !x.structure && x.inst);
      if (!u) throw Error('No live vehicle to wreck');
      w.hurt(u, 1e9, null);
      if (!layer.live.some(rec => rec.u === u)) throw Error('The authored vehicle was not captured as a live wreck');
      for (let i = 0; i < 900 && layer.live.some(rec => rec.u === u); i++) layer.step(1 / 60);
      const rec =
        layer.parked.find(rec => rec.pieces.some(p => p.root.name.includes('Vehicle wreck: ' + (u.type?.name || '')))) ||
        layer.parked.find(rec => rec.pieces.length);
      if (!rec) throw Error('The wreck was not archived');
      const height = (x, y) => g.scars.visibleZ(x, y);
      const clearance = p => p.root.position.z - height(p.x, p.y);
      // Prefer a piece that was resting on the floor over one stacked on another.
      const ordered = [...rec.pieces].sort((a, b) => clearance(a) - clearance(b));
      let piece = null,
        published = false,
        floorBefore = 0,
        floorAfter = 0;
      for (const p of ordered) {
        const a = height(p.x, p.y);
        if (!g.scars.apply(p.x, p.y, { radius: 26, depth: 6 }, false)) continue;
        const b = height(p.x, p.y);
        if (a - b > 1) {
          piece = p;
          published = true;
          floorBefore = a;
          floorAfter = b;
          break;
        }
      }
      if (!piece) throw Error('No archived piece could take a published crater');
      const before = rec.pieces.map(clearance);
      const surfaceDrop = floorBefore - floorAfter;
      const pieceAt = piece.root.position.clone();

      let woke = 0;
      for (let i = 0; i < 2100; i++) {
        layer.step(1 / 60);
        woke = Math.max(woke, layer.awakeParts);
        if (i >= 2 && layer.awake.length === 0) break;
      }
      const after = rec.pieces.map(clearance);
      return {
        fiber: r.isFiberRenderer === true,
        webgl2: true,
        draws,
        maxCalls,
        framesGrew: r.fiberFrames > frames0,
        unit: u.type.name,
        pieces: rec.pieces.length,
        published,
        surfaceDrop,
        pieceDrop: pieceAt.z - piece.root.position.z,
        pieceTravel: pieceAt.distanceTo(piece.root.position),
        before,
        after,
        clearanceGain: after.map((z, i) => z - before[i]),
        pieceVisible: piece.root.parent === g.scene && piece.root.visible,
        woke,
        awakeLeft: layer.awake.length,
        parkedLeft: layer.parked.length
      };
    });
    assert.deepEqual(errors, []);
    assert.equal(report.fiber, true, 'the mounted checkout must draw with Fiber');
    assert.equal(report.webgl2, true, 'Fiber must draw on WebGL2');
    assert(report.draws > 0 && report.maxCalls > 0, 'no real Fiber draw reached the canvas');
    assert(report.framesGrew, 'the Fiber frame counter did not advance');
    assert(report.published, 'the crater fixture must publish');
    assert(report.pieceVisible, 'the archived piece must still be in the drawn scene');
    assert.ok(report.woke > 0, 'the crater must put the archived piece back into the solver');
    // A section can slide toward a rim; it need not drop the full sampled depth.
    assert.ok(report.pieceTravel > 0.2, 'the section above the crater must change its displayed position: ' + report.pieceTravel);
    assert.equal(report.awakeLeft, 0, 'the reseated hull must settle again');
    const worst = Math.max(...report.clearanceGain);
    assert.ok(worst < 2.5, `an archived piece still floats over the crater by ${worst.toFixed(2)} world units`);
    console.log(JSON.stringify(report));
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
