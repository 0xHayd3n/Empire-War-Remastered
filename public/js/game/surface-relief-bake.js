// Pure relief bake math: the authored shade sun grid and the painted-pixel raster for one parsed
// TED land terrain. Both the short-lived worker and the main-thread fallback run these same
// functions, so the texels, texture sampling and lighting do not depend on where the bake ran.
// No DOM, no THREE, no game state: rows can be computed in any order, one slice at a time.

export const CELL = 20;
export const TILE_PX = 64;
export const MAX_LAYERS = 12;
const GAP = 0.002;

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// Water tint and depth fade for the bake, including a negative authored level.
export function reliefWater(water) {
  const wet = !!water && water.mode === 1 && Number.isFinite(water.level);
  return {
    wet,
    level: wet ? water.level : 0,
    tint: water?.tint || [1, 1, 1],
    fade: water && water.fade > 0 ? water.fade : 10
  };
}

// Bake pixel size and world footprint: the longest preview edge and the map's own aspect.
export function bakeSpan(width, height, longest) {
  const spanX = (width - 1) * CELL,
    spanY = (height - 1) * CELL,
    aspect = spanX / spanY,
    cw = Math.max(32, Math.round(aspect >= 1 ? longest : longest * aspect)),
    ch = Math.max(32, Math.round(aspect >= 1 ? longest / aspect : longest));
  return { spanX, spanY, cw, ch, worldPerPx: Math.max(spanX / cw, spanY / ch) };
}

// Authored shade sun for rows [y0,y1): slope light with up-sun relief occlusion. Test the actual
// relief up-sun at a few increasing distances; ridges shelter their lee side without a shadow pass.
export function sunRows(h, n, width, height, [sx, sy, sz], out, y0, y1) {
  const horizontal = Math.hypot(sx, sy),
    taps =
      horizontal > 0.01
        ? [1, 3, 7, 15].map(k => [Math.round((sx / horizontal) * k), Math.round((sy / horizontal) * k), (k * CELL * sz) / horizontal])
        : [];
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < width; x++) {
      const l = h[y * n + Math.max(0, x - 1)],
        r = h[y * n + Math.min(width - 1, x + 1)],
        d = h[Math.max(0, y - 1) * n + x],
        u = h[Math.min(height - 1, y + 1) * n + x],
        nx = (l - r) / (2 * CELL),
        ny = (d - u) / (2 * CELL),
        len = Math.hypot(nx, ny, 1),
        top = h[y * n + x];
      let blocked = 0;
      for (const [dx, dy, rise] of taps) {
        const xx = x + dx,
          yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < width && yy < height) blocked = Math.max(blocked, h[yy * n + xx] - top - rise);
      }
      out[y * width + x] = clamp((nx * sx + ny * sy + sz) / len, 0, 1) * (1 - 0.6 * clamp(blocked / 30, 0, 1));
    }
  }
  return out;
}

export function sunGrid(h, n, width, height, dir) {
  return sunRows(h, n, width, height, dir, new Float32Array(width * height), 0, height);
}

const wrap = (v, m) => ((v % m) + m) % m;

export function sampleTex(t, u, v, out) {
  const w = t.w,
    d = t.data,
    fx = (u - Math.floor(u)) * w - 0.5,
    fy = (v - Math.floor(v)) * t.h - 0.5,
    x0 = Math.floor(fx),
    y0 = Math.floor(fy),
    tx = fx - x0,
    ty = fy - y0,
    xa = wrap(x0, w),
    xb = xa + 1 === w ? 0 : xa + 1,
    ya = wrap(y0, t.h),
    yb = ya + 1 === t.h ? 0 : ya + 1,
    o00 = (ya * w + xa) * 4,
    o10 = (ya * w + xb) * 4,
    o01 = (yb * w + xa) * 4,
    o11 = (yb * w + xb) * 4,
    w00 = (1 - tx) * (1 - ty),
    w10 = tx * (1 - ty),
    w01 = (1 - tx) * ty,
    w11 = tx * ty;
  out[0] = d[o00] * w00 + d[o10] * w10 + d[o01] * w01 + d[o11] * w11;
  out[1] = d[o00 + 1] * w00 + d[o10 + 1] * w10 + d[o01 + 1] * w01 + d[o11 + 1] * w11;
  out[2] = d[o00 + 2] * w00 + d[o10 + 2] * w10 + d[o01 + 2] * w01 + d[o11 + 2] * w11;
}

export function fallbackColour(tiles) {
  let r = 0,
    g = 0,
    b = 0,
    k = 0;
  for (const t of tiles) {
    if (!t.data) continue;
    for (let i = 0; i < t.data.length; i += 16) {
      r += t.data[i];
      g += t.data[i + 1];
      b += t.data[i + 2];
      k++;
    }
  }
  return k ? [r / k, g / k, b / k] : null;
}

/**
 * Bind one bake's inputs once, then rasterise any pixel row range into the same buffer.
 * @param {object} s {h, cell, shade, n, width, height, cw, ch, spanX, spanY, light, water, layers, tiles, sun}
 * @returns {{rows: (py0: number, py1: number, img: Uint8ClampedArray) => void}}
 */
