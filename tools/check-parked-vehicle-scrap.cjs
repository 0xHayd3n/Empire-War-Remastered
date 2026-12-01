'use strict';
// Isolated mounted acceptance for parked 'Death debris' terrain clearance.
//
// Scope: test asset only. It reads the already-running mounted Universal window
// (http://127.0.0.1:8590/), substitutes this checkout's client via
// useCheckout({fiber:true}), opens the pinned stock Tatooine wreck battle and
// records a controlled additive-fallback scrap on the real battle terrain.
//
// It never writes the checkout, the profile, the Workshop library or a save.
// Run with: node tools/check-parked-vehicle-scrap.cjs
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');

const HOST = process.env.SWR_HOST || 'http://127.0.0.1:8590/';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await useCheckout(page, { fiber: true });
    await page.goto(`${HOST}#vehicle-wrecks`);
    const frame = page.frameLocator('#game');
    await frame.locator('#loading.hidden').waitFor({ state: 'attached', timeout: 180000 });
    const report = await frame.locator('body').evaluate(async () => {
      const until = performance.now() + 150000;
      while (
        (!window.game?.vehicleWrecks || !window.game?.terrain || window.game.warming || !window.game.world?.units?.length) &&
        performance.now() < until
      )
        await new Promise(r => setTimeout(r, 100));
      const g = window.game,
        layer = g?.vehicleWrecks;
      if (!layer) throw Error('No Rapier wreck layer: ' + document.body.innerText.slice(-600));
      const canvas = document.querySelector('canvas');
      const gl = canvas?.getContext('webgl2');
      const renderer = g.renderer?.renderer || g.renderer;
      const frames0 = renderer.fiberFrames || 0;
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const frames1 = renderer.fiberFrames || 0;
      const armor = g.world.units.filter(u => /^(AT_ST_Walker|T2B_Tank)$/i.test(u.type.name) && !u.dead);
      const centre = armor.reduce((a, u) => ({ x: a.x + u.x / armor.length, y: a.y + u.y / armor.length }), { x: 0, y: 0 });

      // Smallest drawn clearance of every posed vertex against the terrain the
      // layer itself uses, mirroring the focused regression.
      const measure = root => {
        root.updateMatrixWorld(true);
        const attr = root.geometry.attributes.position,
          v = root.position.clone();
        let min = Infinity;
        for (let i = 0; i < attr.count; i++) {
          v.fromBufferAttribute(attr, i);
          root.localToWorld(v);
          min = Math.min(min, v.z - layer.height(v.x, v.y));
        }
        return min;
      };

      const runs = [];
      const offsets = [
        [40, 40],
        [-60, 25],
        [10, -70]
      ];
      for (const [dx, dy] of offsets) {
        const x = centre.x + dx,
          y = centre.y + dy;
        if (layer.fogged(x, y)) continue;
        const before = layer.parked.length,
          framesBefore = renderer.fiberFrames || 0;
        const emitted = layer.presentDeath({ kind: 'VEHICLE', x, y, z: layer.height(x, y), heading: 0, visualRadius: 28 });
        if (!emitted) {
          runs.push({ x, y, emitted: false });
          continue;
        }
        for (let i = 0; i < 240 && layer.parked.length === before; i++) layer.step(1 / 60);
        const rec = layer.parked.at(-1);
        if (!rec || layer.parked.length === before) {
          runs.push({ x, y, emitted: true, parked: false });
          continue;
        }
        const root = rec.pieces[0].root;
        root.updateMatrixWorld(true);
        await new Promise(r => requestAnimationFrame(r));
        runs.push({
          x,
          y,
          emitted: true,
          parked: true,
          name: root.name,
          drawn: root.parent === g.scene && root.visible,
          centre: [root.position.x, root.position.y, root.position.z].map(n => +n.toFixed(4)),
          recXY: [rec.x, rec.y].map(n => +n.toFixed(4)),
          terrainAtCentre: +layer.height(rec.x, rec.y).toFixed(4),
          minClearance: +measure(root).toFixed(6),
          scale: root.scale.toArray().map(n => +n.toFixed(3)),
          quaternion: root.quaternion.toArray().map(n => +n.toFixed(4)),
          fibreFramesAfterPark: (renderer.fiberFrames || 0) - framesBefore,
          live: layer.live.length,
          bodies: layer.world.bodies.len(),
          colliders: layer.world.colliders.len(),
          residue: layer.residue.pieces.length
        });
      }
      return {
        map: g.map?.file,
        mode: g.setup?.mode,
        instant: !!g.setup?.instant,
        paused: !!g.paused,
        units: armor.map(u => u.type.name),
        gl: gl ? { webgl2: true, version: gl.getParameter(gl.VERSION), renderer: gl.getParameter(gl.RENDERER) } : { webgl2: false },
        fiber: renderer.isFiberRenderer === true,
        fiberFrames: frames1,
        framesAdvanced: frames1 - frames0,
        centre,
        runs
      };
    });
    // Live draw evidence: leave the paused setup through the real P binding and
    // confirm the Fiber renderer actually draws frames with the parked scrap
    // still parented and visible in the battle scene.
    await frame.locator('canvas').first().evaluate(c => c.ownerDocument.defaultView.focus());
    await page.keyboard.press('p');
    const live = await frame.locator('body').evaluate(async () => {
      const g = window.game,
        layer = g.vehicleWrecks,
        renderer = g.renderer?.renderer || g.renderer;
      const until = performance.now() + 45000;
      while ((renderer.fiberFrames || 0) < 3 && performance.now() < until) await new Promise(r => setTimeout(r, 100));
      const measure = root => {
        root.updateMatrixWorld(true);
        const attr = root.geometry.attributes.position,
          v = root.position.clone();
        let min = Infinity;
        for (let i = 0; i < attr.count; i++) {
          v.fromBufferAttribute(attr, i);
          root.localToWorld(v);
          min = Math.min(min, v.z - layer.height(v.x, v.y));
        }
        return min;
      };
      return {
        paused: !!g.paused,
        fiberFrames: renderer.fiberFrames || 0,
        time: +g.world.time.toFixed(3),
        debris: layer.parked
          .filter(rec => rec.pieces[0]?.root.name === 'Death debris')
          .map(rec => {
            const root = rec.pieces[0].root;
            return {
              inScene: root.parent === g.scene,
              visible: root.visible,
              minClearance: +measure(root).toFixed(6),
              centre: [root.position.x, root.position.y, root.position.z].map(n => +n.toFixed(4))
            };
          })
      };
    });
    report.live = live;
    await page.screenshot({ path: process.env.SCRAP_SHOT || 'parked-scrap-mounted.png' });
    console.log(JSON.stringify(report, null, 1));
    assert.deepEqual(errors, []);
    assert.equal(report.mode, 'land');
    assert.equal(report.instant, true, 'the pinned wreck battle should start instantly');
    assert.equal(report.paused, true, 'the controlled run stays in the paused setup');
    assert.ok(/Tatooine/i.test(report.map || ''), 'pinned Tatooine battle, got ' + report.map);
    assert.equal(report.fiber, true, 'the mounted window must use the Fiber renderer');
    assert.equal(report.gl.webgl2, true, 'the Fiber canvas must hold a WebGL2 context: ' + JSON.stringify(report.gl));
    assert.equal(report.runs.filter(r => r.parked).length, 3, 'three controlled fallback scraps must park');
    for (const r of report.runs) {
      assert.ok(r.minClearance > -0.05, `scrap at ${r.x},${r.y} is buried (min=${r.minClearance})`);
      assert.ok(Math.abs(r.minClearance) < 0.05, `scrap at ${r.x},${r.y} must touch the terrain (min=${r.minClearance})`);
      assert.ok(r.drawn, 'the parked scrap must stay drawn in the scene');
      assert.equal(r.residue, 0, 'the live fragment must be released');
      assert.equal(r.bodies, 0, 'no native bodies may survive parking');
    }
    assert.equal(live.paused, false, 'the real P binding must start the battle');
    assert.ok(live.fiberFrames >= 3, 'Fiber must draw live frames: ' + live.fiberFrames);
    assert.equal(live.debris.length, 3, 'all controlled scraps must survive to the live frames');
    for (const d of live.debris) {
      assert.ok(d.inScene && d.visible, 'the parked scrap must stay in the drawn scene');
      assert.ok(Math.abs(d.minClearance) < 0.05, `live scrap clearance degraded (min=${d.minClearance})`);
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
