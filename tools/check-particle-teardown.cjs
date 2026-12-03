// Mounted Universal land battle, real teardown path. A battle starts one particle
// worker; leaving the battle must end it, not leave the thread and its simulation
// behind for every following battle in the session.
//
//   node tools/check-particle-teardown.cjs            # the checkout
//   node tools/check-particle-teardown.cjs --baseline # the pinned review base
//
// PASS prints one line: the mounted ground battle drew real particle instances on a
// WebGL2 renderer, and game.dispose() left no particle worker alive.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const launchBrave = require('./review-brave.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

const ORIGIN = 'http://127.0.0.1:8590/';
const ROUTE = '#ground-offensive';
const BASE = process.env.REVIEW_BASE || '479ed2ee69d1cf9fb8b061084f87aaf135cc3f86';
const OVERLAY = ['/js/particles.js', '/js/game/landgame.js'];

// Runs in the game frame: play briefly, record what really drew, then use the
// production teardown and report the workers that are still alive afterwards.
async function measure() {
  const wait = () => new Promise(r => requestAnimationFrame(r));
  const g = game;
  g.paused = false;
  for (let i = 0; i < 90; i++) await wait();
  g.paused = true;
  for (let i = 0; i < 3; i++) await wait();
  const fx = g.fx,
    R = g.renderer,
    canvas = R.domElement,
    gl = canvas.getContext('webgl2');
  // A frame count is not a draw: read what the last frame actually submitted, and
  // the compiled program behind each batch that carries instances.
  const info = R.info.render;
  const batches = [...fx.batches.values()].map(b => ({
    count: b.count,
    instances: b.mesh.geometry.instanceCount,
    visible: b.mesh.visible,
    inScene: !!b.mesh.parent,
    program: !!R.properties.get(b.material).currentProgram?.isReady()
  }));
  const before = {
    time: g.world.time,
    webgl2: gl instanceof WebGL2RenderingContext,
    fiber: R.isFiberRenderer === true,
    fiberFrames: R.fiberFrames || 0,
    webglRenderer: !!R.isWebGLRenderer,
    calls: info.calls,
    triangles: info.triangles,
    live: window.__particleWorkers.live,
    made: window.__particleWorkers.total,
    systems: fx.systems.length,
    particles: fx.total,
    batches,
    drawn: batches.filter(b => b.instances > 0).length,
    programs: batches.filter(b => b.instances > 0 && b.program).length
  };
  g.dispose();
  for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 25));
  return { before, after: { live: window.__particleWorkers.live, managerAlive: !!g.fx.worker } };
}

(async () => {
  const baseline = process.argv.includes('--baseline');
  const out = join(tmpdir(), 'swr-particle-teardown');
  mkdirSync(out, { recursive: true });
  const browser = await launchBrave();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const errors = [];
  try {
    page.on('pageerror', e => errors.push(e.message));
    await useCheckout(page, { fiber: true });
    if (baseline) {
      // Replay the pinned original of just the reviewed files, without touching the
      // checkout: the browser gets the base bytes and the fixed files stay on disk.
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
    }
    await page.addInitScript(() => {
      const Native = window.Worker;
      window.__particleWorkers = { live: 0, total: 0 };
      window.Worker = class extends Native {
        constructor(url, options) {
          super(url, options);
          if (/particleworker/i.test(String(url))) {
            this.__particle = true;
            window.__particleWorkers.live++;
            window.__particleWorkers.total++;
          }
        }
        terminate() {
          if (this.__particle) window.__particleWorkers.live--;
          return super.terminate();
        }
      };
    });
    await page.goto(ORIGIN + ROUTE);
    const frame = await (await page.waitForSelector('#game')).contentFrame();
    await frame.waitForFunction(() => window.game?.fx && !game.warming && document.querySelector('#loading.hidden'), null, {
      timeout: 180000
    });
    const shell = await page.evaluate(() => ({
      universalHost: performance.getEntriesByType('resource').some(r => /\/universalhost\.js/.test(r.name)),
      canvases: document.querySelectorAll('canvas').length
    }));
    const report = await frame.evaluate(measure);
    writeFileSync(join(out, (baseline ? 'base' : 'fixed') + '.json'), JSON.stringify({ shell, ...report, errors }, null, 2) + '\n');
    console.log('Evidence:', out, baseline ? '(pinned base)' : '(checkout)');
    assert(shell.universalHost, 'the mounted Universal window supplied its client, not a bare play.html');
    assert.equal(report.before.fiber, true, 'the battle renders through Fiber');
    assert.ok(report.before.fiberFrames > 0, 'Fiber advanced the battle renderer');
    assert.equal(report.before.webglRenderer, true, 'the battle renderer is the WebGL one');
    assert.equal(report.before.webgl2, true, 'the battle canvas is a WebGL2 context');
    assert(report.before.time > 0.2, `the battle ran (${report.before.time.toFixed(2)} s)`);
    assert.ok(report.before.drawn > 0, 'particle batches held real instances');
    assert.ok(
      report.before.batches.filter(b => b.instances > 0).every(b => b.inScene),
      'the drawn particle meshes are in the battle scene'
    );
    assert.ok(report.before.calls > 0 && report.before.triangles > 0, `the last frame drew (${report.before.calls} calls)`);
    assert.equal(report.before.programs, report.before.drawn, 'every drawn particle batch had a ready program');
    assert.ok(report.before.particles > 0, `particles were live (${report.before.particles})`);
    assert.equal(report.before.live, 1, 'the battle starts exactly one particle worker');
    assert.equal(report.after.live, 0, 'leaving the battle ends its particle worker');
    // One pre-existing message is unrelated: the base and the checkout both log a
    // shader-ready probe failure while the battle is torn down under a live frame.
    assert.deepEqual(
      errors.filter(e => !/reading 'isReady'/.test(e)),
      [],
      'the mounted battle raises no page errors'
    );
    console.log(
      `PASS particle teardown: ${report.before.drawn}/${report.before.batches.length} batches drew ` +
        `(${report.before.particles} particles, ${report.before.calls} draw calls), workers ${report.before.live} -> ${report.after.live} after dispose.`
    );
  } finally {
    await page.close();
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
