// Mounted Nightly stock test for the new renderer, the approved orbital look,
// and missing-runtime fallback. Private captures only; no saved game writes.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { resolve, join } = require('node:path');
const { existsSync, mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { useCheckout } = require('./use-checkout-universal.cjs');
const { fleetSpec, stageFleet } = require('./webgpu-fleet-engagement.cjs');

const base = process.env.FIBER_BASE_URL;
const url = base || 'http://127.0.0.1:8590/', loadTimeout = 120000;
const camera = { x: 395, y: 950, z: 0, dist: 3110, pitch: 0.92, yaw: -0.25, free: true, shake: 0 };
const spec = { ...fleetSpec, camera, warmTicks: 184 };
const bounceCheck = process.env.PLANET_BOUNCE_CHECK === '1';

async function checkBounce(frame, out) {
  await frame.waitForFunction(() => game.renderer.fiberOrbital?.sample()?.bounce?.source === 'measured', null, { timeout: 15000 });
  await frame.evaluate(async () => {
    const view = game.renderer, renderer = view.renderer, { lighting } = await import('/js/model.js');
    const original = view.drawNative, render = renderer.render;
    window.__bounceCheck = { off: false, uniforms: null, clean: null };
    const state = window.__bounceCheck;
    view.drawNative = function (world, gl, dt, disk) {
      try { return original.call(this, world, gl, dt, state.off ? null : disk); }
      finally { state.clean = lighting.planetDisk.value.w === 0; }
    };
    renderer.render = function (scene, camera) {
      if (scene === view.scene) state.uniforms = [lighting.planetDisk.value.toArray(), lighting.planetRadiance.value.toArray()];
      return render.call(this, scene, camera);
    };
  });
  const pins = [];
  for (const [i, off] of [false, true, false].entries()) {
    const pin = await frame.evaluate(async off => {
      Object.assign(window.__bounceCheck, { off, uniforms: null });
      for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
      return { ...window.__bounceCheck, time: game.world.time, bounce: game.renderer.fiberOrbital.sample().bounce };
    }, off);
    pin.screenshot = join(out, `bounce-${i + 1}-${off ? 'off' : 'on'}.png`);
    await frame.locator('#view > canvas:not(.overlay)').first().screenshot({ path: pin.screenshot });
    pins.push(pin);
    assert(pin.clean, 'Planet light must not leak into other draws');
    assert.equal(pin.uniforms[0][3] > 0, !off, 'The actual tactical draw received the planet disk only when enabled');
    if (!off) assert.deepEqual(pin.uniforms[1], pin.bounce.radiance);
  }
  assert.equal(pins[0].time, pins[1].time);
  assert.equal(pins[0].time, pins[2].time);
  assert.deepEqual(pins[0].uniforms, pins[2].uniforms);
  const { PNG } = require('pngjs');
  const [a, b, c] = pins.map(p => PNG.sync.read(readFileSync(p.screenshot)));
  let brighter = 0, stable = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    let change = 0, drift = 0;
    for (let k = 0; k < 3; k++) {
      change += a.data[i+k] - b.data[i+k];
      drift += Math.abs(a.data[i+k] - c.data[i+k]);
    }
    if (drift < 3) { stable++; if (change > 6) brighter++; }
  }
  assert(brighter > 50, `Planet fill must brighten real stable pixels: ${brighter}/${stable}`);
  return { pins, stable, brighter };
}

