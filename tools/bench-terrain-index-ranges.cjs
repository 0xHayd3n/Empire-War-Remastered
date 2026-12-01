// Mounted controlled upload A/B. Fresh browser page per leg; the same-page
// reference redraw avoids unrelated lighting differences across sessions.
// For built assets: --built-url=http://127.0.0.1:8750/ --map=geonosis [--reverse].
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');
const { parseArgs } = require('node:util');

const cases = {
  tatooine: { route: 'ground-offensive', map: '_MP_LAND_TATOOINE.TED', sites: [[113, 106], [173, 106], [233, 106]], height: 160 },
  geonosis: {
    route: 'geonosis-remaster', map: '_MP_LAND_GEONOSIS.TED', remastered: true, height: 510,
    sites: Array.from({ length: 24 }, (_, i) => [473 + (i % 6) * 46, 486 + Math.floor(i / 6) * 48])
  }
};
const sourceFiles = ['/js/gpu/renderer.js', '/js/game/terrain-craters.js', '/js/gpu/terrain-index-ranges.js'];
const hash = content => createHash('sha256').update(content).digest('hex');
const args = parseArgs({ options: { map: { type: 'string', default: 'tatooine' }, 'built-url': { type: 'string' }, reverse: { type: 'boolean' } } }).values;
assert(Object.hasOwn(cases, args.map), 'Choose --map=tatooine or --map=geonosis');
const pin = cases[args.map];
const built = Boolean(args['built-url']);
const base = new URL(args['built-url'] || 'http://127.0.0.1:8590/');
assert(base.protocol === 'http:' && base.hostname === '127.0.0.1' && base.pathname === '/' && !base.search && !base.hash && !base.username && !base.password,
  'Use the loopback outer Universal mount root');
base.hash = pin.route;

