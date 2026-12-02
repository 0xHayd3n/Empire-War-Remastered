// Home → Play → Skirmish, using the installed catalog, not a synthetic list.
// BENCH_BATTLE=space or land also samples a real four-seat stock battle.
// BENCH_BACKEND=webgpu requires WebGPU; webgl forces legacy WebGL; fiber checks the default.
// BENCH_REPORT=<file> saves a successful battle sample and its mounted pins.
// BENCH_ENGAGEMENT=1 stages a stock fleet fight. BENCH_GPU_TIMING=1 samples optional WebGPU timestamps.
// BENCH_SHOT=<file> saves a post-sample mounted still for the engagement.
const { createHash } = require('node:crypto');
const { requestTimestampQueries, measureFleet } = require('./webgpu-frame-timing.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { launchBrave } = require('./brave-browser.cjs');
const assert = require('node:assert/strict');
const pct = (xs, p) => +[...xs].sort((a, b) => a - b)[Math.ceil(xs.length * p) - 1].toFixed(1);
function battlePin() {
  const g = window.game;
  const r = g.gpuOn ? g.gpu : g.renderer.renderer || g.renderer;
  // The mirror's webgpu flag is a request; the worker can fall back during init.
  const backend = r.isFiberRenderer && r.fiberFrames > 0 ? 'fiber' : r.device ? 'webgpu' : r.isWebGLRenderer ? 'webgl' : 'unknown';
  const gl = r.isWebGLRenderer && r.getContext();
  const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
  const info = r.device?.adapterInfo;
  const adapter = info
    ? { vendor: info.vendor, architecture: info.architecture, fallback: info.isFallbackAdapter ?? null }
    : dbg ? { renderer: gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) } : null;
  return {
    backend,
    renderThread: r.isMirror ? 'worker' : 'direct',
    simulationThread: g.mirror?.ready ? 'worker' : 'direct',
    adapter,
    bundles: typeof r.bundles === 'boolean' ? r.bundles : null,
    viewport: [innerWidth, innerHeight],
    canvas: [r.domElement.width, r.domElement.height],
    dpr: devicePixelRatio,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    map: g.setup.mapFile,
    mount: document.querySelector('meta[name="swr-still-scope"]')?.content ?? null,
    packRevision: document.querySelector('meta[name="swr-pack-revision"]')?.content ?? null,
    visible: !document.hidden
  };
}

