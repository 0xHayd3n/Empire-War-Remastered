// Mounted Universal space battle: a destroyed section's particle proxy must retry
// its attach while the effect file is still loading, rather than latching the refusal.
//
//   node tools/check-space-fx-retry.cjs
//
// Add --baseline to replay the pinned review base of the reviewed files instead of
// the checkout. PASS prints one line: the first attach asked again, the effect
// arrived when the streamed file resolved, and its texture drew instanced geometry.
//
// Fixture note: the effect file is streamed late on purpose. Its first request fails
// (as a missing pack entry would), so the battle keeps no definition for it, and the
// retry is held for 2.5 s. That is the real "still streaming in" state the attach
// path has to tolerate; everything else is mounted gameplay.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdirSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const launchBrave = require('./review-brave.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

const ORIGIN = 'http://127.0.0.1:8590/';
const BASE = process.env.REVIEW_BASE || '479ed2ee69d1cf9fb8b061084f87aaf135cc3f86';
const OVERLAY = ['/js/particles.js', '/js/game/render.js'];
const EFFECT = (process.argv.find(a => a.startsWith('--effect=')) || '').slice(9) || 'p_explosion_huge01.alo';

// Runs in the game frame.
async function stage(effect) {
  const wait = () => new Promise(r => requestAnimationFrame(r));
  const g = game,
    w = g.world,
    R = g.renderer,
    fx = R.fxParticles;
  // The battle draws through its own Renderer facade; the WebGL2 device is what it
  // submits to while the mounted window's GPU path is off.
  const three = R.renderer,
    gl = (three?.domElement || R.domElement)?.getContext('webgl2');
  const device = {
    fiber: three?.isFiberRenderer === true,
    fiberStart: three?.fiberFrames || 0,
    webglRenderer: !!three?.isWebGLRenderer,
    webgl2: gl instanceof WebGL2RenderingContext,
    gpu: !!R.gpu
  };
  if (!device.webglRenderer && !device.gpu) throw Error('Expected the mounted battle renderer');
  const clock = w.time;

  const counts = () => new Map([...fx.batches.entries()].map(([k, b]) => [k, b.mesh.geometry.instanceCount]));
  const texturesOf = async name => {
    const { loadParticles } = await import('/js/particles.js');
    let def = null;
    try {
      def = await loadParticles(name); // the cached definition, not a promise
    } catch {}
    return def ? [...new Set(def.emitters.map(e => e.texture.toUpperCase()))] : [];
  };

  const unit = w.units.find(u => u.model?.root);
  if (!unit) throw Error('No model in this battle to hang an effect on');
  const clone = {
    age: 0,
    holder: unit.model.root,
    inst: unit.model,
    path: null,
    limit: Infinity,
    proxies: [{ name: effect, bone: unit.model.root, on: false }]
  };
  const proxy = clone.proxies[0];
  const before = counts();
  R.clones.push(clone);
  R.updateClones(0);
  const refused = proxy.on ? 'latched' : 'retry';
  const started = performance.now();
  // The real battle frame drives updateClones; no need to step the wreck twice.
  while (!proxy.sys && refused === 'retry' && performance.now() - started < 30000) await wait();
  const submitted = new Map();
  const direct = three.renderBufferDirect;
  three.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const result = direct.call(this, camera, scene, geometry, material, object, group);
    if (geometry.instanceCount > 0 && geometry.attributes.slot) submitted.set(object, geometry.instanceCount);
    return result;
  };
  try {
    for (let i = 0; i < 45; i++) await wait();
  } finally {
    three.renderBufferDirect = direct;
  }
  const textures = await texturesOf(effect);
  const handles = proxy.sys && !proxy.sys.gone ? [proxy.sys] : [];
  const report = {
    device: { ...device, fiberAdvanced: (three?.fiberFrames || 0) > device.fiberStart },
    effect,
    first: refused,
    latched: refused === 'latched',
    attached: handles.length,
    emitting: handles.filter(h => h.emitting).length,
    handles: handles.map(h => ({ visible: h.visible !== false, slot: h.slot, dead: !!h.dead })),
    textures,
    drew: [...fx.batches.entries()]
      .filter(([key, b]) => (submitted.get(b.mesh) || 0) > (before.get(key) || 0) && textures.some(t => key.startsWith(t + '|')))
      .map(([key, b]) => ({ key, count: submitted.get(b.mesh) })),
    time: w.time - clock,
    waited: Math.round(performance.now() - started)
  };
  for (const h of handles) h.release();
  R.clones.splice(R.clones.indexOf(clone), 1);
  return report;
}

