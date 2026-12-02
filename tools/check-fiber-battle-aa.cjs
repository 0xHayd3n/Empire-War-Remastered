// Verify the tactical AA toggle on a real Fiber canvas in mounted Universal.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await useCheckout(context, { fiber: true });
    const page = await context.newPage();
    await page.goto(process.env.EW_BASE || 'http://127.0.0.1:8590/', { waitUntil: 'domcontentloaded' });
    const ui = page.frameLocator('#game');
    await ui.locator('[data-id="TITLE_PLAY"]:visible').waitFor({ timeout: 30000 });
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    const values = await frame.evaluate(async () => {
      const [{ openFiberRenderer }, { PostFX }, { gfx }, THREE] = await Promise.all([
        import('/js/gpu/renderer-stack.js'), import('/js/game/post.js'), import('/js/gfx.js'), import('three')
      ]);
      const r = await openFiberRenderer({ antialias: false, stencil: true });
      if (!r?.isFiberRenderer) throw Error('Expected Fiber in mounted Universal');
      r.outputColorSpace = THREE.LinearSRGBColorSpace;
      const originalAA = gfx.aa;
      const fx = new PostFX(r);
      try {
        r.setSize(32, 32, false);
        fx.resize(32, 32);
        const gl = r.getContext(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
        r.setClearColor(new THREE.Color().setRGB(0.25, 0.5, 0.75));
        const frames = [];
        for (const aa of [true, false, true]) {
          gfx.aa = aa;
          r.fiberFrame(() => {
            const post = fx.begin();
            r.render(scene, camera);
            const samples = post ? fx.targets.scene.samples : 0;
            if (post) fx.end(camera);
            const pixel = new Uint8Array(4);
            gl.readPixels(16, 16, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            frames.push({ samples, pixel: [...pixel], glError: gl.getError() });
          });
        }
        return { frames, backingAA: gl.getContextAttributes().antialias };
      } finally {
        gfx.aa = originalAA;
        fx.resize(1, 1);
        await r.fiberDispose();
      }
    });
    assert.equal(values.backingAA, false);
    assert.deepEqual(values.frames.map(v => v.samples), [4, 0, 4]);
    for (const { pixel, glError } of values.frames) {
      assert.equal(glError, 0);
      assert(pixel[2] > pixel[1] && pixel[1] > pixel[0] && pixel[0] > 0, `expected a visible color, got ${pixel}`);
    }
    assert(values.frames[0].pixel.every((v, i) => Math.abs(v - values.frames[1].pixel[i]) <= 1), JSON.stringify(values));
    console.log('Mounted Fiber: battle AA 4x → off → 4x on the same canvas, with matching color');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
