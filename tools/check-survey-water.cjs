// Uses the real field and renderer through check-surface-arrival's mounted campaign.
module.exports = async function water(frame) {
  const result = await frame.evaluate(async () => {
    const { loadSurfaceField } = await import('/js/game/surface-scene.js'),
      R = game.renderer,
      res = [];
    for (const name of ['_MP_LAND_KAMINO.TED', '_MP_LAND_HOTH.TED']) {
      const f = await loadSurfaceField(name, () => true);
      try {
        await f.prepareDetail();
        f.tilt(1, false);
        f.frame([], null, { top: 5, bottom: 10 }, true);
        const cv = document.createElement('canvas');
        cv.width = R.domElement.width;
        cv.height = R.domElement.height;
        const ctx = cv.getContext('2d', { willReadFrequently: true }),
          u = f.optics.surface.uniforms;
        // Use the field renderer without the main campaign's optional sky/models.
        async function pixels(t) {
          u.optics.value.x = t;
          const gpu = R.readNext?.();
          f.render(R);
          R.endFrame?.();
          if (gpu) return (await gpu).data;
          ctx.drawImage(R.domElement, 0, 0);
          return ctx.getImageData(0, 0, cv.width, cv.height).data;
        }
        await pixels(0);
        await R.settle?.();
        const on = await pixels(0),
          on2 = await pixels(3);
        const info = u.maskInfo.value,
          old = info.clone();
        info.z = 0;
        info.w = -1;
        const dry = await pixels(0),
          dry2 = await pixels(3);
        info.copy(old);
        let painted = 0,
          waves = 0,
          leak = 0,
          lit = 0;
        for (let i = 0; i < on.length; i += 4) {
          let delta = 0,
            phase = 0;
          for (let j = 0; j < 3; j++) {
            delta += Math.abs(on[i + j] - dry[i + j]);
            phase += Math.abs(on2[i + j] - on[i + j] - (dry2[i + j] - dry[i + j]));
          }
          if (on[i] + on[i + 1] + on[i + 2] > 15) lit++;
          if (delta > 6) painted++;
          if (phase > 5) waves++;
          if (delta === 0 && phase > 14) leak++;
        }
        res.push({ api: R.constructor.name, name, wet: f.optics.wet, lit, painted, waves, leak });
      } finally {
        f.dispose();
      }
    }
    return res;
  });
  const assert = require('node:assert/strict');
  console.log('Rendered wet / dry:', result);
  assert(result.every(r => r.lit > 10000));
  assert(result[0].wet && result[0].painted > result[0].lit * 0.15 && result[0].waves > 2000);
  assert(!result[1].wet && result[1].painted === 0 && result[1].waves === 0);
};
