// Portable stock solo performance probe. Use headed Chrome on the machine being
// measured, with Universal mounted. Timings are not a hardware certification.
// npm run bench:ground-battle -- --out=ground-perf.json [--contrast]
// --render-profile=1 separates CPU and GPU work; optionally --gpu-timing=1 or --shot=<file>.
// --breakdown=1 adds a separate, heavier WebGPU upload/collection census.
// --backend=webgpu requires WebGPU; --backend=webgl forces and requires WebGL.
// --terrain-index-ranges=0|1 uses the same checkout modules for a live A/B with warm draw pacing.
// --particle-profile=1 times worker simulation, packing and main-thread apply; use --breakdown separately for uploads.
// --particle-direction=0|1 compares the WebGPU particle layouts on checkout sources with --breakdown=1.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { requestTimestampQueries, measureBattle } = require('./webgpu-frame-timing.cjs');
const { installGroundAttribution } = require('./ground-render-attribution.cjs');
const { installParticleProfile } = require('./particle-profile.cjs');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const os = require('node:os'),
  fs = require('node:fs'),
  path = require('node:path');
const arg = (name, fallback) => process.argv.find(s => s.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const base = new URL(arg('url', 'http://127.0.0.1:8590/'));
if (base.pathname !== '/') throw Error('Use the outer Universal mount at /');
base.hash = 'ground-offensive';
const seconds = Number(arg('seconds', 15)),
  throttle = Number(arg('throttle', 4));
if (!(seconds >= 1 && seconds <= 300 && throttle >= 1 && throttle <= 20)) throw Error('Expected --seconds=1..300 and --throttle=1..20');
const out = path.resolve(arg('out', 'ground-perf.json'));
const headless = arg('headless', '0') === '1';
const renderProfile = arg('render-profile', '0') === '1';
const timing = arg('gpu-timing', '0') === '1';
const breakdown = arg('breakdown', '0') === '1';
const particleProfile = arg('particle-profile', '0') === '1';
const backend = arg('backend', '');
const shot = arg('shot', '');
const terrainFlag = arg('terrain-index-ranges', null);
const terrainTrial = terrainFlag !== null;
const directionFlag = arg('particle-direction', null);
const directionTrial = directionFlag !== null;
const checkoutTrial = terrainTrial || directionTrial;
if (directionTrial) assert(['0', '1'].includes(directionFlag) && !terrainTrial && renderProfile && breakdown && backend === 'webgpu' && base.hostname === '127.0.0.1',
  'Particle layout A/B needs --particle-direction=0 or 1, WebGPU, render profiling and the loopback upload breakdown');
if (terrainTrial) {
  assert(['0', '1'].includes(terrainFlag), 'Set --terrain-index-ranges=0 or 1');
  assert(renderProfile && backend === 'webgpu' && seconds >= 8 && !timing && !breakdown,
    'Terrain A/B needs WebGPU, render profiling, at least 8 seconds, and no GPU timestamps or deep breakdown');
  assert.equal(base.hostname, '127.0.0.1', 'Terrain A/B requires the loopback Universal mount');
}
assert(!backend || ['webgpu', 'webgl'].includes(backend), 'Set --backend=webgpu or webgl');
assert(renderProfile || (!timing && !shot && !breakdown && !particleProfile), 'GPU timing, breakdown, particle profiling and stills require --render-profile=1');
assert(!particleProfile || (!timing && !breakdown && !terrainTrial && base.hostname === '127.0.0.1'),
  'Particle timings need a standalone profile on the loopback Universal mount');
assert(!breakdown || !timing, 'Run the upload breakdown separately from GPU timestamps');
assert(!renderProfile || !process.argv.includes('--contrast'), 'Use separate ground render profiles, not --contrast');
const summary = values => {
  if (!values.length) return null;
  const s = values.slice().sort((a, b) => a - b),
    pct = p => +s[Math.ceil(s.length * p) - 1].toFixed(3);
  return { n: s.length, p50: pct(0.5), p95: pct(0.95), max: pct(1) };
};
async function measure(rate) {
  // Each launch creates its own temporary browser profile, discarded on close.
  const b = await chromium.launch({ channel: arg('channel', 'chrome'), headless });
  try {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, ...(checkoutTrial || particleProfile ? { serviceWorkers: 'block' } : {}) });
    const p = await ctx.newPage(),
      errors = [];
    p.on('pageerror', e => errors.push(e.message));
    if (checkoutTrial) await require('./use-checkout-universal.cjs').useCheckout(p);
    if (terrainTrial) await p.addInitScript(flag => sessionStorage.setItem('swr-webgpu-terrain-index-ranges', flag), terrainFlag);
    if (directionTrial) await p.addInitScript(flag => sessionStorage.setItem('swr-webgpu-particle-compact-direction', flag), directionFlag);
    if (backend === 'webgl') await p.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped', '1'));
    if (timing && backend !== 'webgl') await p.addInitScript(requestTimestampQueries);
    if (breakdown) await p.addInitScript(installGroundAttribution);
    const probedWorkerSources = new Set();
    if (particleProfile) {
      const { instrumentWorker } = require('./particle-worker-probe.cjs');
      await p.addInitScript(installParticleProfile);
      await ctx.route(url => url.hostname === '127.0.0.1' && url.pathname === '/js/particleworker.js', async route => {
        const response = await route.fetch();
        assert(response.ok(), 'Could not load mounted particle worker');
        const source = await response.text();
        const instrumented = instrumentWorker(source);
        probedWorkerSources.add(createHash('sha256').update(source).digest('hex'));
        await route.fulfill({ response, body: instrumented });
      });
    }
    if (renderProfile) p.on('console', m => {
      if (/GPUValidationError|Error while (?:validating|parsing WGSL)|Shader Error|webgpu pipeline/i.test(m.text())) errors.push(m.text().slice(0, 240));
    });
    await p.goto(base.href, { waitUntil: 'domcontentloaded' });
    const shell = p.frameLocator('#game');
    await shell.locator('#loading.hidden').waitFor({ state: 'attached', timeout: 180000 });
    const frame = await (await p.locator('#game').elementHandle()).contentFrame();
    await frame.waitForFunction(() => window.game?.world?.weaponCasts?.enabled && game.vehicleWrecks && game.ui && !game.warming, null, {
      timeout: 120000
    });
    if (rate !== 1) {
      // A cross-origin iframe may own a separate renderer process. Attach the
      // slowdown to that target, not merely to its launcher page.
      let cdp;
      try {
        cdp = await ctx.newCDPSession(frame);
      } catch (e) {
        if (!/part of the parent|does not have a separate CDP session/i.test(e.message)) throw e;
        cdp = await ctx.newCDPSession(p);
      }
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    }
    await p.bringToFront();
    const metadata = await frame.evaluate(terrainTrial => {
      const g = game,
        w = g.world;
      if (!g.paused || g.speed !== 1 || g.setup.mode !== 'land' || g.setup.net || !w.battlePhysicsRule)
        throw Error('Expected paused solo ground opening at normal speed');
      const r = g.gpuOn ? g.gpu : g.renderer,
        gl = r.getContext?.(),
        dbg = gl?.getExtension?.('WEBGL_debug_renderer_info');
      const canvas = r.domElement ?? r.canvas,
        info = r.device?.adapterInfo;
      return {
        backend: g.gpuOn || r.webgpu ? 'WebGPU' : gl ? 'WebGL' : 'unknown',
        webglRenderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
        adapter: info
          ? {
              vendor: info.vendor,
              architecture: info.architecture,
              description: info.description,
              isFallback: info.isFallbackAdapter ?? null
            }
          : null,
        viewport: [innerWidth, innerHeight],
        canvas: canvas ? [canvas.width, canvas.height] : null,
        dpr: devicePixelRatio,
        physicsRule: w.battlePhysicsRule,
        map: g.setup.mapFile,
        visible: !document.hidden,
        chrome: navigator.userAgent,
        ...(terrainTrial ? { terrainIndexRanges: r.terrainIndexRanges } : {})
      };
    }, terrainTrial);
    if (terrainTrial) assert.equal(metadata.terrainIndexRanges, terrainFlag === '1', 'Wrong mounted terrain upload path');
    if (backend) assert.equal(metadata.backend.toLowerCase(), backend, 'Unexpected active ground renderer');
    if (renderProfile) {
      if (directionTrial) assert.equal(await frame.evaluate(async () => (await import('/js/gpu/env.js')).compactParticleDirection), directionFlag === '1',
        'Wrong mounted particle layout');
      const scenario = await frame.evaluate(async checkoutTrial => {
        const g = window.game, w = g.world;
        const { BUILD } = await import('/js/build.js');
        const { edition } = await import('/js/edition.js');
        const mount = document.querySelector('meta[name="swr-still-scope"]')?.content;
        const position = () => [g.view.x, g.view.y, g.view.dist, g.view.yaw, g.view.pitch].map(n => +n.toFixed(3));
        const bySide = {};
        for (const u of w.units) if (!u.dead) {
          const key = `${u.side}:${u.type.name}`;
          bySide[key] = (bySide[key] || 0) + 1;
        }
        const seed = 20261201;
        (await import('/js/game/simrandom.js')).seedSim(seed);
        const opening = checkoutTrial ? {
          startingPositions: w.units.filter(u => !u.dead).map(u => [u.side, u.type.name, +u.x.toFixed(3), +u.y.toFixed(3)]),
          settings: await import('/js/gfx.js').then(({ gfx, frameCap }) => ({ ...gfx, frameCap: frameCap() })),
          bundles: g.gpu?.bundles
        } : {};
        return { build: BUILD, edition: edition(), mount, seed, camera: position(), bySide, encounter: g.setup.instant?.physicsEncounter, ...opening };
      }, checkoutTrial);
      assert.equal(scenario.mount, 'stock:stock');
      assert.equal(scenario.edition, 'foc');
      assert.equal(scenario.encounter, 'offensive');
      assert.equal(metadata.map.toUpperCase(), '_MP_LAND_TATOOINE.TED');
      const sourceFiles = ['/js/main.js', '/js/game/landgame.js', '/js/gpu/renderer.js'];
      if (terrainTrial) sourceFiles.push('/js/game/terrain-craters.js', '/js/gpu/terrain-index-ranges.js');
      if (particleProfile || breakdown) sourceFiles.push('/js/particles.js', '/js/particleworker.js', '/js/particlesim.js');
      if (directionTrial) sourceFiles.push('/js/gpu/env.js', '/js/gpu/programs.js');
      const sources = Object.fromEntries(await Promise.all(sourceFiles.map(async route => {
        let content;
        if (checkoutTrial) content = fs.readFileSync(path.join(__dirname, '..', 'public', route));
        else {
          const response = await p.request.get(new URL(route, frame.url()).href);
          assert(response.ok(), `Could not pin mounted source: ${route}`);
          content = await response.body();
        }
        return [route, createHash('sha256').update(content).digest('hex')];
      })));
      let deadline, profile;
      try {
        profile = await Promise.race([
          frame.evaluate(measureBattle, { landSeconds: seconds, timing, breakdown, terrainTrial, particleProfile }),
          new Promise((_, reject) => { deadline = setTimeout(() => reject(Error('Ground profiling timed out')), Math.max(45000, seconds * 6000)); })
        ]);
      } finally { clearTimeout(deadline); }
      assert(!profile.hidden && profile.drawFrames >= 120 && profile.cpu.worldStepMs && profile.cpu.landFrameMs && profile.cpu.battleSceneCallMs, 'Missing visible ground frames or instrumentation');
      assert(profile.toSimTime - profile.fromSimTime >= seconds, 'Ground sim window did not complete');
      assert(profile.combat.unitsAtStart >= 80 && profile.combat.maxProjectiles > 0 && profile.combat.damagedAtEnd > 0, 'Ground workload not representative of the offensive');
      if (terrainTrial) {
        assert(profile.warmDrawIntervalMs?.n >= 120, 'Insufficient warm land draw samples');
        assert.equal(profile.terrainIndex.updateDraws, profile.terrainIndex.fullDraws + profile.terrainIndex.partialDraws);
        if (terrainFlag === '0') assert.equal(profile.terrainIndex.partialDraws, 0, 'Baseline unexpectedly used partial index writes');
        const after = await frame.evaluate(() => game.gpuOn && !game.gpu.lost ? game.gpu.terrainIndexRanges : null);
        assert.equal(after, terrainFlag === '1', 'Upload path changed during the sample');
      }
      if (particleProfile) {
        const p = profile.particles;
        assert.equal(probedWorkerSources.size, 1, 'No unique mounted particle worker source was instrumented');
        assert(probedWorkerSources.has(sources['/js/particleworker.js']), 'Instrumented worker source changed during the case');
        assert(p.workerSimMs?.n >= 120 && p.workerParticleCount?.max > 0, 'Missing active particle worker samples');
        assert.equal(p.missingTiming, 0, 'Missing or mismatched step timing reply');
        assert.equal(p.sent, p.received + p.pendingAtStop);
      }
      if (breakdown && metadata.backend === 'WebGPU') {
        const detail = profile.breakdown;
        assert.equal(detail.status, 'measured', 'Buffer-write census did not account for all writes');
        assert.equal(detail.draws, profile.drawFrames);
        assert(detail.upload.measuredBytes > 0);
        for (const groups of [detail.upload.byOwner, detail.upload.byKind])
          assert.equal(Object.values(groups).reduce((sum, bytes) => sum + bytes, 0), detail.upload.measuredBytes);
        assert.equal(Object.values(detail.upload.effectBatchBytes).reduce((sum, bytes) => sum + bytes, 0), detail.upload.byOwner.effects || 0,
          'Particle GPU bytes did not reconcile to the effect owner total');
        if (directionTrial) {
          assert(detail.upload.byOwner.effects > 0, 'No particles rendered in the measured battle');
          assert.equal(detail.upload.unstretchedDirectionBytes === 0, directionFlag === '1', 'Unexpected direction-stream writes');
        }
      }
      assert.deepEqual(errors, [], 'Page or renderer errors during the ground capture');
      if (shot) await p.screenshot({ path: path.resolve(shot) });
      return { chromeVersion: b.version(), cpuThrottle: rate, metadata, scenario: { ...scenario, sources, ...(checkoutTrial ? { source: 'checkout-on-mounted-universal' } : {}) }, renderProfile: profile, ...(directionTrial ? { compactParticleDirection: directionFlag === '1' } : {}), ...(shot ? { shot: path.basename(shot) } : {}) };
    }
    await frame.evaluate(target => {
      const g = game,
        w = g.world,
        start = w.time,
        update = w.update,
        death = w.onDeath;
      const metrics = {
        calls: [],
        frames: [],
        frameCpu: [],
        deaths: {},
        start,
        aliveAtStart: w.units.filter(u => !u.dead).length,
        hidden: false,
        finished: false
      };
      window.__groundPerf = metrics;
      let sum = 0,
        prev = null;
      w.update = function (dt) {
        const begin = performance.now();
        try {
          return update.call(this, dt);
        } finally {
          const elapsed = performance.now() - begin;
          if (!g.paused && dt > 0) {
            metrics.calls.push(elapsed);
            sum += elapsed;
          }
        }
      };
      w.onDeath = function (u, ...rest) {
        metrics.deaths[u.side] = (metrics.deaths[u.side] || 0) + 1;
        return death?.call(this, u, ...rest);
      };
      const tick = now => {
        if (w.time > start && !g.paused) {
          if (prev === null) {
            metrics.firstSim = w.time;
            metrics.firstWall = now;
          } else {
            metrics.frames.push(now - prev);
            metrics.frameCpu.push(sum);
          }
          prev = now;
          sum = 0;
          metrics.hidden ||= document.hidden;
          if (w.time - start >= target) {
            metrics.end = w.time;
            metrics.lastWall = now;
            metrics.aliveAtEnd = w.units.filter(u => !u.dead).length;
            w.update = update;
            w.onDeath = death;
            metrics.finished = true;
            return;
          }
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, seconds);
    await shell
      .locator('canvas')
      .first()
      .evaluate(c => c.ownerDocument.defaultView.focus());
    await p.keyboard.press('p');
    await frame.waitForFunction(() => !game.paused, null, { timeout: 5000 });
    await frame.waitForFunction(() => window.__groundPerf.finished, null, { polling: 300, timeout: Math.max(90000, seconds * 10000) });
    const m = await frame.evaluate(() => window.__groundPerf);
    if (!m.calls.length || !m.frames.length || !metadata.visible || m.hidden || errors.length)
      throw Error('Invalid sample: no updates, hidden document, or page error: ' + errors.join('; '));
    const elapsed = (m.lastWall - m.firstWall) / 1000,
      sim = m.end - m.firstSim;
    return {
      chromeVersion: b.version(),
      cpuThrottle: rate,
      metadata,
      simSeconds: +sim.toFixed(3),
      wallSeconds: +elapsed.toFixed(3),
      frameIntervalMs: summary(m.frames),
      worldUpdateMs: summary(m.calls),
      updateMsPerFrame: summary(m.frameCpu),
      firstTime: m.start,
      lastTime: m.end,
      alive: [m.aliveAtStart, m.aliveAtEnd],
      deathEventsBySide: m.deaths,
      errors
    };
  } finally {
    await b.close();
  }
}
(async () => {
  const report = {
    schema: renderProfile ? 'ewr-ground-render-perf/1' : 'ewr-ground-battle-perf/1',
    machine: {
      cpu: os.cpus()[0]?.model,
      logicalCpus: os.cpus().length,
      ramGiB: Math.round(os.totalmem() / 2 ** 30),
      os: os.platform(),
      release: os.release()
    },
    headless,
    url: base.href,
    seconds,
    runs: []
  };
  for (const rate of process.argv.includes('--contrast') && throttle > 1 ? [1, throttle] : [1]) {
    const run = await measure(rate);
    report.runs.push(run);
    if (renderProfile) {
      const r = run.renderProfile;
      console.log(`${run.metadata.backend}: ${r.drawFrames} draws; ${r.combat.unitsAtStart} initial units, ${r.combat.maxProjectiles} peak shots; GPU timing ${r.gpu.status}`);
    } else console.log(
      `${rate}x: ${run.simSeconds}s sim / ${run.wallSeconds}s wall; RAF p50/p95 ${run.frameIntervalMs.p50}/${run.frameIntervalMs.p95} ms; update p50/p95 ${run.worldUpdateMs.p50}/${run.worldUpdateMs.p95} ms`
    );
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n', { flag: renderProfile ? 'wx' : 'w' });
  }
  console.log(out);
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
