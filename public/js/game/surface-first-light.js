// First light needs only bytes already in the TED. No texture read, mesh download
// or secondary renderer is on the critical path to picking an authored site.
export function firstLight(t, light) {
  const cv = document.createElement('canvas'),
    cols = t.width ?? t.size,
    rows = t.height ?? t.size;
  const edge = 320,
    scale = edge / Math.max(cols, rows);
  const w = (cv.width = Math.max(2, Math.round(cols * scale))),
    h = (cv.height = Math.max(2, Math.round(rows * scale)));
  const ctx = cv.getContext('2d'),
    img = ctx.createImageData(w, h),
    data = img.data,
    H = t.heights,
    stride = t.size,
    [sx, sy, sz] = light.dir,
    water = t.water?.mode === 1 ? t.water : null,
    layers = t.layers.map(l => l.diffuse || [1, 1, 1]),
    none = [1, 1, 1];
  for (let y = 0; y < h; y++) {
    const gy = (y * (rows - 1)) / (h - 1),
      j = Math.min(rows - 2, Math.floor(gy)),
      fy = gy - j;
    for (let x = 0; x < w; x++) {
      const gx = (x * (cols - 1)) / (w - 1),
        i = Math.min(cols - 2, Math.floor(gx)),
        fx = gx - i,
        a = j * stride + i,
        b = a + stride,
        nx = (H[a] - H[a + 1]) * (1 - fy) + (H[b] - H[b + 1]) * fy,
        ny = (H[a] - H[b]) * (1 - fx) + (H[a + 1] - H[b + 1]) * fx,
        height = (H[a] * (1 - fx) + H[a + 1] * fx) * (1 - fy) + (H[b] * (1 - fx) + H[b + 1] * fx) * fy,
        sun = Math.max(0, (nx * sx + ny * sy + 20 * sz) / Math.hypot(nx, ny, 20)),
        c = layers[t.layerIndex[a]] || none,
        wet = water && height < water.level,
        k = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++)
        data[k + ch] = wet
          ? 105 + 90 * water.tint[ch]
          : 160 * c[ch] * (light.sky[ch] * (0.48 + (0.52 * t.shade[a]) / 254) + light.direct[ch] * sun);
      data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}