async function observe(pin) {
  const { db } = await import('/js/gamedata.js');
  const { heightAt } = await import('/js/game/terrain.js');
  const { blast } = await import('/js/game/landabilities.js');
  const T = await import('three');
  const g = window.game, w = g.world, c = g.craters, t = w.terrain, r = g.gpu;
  const { BUILD } = await import('/js/build.js');
  const { edition } = await import('/js/edition.js');
  if (!g.gpuOn || g.setup.mapFile.toUpperCase() !== pin.map || !c.ready || edition() !== 'foc' ||
      document.querySelector('meta[name="swr-still-scope"]')?.content !== 'stock:stock' ||
      (pin.remastered && !g.remasteredGround) || (!pin.remastered && (!g.paused || w.time !== 0))) throw Error('Wrong mounted ground case');
  g.paused = true;
  g.modeSuspended = true;
  await new Promise(requestAnimationFrame);
  const sites = pin.sites, qw = (t.width || t.size) - 1;
  for (const [x, y] of sites) {
    if ((pin.remastered && (x < g.map.playMin[0] || y < g.map.playMin[1] || x > g.map.playMax[0] || y > g.map.playMax[1])) ||
        t.paint.triAt[2 * (Math.floor(y / 20) * qw + Math.floor(x / 20))] < 0 ||
        w.wet[Math.round(y / 20) * t.size + Math.round(x / 20)] || w.viewFogged(x, y) ||
        w.units.some(u => Math.hypot(x - u.x, y - u.y) <= Math.max(45, (u.hitRadius || 0) + 25))) throw Error(`Pinned site not clear: ${x},${y}`);
  }
  const weapon = db.type('Proj_Ground_SPMAT_Grenade');
  if (!weapon) throw Error('Missing stock grenade');
  const hit = ([x, y]) => blast(w, weapon, x, y, g.me);
  const scene = new T.Scene();
  scene.add(g.ground);
  const { width, height } = r.domElement, camera = new T.PerspectiveCamera(37, width / height, 1, 1000);
  const [x, y] = [0, 1].map(axis => sites.reduce((sum, site) => sum + site[axis], 0) / sites.length);
  const z = heightAt(t, x, y, true, null);
  camera.up.set(0, 1, 0);
  camera.position.set(x, y, z + pin.height);
  camera.lookAt(x, y, z);
  camera.updateMatrixWorld();
  const draw = () => { r.setRenderTarget(null); r.clear(); r.render(scene, camera); r.endFrame(); };
  const read = async () => {
    const pending = r.readNext();
    draw();
    return (await pending).data;
  };
  hit(sites[0]);
  draw();
  await r.settle();
  const before = await read();
  const index = c.groundIndex, cached = r.instBufs.get(index);
  if (!cached || index.version !== cached.version) throw Error('No warmed coarse index');
  const q = r.device.queue, write = q.writeBuffer, samples = [];
  let bytes = 0;
  q.writeBuffer = function (dest, offset, data, start = 0, size) {
    if (dest === cached.buffer) bytes += (size ?? ((data.length ?? data.byteLength) - start)) * (data.BYTES_PER_ELEMENT ?? 1);
    return size === undefined ? write.call(this, dest, offset, data, start) : write.call(this, dest, offset, data, start, size);
  };
  try {
    for (const site of sites.slice(1)) {
      draw(); samples.push(bytes); bytes = 0;
      hit(site); draw(); samples.push(bytes); bytes = 0;
    }
    draw(); samples.push(bytes);
  } finally { delete q.writeBuffer; }
  if (c.groundIndex !== index || r.instBufs.get(index) !== cached) throw Error('Coarse index changed during sample');
  await r.settle();
  const after = await read();
  // Cold upload only the index again; same geometry, pose, textures and camera.
  const enabled = r.terrainIndexRanges;
  let control;
  try {
    r.terrainIndexRanges = false;
    cached.version = -1;
    control = await read();
  } finally { r.terrainIndexRanges = enabled; }
  let changedPixels = 0, referenceDiffPixels = 0;
  const differs = (a, b, i) => a[i] !== b[i] || a[i+1] !== b[i+1] || a[i+2] !== b[i+2] || a[i+3] !== b[i+3];
  for (let i = 0; i < after.length; i += 4) {
    if (differs(before, after, i)) changedPixels++;
    if (differs(after, control, i)) referenceDiffPixels++;
  }
  const png = data => {
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
    return canvas.toDataURL('image/png').split(',')[1];
  };
  const adapter = r.device.adapterInfo;
  return { enabled, width, height, sites, samples, indexBytes: index.array.byteLength, changedPixels, referenceDiffPixels,
    build: BUILD, edition: edition(), map: pin.map, camera: [x, y, z, pin.height], renderer: 'webgpu',
    adapter: { vendor: adapter.vendor, architecture: adapter.architecture, fallback: adapter.isFallbackAdapter },
    depths: sites.map(([x, y]) => c.offsetAt(x, y)), images: { before: png(before), after: png(after), control: png(control) } };
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const out = mkdtempSync(join(tmpdir(), 'swr-terrain-index-'));
  console.log('Evidence:', out);
  const pins = Object.fromEntries(sourceFiles.map(file => [file, hash(readFileSync(join(__dirname, '..', built ? 'dist' : 'public', file)))]));
  const expectedBuild = built ? JSON.parse(readFileSync(join(__dirname, '../dist/build.json'), 'utf8')).build : null;
  const rows = [];
  try {
    for (const enabled of args.reverse ? [true, false] : [false, true]) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' }), errors = [];
      try {
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', m => {
          if (/GPUValidationError|Shader Error|Error while (?:validating|parsing WGSL)/i.test(m.text())) errors.push(m.text().slice(0, 240));
        });
        if (!built) await useCheckout(page);
        await page.addInitScript(on => sessionStorage.setItem('swr-webgpu-terrain-index-ranges', on ? '1' : '0'), enabled);
        await page.goto(base.href);
        const frame = await (await page.waitForSelector('#game')).contentFrame();
        await frame.waitForFunction(() => window.game?.ui && game.craters && game.gpuOn && !game.warming && document.querySelector('#loading.hidden'), null, { timeout: 60000 });
        if (built) for (const [source, digest] of Object.entries(pins)) {
          const response = await page.request.get(new URL(source, frame.url()).href);
          assert(response.ok(), `Could not pin served package source ${source}`);
          assert.equal(hash(await response.body()), digest, `Mounted server is not serving local dist: ${source}`);
        }
        const { images, ...row } = await frame.evaluate(observe, pin);
        for (const [key, data] of Object.entries(images)) writeFileSync(join(out, `${enabled ? 'range' : 'full'}-${key}.png`), Buffer.from(data, 'base64'));
        rows.push({ ...row, pins, errors });
        writeFileSync(join(out, 'report.json'), JSON.stringify({ source: built ? 'production-web' : 'checkout-overlay', chrome: browser.version(), route: pin.route, rows }, null, 2) + '\n');
        assert.deepEqual(errors, []);
        if (built) assert.equal(row.build, expectedBuild, 'Wrong production build label');
        assert.equal(row.enabled, enabled, 'Wrong mounted feature state');
        assert(row.samples.filter((_, i) => i % 2 === 0).every(n => n === 0), 'Unchanged draws must not reupload the coarse index');
        assert(row.changedPixels > 100, 'Impacts did not visibly change the image');
        assert.equal(row.referenceDiffPixels, 0, 'Rendered impact differs from the full-upload reference');
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
  const full = rows.find(r => !r.enabled), range = rows.find(r => r.enabled);
  for (const key of ['build', 'edition', 'map', 'camera', 'renderer', 'adapter', 'pins', 'sites', 'depths', 'indexBytes', 'width', 'height'])
    assert.deepEqual(full[key], range[key], `Mismatched pin ${key}`);
  assert(full.depths.every(v => v < -2), 'Each grenade should have made a real crater');
  assert.equal(full.samples.length, 2 * (pin.sites.length - 1) + 1);
  assert.equal(range.samples.length, full.samples.length);
  for (let i = 1; i < full.samples.length; i += 2) {
    assert.equal(full.samples[i], full.indexBytes);
    assert(range.samples[i] > 0 && range.samples[i] < full.samples[i] * .01, 'Expected a bounded local upload');
  }
  const total = samples => samples.reduce((sum, n) => sum + n, 0);
  console.log(`PASS ${pin.map} ${range.build}: ${total(full.samples)} → ${total(range.samples)} coarse-index bytes over ${pin.sites.length - 1} measured impacts; no idle writes or same-frame pixel differences.`);
})().catch(e => { console.error(e); process.exitCode = 1; });
