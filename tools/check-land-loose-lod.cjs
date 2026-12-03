// Mounted check: a loose land prop must submit the topology its scenery LOD selected.
// Leg A runs a stock Endor battle through the Universal window and counts, per prop, the
// triangles LandInstances submits against the member geometry Scenery just selected.
// Leg B is a controlled mini-scene (labelled as such) on a disposable WebGL2 renderer, counting
// real renderBufferDirect submissions. Set LOOSE_BASE=<snapshot of landinstances.js> to serve an
// older module and watch the same counters keep the old merge.
const assert = require('node:assert/strict'),
  { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');
const base = process.env.LOOSE_BASE;
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } }),
      errors = [];
    p.on('pageerror', e => {
      errors.push(e.message);
      console.error(e.stack);
    });
    p.on('console', m => {
      if (m.type() === 'error') console.error(m.text());
    });
    await useCheckout(p, { fiber: true });
    if (base)
      await p.route(
        u => u.pathname === '/js/game/landinstances.js',
        route =>
          route.fulfill({
            path: base,
            headers: { 'content-type': 'text/javascript', 'cross-origin-resource-policy': 'same-origin' }
          })
      );
    await p.goto('http://127.0.0.1:8590/#endor-ultra');
    p.setDefaultTimeout(240000);
    const f = p.frameLocator('#game');
    const result = await f.locator('body').evaluate(async () => {
      const tick = () => new Promise(requestAnimationFrame),
        start = performance.now();
      while (!(window.game?.world?.time > 2)) {
        if (document.body.innerText.includes('Failed to start:') || performance.now() - start > 180000)
          throw Error('No battle: ' + document.body.innerText.slice(-500));
        await tick();
      }
      const g = game,
        w = g.world,
        T = await import('three'),
        B = g.batches;
      if (!B) throw Error('No LandInstances batch');
      g.modeSuspended = true;
      await tick();
      const backend = g.renderer?.fiberFrames > 0 ? 'fiber' : g.gpuOn ? 'webgpu' : 'webgl';
      const draw = () => {
        g.modeSuspended = false;
        g.warming = true;
        try {
          g.frame(g.last);
        } finally {
          g.modeSuspended = true;
          g.warming = false;
        }
      };
      // Per-prop submission census: pool instance deltas while LandInstances batches this prop.
      let watch = null;
      const seen = new Map(),
        putLoose = B.putLoose;
      B.putLoose = function (h) {
        if (h !== watch) return putLoose.call(this, h);
        const before = this.list.map(q => q.n),
          out = putLoose.call(this, h);
        let tris = 0;
        for (let i = 0; i < this.list.length; i++) {
          const d = this.list[i].n - before[i];
          if (d > 0) tris += (this.list[i].im.geometry.index.count * d) / 3;
        }
        const row = this.scenery.rows.get(h);
        seen.set(this.tick, {
          tris,
          level: row?.level,
          expected: h.children.reduce((n, m) => n + (m.isMesh ? m.geometry.index.count / 3 : 0), 0)
        });
        return out;
      };
      // A naturally mergeable stock prop: at least two rigid meshes sharing one material.
      const candidates = (g.props || []).filter(prop => {
        if (!prop.grp || !B.scenery.rows.has(prop.grp)) return false;
        const rows = [];
        prop.grp.traverse(m => {
          if (m.isMesh && !m.isInstancedMesh && !Array.isArray(m.material)) rows.push(m);
        });
        return rows.length >= 2 && rows.every(m => m.material === rows[0].material);
      });
      let real = null;
      if (!candidates.length) real = { skipped: 'no stock prop with a mergeable mesh group', props: (g.props || []).length };
      else {
        const prop = candidates[0],
          grp = prop.grp,
          view = g.view;
        g.following = null;
        watch = grp;
        const legs = [];
        for (const dist of [4200, 160, 160, 4200]) {
          Object.assign(view, { x: grp.position.x, y: grp.position.y, z: grp.position.z || 0, dist, pitch: 0.9, free: true, shake: 0 });
          for (let i = 0; i < 3; i++) {
            draw();
            await tick();
          }
          seen.clear();
          for (let i = 0; i < 6; i++) {
            draw();
            await tick();
          }
          legs.push({ dist, frames: [...seen.values()] });
        }
        watch = null;
        const frames = legs.flatMap(leg => leg.frames),
          stale = frames.filter(fr => fr.expected !== fr.tris),
          levels = [...new Set(frames.map(fr => fr.level))];
        real = {
          model: prop.modelFile || prop.model || null,
          meshes: grp.children.filter(m => m.isMesh).length,
          legs: legs.map(leg => ({
            dist: leg.dist,
            levels: [...new Set(leg.frames.map(fr => fr.level))],
            tris: [...new Set(leg.frames.map(fr => fr.tris))]
          })),
          levels,
          frames: frames.length,
          stale: stale.length,
          sample: stale.slice(0, 2)
        };
      }
      // Controlled mini-scene on a disposable WebGL2 renderer. Not a stock battlefield.
      const { instanceable } = await import('/js/model.js'),
        { LandScenery } = await import('/js/game/scenery-lod.js'),
        { LandInstances } = await import('/js/game/landinstances.js'),
        R = new T.WebGLRenderer({ antialias: false, alpha: false }),
        scene = new T.Scene(),
        camera = new T.PerspectiveCamera(55, 1, 1, 20000),
        mat = new T.MeshBasicMaterial();
      R.setSize(256, 256);
      R.setClearColor(0x101820);
      instanceable.add(mat);
      const high = new T.SphereGeometry(2, 16, 8),
        low = new T.SphereGeometry(2, 6, 4),
        grp = new T.Group();
      for (const x of [-2.5, 2.5]) {
        const mesh = new T.Mesh(high, mat);
        mesh.position.x = x;
        mesh.updateMatrix();
        mesh.matrixAutoUpdate = false;
        grp.add(mesh);
      }
      scene.add(grp);
      scene.updateMatrixWorld(true);
      const scenery = new LandScenery();
      scenery.register(
        [
          {
            grp,
            modelFile: 'p_fixture_tree.alo',
            inst: { model: { meshes: [] }, meshByName: new Map(), drawBox: new T.Box3().setFromObject(grp) }
          }
        ],
        true
      );
      scenery.levels.set(high, [low, low]);
      const batch = new LandInstances(scene, R, camera);
      batch.scenery = scenery;
      batch.displayHeight = 720;
      batch.readyAll();
      const submit = R.renderBufferDirect.bind(R);
      let subs = 0,
        tris = 0;
      R.renderBufferDirect = (cam, sc, geo, m, obj, group) => {
        subs++;
        tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
        return submit(cam, sc, geo, m, obj, group);
      };
      // First collect compiles the merged pool; a compiling pool falls back to member geometry.
      camera.position.z = 1000;
      camera.updateMatrixWorld(true);
      batch.collect([], null, [], camera.position, [grp]);
      batch.restore();
      batch.readyAll();
      const controlled = [],
        step = (z, label) => {
          camera.position.z = z;
          camera.updateMatrixWorld(true);
          batch.collect([], null, [], camera.position, [grp]);
          subs = 0;
          tris = 0;
          R.render(scene, camera);
          const row = scenery.rows.get(grp),
            expected = grp.children.reduce((n, m) => n + m.geometry.index.count / 3, 0);
          controlled.push({ z, step: label, level: row.level, submits: subs, tris, expected });
          batch.restore();
        };
      step(1000, 'far');
      step(15, 'pool compiling');
      batch.readyAll();
      step(15, 'close');
      step(15, 'close repeat');
      step(1000, 'far again');
      step(15, 'close again');
      R.renderBufferDirect = submit;
      R.dispose();
      return { backend, real, controlled };
    });
    console.log(JSON.stringify(result, null, 1));
    assert.deepEqual(errors, []);
    const real = result.real;
    if (!real.skipped) {
      assert(real.levels.length > 1, 'Endor legs never changed instead-of-loose scenery level');
      assert.equal(real.stale, 0, 'stock Endor submitted a stale merged topology in ' + real.stale + ' frames');
    }
    const c = result.controlled,
      at = label => c.find(fr => fr.step === label);
    assert.equal(at('far').level, 2);
    assert.equal(at('far').submits, 1);
    assert.equal(at('close').level, 0);
    assert.equal(at('close').submits, 1);
    assert.equal(at('close').tris, at('close').expected, 'close drew the old merge');
    assert.equal(at('close repeat').submits, 1);
    assert.equal(at('close repeat').tris, at('close repeat').expected);
    assert.equal(at('far again').level, 2);
    assert.equal(at('far again').submits, 1);
    assert.equal(at('far again').tris, at('far again').expected);
    assert.equal(at('close again').submits, 1);
    assert.equal(at('close again').tris, at('close again').expected);
    // While the new merge compiles the prop falls back to its selected members, never the old merge.
    assert(at('pool compiling').tris === at('pool compiling').expected, 'compiling pool submitted a stale merge');
    console.log(base ? 'RED observed with the pre-fix module' : 'PASS mounted loose LOD submissions follow the selected topology');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e.stack || e);
  process.exit(1);
});