(async () => {
  const { BENCH_BATTLE: domain, BENCH_BACKEND: expectedBackend, BENCH_REPORT: report } = process.env;
  const expectedEdition = process.env.BENCH_EDITION || 'foc';
  assert(['foc', 'eaw'].includes(expectedEdition));
  if (domain || expectedBackend || report) assert(['land', 'space'].includes(domain), 'Set BENCH_BATTLE=land or space');
  if (expectedBackend) assert(['webgl', 'webgpu', 'fiber'].includes(expectedBackend), 'Set BENCH_BACKEND=webgl, webgpu or fiber');
  const engagementMode = process.env.BENCH_ENGAGEMENT === '1', timing = process.env.BENCH_GPU_TIMING === '1';
  const shot = process.env.BENCH_SHOT;
  if (engagementMode) assert(domain === 'space' && report && !process.env.PROFILE, 'Fleet engagement needs BENCH_BATTLE=space, BENCH_REPORT and no JS profiler');
  if (shot || timing) assert(engagementMode, 'BENCH_SHOT and BENCH_GPU_TIMING need BENCH_ENGAGEMENT=1');
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      reducedMotion: process.env.REDUCED_MOTION ? 'reduce' : 'no-preference'
    });
    if (expectedEdition === 'eaw') await page.addInitScript(() => localStorage.setItem('swr.game', 'eaw'));
    if (expectedBackend === 'webgl') await page.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped', '1'));
    if (expectedBackend === 'fiber' && !process.env.BASE_URL) await require('./use-checkout-universal.cjs').useCheckout(page, { fiber: true });
    if (timing && !['webgl', 'fiber'].includes(expectedBackend)) await page.addInitScript(requestTimestampQueries);
    const errors = [];
    page.on('console', m => {
      if ((engagementMode || expectedBackend === 'fiber') && /GPUValidationError|Error while (?:validating|parsing WGSL)|Shader Error|webgpu pipeline|GL_INVALID|WebGL: INVALID_/i.test(m.text())) errors.push(m.text().slice(0, 240));
    });
    page.on('pageerror', error => errors.push(error.message));
    const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    if (expectedBackend === 'webgl') base.hash = 'webgl';
    if (expectedBackend === 'webgpu') base.hash = 'native';
    await page.goto(base.href);
    const f = page.frameLocator('#game'),
      board = f.locator('.op-setup'),
      menu = id => f.locator(`.title-menu [data-id="${id}"]`);
    await menu('TITLE_PLAY').click({ timeout: 90000 });
    const start = Date.now();
    await menu('IDC_SKIRMISH_GAMES_BUTTON').click();
    await board.locator('.op-galaxy[data-scene="native"]').waitFor({ timeout: 120000 });
    const readyMs = Date.now() - start;
    const ui = await board.evaluate(async el => {
      const search = el.querySelector('[aria-label="Search battlefields"]'),
        list = el.querySelector('.op-field-index');
      const frames = () => new Promise(requestAnimationFrame),
        keys = [],
        clear = [];
      let maxLive = 0;
      for (let i = 0; i < 4; i++)
        for (const value of ['K', 'Ku', 'Kua', 'Kuat', '']) {
          await frames();
          const t = performance.now();
          search.value = value;
          search.dispatchEvent(new Event('input', { bubbles: true }));
          // Charge synchronous style/layout to the input that caused it, then let the browser paint.
          list.getBoundingClientRect();
          (value ? keys : clear).push(performance.now() - t);
          await frames();
          maxLive = Math.max(maxLive, list.querySelectorAll('[data-planet-group]').length);
        }
      const map = el.querySelector('.uc-map'),
        mr = map.getBoundingClientRect(),
        gaps = [];
      let last = await frames();
      for (let i = 0; i < 60; i++) {
        map.dispatchEvent(
          new WheelEvent('wheel', {
            deltaY: i < 30 ? -12 : 12,
            clientX: mr.x + mr.width * 0.5,
            clientY: mr.y + mr.height * 0.5,
            bubbles: true,
            cancelable: true
          })
        );
        const next = await frames();
        gaps.push(next - last);
        last = next;
      }
      return { keys, clear, gaps, maxLive, worlds: el.querySelectorAll('[data-planet]').length, nodes: list.querySelectorAll('*').length };
    });
    console.log({
      readyMs,
      worlds: ui.worlds,
      liveParents: ui.maxLive,
      listNodes: ui.nodes,
      typingP95: pct(ui.keys, 0.95),
      clearP50: pct(ui.clear, 0.5),
      zoomFrameP95: pct(ui.gaps, 0.95)
    });
    assert(ui.worlds > 0 && ui.maxLive <= 100, 'large catalogs should not lay out hundreds of off-screen rows on input');
    if (domain) {
      await board.getByRole('searchbox').fill(`Abregado ${expectedEdition === 'foc' ? 'Forces of Corruption ' : ''}${domain}`);
      await board.locator(`[data-world="Abregado_Rae"][data-domain="${domain}"][data-source="stock"]`).first().click();
      if (!engagementMode) {
        await board.getByRole('tab', { name: 'Teams' }).click();
        await board.getByRole('button', { name: 'Add ally' }).click();
        await board.getByRole('button', { name: 'Add opponent' }).click();
      }
      // Keep the default stock rosters so the benchmark does not depend on a
      // localized commander name or an authored faction being eligible here.
      await board.locator('.op-go').click();
      const fr = page.frames().find(fr => fr.url().includes('play.html'));
      const startAfter = Number(process.env.BENCH_START || 1);
      assert(Number.isFinite(startAfter) && startAfter >= 0, 'Invalid BENCH_START');
      await fr.waitForFunction(
        t => window.game?.world?.time > t && !!document.querySelector('#loading.hidden') && !document.querySelector('.battle-plate'),
        startAfter,
        { timeout: 180000 }
      );
      const pin = await fr.evaluate(battlePin);
      assert(pin.visible && pin.mount === 'stock:stock', 'Expected a visible mounted stock battle');
      if (expectedBackend || report) assert.notEqual(pin.backend, 'unknown', 'Could not confirm the active renderer; worker fallback is not observable by this probe');
      if (expectedBackend) assert.equal(pin.backend, expectedBackend, 'Unexpected active backend');
      const build = await fr.evaluate(async () => (await import('/js/build.js')).BUILD);
      assert(typeof build === 'string' && build.length, 'Missing mounted build ID');
      const edition = await fr.evaluate(async () => (await import('/js/edition.js')).edition());
      assert.equal(edition, expectedEdition, 'Unexpected mounted edition');
      if (engagementMode) {
        const { fleetSpec, stageFleet } = require('./webgpu-fleet-engagement.cjs');
        // `dev` alone isn't a useful build pin. Include the exact served entry and renderer sources.
        const sources = Object.fromEntries(await Promise.all(['/js/main.js', '/js/game/render.js', '/js/gpu/renderer.js'].map(async route => {
          const response = await page.request.get(new URL(route, fr.url()).href);
          assert(response.ok(), `Could not pin mounted source: ${route}`);
          return [route, createHash('sha256').update(await response.body()).digest('hex')];
        })));
        const scenario = await fr.evaluate(stageFleet, fleetSpec);
        let deadline;
        let engagement;
        try {
          engagement = await Promise.race([
            fr.evaluate(measureFleet, { ticks: 180, timing }),
            new Promise((_, reject) => { deadline = setTimeout(() => reject(Error('Fleet sampling timed out')), 45000); })
          ]);
        } finally {
          clearTimeout(deadline);
        }
        assert(!engagement.hidden && engagement.drawFrames >= 175, 'Insufficient visible fleet frames');
        assert(Math.abs(engagement.toSimTime - engagement.fromSimTime - 6) < 1e-6, 'Expected exactly 180 world ticks');
        assert(engagement.combat.maxProjectiles > 0 && engagement.combat.damagedAtEnd > 0, 'Fleet did not visibly fight and deal damage');
        assert.deepEqual(await fr.evaluate(battlePin), pin, 'Fleet pin changed during the sample');
        assert.deepEqual(errors, [], 'Page or renderer errors during fleet capture');
        if (shot) await page.screenshot({ path: path.resolve(shot) });
        const file = path.resolve(report);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify({
          schema: 'ewr-fleet-engagement-perf/1',
          capturedAt: new Date().toISOString(),
          pin: { ...pin, build, edition, chrome: browser.version(), sources, headless: true, timing },
          scenario,
          engagement,
          ...(shot ? { shot: path.basename(shot) } : {})
        }, null, 2) + '\n', { flag: 'wx' });
        console.log({ backend: pin.backend, build, combat: engagement.combat, gpuTiming: engagement.gpu.status, report: file });
        return;
      }
      let session;
      if (process.env.PROFILE) {
        session = await page
          .context()
          .newCDPSession(fr)
          .catch(() => page.context().newCDPSession(page));
        await session.send('Profiler.enable');
        await session.send('Profiler.start');
      }
      const result = await fr.evaluate(async () => {
        const g = window.game,
          w = g.world,
          begin = w.time,
          raf = () => new Promise(requestAnimationFrame),
          gaps = [], frameTrace = [];
        const ctx = g.setup.mode === 'land' && document.getElementById('minimap').getContext('2d'),
          drawImage = ctx && ctx.drawImage;
        let radarPaints = 0;
        if (ctx) ctx.drawImage = function (source, ...args) {
          if (source === g.ui.ground) radarPaints++;
          return drawImage.call(this, source, ...args);
        };
        let now = await raf(), start = now, hidden = document.hidden;
        try {
          while (now - start < 5000) {
            const next = await raf();
            hidden ||= document.hidden;
            const gapMs = next - now;
            gaps.push(gapMs);
            frameTrace.push({ elapsedMs: next - start, gapMs, simTime: w.time, units: w.units.length });
            now = next;
          }
        } finally {
          if (ctx) delete ctx.drawImage;
        }
        return {
          file: g.setup.mapFile,
          elapsed: now - start,
          fromSimTime: begin,
          toSimTime: w.time,
          advanced: w.time - begin,
          hidden,
          units: w.units.length,
          worker: !!g.mirror,
          frames: gaps,
          frameTrace,
          ...(ctx ? { radarPaints } : {}),
          worstMs: Math.max(...gaps),
          over33ms: gaps.filter(ms => ms > 33.4).length
        };
      });
      const { frameTrace, ...metrics } = result;
      const battle = {
        ...metrics,
        frames: result.frames.length,
        frameP50: pct(result.frames, 0.5),
        frameP95: pct(result.frames, 0.95),
        frameP99: pct(result.frames, 0.99)
      };
      console.log({ ...battle, backend: pin.backend, build });
      if (session) {
        const { profile } = await session.send('Profiler.stop');
        const ms = new Map();
        profile.samples.forEach((n, i) => ms.set(n, (ms.get(n) || 0) + profile.timeDeltas[i] / 1000));
        console.log(
          [...ms]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 18)
            .map(([id, t]) => {
              const fn = profile.nodes.find(n => n.id === id).callFrame;
              return [Math.round(t), fn.functionName, fn.url.split('/').pop(), fn.lineNumber + 1];
            })
        );
        await session.detach();
      }
      assert(result.advanced > 0 && result.units > 0, 'live simulation must advance');
      assert(!result.hidden && (!report || result.frames.length >= 120), 'Insufficient visible frame samples');
      assert.deepEqual(await fr.evaluate(battlePin), pin, 'Battle pin changed during the sample');
      assert.deepEqual(errors, [], 'Page errors during the benchmark');
      if (domain === 'land') {
        assert(result.radarPaints > 0, 'the live minimap must paint');
        assert(result.radarPaints <= 5 + 60 * result.elapsed / 1000, 'the minimap must stay near 60 paints/s on high-refresh displays');
      }
      if (report) {
        const file = path.resolve(report);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const summary = {
          schema: 'ewr-skirmish-battle-perf/1',
          capturedAt: new Date().toISOString(),
          pin: { ...pin, build, edition, domain, startAfter, origin: new URL(base).origin, chrome: browser.version(), headless: true, profile: !!session },
          battle,
          frameTrace
        };
        fs.writeFileSync(file, JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' });
        console.log('Report ' + file);
      }
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
