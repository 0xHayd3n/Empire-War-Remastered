// Mounted renderer, stock steep plateau and dry mission. Independently compare
// the whole visible terrain with and without the raised case, not just a socket
// at screen centre. The live mesh remains non-pickable; a probe measures it.
module.exports = async function checkTabletClearance(frame) {
  const results = await frame.evaluate(async () => {
    const T = await import('three'),
      { loadSurfaceField } = await import('/js/game/surface-scene.js');
    const R = game.renderer,
      rows = [];
    const cv = document.createElement('canvas');
    cv.width = R.domElement.width;
    cv.height = R.domElement.height;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    for (const map of ['_LAND_PLANET_BONADAN_02.TED', 'RM02_INTERPRETING_THE_NETWORK.TED']) {
      const f = await loadSurfaceField(map, () => true);
      try {
        f.tilt(1, false);
        f.frame([], null, { top: 5, bottom: 10 }, true);
        const { mesh } = f.tablet,
          { geometry, u, cx, cy, radius } = f.footprint,
          peak = geometry.boundingBox.max.z;
        const probe = new T.Mesh(mesh.geometry, mesh.material),
          down = new T.Vector3(0, 0, -1);
        const headroom = Array.from({ length: 32 }, (_, i) => {
          const a = (i * Math.PI) / 16;
          return [cx + (radius + 0.21 * u) * Math.cos(a), cy + (radius + 0.21 * u) * Math.sin(a)];
        }).map(([x, y]) => {
          const ray = new T.Raycaster(new T.Vector3(x, y, peak + u * 8), down);
          if (ray.intersectObject(mesh, false).length) throw Error('Housing acquired a pick target');
          return ray.intersectObject(probe, false)[0].point.z - peak;
        });
        async function shot() {
          const gpu = R.readNext?.();
          f.render(R);
          R.endFrame?.();
          if (gpu) return (await gpu).data;
          ctx.drawImage(R.domElement, 0, 0);
          return ctx.getImageData(0, 0, cv.width, cv.height).data;
        }
        await shot();
        await R.settle?.();
        const full = await shot();
        const skirt = f.tablet.margin;
        if (!skirt) throw Error('Missing round survey margin');
        skirt.visible = false;
        const bare = await shot();
        skirt.visible = true;
        mesh.visible = false;
        const relief = await shot();
        f.globe.plate.visible = false;
        if (f.optics.water) f.optics.water.visible = false;
        const empty = await shot();
        const delta = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
        let field = 0,
          covered = 0,
          housing = 0,
          marginPixels = 0;
        // Ignore antialiased boundaries: the case is supposed to be visible
        // through holes and around the edge. Compare the terrain interior only.
        const stride = cv.width * 4;
        for (let i = stride + 4; i < full.length - stride - 4; i += 4) {
          if (delta(relief, empty, i) < 4) {
            if (delta(full, bare, i) > 15) marginPixels++;
            if (delta(full, empty, i) > 15) housing++;
            continue;
          }
          if ([i, i - 4, i + 4, i - stride, i + stride].every(k => delta(relief, empty, k) > 15)) {
            field++;
            if (delta(full, relief, i) > 15) covered++;
          }
        }
        rows.push({
          map,
          api: R.constructor.name,
          headroom: Math.round(Math.min(...headroom)),
          span: Math.min(f.footprint.w, f.footprint.h),
          field,
          covered,
          housing,
          marginPixels
        });
      } finally {
        f.dispose();
      }
    }
    return rows;
  });
  console.log('Tablet clearance:', results);
  const assert = require('node:assert/strict');
  for (const r of results) {
    assert(r.headroom > r.span * 0.01 && r.field > 10000 && r.housing > 500 && r.marginPixels > 1000, r.map);
    assert(r.covered / r.field < 0.0005, `${r.map}: case obscured ${r.covered}/${r.field} terrain pixels`);
  }
};
