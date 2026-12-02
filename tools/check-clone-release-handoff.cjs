// Mounted regression: one render frame that spans the authored DIE hide key must still
// hand the visible hull to SpaceWrecks instead of hiding it before the spawn. The fixture
// uses a synthetic terminal-key clip in a real stock FoC Abregado Rae battle, so the
// capture runs the live Fiber/WebGL2 renderer, real SpaceWrecks/Rapier and real AnimState.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');
const startFleet = require('./mounted-space-roster.cjs');
const { readBattle } = require('./check-fiber-mod-orbits.cjs');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 700 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(160000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await useCheckout(page, { fiber: true });
    await page.goto(process.env.EW_BASE || 'http://127.0.0.1:8590/');
    const frame = page.frameLocator('#game');
    await frame.locator('[data-id="TITLE_PLAY"]').waitFor();
    await startFleet(frame, 8);
    const run = frame.locator('body');
    const report = await run.evaluate(async () => {
      const wait = () => new Promise(r => setTimeout(r, 100)),
        start = performance.now();
      while (!(window.game?.renderer?.spaceWrecks && game.world?.time > 6)) {
        if (performance.now() - start > 140000) throw Error('No mounted battle');
        await wait();
      }
      const T = await import('three'),
        { AnimState, getALA, animName } = await import('/js/ala.js'),
        { releaseTime } = await import('/js/game/wreck-skin.js'),
        { db } = await import('/js/gamedata.js'),
        g = game,
        r = g.renderer,
        wrecks = r.spaceWrecks,
        w = g.world;
      g.paused = true;
      // Authored stock data: does any real space DIE clip end on hide keys like the fixture?
      let closed = 0,
        scanned = 0,
        example = null;
      for (const t of db.types.values()) {
        const file = t.str('Space_Model_Name'),
          clip = file && getALA(animName(file, 'DIE'));
        if (!clip) continue;
        scanned++;
        const last = clip.frames - 1,
          hides = clip.tracks.some(
            tr => tr.vis && !((tr.vis[last >> 3] >> (last & 7)) & 1) && !((tr.vis[(last - 1) >> 3] >> ((last - 1) & 7)) & 1)
          );
        if (hides) {
          closed++;
          example ||= `${file}: ${clip.frames}f@${clip.fps}`;
        }
      }
      const clip = {
        frames: 61,
        fps: 30,
        duration: 2,
        tracks: [{ index: 0, name: 'Hull', offset: [0, 0, 0], vis: Uint8Array.of(255, 255, 255, 255, 255, 255, 255, 7) }]
      };
      const framesNow = () => r.renderer.fiberFrames || 0;
      const drawn0 = framesNow();
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
      const drawFrames = framesNow() - drawn0;
      const livePieces = wrecks.pieces.length;
      if (livePieces > 56) throw Error('No section capacity for the fixture: ' + livePieces);
      const runCase = dts => {
        const holder = new T.Group(),
          root = new T.Group(),
          hull = new T.Group(),
          geo = new T.BoxGeometry(36, 8, 5),
          mat = new T.MeshBasicMaterial({ color: 0x8a9bb0 });
        hull.name = 'Hull';
        hull.add(new T.Mesh(geo, mat));
        root.add(hull);
        holder.add(root);
        holder.position.set(w.min.x + 40, w.min.y + 40, 0);
        r.scene.add(holder);
        const inst = { root, bones: [hull], boneByName: new Map(), skins: [], syncFromBones: () => root.updateWorldMatrix(true, true) },
          state = new AnimState(inst, clip, { time: 1.88 });
        state.step(0);
        const clone = {
          holder,
          inst,
          state,
          proxies: [],
          age: 1.88,
          limit: 3,
          path: null,
          flight: { x: 0, y: 0, z: 0 },
          releaseAt: releaseTime(state),
          radius: 24
        };
        const base = wrecks.pieces.length,
          saved = r.clones;
        r.clones = [clone];
        for (const dt of dts) r.updateClones(dt);
        const out = {
          pieces: wrecks.pieces.length - base,
          clones: r.clones.length,
          age: +clone.age.toFixed(6),
          time: state.time,
          done: state.done,
          detached: clone.detached === true,
          holderVisible: clone.holder.visible,
          hullVisible: hull.visible,
          releaseAt: clone.releaseAt
        };
        r.clones = saved;
        const mine = wrecks.pieces.slice(base),
          at = mine.map(p => p.obj.position.clone());
        out.attached = mine.length > 0 && mine.every(p => p.obj.parent === r.scene);
        out.meshes = mine.reduce((n, p) => n + p.obj.children.length, 0);
        for (let i = 0; i < 30; i++) wrecks.step(1 / 60);
        out.drift = mine.map((p, i) => +p.obj.position.distanceTo(at[i]).toFixed(2));
        while (wrecks.pieces.length > base) wrecks.remove(wrecks.pieces.length - 1);
        if (holder.parent === r.scene) r.scene.remove(holder);
        geo.dispose();
        mat.dispose();
        return out;
      };
      const fine = runCase(Array(13).fill(0.01)),
        coarse = runCase([0.13]);
      return {
        edition: (await import('/js/edition.js')).edition(),
        map: g.setup.mapFile,
        units: w.units.length,
        fiber: r.renderer.isFiberRenderer === true,
        webgl2: r.renderer.getContext() instanceof WebGL2RenderingContext,
        fiberFrames: framesNow(),
        drawFrames,
        livePieces,
        stockClosedClips: { scanned, closed, example },
        fine,
        coarse
      };
    });
    const pin = await readBattle(page.frames().find(f => f.parentFrame() === page.mainFrame()));
    console.log({ pin, ...report });
    assert.equal(pin.map, report.map, 'Fixture ran on the recorded stock map');
    assert.equal(report.edition, 'foc');
    assert.equal(report.map, '_Space_Planet_AbregadoRae_01.ted');
    assert.equal(report.fiber, true, 'the mounted battle must run on Fiber');
    assert.equal(report.webgl2, true, 'the live renderer context must be WebGL2');
    assert(report.drawFrames > 0, 'Fiber must draw real frames: ' + report.drawFrames);
    assert.equal(report.fine.releaseAt, 1.9);
    for (const [label, row] of [
      ['fine', report.fine],
      ['coarse', report.coarse]
    ]) {
      assert.equal(row.pieces, 3, label + ': three sections captured');
      assert.equal(row.detached, true, label + ': one-time handoff marked');
      assert.equal(row.holderVisible, false, label + ': debris replaced the clone art');
      assert.equal(row.hullVisible, false, label + ': terminal keys still hide the hull');
      assert.equal(row.attached, true, label + ': sections are attached scene renderables');
      assert(row.meshes >= 3, label + ': captured meshes: ' + row.meshes);
      assert(
        row.drift.every(d => d > 0),
        label + ': sections moved on real bodies: ' + row.drift
      );
      assert(row.done && row.time > 1.999, label + ': clip advanced to its end');
    }
    assert.equal(report.coarse.age, 2.01);
    assert(Math.abs(report.coarse.time - report.fine.time) < 1e-9, 'coarse frame ends where fine frames end');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
