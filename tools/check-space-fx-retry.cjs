// Mounted Universal space battle. Two places attach a model's particle effects the
// first time they are needed, and ParticleManager.spawn drops that request while the
// file is still loading. A refused frame must ask again; latching the refusal loses
// the effect for the projectile's or the wreck section's whole life.
//
//   node tools/check-space-fx-retry.cjs --case=shot     # projectile model effects
//   node tools/check-space-fx-retry.cjs --case=clone    # destroyed section effects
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
const CASE = (process.argv.find(a => a.startsWith('--case=')) || '').slice(7) || 'shot';
const EFFECT = (process.argv.find(a => a.startsWith('--effect=')) || '').slice(9) || 'p_explosion_huge01.alo';

// Runs in the game frame.
async function stage({ testCase, effect }) {
  const wait = () => new Promise(r => requestAnimationFrame(r));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const g = game,
    w = g.world,
    R = g.renderer,
    fx = R.fxParticles;
  // The battle draws through its own Renderer facade; the WebGL2 device is what it
  // submits to while the mounted window's GPU path is off.
  const three = R.renderer,
    gl = (three?.domElement || R.domElement)?.getContext('webgl2');
  const device = { webglRenderer: !!three?.isWebGLRenderer, webgl2: !!gl, gpuOn: !!g.gpuOn, gpu: !!R.gpu };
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
  const shot = {
    x: unit.x,
    y: unit.y,
    z: unit.z || 0,
    vx: 1,
    vy: 0,
    vz: 0,
    hidden: false,
    fxs: null,
    def: { _shotModel: { scale: 1 } }
  };
  const look = { file: 'CHECK', scale: 1, proxies: [{ name: effect, x: 0, y: 0, z: 0, basis: null }] };
  const clone = {
    age: 0,
    holder: unit.model.root,
    inst: unit.model,
    path: null,
    limit: Infinity,
    proxies: [{ name: effect, bone: unit.model.root, on: false }]
  };
  const state = () => (testCase === 'shot' ? (shot.fxs === null ? null : shot.fxs) : clone.proxies[0].sys || null);

  const before = counts(),
    systems = fx.systems.length;
  // The renderer's shot list is its release bookkeeping for real projectiles, and this
  // fixture never enters the world's projectile list, so keep it out of that list.
  const unlist = () => {
    if (testCase !== 'shot') return;
    const at = R.shotFx.indexOf(shot);
    if (at >= 0) R.shotFx.splice(at, 1);
  };
  // The request that opens the window and the production call in the same tick.
  fx.state(effect);
  if (testCase === 'shot') {
    R.shotModels.attachFx(shot, look, R.attachShotFx);
    unlist();
  } else {
    R.clones.push(clone);
    R.updateClones(0);
  }
  const refused =
    testCase === 'shot'
      ? shot.fxs === null
        ? 'retry'
        : Array.isArray(shot.fxs) && !shot.fxs.length
          ? 'latched'
          : 'attached'
      : clone.proxies[0].on
        ? 'latched'
        : 'retry';
  // Ask again every frame, exactly as the render loop does while the entry is open.
  const started = performance.now();
  const probe = [];
  for (let i = 0; i < 900 && !state(); i++) {
    const was = fx.state(effect);
    if (testCase === 'shot') R.shotModels.attachFx(shot, look, R.attachShotFx);
    else R.updateClones(0.016);
    unlist();
    if (probe.length < 40 || was !== 'loading')
      probe.push(
        `${Math.round(performance.now() - started)}:${was}:${testCase === 'shot' ? (shot.fxs === null ? 'null' : shot.fxs.length) : clone.proxies[0].on ? 'on' : 'off'}`
      );
    await wait();
    if (performance.now() - started > 30000) break;
  }
  for (let i = 0; i < 45; i++) {
    if (testCase === 'clone') R.updateClones(0.016);
    await wait();
  }
  const textures = await texturesOf(effect);
  const after = counts(),
    grew = [...after.entries()].filter(([k, v]) => v > 0 && (before.get(k) || 0) === 0).map(([key, count]) => ({ key, count }));
  const handles =
    testCase === 'shot'
      ? Array.isArray(shot.fxs)
        ? shot.fxs.filter(h => h && !h.gone)
        : []
      : clone.proxies[0].sys && !clone.proxies[0].sys.gone
        ? [clone.proxies[0].sys]
        : [];
  const report = {
    device,
    effect,
    first: refused,
    latched: refused === 'latched',
    attached: handles.length,
    emitting: handles.filter(h => h.emitting).length,
    handles: handles.map(h => ({ visible: h.visible !== false, slot: h.slot, dead: !!h.dead })),
    textures,
    drew: [...fx.batches.entries()]
      .filter(([key, b]) => b.mesh.geometry.instanceCount > 0 && textures.some(t => key.startsWith(t + '|')))
      .map(([key, b]) => ({ key, count: b.mesh.geometry.instanceCount })),
    newBatch: grew,
    systems: fx.systems.length - systems,
    particles: fx.total,
    time: w.time - clock,
    waited: Math.round(performance.now() - started),
    probe: probe.slice(-12)
  };
  for (const h of handles) h.release();
  if (testCase === 'clone') R.clones.splice(R.clones.indexOf(clone), 1);
  return report;
}

(async () => {
  assert(['shot', 'clone'].includes(CASE), `unknown --case=${CASE}`);
  const baseline = process.argv.includes('--baseline');
  const out = join(tmpdir(), 'swr-space-fx-' + CASE);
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
    const report = await frame.evaluate(stage, { testCase: CASE, effect: EFFECT });
    await frame.evaluate(() => {
      game.paused = true;
    });
    writeFileSync(
      join(out, (baseline ? 'base' : 'fixed') + '.json'),
      JSON.stringify({ shell, case: CASE, report, errors }, null, 2) + '\n'
    );
    console.log('Evidence:', out, baseline ? '(pinned base)' : '(checkout)');
    assert(shell.universalHost, 'the mounted Universal window supplied its client');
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
      `PASS space ${CASE} fx retry: ${report.effect} refused, then attached ${report.attached} system(s) after ${report.waited} ms, ` +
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
