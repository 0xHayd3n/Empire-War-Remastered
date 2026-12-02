// Mounted Universal/Fiber check for the armor cut cooldown: a rejected projection
// must not spend the per-unit window, and the accepted cut must appear in a real
// Fiber/WebGL2 draw of a stock hull.
//
// The camera is aimed at one stock hull triangle and the world is paused, so this
// is an explicitly controlled fixture inside a mounted battle, not an observation
// of naturally occurring hull damage.
const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 700 }, reducedMotion: 'reduce' });
    const errors = [];
    page.setDefaultTimeout(160000);
    page.on('pageerror', e => errors.push(e.message));
    await require('./use-checkout-universal.cjs').useCheckout(page, { fiber: true });
    await page.goto('http://127.0.0.1:8590/');
    const frame = page.frameLocator('#game');
    await frame.locator('.title-menu [data-id="TITLE_PLAY"]').waitFor();
    await require('./mounted-space-roster.cjs')(frame, 8);
    const report = await frame.locator('body').evaluate(async () => {
      const wait = () => new Promise(r => setTimeout(r, 100)),
        start = performance.now();
      while (!(window.game?.renderer?.spaceWrecks && game.world?.time > 6)) {
        if (performance.now() - start > 140000) throw Error('No mounted space battle');
        await wait();
      }
      const T = await import('three'),
        { stockHull } = await import('/js/game/destroyer-detail.js'),
        g = game,
        w = g.world,
        view = g.renderer,
        R = view.renderer;
      g.paused = true;
      const u = w.units.find(u => u.obj?.visible && stockHull(u) && u.player === g.human);
      if (!u) throw Error('No flagship stock hull');
      const hull = stockHull(u),
        armor = view.armorDamage,
        camera = view.camera;
      if (!armor) throw Error('No live ArmorDamage');

      // One authored triangle of the stock hull, in world space.
      hull.updateWorldMatrix(true, false);
      const pos = hull.geometry.attributes.position,
        index = hull.geometry.index,
        at = new T.Vector3(),
        normal = new T.Vector3();
      for (let j = 0; j < 3; j++) at.add(new T.Vector3().fromBufferAttribute(pos, index ? index.getX(j) : j));
      at.multiplyScalar(1 / 3).applyMatrix4(hull.matrixWorld);
      const tri = new T.Triangle(
        new T.Vector3().fromBufferAttribute(pos, index ? index.getX(0) : 0).applyMatrix4(hull.matrixWorld),
        new T.Vector3().fromBufferAttribute(pos, index ? index.getX(1) : 1).applyMatrix4(hull.matrixWorld),
        new T.Vector3().fromBufferAttribute(pos, index ? index.getX(2) : 2).applyMatrix4(hull.matrixWorld)
      );
      tri.getNormal(normal);
      hull.geometry.computeBoundingSphere();
      const sphere = hull.geometry.boundingSphere.clone().applyMatrix4(hull.matrixWorld),
        radius = Math.max(8, Math.min(u.visualRadius * 0.13, 26));

      // Aim the battle camera at the plate; restore it afterwards.
      const was = camera.position.clone(),
        quat = camera.quaternion.clone(),
        dist = radius * 6;
      camera.position.copy(at).addScaledVector(normal, dist);
      camera.lookAt(at);
      camera.updateMatrixWorld(true);

      // Project the strike point to a window rectangle in the drawing buffer.
      const gl = R.getContext(),
        glW = gl.drawingBufferWidth,
        glH = gl.drawingBufferHeight,
        dpr = R.getPixelRatio(),
        ndc = at.clone().project(camera),
        cx = Math.round((ndc.x * 0.5 + 0.5) * glW),
        cy = Math.round((0.5 - ndc.y * 0.5) * glH),
        half = Math.max(6, Math.round(radius * dpr));
      const read = () => {
        const box = new Uint8Array((half * 2 + 1) * (half * 2 + 1) * 4),
          x = Math.max(0, cx - half),
          y = Math.max(0, cy - half);
        gl.readPixels(x, y, Math.min(half * 2 + 1, glW - x), Math.min(half * 2 + 1, glH - y), gl.RGBA, gl.UNSIGNED_BYTE, box);
        return { box, x, y };
      };
      const shoot = () => {
        let sample;
        const before = R.fiberFrames;
        R.fiberFrame(() => {
          view.drawNative(w, R, 0);
          sample = read();
        });
        return { sample, submitted: R.fiberFrames - before };
      };
      const diff = (a, b) => {
        let sum = 0,
          moved = 0;
        for (let i = 0; i < a.length; i += 4) {
          const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
          sum += d;
          if (d > 24) moved++;
        }
        return { mean: sum / (a.length / 4) / 3, moved: moved / (a.length / 4) };
      };
      // Does authored plate still cover the strike point? Independent of stock material side culling.
      const covers = () => {
        const p = hull.geometry.attributes.position,
          I = hull.geometry.index,
          n = I ? I.count : p.count,
          a = new T.Vector3(),
          b = new T.Vector3(),
          c = new T.Vector3(),
          bary = new T.Vector3(),
          nrm = new T.Vector3();
        for (let i = 0; i < n; i += 3) {
          a.fromBufferAttribute(p, I ? I.getX(i) : i).applyMatrix4(hull.matrixWorld);
          b.fromBufferAttribute(p, I ? I.getX(i + 1) : i + 1).applyMatrix4(hull.matrixWorld);
          c.fromBufferAttribute(p, I ? I.getX(i + 2) : i + 2).applyMatrix4(hull.matrixWorld);
          nrm.copy(b).sub(a).cross(c.clone().sub(a));
          if (Math.abs(nrm.dot(at.clone().sub(a))) > 1e-3 * nrm.length()) continue;
          if (nrm.lengthSq() < 1e-18) continue;
          T.Triangle.getBarycoord(at, a, b, c, bary);
          if (bary.x >= -1e-4 && bary.y >= -1e-4 && bary.z >= -1e-4) return true;
        }
        return false;
      };

      armor.clear();
      const drawnBefore = shoot(),
        plateBefore = covers(),
        t = w.time,
        // 60 world units beyond the hull's bounding sphere, inside a 5 unit blast.
        reject = sphere.center.clone().add(new T.Vector3(0, sphere.radius + 60, 0));
      const rejected = armor.hit(u, u.obj, reject.x, reject.y, reject.z, 5, true, t),
        afterReject = { rows: armor.rows.size, plate: covers() === plateBefore };
      const cut = armor.hit(u, u.obj, at.x, at.y, at.z, radius, true, t + 0.12),
        row = [...armor.rows.values()][0];
      const cooldown = armor.hit(u, u.obj, at.x, at.y, at.z, radius, true, t + 0.2);
      const drawnAfter = shoot(),
        plateAfter = covers();
      const pixels = diff(drawnBefore.sample.box, drawnAfter.sample.box);
      camera.position.copy(was);
      camera.quaternion.copy(quat);
      camera.updateMatrixWorld(true);
      return {
        unit: u.type?.name || 'flagship',
        fiber: R.isFiberRenderer === true && R.fiberFrames > 0,
        radius,
        rejected,
        afterReject,
        cut,
        rows: armor.rows.size,
        rowUnit: row?.u === u,
        breaches: row?.breaches,
        cooldownBlocked: cooldown === false,
        plateBefore,
        plateAfter,
        submitted: drawnBefore.submitted + drawnAfter.submitted,
        pixels,
        geometryCut: !!hull.geometry.userData?.battleCut
      };
    });
    console.log(report);
    assert.equal(report.fiber, true, 'Real Fiber/WebGL2 frames');
    assert.equal(report.rejected, false, 'Rejected projection must not cut');
    assert.deepEqual(report.afterReject, { rows: 0, plate: true }, 'Nothing changed after rejection');
    assert.equal(report.cut, true, 'Valid cut after a rejected projection must land');
    assert.equal(report.rows, 1);
    assert.equal(report.rowUnit, true);
    assert.equal(report.breaches, 1);
    assert.equal(report.geometryCut, true);
    assert.equal(report.cooldownBlocked, true, 'Per-unit success window still enforced');
    assert.ok(report.submitted >= 2, 'Both isolated draws went through fiberFrame');
    assert.equal(report.plateBefore, true, 'Authored plate covers the strike point first');
    assert.equal(report.plateAfter, false, 'Breach removed the covered plate');
    assert.ok(report.pixels.moved > 0.15 && report.pixels.mean > 4, 'Drawn hole changed the fixture pixels');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
