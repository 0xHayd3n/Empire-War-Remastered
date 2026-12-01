// Mounted profiling only. Instrument the three existing Endor update boundaries
// in a disposable browser, leaving the game files and draw paths untouched.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdirSync, mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { parseArgs } = require('node:util');
const { addStandPhaseProbes } = require('./endor-stand-phase-probe.cjs');
const { positionals, values } = parseArgs({ allowPositionals: true, options: {
  census: { type: 'boolean' }, phases: { type: 'boolean' }, 'compare-buckets': { type: 'boolean' }, 'checkout-stands': { type: 'boolean' }
} });
assert(positionals.length <= 1, 'Expected one optional evidence directory');
assert(!(values.census && values.phases), 'Run the census and phase timings separately');

const checkoutStands = values['checkout-stands'] ? readFileSync(path.join(__dirname, '../public/js/game/endor-thicket.js'), 'utf8') : null;
const files = {
  '/js/game/endor-plants.js': ['authored-plants', '  const lod = () => {', '  };\n\n  const set = next => {'],
  '/js/game/endor-thicket.js': ['map-wide-stands', '    function update(on) {', '    }\n    return { stats, update, dispose, lightMap,'],
  '/js/game/endor-grove.js': ['near-ground-grove', '    const update = (on, patch, canopy) => {', '    };\n    game.scene.add(group,woody);']
};
function instrument(source, [key, start, end], { census, phases, compareBuckets }) {
  source = source.replace(/\r\n/g, '\n');
  for (const text of [start, end]) assert(source.includes(text) && source.indexOf(text) === source.lastIndexOf(text), `Ambiguous or missing ${key} profiling boundary`);
  const hasCensus = census && key === 'map-wide-stands';
  if (hasCensus) {
    const sphere = '          const shown=frustum.intersectsSphere(sphere);';
    assert(source.includes(sphere) && source.indexOf(sphere) === source.lastIndexOf(sphere), 'Missing scoped stand predicate');
    source = source.replace(sphere, `          const shown=__probe ? __probe.sphere(p.kind, frustum, sphere, casts) : frustum.intersectsSphere(sphere);`);
    if (compareBuckets) {
      const root = '          const d = (p.x - x) ** 2 + (p.y - y) ** 2,';
      const reset = '    for (const p of chunk.plants) if (p.inBrush) p.inBrush = false;';
      for (const anchor of [root, reset]) assert(source.includes(anchor) && source.indexOf(anchor) === source.lastIndexOf(anchor), 'Missing bucket census anchor');
      source = source.replace(root, `          __probe?.visit(p.kind);\n${root}`)
        .replace(reset, `    globalThis.__sceneryCullProfile?.resetVisits(chunk.plants.length);\n${reset}`);
    }
  }
  if (phases && key === 'map-wide-stands') source = addStandPhaseProbes(source);
  return source.replace(start, `${start}
    const __probe = globalThis.__sceneryCullProfile;
    const __started = __probe?.enter('${key}');
    try {`).replace(end, `    } finally { __probe?.leave('${key}', __started); }
${end}`);
}

