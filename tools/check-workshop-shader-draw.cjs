// Mounted stock / AotR Alderaan space skirmish. No asset substitutions.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');

const base = process.env.BASE_URL || 'http://127.0.0.1:9656/';
const expectedBuild = process.env.SHADER_BUILD;
const stock = process.argv.includes('--stock');
const original = process.argv.includes('--original');
const backend = process.argv.includes('--webgpu') ? 'webgpu' : 'fiber';
const profile = stock ? 'stock' : '1397421866';

(async () => {
  assert(expectedBuild, 'Set SHADER_BUILD to the expected production build ID.');
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader', ...(backend === 'webgpu' ? ['--enable-unsafe-webgpu'] : [])] });
  try {
    const page = await browser.newPage({ viewport: { width: 1170, height: 780 }, serviceWorkers: 'block' });
    const errors = new Set();
    page.on('pageerror', error => errors.add(error.message));
    page.on('console', msg => {
      if (/Shader Error|GPUValidationError|GL_INVALID_OPERATION|Error while (?:parsing|validating)/.test(msg.text())) errors.add(msg.text().slice(0, 350));
    });
    await page.addInitScript(({ backend, original }) => {
      localStorage.setItem('swr.game', 'foc');
      if (!location.pathname.endsWith('/play.html')) return;
      if (backend === 'fiber' && !original) return; // Check the default route, not a forced Fiber flag.
      const uri = new URL(location.href);
      if (backend === 'webgpu') uri.searchParams.set('renderer', 'native');
      if (original) uri.searchParams.set('nomodshaders', '');
      history.replaceState(null, '', uri);
    }, { backend, original });
    await page.goto(base);
    const ui = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON'])
      await ui.locator(`[data-id="${id}"]:visible`).click();
    await ui.locator('.op-setup').getByRole('searchbox').fill('Alderaan space');
    await ui.locator(`[data-world="Alderaan" i][data-domain="space"][data-source="${profile}"]`).first().click();
    await ui.locator(`.op-setup[data-profile="${profile}"] .op-go:enabled`).click({ timeout: 60000 });
    const scope = stock ? '[content^="stock:"]' : `[content^="${profile}:"]`;
    const mount = ui.locator('meta[name="swr-still-scope"]' + scope);
    await mount.waitFor({ state: 'attached', timeout: 60000 });
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    await frame.waitForFunction(() => window.game?.world && !game.warming && (game.world.time > 0 || document.querySelector('.battle-plate button')), undefined, { timeout: 130000, polling: 200 });
    const begin = ui.getByRole('button', { name: 'Begin', exact: true }).last();
    if (await begin.isVisible()) await begin.click();
    const report = await frame.evaluate(async () => {
      const g = game, r = g.renderer, gpu = r.gpu;
      const active = r.renderer;
      const native = active === gpu && typeof gpu?.draw === 'function';
      const backend = native ? 'webgpu' : active?.isFiberRenderer ? 'fiber' : 'other';
      const counts = new Map(), restored = [];
      const count = m => {
        const key = m?.userData?.modEffect || (m?.userData?.planetTechnique !== undefined ? 'planet (fallback)' : null);
        if (key) counts.set(key, (counts.get(key) || 0) + 1);
      };
      if (native) {
        const { draw, drawRun, prepare } = gpu;
        gpu.draw = function (...args) {
          const before = this.info.render.calls;
          const result = draw.apply(this, args);
          if (this.info.render.calls > before) count(args[2]);
          return result;
        };
        // Instanced ship batches use render bundles, bypassing draw(). Attribute only
        // successful preparations in a run whose draws were actually counted.
        gpu.drawRun = function (...args) {
          const materials = [], before = this.info.render.calls;
          this.prepare = function (...inputs) {
            const record = prepare.apply(this, inputs);
            if (record) materials.push(inputs[2]);
            return record;
          };
          try {
            const result = drawRun.apply(this, args);
            if (this.info.render.calls - before === materials.length) materials.forEach(count);
            return result;
          } finally { this.prepare = prepare; }
        };
        restored.push(() => { gpu.draw = draw; gpu.drawRun = drawRun; });
      } else {
        const hooked = new Set();
        for (const root of new Set([g.scene, r.scene, r.bgScene, r.skyScene, r.backgroundScene])) root?.traverse(o => {
          if (!o.isMesh || hooked.has(o)) return;
          hooked.add(o);
          const hook = o.onBeforeRender;
          o.onBeforeRender = function (...args) { count(args[4]); return hook.apply(this, args); };
          restored.push(() => { o.onBeforeRender = hook; });
        });
      }
      try {
        for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame);
      } finally {
        for (const restore of restored) restore();
      }
      const { build } = await fetch('/build.json', { cache: 'no-store' }).then(response => response.json());
      const scope = document.querySelector('meta[name="swr-still-scope"]')?.content;
      return { build, scope, map: g.setup.mapFile, backend, evidence: native ? 'device draws' : 'material submissions', counts: Object.fromEntries(counts) };
    });
    console.log(JSON.stringify({ profile, original, ...report, errors: [...errors] }, null, 2));
    assert.deepEqual([...errors], []);
    assert.equal(report.build, expectedBuild, 'mounted production build ID');
    assert(report.scope?.startsWith(`${profile}:`), 'mounted profile');
    assert.equal(report.map, '_MP_SPACE_ALDERAAN.TED');
    assert.equal(report.backend, backend, 'requested renderer actually ran');
    if (original || stock) {
      assert(report.counts['planet (fallback)'] > 0, 'the original planet still renders');
      assert.deepEqual(Object.keys(report.counts), ['planet (fallback)'], 'no translated effects render');
    } else {
      assert(report.counts['planet.fx'] > 0, 'the installed planet effect renders');
      assert(report.counts['meshbumpspecglowcolorize.fx'] > 0, 'the installed ship effect renders');
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
