// Exercise actual WebGPU attachments and readbacks inside the mounted Universal game frame.
// The isolated context uses this checkout's modules, the mounted game still owns its launch.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await useCheckout(context);
    const page = await context.newPage();
    await page.goto(process.env.EW_BASE || 'http://127.0.0.1:8590/', { waitUntil: 'domcontentloaded' });
    await page.frameLocator('#game').locator('[data-id="TITLE_PLAY"]:visible').waitFor({ timeout: 45000 });
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    const result = await frame.evaluate(async () => {
      const [{ GPURenderer }, { gfx }, { Scene, PerspectiveCamera }, { env }, { programSources, lighting }] = await Promise.all([
        import('/js/gpu/renderer.js'), import('/js/gfx.js'), import('three'), import('/js/gpu/env.js'), import('/js/model.js')
      ]);
      env.programSources = programSources;
      env.lighting = lighting;
      const canvas = document.createElement('canvas');
      const r = await GPURenderer.create(canvas);
      if (!r) throw Error('The mounted browser did not offer a compatible native WebGPU adapter');
      const previousAA = gfx.aa, previousHDR = gfx.hdrMode;
      try {
        const scene = new Scene(), camera = new PerspectiveCamera();
        gfx.hdrMode = 'off';
        r.setSize(32, 16, false);
        r.setClearColor(0x40a0e0, 1);
        r.device.pushErrorScope('validation');
        const frames = [];
        for (const aa of [true, false, true]) {
          gfx.aa = aa;
          const reads = [r.readNext(), r.readNext()];
          r.render(scene, camera);
          r.endFrame();
          const [a, b] = await Promise.race([
            Promise.all(reads), new Promise((_, reject) => setTimeout(() => reject(Error('canvas readback timed out')), 5000))
          ]);
          frames.push({ samples: r.canvasState.samples, distinct: a.data.buffer !== b.data.buffer, pixel: Array.from(a.data.slice(0, 4)), samePixel: a.data.slice(0, 4).every((v, i) => v === b.data[i]) });
        }
        return { frames, validation: (await r.device.popErrorScope())?.message || null };
      } finally {
        gfx.aa = previousAA;
        gfx.hdrMode = previousHDR;
        r.dispose();
      }
    });
    assert.equal(result.validation, null);
    assert.deepEqual(result.frames.map(row => row.samples), [4, 1, 4]);
    for (const frame of result.frames) {
      assert(frame.distinct && frame.samePixel, 'both requests get independent copies of the same pixels');
      assert.deepEqual(frame.pixel, [0x40, 0xa0, 0xe0, 0xff]);
    }
    console.log('Mounted native WebGPU: 4x → off → 4x, two valid independent captures per frame');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
