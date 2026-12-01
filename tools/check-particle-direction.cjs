// Mounted Universal check for the no-direction particle program.
// One frozen ground-offensive game, one real WebGPU renderer, real Batch meshes
// staged with synthetic sprite data. For each particle kind (normal, additive,
// heat, dust) the same data is drawn through the stock path (last argument true
// or omitted) and through the no-direction variant (last argument false), and
// the captured canvas pixels are compared in the same frozen frame state.
//
//   node tools/check-particle-direction.cjs
//
// PASS prints one line: every kind draws on both paths, a stretched sprite still
// changes pixels on the stock path, an unstretched sprite is pixel-identical
// across the two paths, and only last=false keys '|nodir' and ignores dir.w.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');

const ORIGIN = 'http://127.0.0.1:8590/';
const ROUTE = 'ground-offensive';
const FLAG = 'swr-webgpu-particle-compact-direction';
const KINDS = ['normal', 'additive', 'heat', 'dust'];
const backend = process.argv.includes('--webgl') ? 'webgl' : 'webgpu';
const MIN_DRAW = 400; // pixels a staged sprite set must change against the clear colour
const MIN_MOVE = 100; // pixels a stretched sprite must move on the stock path

// Runs in the mounted game frame. Everything is local to this function so the
// whole stage is one evaluate() call.
async function stage({ kinds, backend }) {
  const gpu = backend === 'webgpu';
  const T = await import('three');
  const { Batch } = await import('/js/particles.js');
  const { families } = await import('/js/gpu/programs.js');
  const g = window.game,
    w = g && g.world,
    r = g && (gpu ? g.gpu : g.renderer),
    pm = g && g.fx;
  if (!g || !r || r.isMirror || (gpu ? !g.gpuOn : g.gpuOn || !r.isWebGLRenderer) || !pm?.frames?.value || !pm.dustAir)
    throw Error('Expected the mounted ground offensive on ' + backend);

  const paused = g.paused,
    suspended = g.modeSuspended;
  const clear = [...r.getClearColor(new T.Color()).toArray(), r.getClearAlpha()];
  const previousTarget = r.getRenderTarget(), previousAutoClear = r.autoClear;
  const checkShaderErrors = r.debug.checkShaderErrors;
  let target;
  const air = pm.dustAir.value.clone();
  g.paused = true;
  g.modeSuspended = true;
  const raf = () => new Promise(requestAnimationFrame);
  const clock = w.time;
  for (let i = 0; i < 3; i++) await raf();
  if (w.time !== clock) throw Error('Mounted game did not freeze');

  try {
    // A dark flat clear makes every kind of blend visible, including additive
    // over saturating white. Restored below.
    r.autoClear = false;
    if (!gpu) r.debug.checkShaderErrors = true;
    r.setClearColor(new T.Color(0.05, 0.05, 0.07), 1);
    pm.dustAir.value.set(0.62, 0.5, 0.38, 1);

    // One synthetic sprite: an opaque warm disc, no retail art.
    const N = 16;
    const tex = new T.DataTexture(new Uint8Array(N * N * 4), N, N, T.RGBAFormat, T.UnsignedByteType);
    const px = tex.image.data;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const dx = ((x + 0.5) / N) * 2 - 1,
          dy = ((y + 0.5) / N) * 2 - 1,
          k = Math.max(0, 1 - Math.hypot(dx, dy)),
          i = (y * N + x) * 4;
        px[i] = 200;
        px[i + 1] = 140 + Math.round(60 * k);
        px[i + 2] = 70;
        px[i + 3] = Math.round(255 * Math.min(1, k * 1.5));
      }
    tex.minFilter = tex.magFilter = T.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;

    const spots = [
      [0, 0, 0, 1],
      [0.95, 0.55, 0, 0.9],
      [-0.85, -0.6, 0.2, 0.95]
    ];
    // cell.z < 0 is the dust mask, and its magnitude is the sprite uv scale.
    const data = (dirW, sign) => {
      const out = { center: [], tint: [], cell: [], slot: [], dir: [], count: spots.length };
      for (const [x, y, z, s] of spots) {
        out.center.push(x, y, z, s);
        out.tint.push(1, 1, 1, 1);
        out.cell.push(0, 0, sign, 0);
        out.slot.push(-1);
        out.dir.push(1, 0, 0, dirW);
      }
      return out;
    };

    const { width, height } = r.domElement;
    const camera = new T.PerspectiveCamera(37, width / height, 0.1, 100);
    camera.up.set(0, 1, 0);
    camera.position.set(0, 0, 8);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    const empty = new T.Scene();
    target = gpu ? null : new T.WebGLRenderTarget(width, height);
    const drawTo = s => {
      r.setRenderTarget(target);
      r.clear();
      r.render(s, camera);
      r.endFrame?.();
    };
    const capture = async s => {
      if (!gpu) {
        drawTo(s);
        const data = new Uint8Array(width * height * 4);
        r.readRenderTargetPixels(target, 0, 0, width, height, data);
        return { width, height, data };
      }
      let timeout;
      const pending = r.readNext();
      drawTo(s);
      try {
        return await Promise.race([
          pending,
          new Promise((_, bad) => { timeout = setTimeout(() => bad(Error('readNext did not resolve')), 20000); })
        ]);
      } finally { clearTimeout(timeout); }
    };
    // Pixels that differ from a reference by more than a channel step.
    const spread = (a, b) => {
      let n = 0;
      for (let i = 0; i < a.length; i += 4)
        if (
          Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) + Math.abs(a[i + 3] - b[i + 3]) > 8
        )
          n++;
      return n;
    };
    const moved = (a, b) => {
      let changed = 0,
        max = 0;
      for (let i = 0; i < a.length; i += 4) {
        let d = 0;
        for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(a[i + k] - b[i + k]));
        if (d > 1) changed++;
        if (d > max) max = d;
      }
      return { changed, max };
    };
    const png = shot => {
      const c = document.createElement('canvas');
      c.width = shot.width;
      c.height = shot.height;
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(shot.data), shot.width, shot.height), 0, 0);
      return c.toDataURL('image/png').split(',')[1];
    };

    drawTo(empty);
    await r.settle?.();
    const bg = await capture(empty);

    const fam = families.find(f => f.name === 'particles');
    if (!fam) throw Error('No particle program family');
    const batch = (kind, stretch) => {
      const args = [tex, kind === 'additive', false, kind === 'heat', pm.frames, kind === 'dust' ? pm.dustAir : null];
      return stretch === 'omit' ? new Batch(...args) : new Batch(...args, stretch);
    };

    const variants = [];
    for (const kind of kinds) {
      const sign = kind === 'dust' ? -1 : 1;
      const paths = { old: batch(kind, true), noDir: batch(kind, false), omitted: batch(kind, 'omit') };
      const flat = data(0, sign),
        run = data(0.9, sign);
      const scenes = new Map();
      const sceneOf = b => {
        let s = scenes.get(b);
        if (!s) {
          s = new T.Scene();
          s.add(b.mesh);
          scenes.set(b, s);
        }
        return s;
      };
      // Warm the pipelines and instance buffers before any measurement.
      for (const b of Object.values(paths)) {
        b.set(flat.count, flat.center, flat.tint, flat.cell, flat.slot, flat.dir);
        if (!gpu) await r.compileAsync(sceneOf(b), camera);
        drawTo(sceneOf(b));
        await r.settle?.();
        drawTo(sceneOf(b));
        await r.settle?.();
      }
      const place = async (b, d) => {
        b.set(d.count, d.center, d.tint, d.cell, d.slot, d.dir);
        return capture(sceneOf(b));
      };
      const oldFlat = await place(paths.old, flat);
      const oldRun = await place(paths.old, run);
      const noDirFlat = await place(paths.noDir, flat);
      const noDirRun = await place(paths.noDir, run);
      const omittedFlat = await place(paths.omitted, flat);

      variants.push({
        kind,
        matched: [paths.old, paths.noDir, paths.omitted].every(b => fam.match(b.material)),
        keys: {
          old: fam.key(paths.old.material, false),
          omitted: fam.key(paths.omitted.material, false),
          noDir: fam.key(paths.noDir.material, false)
        },
        variantDiffers:
          fam.code(paths.noDir.material, false) !== fam.code(paths.old.material, false) ||
          JSON.stringify(fam.attributes(paths.noDir.material, false)) !==
            JSON.stringify(fam.attributes(paths.old.material, false)),
        oldVisible: spread(oldFlat.data, bg.data),
        noDirVisible: spread(noDirFlat.data, bg.data),
        noDirRunVisible: spread(noDirRun.data, bg.data),
        oldDirection: moved(oldFlat.data, oldRun.data),
        noDirDirection: moved(noDirFlat.data, noDirRun.data),
        noDirVsOld: moved(oldFlat.data, noDirFlat.data),
        omittedVsOld: moved(omittedFlat.data, oldFlat.data),
        images: { oldRun: png(oldRun), noDirRun: png(noDirRun) }
      });
    }

    return {
      flag: sessionStorage.getItem('swr-webgpu-particle-compact-direction'),
      width: bg.width,
      height: bg.height,
      frozenAt: clock,
      variants
    };
  } finally {
    r.setRenderTarget(previousTarget);
    target?.dispose();
    r.autoClear = previousAutoClear;
    r.debug.checkShaderErrors = checkShaderErrors;
    r.setClearColor(new T.Color(clear[0], clear[1], clear[2]), clear[3]);
    pm.dustAir.value.copy(air);
    g.paused = paused;
    g.modeSuspended = suspended;
  }
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const out = mkdtempSync(join(tmpdir(), 'swr-particle-direction-'));
  console.log('Evidence:', out);
  const pin = Object.fromEntries(
    ['public/js/particles.js', 'public/js/gpu/programs.js'].map(file => [
      file,
      createHash('sha256').update(readFileSync(join(__dirname, '..', file))).digest('hex')
    ])
  );
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const errors = [];
  try {
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (/GPUValidationError|Shader Error|Error while (?:validating|parsing WGSL)/i.test(m.text())) errors.push(m.text().slice(0, 240));
    });
    await useCheckout(page);
    await page.addInitScript(({ flag, backend }) => {
      sessionStorage.setItem(flag, '1');
      if (backend === 'webgl') sessionStorage.setItem('swr-webgpu-dropped', '1');
    }, { flag: FLAG, backend });
    await page.goto(new URL('#' + ROUTE, ORIGIN).href);
    const frame = await (await page.waitForSelector('#game')).contentFrame();
    await frame.waitForFunction(
      () => window.game?.ui && !game.warming && document.querySelector('#loading.hidden'),
      null,
      { timeout: 120000 }
    );
    const report = await frame.evaluate(stage, { kinds: KINDS, backend });
    for (const variant of report.variants)
      for (const [key, data] of Object.entries(variant.images))
        writeFileSync(join(out, `${variant.kind}-${key}.png`), Buffer.from(data, 'base64'));
    writeFileSync(
      join(out, 'report.json'),
      JSON.stringify({ chrome: browser.version(), route: ROUTE, flag: FLAG, backend, pin,
        report: { ...report, variants: report.variants.map(({ images, ...metrics }) => metrics) }, errors }, null, 2) + '\n'
    );

    assert.deepEqual(errors, [], 'the staged draws raise no GPU or shader errors');
    assert.equal(report.flag, '1', 'the preboot opt-in reached the mounted game');
    assert(report.width > 100 && report.height > 100, 'the mounted canvas was read back');
    assert.deepEqual(report.variants.map(v => v.kind), KINDS, 'every particle kind was staged');
    for (const v of report.variants) {
      assert.ok(v.matched, `${v.kind}: the particle family matches all three batches`);
      assert.match(v.keys.noDir, /\|nodir$/, `${v.kind}: last=false keys a |nodir program (${v.keys.noDir})`);
      assert.equal(v.keys.noDir.slice(0, -'|nodir'.length), v.keys.omitted, `${v.kind}: |nodir is a suffix of the stock key`);
      assert.equal(v.keys.old, v.keys.omitted, `${v.kind}: a stretched batch keeps the stock key`);
      assert.doesNotMatch(v.keys.old, /nodir/, `${v.kind}: only last=false takes the variant`);
      assert.ok(v.variantDiffers, `${v.kind}: |nodir names a real shader or vertex-layout change`);
      assert(v.oldVisible > MIN_DRAW, `${v.kind}: the stock path drew (${v.oldVisible} px)`);
      assert(v.noDirVisible > MIN_DRAW, `${v.kind}: the no-direction path drew (${v.noDirVisible} px)`);
      assert(v.noDirRunVisible > MIN_DRAW, `${v.kind}: the no-direction path draws a stretched sprite too (${v.noDirRunVisible} px)`);
      assert(v.oldDirection.changed > MIN_MOVE, `${v.kind}: dir.w still stretches the stock path (${v.oldDirection.changed} px, max ${v.oldDirection.max})`);
      assert.equal(v.noDirVsOld.max, 0, `${v.kind}: the unstretched RGB image must match stock`);
      assert.equal(v.omittedVsOld.max, 0, `${v.kind}: an omitted last argument keeps the stock path`);
      if (backend === 'webgpu') assert.equal(v.noDirDirection.max, 0, `${v.kind}: the compact WebGPU path ignores dir.w`);
      else assert.deepEqual(v.noDirDirection, v.oldDirection, `${v.kind}: WebGL must keep the original stretch response`);
    }
    console.log(
      `PASS ${backend} particle direction: ${report.variants.map(v => `${v.kind} ${v.oldVisible}/${v.noDirVisible}px draw, ${v.oldDirection.changed}px stretch`).join('; ')}; unstretched RGB matches stock and stretch is retained on the legacy path.`
    );
  } finally {
    await page.close();
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