async function captureRoute({ name, x, y, dx, dy, dist, yaw, pitch, jumps = false, census, phases, compareBuckets }) {
  const g = window.game, R = g.gpu, w = g.world;
  const before = w.time;
  const wait = () => new Promise(requestAnimationFrame);
  if (!g.modeSuspended || !g.paused || !g.ground.userData.endorLandscape?.active || !g.gpuOn) throw Error('Expected paused, remastered hardware WebGPU Endor');
  const samples = [], times = [], gaps = [], feeds = new Set(), plants = Object.create(null);
  const parity = census && compareBuckets;
  const visits = Object.create(null), frameStreams = [];
  let resetVisits = 0;
  // Instance contents are uniform for a frozen camera between attribute uploads.
  const digests = new WeakMap();
  const streamSignature = async groupName => {
    const group = g.scene.getObjectByName(groupName);
    if (!group?.children.length) throw Error('Missing mounted instance stream: ' + groupName);
    const rows = [];
    for (const m of group.children) {
      const sources = [m.instanceMatrix];
      if (groupName === 'Endor map-wide old growth') sources.push(m.geometry.attributes.instanceTint);
      for (const attr of sources) {
        let entry = digests.get(attr);
        if (entry?.version !== attr.version || entry?.count !== m.count) {
          const src = attr.array.subarray(0, m.count * attr.itemSize);
          const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', src))].map(v => v.toString(16).padStart(2, '0')).join('');
          entry = { version: attr.version, count: m.count, hash };
          digests.set(attr, entry);
        }
        rows.push([m.name, m.count, attr.itemSize, entry.hash]);
      }
    }
    return rows;
  };
  const streams = async () => ({ color: await streamSignature('Endor map-wide old growth'), shadow: await streamSignature('Endor forest shadow casters') });
  const stride = 8, families = Object.create(null), exact = { chunkSelection: [], publish: [] };
  const keys = ['rootFilter', 'boundsAndShadowEligibility', 'sphereTest', 'detailAndTransform', 'canopyCutaway', 'shadowPacking', 'visiblePacking'];
  const sums = () => Object.fromEntries(keys.map(k => [k, 0]));
  const shadowFrames = [], colorFrames = [], sphereBatches = [];
  let active = null, rebuilt, shadowRebuilt, sphereBatch;
  window.__sceneryCullProfile = {
    enter(key) { if (!active) return; feeds.add(key); return performance.now(); },
    leave(key, start) { if (start !== undefined) active[key] = (active[key] || 0) + performance.now() - start; },
    sphere(kind, frustum, bounds, casts) {
      const visible = frustum.intersectsSphere(bounds);
      if (active) {
        const p = (plants[kind] ||= { tested: 0, visible: 0, shadowEligibleWhileOffscreen: 0 });
        p.tested++;
        if (visible) p.visible++;
        else if (casts) p.shadowEligibleWhileOffscreen++;
      }
      return visible;
    },
    visit(kind) { if (active) visits[kind] = (visits[kind] || 0) + 1; },
    resetVisits(n) { if (active) resetVisits += n; },
    standRebuild(shadow) { if (active) { rebuilt = true; shadowRebuilt = !!shadow; } },
    phaseStart() { return active ? performance.now() : undefined; },
    phaseEnd(key, start) { if (start !== undefined) exact[key].push(performance.now() - start); },
    sampleRoot(kind) {
      if (!active) return null;
      const row = (families[kind] ||= { visited: 0, sampled: 0, sampledMs: sums() });
      if (++row.visited % stride !== 0) return null;
      row.sampled++;
      return row.sampledMs;
    },
    recordSphere(frustum, bounds, seen) {
      if (!sphereBatch) sphereBatches.push((sphereBatch = { frustum: frustum.clone(), bounds: [], hits: 0 }));
      sphereBatch.bounds.push(bounds.clone());
      sphereBatch.hits += Number(seen);
    }
  };
  const base = Number.isFinite(g.last) ? g.last : await wait();
  const draw = i => {
    const excursion = jumps && i >= 0 ? Math.floor(i / 6) % 4 : 0;
    Object.assign(g.view, { x: x + dx * i + (excursion === 1 ? 640 : excursion === 2 ? 980 : 0),
      y: y + dy * i, dist: excursion === 2 ? 280 : dist, pitch, yaw });
    g.modeSuspended = false;
    g.warming = true; // Manually drive one actual game draw without scheduling another from it.
    try { g.frame(base); }
    finally { g.modeSuspended = true; g.warming = false; }
  };
  const distOf = values => {
    const sorted = [...values].sort((a, b) => a - b);
    const q = p => +sorted[Math.ceil(p * sorted.length) - 1].toFixed(3);
    return { n: sorted.length, p50: q(.50), p95: q(.95), p99: q(.99), max: q(1) };
  };
  const startFrame = R.frameNo;
  try {
    for (let i = -24; i < 0; i++) { draw(i); await wait(); }
    await R.settle();
    let last = await wait();
    for (let i = 0; i < 132; i++) {
      active = {};
      rebuilt = shadowRebuilt = false;
      sphereBatch = null;
      const start = performance.now();
      draw(i);
      times.push(performance.now() - start);
      samples.push(active);
      if (phases && rebuilt) (shadowRebuilt ? shadowFrames : colorFrames).push(active['map-wide-stands']);
      active = null;
      if (parity) frameStreams.push(await streams());
      const now = await wait();
      gaps.push(now - last);
      last = now;
    }
  } finally { delete window.__sceneryCullProfile; }
  if (w.time !== before || R.frameNo - startFrame < 132 || R.lost || document.hidden) throw Error('Invalid terrain capture: clock, device, visibility, or draw count changed');
  const stats = g.ground.userData.endorLandscape;
  // Cross-check the tiny inner predicate with batched timers outside the frame loop.
  // This isn't a timing of the full visibility pipeline or a projected p95 saving.
  const replaySphereTests = draws => {
    if (!sphereBatches.length) return null;
    const predicates = sphereBatches.reduce((n, row) => n + row.bounds.length, 0);
    const expectedHits = sphereBatches.reduce((n, row) => n + row.hits, 0);
    const rounds = 12;
    const replay = () => {
      let hits = 0;
      for (let i = 0; i < rounds; i++) for (const row of sphereBatches) {
        for (const bounds of row.bounds) hits += Number(row.frustum.intersectsSphere(bounds));
      }
      if (hits !== expectedHits * rounds) throw Error('Frustum replay changed a recorded result');
    };
    replay();
    const windows = [];
    for (let i = 0; i < 5; i++) {
      const from = performance.now();
      replay();
      windows.push((performance.now() - from) * stride / (rounds * draws));
    }
    return { predicates, expectedHits, rounds, equivalentMsPerDraw: distOf(windows) };
  };
  const breakdown = () => {
    const draws = samples.length;
    const byFamily = Object.fromEntries(Object.entries(families).map(([kind, row]) => [kind, {
      visited: row.visited, sampled: row.sampled,
      estimatedMsPerDraw: Object.fromEntries(keys.map(k => [k, row.sampledMs[k] * stride / draws]))
    }]));
    return { stride, draws, rebuilds: shadowFrames.length + colorFrames.length, shadowRebuilds: shadowFrames.length,
      standOnRebuildMs: { shadow: shadowFrames.length ? distOf(shadowFrames) : null, colorOnly: colorFrames.length ? distOf(colorFrames) : null },
      sphereReplay: replaySphereTests(draws),
      directMeanMsPerDraw: Object.fromEntries(Object.entries(exact).map(([k, xs]) => [k, xs.reduce((a, b) => a + b, 0) / draws])),
      estimatedMsPerDraw: Object.fromEntries(keys.map(k => [k, Object.values(byFamily).reduce((sum, row) => sum + row.estimatedMsPerDraw[k], 0)])),
      byFamily };
  };
  return {
    view: { name, x, y, dx, dy, dist, yaw, pitch, ...(jumps ? { jumps } : {}) }, simTime: before,
    ...(!census ? { cpuFrameMs: distOf(times), rafMs: distOf(gaps), updateMs: Object.fromEntries([...feeds].map(k => [k, distOf(samples.map(s => s[k] || 0))])) } : { plants }),
    ...(phases ? { phases: breakdown() } : {}),
    signatures: await streams(),
    ...(parity ? { visits, resetVisits, frameStreams: frameStreams.length, frameStreamHash: [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(frameStreams))))].map(v => v.toString(16).padStart(2, '0')).join('') } : {}),
    profiled: [...feeds].sort(),
    population: { authored: stats.foliage.replaced, culled: stats.foliage.culled, classes: stats.foliage.classes.map(c => ({ id: c.id, kind: c.kind, total: c.instances, drawn: c.nearInstances + c.farInstances })), generated: stats.stands.total, color: stats.stands.drawn, shadow: stats.stands.shadowInstances }
  };
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const out = positionals[0] ? path.resolve(positionals[0]) : mkdtempSync(path.join(tmpdir(), 'swr-endor-cull-'));
  mkdirSync(out, { recursive: true });
  const report = { chrome: browser.version(), viewport: [1080, 640], route: '#endor-ultra', census: !!values.census, phases: !!values.phases, compareBuckets: !!values['compare-buckets'], runs: [] };
  try {
    const order = report.compareBuckets ? [false, true, true, false] : [false, false];
    for (const [index, buckets] of order.entries()) {
      const trial = index + 1;
      const page = await browser.newPage({ viewport: { width: 1080, height: 640 }, serviceWorkers: 'block' });
      if (buckets) await page.addInitScript(() => sessionStorage.setItem('swr-endor-undergrowth-buckets', '1'));
      const pins = {}, mountedSources = {}, errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (/GPUValidationError|Shader Error|Error while (?:validating|parsing WGSL)/.test(m.text())) errors.push(m.text().slice(0, 240)); });
      await page.route(url => url.hostname === '127.0.0.1' && Object.hasOwn(files, url.pathname), async route => {
        const file = new URL(route.request().url()).pathname;
        try {
          const response = await route.fetch();
          assert(response.ok(), `Cannot load ${file}`);
          const mounted = await response.text();
          const source = checkoutStands && files[file][0] === 'map-wide-stands' ? checkoutStands : mounted;
          const hash = body => createHash('sha256').update(body.replace(/\r\n/g, '\n')).digest('hex');
          const body = instrument(source, files[file], report);
          pins[file] = hash(source);
          mountedSources[file] = hash(mounted);
          await route.fulfill({ response, body });
        } catch (error) {
          errors.push(error.message);
          await route.abort();
        }
      });
      try {
        await page.goto('http://127.0.0.1:8590/#endor-ultra');
        const f = await (await page.waitForSelector('#game')).contentFrame();
        await f.waitForFunction(() => window.game?.ground?.userData.endorLandscape?.active && game.ui && !game.warming && document.querySelector('#loading.hidden'), null, { timeout: 65000 }).catch(error => {
          throw new Error(`Endor did not mount: ${errors.join('; ') || error.message}`, { cause: error });
        });
        const pin = await f.evaluate(async () => {
          const { BUILD } = await import('/js/build.js');
          const { edition } = await import('/js/edition.js');
          const { gfx } = await import('/js/gfx.js');
          const g = window.game;
          if (!g.gpuOn || !g.gpu?.device || g.gpu.device.adapterInfo.isFallbackAdapter) throw Error('No direct hardware WebGPU');
          g.modeSuspended = true;
          g.paused = true;
          g.following = null;
          await new Promise(requestAnimationFrame);
          const sky = g.map.environments.find(e => e.name === 'Noon_Clear');
          if (!sky) throw Error('Missing pinned weather');
          await g.applyEnvironment(sky);
          g.world.setWeather(sky.weather);
          g.forestSky.cover = g.forestSky.wet = g.groundRain.amount = 0;
          const { vendor, architecture } = g.gpu.device.adapterInfo;
          return { build: BUILD, edition: edition(), map: g.setup.mapFile, mount: document.querySelector('meta[name="swr-still-scope"]')?.content,
            sky: sky.name, vendor, architecture, bundles: g.gpu.bundles, shadows: gfx.shadows, canvas: [g.gpu.domElement.width, g.gpu.domElement.height],
            buckets: g.ground.userData.endorLandscape.stands.undergrowthBuckets };
        });
        if (report.compareBuckets) assert.equal(pin.buckets, buckets, 'Mounted stand code did not select the requested bucket mode');
        delete pin.buckets;
        assert.equal(pin.map.toUpperCase(), '_MP_LAND_ENDOR.TED');
        assert.equal(pin.edition, 'foc');
        assert.equal(pin.mount, 'stock:stock');
        assert.equal(Object.keys(pins).length, 3);
        if (report.runs.length) {
          assert.deepEqual(pin, report.runs[0].pin);
          assert.deepEqual(pins, report.runs[0].sources);
          assert.deepEqual(mountedSources, report.runs[0].mountedSources);
        }
        const stages = [];
        const routes = [
          { name: 'forest-pan', x: 1460, y: 3120, dx: 2, dy: 1, dist: 100, yaw: -1.5, pitch: 1.08 },
          { name: 'bank-pan', x: 1880, y: 3260, dx: 1, dy: 0.65, dist: 100, yaw: -1.5, pitch: 1.08 },
          { name: 'forest-still', x: 1460, y: 3120, dx: 0, dy: 0, dist: 100, yaw: -1.5, pitch: 1.08 }
        ];
        if (report.compareBuckets && report.census) {
          // Teleport/zoom back across the brush band, then return to the near view.
          routes.push({ ...routes[0], name: 'brush-reentry', jumps: true });
        }
        for (const route of routes) {
          const stage = await f.evaluate(captureRoute, { ...route, census: report.census, phases: report.phases, compareBuckets: report.compareBuckets });
          assert.deepEqual(stage.profiled, Object.values(files).map(v => v[0]).sort());
          if (report.census && route.dx) assert(Object.values(stage.plants).some(p => p.shadowEligibleWhileOffscreen > 0), 'Moving route must exercise offscreen shadow eligibility');
          assert(stage.population.authored > 0 && Object.values(stage.population.color).some(n => n > 0), 'Dense scenery was not mounted');
          if (report.phases && route.dx) {
            assert(stage.phases.shadowRebuilds > 0 && stage.phases.rebuilds > stage.phases.shadowRebuilds, 'Moving route must exercise shadow and color-only rebuilds');
            assert(Object.values(stage.phases.byFamily).every(v => v.sampled === Math.floor(v.visited / stage.phases.stride)), 'Root sample count mismatch');
            assert(stage.phases.sphereReplay.predicates > 1000, 'Not enough predicates for the batch replay');
          }
          stages.push(stage);
          await page.screenshot({ path: path.join(out, `${trial}-${route.name}.png`) });
          const detail = stage.phases;
          console.log(trial, route.name, JSON.stringify(report.census ? stage.plants : detail ? {
            rebuilds: detail.rebuilds, shadowRebuilds: detail.shadowRebuilds,
            estimatedMsPerDraw: detail.estimatedMsPerDraw, sphereReplay: detail.sphereReplay
          } : { updateMs: stage.updateMs, frame: stage.cpuFrameMs, authored: stage.population.authored, shadow: stage.population.shadow }));
        }
        assert.deepEqual(errors, []);
        if (report.runs.length) {
          assert.deepEqual(stages.map(s => s.signatures), report.runs[0].stages.map(s => s.signatures), 'Frozen color or caster stream changed across identical routes');
          if (report.census) assert.deepEqual(stages.map(s => s.plants), report.runs[0].stages.map(s => s.plants), 'Frozen visibility census changed across identical routes');
          if (report.compareBuckets) for (const [j, stage] of stages.entries()) {
            const first = report.runs[0].stages[j];
            for (const field of ['simTime', 'population', 'frameStreams', 'frameStreamHash']) assert.deepEqual(stage[field], first[field], `${stage.view.name}: changed ${field}`);
            if (report.census && buckets && j < 2) assert(stage.visits.brush + stage.visits.bracken + stage.resetVisits < first.visits.brush + first.visits.bracken, 'No net saving in undergrowth visits');
          }
        }
        report.runs.push({ buckets, pin, sources: pins, mountedSources, stages });
        writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
  console.log('Evidence:', out);
})().catch(error => { console.error(error); process.exitCode = 1; });
