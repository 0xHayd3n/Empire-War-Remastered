// Observe live renderer submissions, not only translated shader source.
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { readFileSync } = require('node:fs');
const { launchBrave } = require('./brave-browser.cjs');
const base = process.env.BASE_URL || 'http://127.0.0.1:9636/';
const profile = process.env.SHADER_PROFILE || '1397421866';
const land = process.argv.includes('--terrain');
const original = process.argv.includes('--original');
const liquidFallback = process.argv.includes('--liquid-fallback');
const fixture = process.env.SWR_EFFECT_FIXTURE;
const world = process.env.SHADER_WORLD || (land ? 'Polus' : 'Alderaan');
const liquid = { endor: 'Water', shola: 'Lava', polus: 'Ice' }[world.toLowerCase()];
const backend = process.argv.includes('--webgpu') ? 'webgpu' : process.argv.includes('--fiber') ? 'fiber' : 'webgl';
(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader', ...(backend === 'webgpu' ? ['--enable-unsafe-webgpu'] : [])] });
  try {
    const page = await browser.newPage({ viewport: { width: 1170, height: 780 }, serviceWorkers: 'block' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => {
      if (/Shader Error|GPUValidationError|GL_INVALID_OPERATION|Error while (?:parsing|validating)/.test(msg.text())) errors.push(msg.text().slice(0, 350));
    });
    let substituted = 0;
    if (fixture) {
      assert(land && liquid, 'the private fixture needs a known land liquid');
      const files = new Map(['TerrainRenderBump.fxo', `Terrain${liquid}.fxo`].map(name => [`/asset/data/art/shaders/terrain/${name.toLowerCase()}`, name]));
      await page.route(url => files.has(url.pathname.toLowerCase()) && !url.searchParams.has('base'), async route => {
        const file = files.get(new URL(route.request().url()).pathname.toLowerCase());
        const body = readFileSync(join(fixture, file));
        substituted++;
        await route.fulfill({ body, contentType: 'application/octet-stream', headers: { 'cross-origin-resource-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' } });
      });
    }
    // Preserve the same renderer and opt-out across the Universal mount handoff.
    await page.addInitScript(({ backend, original }) => {
      if (!location.pathname.endsWith('/play.html')) return;
      const uri = new URL(location.href);
      // 'native' bypasses Fiber but still allows the WebGPU backend.
      uri.searchParams.set('renderer', backend === 'webgpu' ? 'native' : backend);
      if (original) uri.searchParams.set('nomodshaders', '');
      history.replaceState(null, '', uri);
    }, { backend, original });
    await page.goto(base);
    const ui = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON']) await ui.locator(`[data-id="${id}"]:visible`).click();
    const domain = land ? 'land' : 'space';
    const board = ui.locator('.op-setup');
    await board.getByRole('searchbox').fill(`${world} ${domain}`);
    await board.locator(`[data-world="${world}" i][data-domain="${domain}"][data-source="${profile}"]`).first().click();
    await ui.locator(`.op-setup[data-profile="${profile}"] .op-go:enabled`).click({ timeout: 60000 });
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    await frame.waitForFunction(() => window.game?.world && !game.warming && (game.world.time > 0 || document.querySelector('.battle-plate button')), undefined, { timeout: 130000, polling: 200 });
    const begin = ui.getByRole('button', { name: 'Begin', exact: true }).last();
    if (await begin.isVisible()) await begin.click();
    const report = await frame.evaluate(async () => {
      const g = game, seen = new Map(), hooked = new WeakSet();
      const roots = [g.scene, g.ground?.parent, g.renderer?.scene, g.renderer?.bgScene, g.renderer?.skyScene, g.renderer?.backgroundScene].filter(x => x?.isScene);
      const names = new Set();
      for (let i = 0; i < 12; i++) {
        for (const r of new Set(roots)) r.traverse(o => {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) if (m?.userData?.modEffect) names.add(m.userData.modEffect);
          if (!o.isMesh || hooked.has(o)) return;
          hooked.add(o);
          const fn = o.onBeforeRender;
          o.onBeforeRender = function (...args) {
            const m = args[4];
            const name = m?.userData?.modEffect;
            if (name) seen.set(name, (seen.get(name) || 0) + 1);
            return fn?.apply(this, args);
          };
        });
        await new Promise(requestAnimationFrame);
      }
      return { map: g.setup.mapFile, backend: g.renderer?.isFiberRenderer || g.renderer?.renderer?.isFiberRenderer ? 'fiber' : (g.gpuOn || g.renderer?.gpu) ? 'webgpu' : 'webgl',
        terrain: !!g.ground?.userData?.effectGround, liquid: g.terrain?.water?.mode || 0, liquidInScene: !!g.water?.parent,
        names: [...names], submitted: Object.fromEntries(seen) };
    });
    console.log(JSON.stringify({ profile, original, substituted, ...report, errors }, null, 2));
    assert.deepEqual(errors, []);
    if (backend !== 'webgl') assert.equal(report.backend, backend, 'required renderer really ran');
    if (original || profile === 'stock') assert.equal(Object.keys(report.submitted).length, 0);
    else if (land && !fixture) {
      assert.equal(report.terrain, false);
      assert(!Object.keys(report.submitted).some(name => /^Terrain\//i.test(name)), 'active Workshop files keep the Universal ground and liquid');
    } else if (land) {
      assert(substituted > 0 && report.terrain, 'the private fixture must take the live terrain path');
      assert(Object.keys(report.submitted).some(name => /TerrainRenderBump/i.test(name)), 'ground passes reached a real draw');
      assert.equal(report.liquid, { Water: 1, Lava: 2, Ice: 3 }[liquid]);
      assert(report.liquidInScene, 'the expected liquid has a scene mesh');
      assert.equal(Object.keys(report.submitted).some(name => name.includes(`Terrain${liquid}.fx`)), !liquidFallback,
        `${liquid} draw must ${liquidFallback ? 'fall back to Universal' : 'use the translated effect'}`);
    } else {
      assert(report.submitted['planet.fx'] > 0, 'installed Workshop planet effect reached a real draw');
      assert(Object.keys(report.submitted).some(name => /^mesh/i.test(name)), 'at least one installed Workshop model effect reached a real draw');
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