async function run() {
  assert(existsSync(resolve('public/vendor/fiber/orbital.js')), 'Build the checkout runtime with node renderer-stack/build.mjs');
  const out = mkdtempSync(join(tmpdir(), 'ew-fiber-nightly-'));
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const results = {};
    for (const mode of bounceCheck ? ['fiber'] : ['native', 'fiber', 'atmosphere-missing', 'runtime-missing']) {
      const errors = [], fallbacks = [];
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
      try {
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', m => {
          if (/Shader Error|GL_INVALID|WebGL: INVALID_|Takram draw failed/.test(m.text())) errors.push(m.text().slice(0,1200));
          if (/Fiber renderer unavailable|Takram atmosphere unavailable/.test(m.text())) fallbacks.push(m.text().slice(0,400));
        });
        if (!base) await useCheckout(page, { fiber: true });
        if (mode === 'runtime-missing') await page.route('**/vendor/fiber/runtime.js', route => route.fulfill({ status: 404, body: '' }));
        if (mode === 'atmosphere-missing') await page.route('**/vendor/fiber/tables/scattering.bin', route => route.fulfill({ status: 404, body: '' }));
        const launch = new URL(url);
        if (mode === 'native') launch.hash = 'native';
        await page.goto(launch.href);
        const frame = page.frameLocator('#game');
        for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON'])
          await frame.locator(`[data-id="${id}"]:visible`).click({ timeout: loadTimeout });
        const board = frame.locator('.op-setup');
        await board.getByRole('searchbox').fill('Abregado Rae Forces of Corruption space');
        await board.locator(`[data-file="${spec.map}"][data-source="stock"]`).click({ timeout: loadTimeout });
        await board.locator('.op-go').click({ timeout: loadTimeout });
        const fr = page.frames().find(f => f.parentFrame() === page.mainFrame() && f.url().includes('/play.html'));
        await fr.waitForFunction(() => window.game?.ui && !!document.querySelector('#loading.hidden') && !document.querySelector('.battle-plate'), null, { timeout: loadTimeout });
        await fr.evaluate(stageFleet, spec);
        await fr.evaluate(async camera => {
          const g = game, v = g.renderer;
          Object.assign(v.rig, camera);
          v.cameraOverride = null;
          v.rig.apply(0);
          v.camera.updateMatrixWorld(true);
          await (await import('/js/dds.js')).texturesReady();
          for (let i = 0; i < 36; i++) await new Promise(requestAnimationFrame);
        }, camera);
        const pin = await fr.evaluate(async () => {
          const g = game, v = g.renderer, r = v.renderer;
          const canvas = r.domElement.getBoundingClientRect();
          return {
            canvas: [canvas.width, canvas.height],
            mount: document.querySelector('meta[name="swr-still-scope"]')?.content,
            edition: (await import('/js/edition.js')).edition(), map: g.setup.mapFile,
            fiber: r.isFiberRenderer === true, frames: r.fiberFrames || 0,
            native: !!r.device ? 'webgpu' : r.isWebGLRenderer ? 'webgl2' : 'unknown',
            orbitalFrames: v.fiberOrbital?.frames || 0,
            paused: g.paused, time: Number(g.world.time.toFixed(6)), units: g.world.units.filter(u => !u.dead).length,
            rig: [v.rig.x, v.rig.y, v.rig.z, v.rig.dist, v.rig.yaw, v.rig.pitch]
          };
        });
        console.log(mode, pin, { errors, fallbacks });
        assert.equal(pin.mount, 'stock:stock');
        assert.equal(pin.edition, 'foc');
        assert.equal(pin.map, spec.map);
        const expectFiber = mode === 'fiber' || mode === 'atmosphere-missing';
        assert.equal(pin.fiber, expectFiber, 'Unexpected active renderer');
        assert.equal(pin.frames > 0, expectFiber, 'Actual Fiber draws');
        assert.equal(pin.orbitalFrames > 0, mode === 'fiber', 'Actual Takram composites');
        assert.notEqual(pin.native, 'unknown');
        assert.equal(pin.paused, true);
        assert.deepEqual(pin.canvas, [1440, 900], 'The battle canvas must fill the viewport, not just have a live GL buffer');
        assert.deepEqual(errors, []);
        assert.equal(fallbacks.length, mode.endsWith('-missing') ? 1 : 0);
        if (mode === 'atmosphere-missing') assert.match(fallbacks[0], /retaining the authored sky/);
        results[mode] = { ...pin, screenshot: join(out, `${mode}.png`) };
        await page.screenshot({ path: results[mode].screenshot });
        if (bounceCheck) {
          results[mode].bounce = await checkBounce(fr, out);
          console.log('Matched planet bounce:', results[mode].bounce.brighter, 'stable brighter pixels', out);
        }
      } finally { await page.close(); }
    }
    if (!bounceCheck) for (const [mode, result] of Object.entries(results)) {
      for (const key of ['rig','time','units']) assert.deepEqual(result[key], results.native[key], `${mode} preserves ${key}`);
    }
    writeFileSync(join(out, 'proof.json'), JSON.stringify(results, null, 2) + '\n');
    console.log(bounceCheck ? 'PASS mounted stock Abregado: matched planetlight on/off/on.' : 'PASS mounted stock Abregado: Fiber draws, Takram composites, and both fallbacks.', out);
  } finally { await browser.close(); }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
