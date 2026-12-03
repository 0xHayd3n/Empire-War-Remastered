// Original astronomical model, in units of the optical disk radius. No image,
// celestial map, campaign RNG or mod lookup. The same seed describes one galaxy
// in the live scene and in the isolated chooser worker.
function generator(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
}
import { naturalDisk } from './spiral-registration.js';
const turn = 2 * Math.PI;
export function spiralFrame(points, plane = 0) {
  // Script-only outliers must not push the central bulge off the chart.
  const axis = i => {
    const v = points
      .map(p => p[i])
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    if (!v.length) return [0, 0];
    const trim = Math.floor(v.length * 0.035);
    return [v[trim], v[v.length - 1 - trim]];
  };
  const [x, X] = axis(0),
    [y, Y] = axis(1);
  const radius = Math.max(160, Math.min(2300, 0.79 * Math.max(X - x, Y - y)));
  // The disk is beyond (not coplanar with) the gameplay board. Its near side
  // has measurable thickness and foreground stars remain in front of it.
  return { x: (x + X) / 2 - 0.12 * radius, y: (y + Y) / 2 + 2.48 * radius, z: plane - 1.48 * radius, radius };
}

export function stellarPopulation(fit = naturalDisk) {
  const { arms, pitch, phase, yaw, aspect } = fit,
    co = Math.cos(yaw),
    si = Math.sin(yaw);
  const rng = generator(0x7356b1af),
    gaussian = () => Math.sqrt(-2 * Math.log(rng())) * Math.cos(turn * rng());
  const disk = 17920,
    bulge = 2048,
    distant = 19456,
    n = disk + bulge + distant;
  const sources = new Float32Array(n * 4),
    light = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = rng() * turn,
      young = i < disk && i % 4 !== 0;
    let x, y, z, aperture;
    const rare = rng() ** 8;
    if (i < disk) {
      const r = 0.035 + 0.98 * (rng() + rng()) * 0.5;
      const winding = young
        ? (((i - Math.floor(i / 4)) % arms) * turn) / arms + pitch * Math.log(r + 0.07) + phase + gaussian() * (0.07 + 0.06 / (r + 0.14))
        : a;
      x = r * Math.cos(winding);
      y = r * Math.sin(winding);
      z = gaussian() * (young ? 0.017 : 0.048) + 0.016 * Math.sin(3 * winding + 0.7) * r * r;
      aperture = 0.00055 + 0.0018 * rare;
    } else if (i < disk + bulge) {
      x = 0.128 * gaussian();
      y = 0.087 * gaussian();
      z = 0.056 * gaussian();
      aperture = 0.0005 + 0.0014 * rare;
    } else {
      const h = 2 * rng() - 1,
        s = Math.sqrt(1 - h * h),
        d = 4.5 + 8 * rng();
      x = d * s * Math.cos(a);
      y = d * s * Math.sin(a);
      z = d * h;
      aperture = d * (0.00032 + 0.00058 * rare);
    }
    if (i < disk + bulge) [x, y] = [x * co - y * aspect * si, x * si + y * aspect * co];
    sources.set([x, y, z, aperture], 4 * i);
    const temp = rng(),
      hot = young ? temp > 0.19 : temp > 0.78,
      amber = !hot && temp < 0.32;
    const energy = 0.055 + 0.24 * rng() ** 2 + 0.52 * rare;
    light.set([energy * (hot ? 0.73 : 1), energy * (amber ? 0.77 : 0.87), energy * (amber ? 0.58 : hot ? 1 : 0.84)], 3 * i);
  }
  return { sources, light, count: n };
}

// Small, seamless stochastic coefficients; *not* a picture of the disk.
// Sampled at different scales and orientations to fold gas and split dust lanes.
export function cloudCoefficients() {
  const rng = generator(0xbc1659),
    size = 128,
    table = new Uint8Array(size * size * 4);
  const lattice = new Float32Array(size * size * 4);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng();
  const cubic = t => t * t * (3 - 2 * t),
    mix = (a, b, t) => a + (b - a) * t;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (let c = 0; c < 4; c++) {
        let v = 0;
        for (const [period, weight] of [
          [8, 0.51],
          [16, 0.27],
          [32, 0.145],
          [64, 0.075]
        ]) {
          const u = (x * period) / size,
            w = (y * period) / size,
            a = Math.floor(u),
            b = Math.floor(w),
            t = cubic(u - a),
            s = cubic(w - b);
          const at = (i, j) => lattice[((j % period) * size + (i % period)) * 4 + c];
          v += weight * mix(mix(at(a, b), at(a + 1, b), t), mix(at(a, b + 1), at(a + 1, b + 1), t), s);
        }
        table[(y * size + x) * 4 + c] = Math.round(255 * v);
      }
  return { size, table };
}
