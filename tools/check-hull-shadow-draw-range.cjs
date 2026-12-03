// Mounted WebGL2 (Fiber) check for the close hull-shadow cache and `geometry.drawRange`.
// The mount supplies game metadata and stock assets; every /js module comes from this
// checkout. Nothing installed is modified: the one drawRange/one material it touches are
// probe objects and a single disposable geometry restored before the page closes.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');

const base = process.env.HULL_SHADOW_BASE;
const url = base || 'http://127.0.0.1:8590/';
const loadTimeout = 120000;

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  const problems = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(loadTimeout);
    page.on('pageerror', e => {
      problems.push(e.message);
      console.error('page', e.message);
    });
    page.on('console', m => {
      if (/Shader Error|GL_INVALID|WebGL: INVALID_/.test(m.text())) {
        problems.push(m.text().slice(0, 800));
        console.error(m.text().slice(0, 800));
      }
    });
    if (!base) await useCheckout(page, { fiber: true });
    await page.goto(url);
    const ui = page.frameLocator('#game');
    await ui.locator('[data-id="TITLE_PLAY"]:visible').waitFor();
    const frame = () => page.frames().find(f => f.parentFrame() === page.mainFrame());
    await frame().evaluate(async () => {
      const { instantRoster, shipsOf, INSTANT_BUDGET_MAX: budget } = await import('/js/game/instantbattle.js');
      const players = ['Empire', 'Rebel'].map((faction, team) => {
        const rows = instantRoster(faction).filter(r => !r.hero);
        const sd = rows.find(r => shipsOf(r.type).some(t => /^(Generic_)?Star_Destroyer$/i.test(t.name)));
        const caps = rows.filter(r => r.cls >= 2 && r.cls <= 4 && shipsOf(r.type).every(t => !t.has('Squadron_Units')));
        const army = Array.from({ length: 8 }, (_, i) => (i === 0 && sd ? sd : caps[i % Math.min(caps.length, 3)]).name);
        return { faction, team, budget, kind: team ? 'medium' : 'you', army };
      });
      localStorage.setItem('swr-instant-setup', JSON.stringify({ turn: 0, budget, players }));
    });
    for (const id of ['TITLE_PLAY', 'IDC_INSTANT_BATTLE_BUTTON']) await ui.locator(`.title-menu [data-id="${id}"]`).click();
    const board = ui.locator('.op-setup');
    await board.getByRole('searchbox').fill('Abregado Rae Forces of Corruption space');
    await board.locator('[data-world="Abregado_Rae"][data-domain="space"][data-source="stock"]').first().click();
    await board.locator('.op-go').click();
    await ui.locator('#loading.hidden').waitFor({ state: 'attached' });
    const body = ui.locator('body');
    await body.evaluate(async () => {
      const t = performance.now();
      while (!(window.game?.world?.time > 4)) {
        if (performance.now() - t > 180000) throw Error('Battle did not start');
        await new Promise(r => setTimeout(r, 100));
      }
    });

    const report = await body.evaluate(async () => {
      const g = game,
        world = g.world,
        view = g.renderer,
        R = view.renderer,
        { HullShadow, fitHullShadow } = await import('/js/game/hullshadow.js'),
        { lighting } = await import('/js/model.js'),
        THREE = await import('three');
      if (!R.isWebGLRenderer) throw Error('Expected the WebGL2 renderer');
      if (g.setup.mapFile !== '_MP_SPACE_ABREGADO_RAE.TED' && !/abregado/i.test(g.setup.mapFile || ''))
        throw Error(`Unexpected battlefield ${g.setup.mapFile}`);
      const gl = R.getContext();
      const report = {
        map: g.setup.mapFile,
        edition: (await import('/js/edition.js')).edition(),
        mount: document.querySelector('meta[name="swr-still-scope"]')?.content,
        webgl2: gl instanceof WebGL2RenderingContext,
        glVersion: gl.getParameter(gl.VERSION),
        renderer: R.constructor.name,
        fiber: R.isFiberRenderer === true,
        fiberFrames: R.fiberFrames,
        shadowsOn: view.shadowsOn,
        synthetic: {},
        stock: {},
        census: {}
      };
      if (!report.webgl2) throw Error('No WebGL2 context');

      // ---- A. Controlled hull on the battle's real renderer and depth target. ----
      // A real Three box (12 triangles) wearing a hull-eligible material.
      const box = new THREE.BoxGeometry(8, 3, 20);
      const boxMesh = new THREE.Mesh(box, new THREE.ShaderMaterial({ uniforms: { shadowMap: { value: null } } }));
      const boxRoot = new THREE.Group();
      boxRoot.add(boxMesh);
      boxRoot.position.set(1200, -600, 0);
      const boxUnit = { obj: boxRoot };
      const probe = new HullShadow();
      // Read the real depth attachment back as plain depth values: a compare-mode
      // sampler cannot be sampled with texture2D, and the probe target is ours.
      probe.target.depthTexture.compareFunction = null;
      probe.target.depthTexture.minFilter = probe.target.depthTexture.magFilter = THREE.NearestFilter;
      const sunL = { sunDir: { value: lighting.sunDir.value.clone() } };
      const sampleDepth = () => {
        const size = probe.target.width;
        if (!window.__hullDepthProbe) {
          const scene = new THREE.Scene(),
            camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
            material = new THREE.ShaderMaterial({
              uniforms: { depth: { value: null } },
              vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
              fragmentShader:
                'uniform sampler2D depth; varying vec2 vUv; void main(){ gl_FragColor = vec4(vec3(texture2D(depth, vUv).x), 1.0); }'
            }),
            mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
          scene.add(mesh);
          const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, type: THREE.UnsignedByteType });
          window.__hullDepthProbe = { scene, camera, material, rt, buffer: new Uint8Array(size * size * 4) };
        }
        const p = window.__hullDepthProbe;
        p.material.uniforms.depth.value = probe.target.depthTexture;
        const prev = R.getRenderTarget();
        R.setRenderTarget(p.rt);
        R.render(p.scene, p.camera);
        R.readRenderTargetPixels(p.rt, 0, 0, size, size, p.buffer);
        R.setRenderTarget(prev);
        let near = 0,
          far = 0,
          min = 255,
          max = 0;
        for (let i = 0; i < p.buffer.length; i += 4) {
          const v = p.buffer[i];
          if (v >= 254) far++;
          else {
            near++;
            if (v < min) min = v;
            if (v > max) max = v;
          }
        }
        return { nearPixels: near, farPixels: far, min, max };
      };
      // The game's own hull-shadow pass is already counting depth-pass submissions; reuse
      // a wrapper on the real renderer so every probe pass is an observed GL render call.
      const pass = unit => {
        const before = probe.draws;
        const used = probe.draw(R, unit, undefined, sunL, undefined);
        return { used, rerendered: probe.draws > before };
      };
      report.synthetic.full = { ...pass(boxUnit), depth: sampleDepth() };
      report.synthetic.same = { ...pass(boxUnit), depth: sampleDepth() };
      box.setDrawRange(0, 6);
      report.synthetic.shrunk = { ...pass(boxUnit), depth: sampleDepth() };
      report.synthetic.shrunkHeld = { ...pass(boxUnit), depth: sampleDepth() };
      box.setDrawRange(0, 0);
      report.synthetic.emptied = { ...pass(boxUnit), depth: sampleDepth() };
      box.setDrawRange(0, Infinity);
      report.synthetic.restored = { ...pass(boxUnit), depth: sampleDepth() };
      probe.park();
      probe.dispose();
      delete window.__hullDepthProbe;

      // ---- B. The real stock battle hull and the game's own close-shadow target. ----
      const { gfx } = await import('/js/gfx.js');
      const { stockHull } = await import('/js/game/destroyer-detail.js');
      // Let the stock Star Destroyer leave hyperspace before looking for its close-up subject.
      const deadline = performance.now() + 180000;
      while (!world.units.some(u => stockHull(u) && !u.hyper && !u.dead && u.obj?.visible)) {
        if (performance.now() > deadline) throw Error('No arrived stock Star Destroyer in the battle');
        await new Promise(r => setTimeout(r, 200));
      }
      g.modeSuspended = true;
      await new Promise(requestAnimationFrame);
      const restorePrefs = { closeHullShadows: gfx.closeHullShadows, destroyerDetail: gfx.destroyerDetail };
      gfx.closeHullShadows = true;
      // The stock player route to close hull shadows is 'Star Destroyer close-ups' plus the
      // shadow setting; both are ordinary saved preferences, not renderer overrides.
      gfx.destroyerDetail = 'finish';
      report.shadowsOn = view.shadowsOn;
      // The close subject only exists when a hull is large on screen, so frame the biggest hulls
      // in turn until the stock battle picks one. This is a camera pose, not a renderer change.
      const rig = view.rig,
        camera = view.camera,
        pose = { x: rig.x, y: rig.y, z: rig.z, dist: rig.dist, pitch: rig.pitch, yaw: rig.yaw };
      const candidates = world.units
        .filter(u => u.obj?.visible && !u.dead && (u.visualRadius || 0) > 0)
        .sort((a, b) => (b.visualRadius || 0) - (a.visualRadius || 0))
        .slice(0, 16);
      report.candidates = candidates.length;
      for (const u of candidates) {
        Object.assign(rig, {
          x: u.x,
          y: u.y,
          z: u.z ?? 0,
          dist: Math.max(120, (u.visualRadius || 0) * 2.4),
          pitch: 0.34,
          yaw: -Math.PI / 2,
          shake: 0
        });
        rig.apply(0);
        camera.updateMatrixWorld(true);
        view.draw(world, R, 0);
        if (view.closeShadow?.focus) break;
      }
      report.closeShadowFocus = !!view.closeShadow?.focus;
      // Count every depth pass the real renderer submits for the hull-shadow camera, and the
      // triangles it actually submitted, so a "clear" is an observed GL pass, not a guess.
      const receipt = [];
      const submit = R.render;
      R.render = function (scene, camera) {
        if (view.closeShadow && scene === view.closeShadow.scene && camera === view.closeShadow.camera) {
          let triangles = 0,
            meshes = 0;
          for (const mesh of scene.children) {
            if (!mesh.visible) continue;
            meshes++;
            const range = mesh.geometry.drawRange,
              total = mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count,
              count = Math.max(0, Math.min(total, range.start + range.count) - range.start);
            triangles += Math.floor(count / 3);
          }
          receipt.push({ meshes, triangles });
        }
        return submit.call(this, scene, camera);
      };
      try {
        for (let i = 0; i < 6; i++) {
          view.draw(world, R, 0);
          await new Promise(requestAnimationFrame);
        }
        const shadow = view.closeShadow;
        if (!shadow?.focus)
          throw Error(
            `The stock battle produced no close hull shadow subject: ${JSON.stringify({
              shadowsOn: report.shadowsOn,
              candidates: report.candidates,
              destroyerLookLead: !!view.destroyerLook?.lead,
              detail: gfx.destroyerDetail,
              close: gfx.closeHullShadows,
              stockHulls: world.units.filter(u => stockHull(u)).length,
              targets: view.destroyerLook ? view.destroyerLook.slots.size : 0,
              sd: world.units
                .filter(u => stockHull(u))
                .map(u => ({
                  visible: !!u.obj?.visible,
                  dead: !!u.dead,
                  hyper: !!u.hyper,
                  construction: !!u.construction,
                  haze: u.haze?.color.w || 0,
                  model: !!u.model,
                  radius: u.visualRadius,
                  seen: world.fog && world.viewer ? !!(u.seenBy & world.viewer.bit) : null,
                  pos: [u.x, u.y, u.z || 0]
                }))
            })}`
          );
        const sources = [...shadow.meshes.keys()];
        if (!sources.length) throw Error('The stock close hull shadow cached no source meshes');
        const trianglesOf = proxies => {
          let triangles = 0;
          for (const mesh of proxies) {
            if (!mesh.visible) continue;
            const range = mesh.geometry.drawRange,
              total = mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count;
            triangles += Math.floor(Math.max(0, Math.min(total, range.start + range.count) - range.start) / 3);
          }
          return triangles;
        };
        report.stock.full = { meshes: shadow.meshes.size, triangles: trianglesOf([...shadow.meshes.values()]) };
        const original = sources.map(mesh => [mesh, { ...mesh.geometry.drawRange }]);
        // Census: what the stock battle asks of `drawRange` on its own hull meshes.
        report.census = {
          sourceMeshes: sources.length,
          distinctRanges: [...new Set(sources.map(m => `${m.geometry.drawRange.start}:${m.geometry.drawRange.count}`))],
          shortRanges: sources.filter(m => {
            const total = m.geometry.index?.count ?? m.geometry.attributes.position.count;
            return m.geometry.drawRange.start !== 0 || m.geometry.drawRange.count < total;
          }).length
        };
        // Prevalence: does this stock order shrink any hull mesh range on its own?
        let worldMeshes = 0;
        report.census.worldShortRanges = 0;
        for (const unit of world.units) {
          (unit.obj || unit.holder)?.traverseVisible(mesh => {
            if (!mesh.isMesh) return;
            worldMeshes++;
            const total = mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count,
              range = mesh.geometry.drawRange;
            if (range.start !== 0 || range.count < total) report.census.worldShortRanges++;
          });
        }
        report.census.worldMeshes = worldMeshes;
        const step = () => {
          receipt.length = 0;
          const before = shadow.draws;
          view.draw(world, R, 0);
          return { draws: shadow.draws - before, passes: receipt.slice() };
        };
        view.draw(world, R, 0);
        view.draw(world, R, 0);
        report.stock.steady = step();
        for (const [mesh] of original) mesh.geometry.setDrawRange(0, 6);
        report.stock.shrunk = step();
        report.stock.shrunkHeld = step();
        for (const [mesh] of original) mesh.geometry.setDrawRange(0, 0);
        report.stock.emptied = step();
        for (const [mesh, range] of original) mesh.geometry.setDrawRange(range.start, range.count);
        report.stock.restored = step();
        for (const [mesh, range] of original) mesh.geometry.setDrawRange(range.start, range.count);
      } finally {
        R.render = submit;
        gfx.closeHullShadows = restorePrefs.closeHullShadows;
        gfx.destroyerDetail = restorePrefs.destroyerDetail;
        Object.assign(rig, pose);
        rig.apply(0);
        g.modeSuspended = false;
      }
      report.clean = [
        R.render === submit,
        gfx.closeHullShadows === restorePrefs.closeHullShadows && gfx.destroyerDetail === restorePrefs.destroyerDetail,
        !g.modeSuspended
      ];
      return report;
    });

    console.log(JSON.stringify(report, null, 2));
    assert.deepEqual(problems, []);
    assert.equal(report.mount, 'stock:stock');
    assert.equal(report.synthetic.full.used, true, 'First pass must supply a map');
    assert.equal(report.synthetic.full.rerendered, true, 'First pass must render');
    assert(report.synthetic.full.depth.nearPixels > 0, 'The box must occupy real depth pixels');
    assert.equal(report.synthetic.same.rerendered, false, 'Unchanged state must not re-render');
    assert.equal(report.synthetic.shrunk.rerendered, true, 'A shrunk drawRange must invalidate the depth map');
    assert.equal(report.synthetic.shrunkHeld.rerendered, false, 'A held drawRange must not re-render');
    assert.equal(report.synthetic.emptied.rerendered, true, 'An emptied drawRange must invalidate the depth map');
    assert.equal(report.synthetic.emptied.depth.nearPixels, 0, 'An emptied drawRange must clear the phantom depth');
    assert.equal(report.synthetic.restored.rerendered, true, 'Restoring the full range must invalidate the depth map');
    assert.equal(report.synthetic.restored.depth.nearPixels, report.synthetic.full.depth.nearPixels, 'Restoring redraws the box depth');
    assert.equal(report.stock.steady.draws, 0, 'A held stock hull must not re-submit its depth pass');
    assert.equal(report.stock.shrunkHeld.draws, 0, 'A held stock drawRange must not re-submit its depth pass');
    assert.equal(report.stock.shrunk.draws, 1, 'A shrunk stock hull drawRange must re-submit its depth pass');
    assert.equal(report.stock.shrunk.passes.length, 1, 'The reduced depth pass must reach the real renderer');
    assert(report.stock.full?.triangles > 0, 'The full stock hull must submit real triangles');
    assert(report.stock.shrunk.passes[0].triangles < report.stock.full.triangles, 'The reduced depth pass must submit fewer triangles');
    assert.equal(report.stock.emptied.draws, 1, 'An emptied stock hull must re-submit so the depth clears');
    assert.equal(report.stock.emptied.passes.at(-1)?.triangles, 0, 'The empty depth pass must submit no triangles');
    assert.equal(report.stock.restored.draws, 1, 'Restoring the stock drawRange must re-submit the depth pass');
    assert.equal(report.stock.restored.passes.at(-1)?.triangles, report.stock.full.triangles, 'Restoring redraws the hull');
    assert.deepEqual(report.clean, [true, true, true]);
    console.log(
      `OK ${report.glVersion} ${report.map}: box depth ${report.synthetic.full.depth.nearPixels} px cleared` +
        `, stock ${report.census.sourceMeshes} hull meshes, short drawRanges ${report.census.shortRanges}`
    );
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