(async () => {
  const baseline = process.argv.includes('--baseline');
  const out = join(tmpdir(), 'swr-space-fx-clone');
  mkdirSync(out, { recursive: true });
  const browser = await launchBrave();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const errors = [];
  // The effect's first fetch fails and its retry is held, so the attach path sees the
  // same late-arriving file a streamed model does.
  let phase = 'fail';
  const TARGET = new RegExp(EFFECT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
  try {
    page.on('pageerror', e => errors.push(e.message));
    await useCheckout(page, { fiber: true });
    if (baseline)
      await page.route(
        url => url.hostname === '127.0.0.1' && OVERLAY.includes(url.pathname),
        async route => {
          const { pathname } = new URL(route.request().url());
          await route.fulfill({
            body: execFileSync('git', ['show', `${BASE}:public${pathname}`], { cwd: join(__dirname, '..'), encoding: 'utf8' }),
            contentType: 'text/javascript',
            headers: {
              'cross-origin-opener-policy': 'same-origin',
              'cross-origin-embedder-policy': 'require-corp',
              'cross-origin-resource-policy': 'same-origin'
            }
          });
        }
      );
    await page.route(
      url => TARGET.test(url.pathname),
      async route => {
        if (phase === 'fail') return route.abort('failed');
        if (phase === 'hold') {
          await new Promise(r => setTimeout(r, 2500));
          phase = 'open';
          return route.fulfill({ response: await route.fetch() });
        }
        return route.continue();
      }
    );
    await page.goto(ORIGIN);
    const frameLocator = page.frameLocator('#game');
    await frameLocator.locator('.title-menu [data-id="TITLE_PLAY"]').waitFor({ timeout: 160000 });
    await require('./mounted-space-roster.cjs')(frameLocator, 6);
    const frame = await (await page.waitForSelector('#game')).contentFrame();
    await frame.waitForFunction(
      () => window.game?.renderer?.fxParticles && !game.warming && document.querySelector('#loading.hidden'),
      null,
      {
        timeout: 180000
      }
    );
    await frame.evaluate(() => {
      game.paused = false;
    });
    phase = 'hold';
    const shell = await page.evaluate(() => ({
      universalHost: performance.getEntriesByType('resource').some(r => /\/universalhost\.js/.test(r.name))
    }));
    const report = await frame.evaluate(stage, EFFECT);
    await frame.evaluate(() => {
      game.paused = true;
    });
    writeFileSync(join(out, (baseline ? 'base' : 'fixed') + '.json'), JSON.stringify({ shell, report, errors }, null, 2) + '\n');
    console.log('Evidence:', out, baseline ? '(pinned base)' : '(checkout)');
    assert(shell.universalHost, 'the mounted Universal window supplied its client');
    assert.equal(report.device.fiber, true, 'the battle renders through Fiber');
    assert.ok(report.device.fiberAdvanced, 'Fiber advanced the battle renderer');
    assert.equal(report.device.webglRenderer, true, 'the battle renders through WebGL');
    assert.equal(report.device.webgl2, true, 'the battle canvas is a WebGL2 context');
    assert(report.time > 0.5, `the battle advanced while the effect attached (${report.time.toFixed(2)} s)`);
    assert.equal(report.first, 'retry', 'the refused attach frame asked again instead of latching');
    assert(!report.latched, 'the refused frame did not mark the effect as done');
    assert(report.attached > 0, 'the effect attached once its file resolved');
    assert.equal(report.emitting, report.attached, 'the attached effect is still emitting');
    assert(
      report.drew.length > 0,
      `its texture drew instanced geometry (${report.drew.map(b => b.key + ':' + b.count).join(', ') || 'none'})`
    );
    assert.deepEqual(errors, [], 'the mounted battle raises no page errors');
    console.log(
      `PASS space wreck fx retry: ${report.effect} refused, then attached ${report.attached} system(s) after ${report.waited} ms, ` +
        `drew ${report.drew.reduce((n, b) => n + b.count, 0)} instances of ${report.drew[0].key}.`
    );
  } finally {
    await page.close();
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
