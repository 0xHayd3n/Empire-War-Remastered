// Mounted campaign plus real GPU readback. Isolate a fixed build pad to tell
// its pulse from the moving field beneath it; separately sample the sweep on
// both halves of the aperture. No campaign orders or asset substitutions.
module.exports = async function checkSurveySignals(frame, page) {
  const assert = require('node:assert/strict');
  await frame.waitForFunction(() => {
    const s = game.surfaceCommand;
    return s.groundRows.some(r => r.purpose === 'Capturable build pad' && s.field.figures.get(r.key)?.measure);
  });
  const sample = await frame.evaluate(async () => {
    const T = await import('three'),
      s = game.surfaceCommand,
      f = s.field,
      R = game.renderer;
    const row = s.groundRows.find(r => r.purpose === 'Capturable build pad' && f.figures.get(r.key)?.measure),
      fig = f.figures.get(row.key);
    const reserved = s.groundRows.filter(r => r.reservation && !r.record),
      movable = s.groundRows.filter(r => r.record && !r.site.fixed);
    const scene = new T.Scene(),
      copy = fig.root.clone();
    scene.add(copy);
    const cv = document.createElement('canvas');
    cv.width = R.domElement.width;
    cv.height = R.domElement.height;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    const read = async draw => {
      const gpu = R.readNext?.();
      draw();
      R.endFrame?.();
      if (gpu) return (await gpu).data;
      ctx.drawImage(R.domElement, 0, 0);
      return ctx.getImageData(0, 0, cv.width, cv.height).data;
    };
    const only = async t => {
      fig.signal.illuminate(t, f.footprint, fig.root.position, true, f.span / f.h);
      return read(() => {
        R.clear();
        R.render(scene, f.camera);
      });
    };
    const diff = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    await only(0);
    await R.settle?.();
    const dark = await only(2.55),
      bright = await only(0.85);
    let pulsePixels = 0;
    for (let i = 0; i < bright.length; i += 4) if (diff(bright, dark, i) > 9) pulsePixels++;
    const u = f.optics.surface.uniforms.optics.value,
      old = u.x;
    async function table(t) {
      u.x = t;
      return read(() => f.render(R));
    }
    const a = await table(0),
      b = await table(2.8);
    u.x = old;
    const mid = f.footprint.bounds.getCenter(new T.Vector3()).project(f.camera);
    let near = 0,
      far = 0;
    for (let i = 0; i < a.length; i += 4)
      if (diff(a, b, i) > 20) {
        if ((i / 4) % cv.width < ((mid.x + 1) * cv.width) / 2) near++;
        else far++;
      }
    return {
      api: R.constructor.name,
      body: fig.resolvedFile,
      pulsePixels,
      sweep: [near, far],
      stationary: s.nodes.get(row.key).dataset.signal === 'build' && !s.accepts(row) && !fig.shadow?.visible,
      distinct: movable.length > 0 && movable.every(r => !f.figures.get(r.key)?.signal && !s.nodes.get(r.key).dataset.signal),
      reserved: reserved.length,
      paused: game.paused
    };
  });
  const clock = paused =>
    frame.evaluate(async paused => {
      const f = game.surfaceCommand.field,
        u = f.optics.surface.uniforms.optics.value;
      const t = u.x;
      for (let i = 0; i < 3; i++) {
        await new Promise(requestAnimationFrame);
        f.optics.pose(f.globe.projection, f.span / f.h, paused);
      }
      return u.x - t;
    }, paused);
  assert.equal(await clock(false), 0, 'reduced motion freezes the projection');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  assert.equal(await clock(true), 0, 'pause freezes optics');
  assert((await clock(false)) > 0, 'the projector clock advances in play');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  console.log('Fixed site and table sweep:', sample);
  assert(sample.stationary && sample.distinct && sample.pulsePixels > 8 && sample.sweep.every(n => n > 1000));
};