export function rasterState(s) {
  const { h, cell, shade, n, width, height, cw, ch, spanX, spanY, light, water, layers, tiles, sun } = s,
    fallback = fallbackColour(tiles),
    // A valid height field doesn't stop being a battlefield when a Workshop texture is absent.
    // With no sampled paint, shade the TED's layer colours as a relief survey; never borrow art.
    untextured = layers.map(layer => (layer?.diffuse || [1, 1, 1]).map(v => 154 * clamp(v, 0, 1))),
    neutral = [154, 154, 154],
    tileByLayer = [],
    wet = !!water?.wet,
    level = wet ? water.level : 0,
    tint = water?.tint || [1, 1, 1],
    fade = water?.fade > 0 ? water.fade : 10,
    wr = clamp(tint[0], 0, 1) * 255,
    wg = clamp(tint[1], 0, 1) * 255,
    wb = clamp(tint[2], 0, 1) * 255,
    tex = new Float64Array(3),
    wt = new Float64Array(4),
    ci = new Int32Array(4),
    cv4 = new Int32Array(4);
  for (const t of tiles) if (t.data) tileByLayer[t.layer] = t;
  function rows(py0, py1, img) {
    for (let py = py0; py < py1; py++) {
      const wy = ((py + 0.5) / ch) * spanY,
        gy = clamp(wy / CELL, 0, height - 1.001),
        y0 = gy | 0,
        fy = gy - y0,
        y1 = Math.min(height - 1, y0 + 1),
        qy = 1 - fy,
        r00 = y0 * n,
        r10 = y1 * n,
        w00 = y0 * width,
        w10 = y1 * width;
      for (let px = 0; px < cw; px++) {
        const wx = ((px + 0.5) / cw) * spanX,
          gx = clamp(wx / CELL, 0, width - 1.001),
          x0 = gx | 0,
          fx = gx - x0,
          x1 = Math.min(width - 1, x0 + 1),
          qx = 1 - fx;
        ci[0] = r00 + x0;
        ci[1] = r00 + x1;
        ci[2] = r10 + x0;
        ci[3] = r10 + x1;
        cv4[0] = w00 + x0;
        cv4[1] = w00 + x1;
        cv4[2] = w10 + x0;
        cv4[3] = w10 + x1;
        wt[0] = qx * qy;
        wt[1] = fx * qy;
        wt[2] = qx * fy;
        wt[3] = fx * fy;
        let r = 0,
          g = 0,
          b = 0,
          top = 0,
          dark = 0,
          direct = 0,
          lastTile = null,
          lastHeight = 0;
        for (let c = 0; c < 4; c++) {
          const weight = wt[c];
          if (weight < GAP) continue;
          const T = tileByLayer[cell[ci[c]]];
          if (!T) {
            const colour = fallback || untextured[cell[ci[c]]] || neutral;
            r += colour[0] * weight;
            g += colour[1] * weight;
            b += colour[2] * weight;
          } else {
            // Adjacent cells usually sample the same untilted layer at the same UV.
            if (T !== lastTile || (T.vz && lastHeight !== h[ci[c]])) {
              lastTile = T;
              lastHeight = h[ci[c]];
              sampleTex(T, T.ux * wx + T.uy * wy, T.vx * wx + T.vy * wy + T.vz * lastHeight, tex);
            }
            r += tex[0] * T.dr * weight;
            g += tex[1] * T.dg * weight;
            b += tex[2] * T.db * weight;
          }
          top += h[ci[c]] * weight;
          dark += shade[ci[c]] * weight;
          direct += sun[cv4[c]] * weight;
        }
        const shelter = 0.48 + 0.52 * clamp(dark / 254, 0, 1);
        let cr = r * (light.sky[0] * shelter + light.direct[0] * direct),
          cg = g * (light.sky[1] * shelter + light.direct[1] * direct),
          cb = b * (light.sky[2] * shelter + light.direct[2] * direct);
        if (wet && top < level) {
          const a = clamp(0.46 + 0.5 * clamp((level - top) / Math.max(2, fade), 0, 1), 0, 0.92),
            waterLight = 0.72 + 0.35 * Math.max(0, light.dir[2]);
          cr += (wr * waterLight - cr) * a;
          cg += (wg * waterLight - cg) * a;
          cb += (wb * waterLight - cb) * a;
        }
        const o = (py * cw + px) * 4;
        img[o] = cr;
        img[o + 1] = cg;
        img[o + 2] = cb;
        img[o + 3] = 255;
      }
    }
  }
  return { rows };
}

// Whole bake in one call: the worker path. The main-thread fallback runs the same two pieces
// between yields, so it produces the identical bytes.
export function bakeSurface(s) {
  const sun = sunGrid(s.h, s.n, s.width, s.height, s.light.dir),
    { rows } = rasterState({ ...s, sun }),
    pixels = new Uint8ClampedArray(s.cw * s.ch * 4);
  rows(0, s.ch, pixels);
  return { pixels };
}
