// Standalone fixture for public/js/game/survey-envelope.js. No DOM, no three, no
// build step:
//   node tools/test-survey-envelope.mjs
//
// Every case is checked against an exact minimum enclosing circle found by
// exhaustive search (all single, pair and triple circles over the complete
// candidate set), plus a minimality certificate and containment of every vertex
// and every sightline endpoint. The last case measures the dense regular grid
// the mounted surface actually feeds it (161 x 161 = 25,921 vertices).

import assert from 'node:assert/strict';
import { surveyEnvelope } from '../public/js/game/survey-envelope.js';

// The oblique plan sight vector the mounted surface passes to surface-chassis
// tabletFootprint and surface-aperture circularFootprint. Only its ratios matter.
const eye = { x: 0.24, y: -0.92, z: 0.77 };
const drift = { x: eye.x / eye.z, y: eye.y / eye.z };

// A Float32 heightfield laid out like surface-relief's BufferGeometry (world XY,
// Z up, getX/getY/getZ accessors), without importing three.
function heightfield({ x0 = 0, y0 = 0, w = 100, h = 60, cols = 15, rows = 10, height = () => 0 }) {
  const count = cols * rows,
    x = new Float32Array(count),
    y = new Float32Array(count),
    z = new Float32Array(count);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const i = row * cols + col,
        px = x0 + (w * col) / (cols - 1),
        py = y0 + (h * row) / (rows - 1);
      x[i] = px;
      y[i] = py;
      z[i] = height(px, py);
    }
  }
  const position = { count, getX: i => x[i], getY: i => y[i], getZ: i => z[i] };
  return { geometry: { attributes: { position } }, count, x, y, z };
}

// A bare vertex list, for the non-grid mesh case.
function vertices(points) {
  const x = new Float32Array(points.map(p => p[0])),
    y = new Float32Array(points.map(p => p[1])),
    z = new Float32Array(points.map(p => p[2]));
  const position = { count: x.length, getX: i => x[i], getY: i => y[i], getZ: i => z[i] };
  return { geometry: { attributes: { position } }, count: x.length, x, y, z };
}

const maxZ = mesh => mesh.z.reduce((top, z) => (z > top ? z : top), -Infinity);

// The footprint the opening must hold: every real vertex, every swept vertex,
// and the unswept map corners.
function footprint(mesh, top) {
  const { count, x, y, z } = mesh,
    base = [],
    swept = [];
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (let i = 0; i < count; i++) {
    const px = x[i],
      py = y[i],
      dz = top - z[i];
    base.push([px, py]);
    swept.push([px + dz * drift.x, py + dz * drift.y]);
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  const corners = [
    [minX, minY],
    [minX, maxY],
    [maxX, minY],
    [maxX, maxY]
  ];
  return { base, swept, corners, all: [...base, ...swept, ...corners], minX, minY, maxX, maxY };
}

// The bbox-centred aperture surface-aperture.circularFootprint builds today: same
// sweep, centre at the box centre. The envelope must never be looser, and must be
// strictly tighter wherever the map is asymmetric about its own box.
function bboxCentredRadius(mesh, top) {
  const { count, x, y, z } = mesh;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (let i = 0; i < count; i++) {
    if (x[i] < minX) minX = x[i];
    if (x[i] > maxX) maxX = x[i];
    if (y[i] < minY) minY = y[i];
    if (y[i] > maxY) maxY = y[i];
  }
  const cx = (minX + maxX) / 2,
    cy = (minY + maxY) / 2;
  let far = 0;
  for (let i = 0; i < count; i++) {
    const dz = top - z[i];
    far = Math.max(far, (x[i] - cx) ** 2 + (y[i] - cy) ** 2, (x[i] + dz * drift.x - cx) ** 2 + (y[i] + dz * drift.y - cy) ** 2);
  }
  return Math.sqrt(far);
}

const dist2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2;

function circumcircle(a, b, c) {
  const [ax, ay] = a,
    [bx, by] = b,
    [cx, cy] = c,
    d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)),
    scale = Math.abs(ax) + Math.abs(ay) + Math.abs(bx) + Math.abs(by) + Math.abs(cx) + Math.abs(cy) + 1;
  if (!(Math.abs(d) > 1e-14 * scale * scale)) return null;
  const a2 = ax * ax + ay * ay,
    b2 = bx * bx + by * by,
    c2 = cx * cx + cy * cy,
    x = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d,
    y = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  return { cx: x, cy: y, radius: Math.sqrt(dist2(ax, ay, x, y)) };
}

// Exact reference: the smallest circle found by trying every circle through one,
// two or three of the candidate points. Duplicates are dropped and the candidate
// circle from the module is used only as a pruning upper bound after it is proven
// to cover every point, so the exhaustive search still proves minimality.
function bruteForceMEC(points, upper = null) {
  const unique = [...new Map(points.map(([x, y]) => [`${x},${y}`, [x, y]])).values()];
  points = unique;
  const covered = (cx, cy, r) => points.every(([x, y]) => dist2(x, y, cx, cy) <= r * r + 1e-9 * (1 + r * r));
  let best = { cx: points[0][0], cy: points[0][1], radius: Infinity };
  if (upper && covered(upper.cx, upper.cy, upper.radius)) best = { ...upper };
  const consider = (cx, cy, radius) => {
    if (!(radius < best.radius) || !covered(cx, cy, radius)) return;
    best = { cx, cy, radius };
  };
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i];
    for (let j = i + 1; j < points.length; j++) {
      const [bx, by] = points[j],
        cx = (ax + bx) / 2,
        cy = (ay + by) / 2;
      consider(cx, cy, Math.sqrt(dist2(ax, ay, cx, cy)));
    }
  }
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      for (let k = j + 1; k < points.length; k++) {
        const c = circumcircle(points[i], points[j], points[k]);
        if (c) consider(c.cx, c.cy, c.radius);
      }
    }
  }
  return best;
}

// A minimal disc of a point set is pinned by either two antipodal points or three
// points whose circumcircle is the disc with the centre inside their triangle.
function certifyTight(label, disc, points) {
  const tolerance = 1e-6 * Math.max(1, disc.radius),
    ring = points.filter(([x, y]) => Math.abs(Math.sqrt(dist2(x, y, disc.cx, disc.cy)) - disc.radius) <= tolerance);
  assert(ring.length >= 2, `${label}: no support points, the circle is not tight`);
  for (let i = 0; i < ring.length; i++) {
    for (let j = i + 1; j < ring.length; j++) {
      if (Math.sqrt(dist2(ring[i][0], ring[i][1], ring[j][0], ring[j][1])) >= 2 * disc.radius - 2 * tolerance) return;
    }
  }
  const limit = Math.min(ring.length, 10);
  for (let i = 0; i < limit; i++) {
    for (let j = i + 1; j < limit; j++) {
      for (let k = j + 1; k < limit; k++) {
        const c = circumcircle(ring[i], ring[j], ring[k]);
        if (!c) continue;
        if (
          Math.sqrt(dist2(c.cx, c.cy, disc.cx, disc.cy)) <= tolerance &&
          Math.abs(c.radius - disc.radius) <= tolerance &&
          containsCentre(disc.cx, disc.cy, ring[i], ring[j], ring[k])
        )
          return;
      }
    }
  }
  assert.fail(`${label}: support points do not pin the circle`);
}

function containsCentre(px, py, a, b, c) {
  const v0x = b[0] - a[0],
    v0y = b[1] - a[1],
    v1x = c[0] - a[0],
    v1y = c[1] - a[1],
    v2x = px - a[0],
    v2y = py - a[1],
    den = v0x * v1y - v1x * v0y;
  if (Math.abs(den) < 1e-12) return false;
  const u = (v2x * v1y - v1x * v2y) / den,
    v = (v0x * v2y - v2x * v0y) / den;
  return u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9;
}

const approx = (actual, expected, label) =>
  assert(
    Math.abs(actual - expected) <= 1e-6 * Math.max(1, Math.abs(expected)),
    `${label}: ${actual} != ${expected} (tolerance ${1e-6 * Math.max(1, Math.abs(expected))})`
  );

function assertEncloses(label, disc, points) {
  const tolerance = 1e-8 * Math.max(1, disc.radius);
  for (const [x, y] of points) {
    const d = Math.sqrt(dist2(x, y, disc.cx, disc.cy));
    assert(d <= disc.radius + tolerance, `${label}: footprint point (${x}, ${y}) is ${d - disc.radius} outside the circle`);
  }
}

function check(label, mesh, top, { exact = true, tighter = true } = {}) {
  const env = surveyEnvelope(mesh.geometry, eye, top),
    fp = footprint(mesh, top);
  assert(Number.isFinite(env.cx) && Number.isFinite(env.cy) && env.radius >= 0, `${label}: finite centre and radius`);
  assertEncloses(label, env, fp.all);
  certifyTight(label, env, fp.all);
  const reference = bboxCentredRadius(mesh, top),
    halfExtent = Math.max(fp.maxX - fp.minX, fp.maxY - fp.minY) / 2;
  assert(env.radius <= reference + 1e-9, `${label}: ${env.radius} is looser than the bbox-centred ${reference}`);
  assert(env.radius >= halfExtent - 1e-6, `${label}: circle must contain the map half-extent ${halfExtent}`);
  if (tighter) assert(env.radius < reference - 1e-9, `${label}: must open up space the bbox-centred disc wastes`);
  let exactRadius = null;
  if (exact) {
    const referenceDisc = bruteForceMEC(fp.all, env);
    exactRadius = referenceDisc.radius;
    approx(env.radius, referenceDisc.radius, `${label} radius`);
    approx(env.cx, referenceDisc.cx, `${label} cx`);
    approx(env.cy, referenceDisc.cy, `${label} cy`);
  }
  console.log(
    `✓ ${label}: centre (${env.cx.toFixed(2)}, ${env.cy.toFixed(2)}) radius ${env.radius.toFixed(2)}` +
      (exactRadius == null ? '' : ` = exact ${exactRadius.toFixed(2)}`) +
      `, bbox-centred ${reference.toFixed(2)}, ${((1 - env.radius / reference) * 100).toFixed(2)}% tighter`
  );
  return env;
}

// 1. Flat, non-square map on the origin. The sweep is a pure translate, so the
// real footprint is the union of two rectangles and the sweep must be visible in
// the radius.
{
  const mesh = heightfield({ w: 2000, h: 800, cols: 11, rows: 7 }),
    fp = footprint(mesh, 6),
    env = check('flat 2000x800', mesh, 6);
  assert(env.radius > Math.hypot(fp.maxX - fp.minX, fp.maxY - fp.minY) / 2, 'flat map: the sightline sweep extends the opening');
}

// 2. Long rectangular strip with a gentle slope: the long axis must not be cropped
// and must not be padded by a square.
check('long strip 6400x480, slope', heightfield({ w: 6400, h: 480, cols: 9, rows: 6, height: (x, y) => 1 + 3 * (x / 6400) }), 9);

// 3. Off-origin (negative quadrant), non-square, a tall ridge on one edge and one
// off-centre peak: the eye-side low ground sweeps farthest, so the tight centre
// must leave the map's box.
const asymmetric = heightfield({
  x0: -1400,
  y0: 700,
  w: 900,
  h: 720,
  cols: 11,
  rows: 8,
  height: (x, y) => {
    const ridge = 40 * Math.exp(-(((x + 1400 - 900 * 0.08) / 120) ** 2)),
      peak = 70 * Math.exp(-(((x + 500) / 180) ** 2) - ((y - 1150) / 200) ** 2);
    return 3 + ridge + peak;
  }
});
check('off-origin ridge 900x720, high low edges', asymmetric, maxZ(asymmetric) + 6);

// 4. High plateau on one edge falling to flat low ground on the other.
const plateau = heightfield({
  x0: 1200,
  y0: -600,
  w: 760,
  h: 1100,
  cols: 9,
  rows: 7,
  height: (x, y) => 6 + 34 * (1 - (y + 600) / 1100) ** 2
});
check('off-origin plateau 760x1100', plateau, maxZ(plateau) + 5);

// 5. A plane below the highest ridge (negative dz): the sweep runs the other way
// and must still be enclosed.
check('plane below the ridge', asymmetric, (maxZ(asymmetric) + 3) / 2);

// 6. A mesh whose XY bounds are not all vertices: the four unswept corners still
// enclose the rectangle the map spans.
check(
  'sparse triangle',
  vertices([
    [0, 0, 0],
    [1000, 0, 2],
    [0, 1000, 5]
  ]),
  4
);

// 7. Determinism: identical calls agree, and reordering the vertices cannot change
// the answer (the hull is built from a canonical point and the shuffle is seeded).
const base = heightfield({
  w: 320,
  h: 240,
  cols: 9,
  rows: 7,
  height: (x, y) => 2 + 8 * Math.sin(x / 90) + 5 * Math.cos(y / 70)
});
const first = surveyEnvelope(base.geometry, eye, 12),
  second = surveyEnvelope(base.geometry, eye, 12);
assert.deepEqual(first, second, 'repeat calls are identical');

const order = [...Array(base.count).keys()].reverse();
const shuffled = vertices(order.map(i => [base.x[i], base.y[i], base.z[i]]));
const reordered = surveyEnvelope(shuffled.geometry, eye, 12);
approx(reordered.cx, first.cx, 'reordered cx');
approx(reordered.cy, first.cy, 'reordered cy');
approx(reordered.radius, first.radius, 'reordered radius');
console.log('✓ determinism: repeat calls bit-identical, reversed vertex order identical within 1e-6');

// 8. Degenerate and rejected inputs: one vertex still sweeps toward the eye, and
// arguments that cannot describe a footprint fail loudly.
const single = vertices([[5, 7, 1]]),
  singleDisc = surveyEnvelope(single.geometry, eye, 3),
  sweepEnd = [5 + 2 * drift.x, 7 + 2 * drift.y];
approx(singleDisc.cx, (5 + sweepEnd[0]) / 2, 'single vertex cx');
approx(singleDisc.cy, (7 + sweepEnd[1]) / 2, 'single vertex cy');
approx(singleDisc.radius, Math.sqrt(dist2(5, 7, sweepEnd[0], sweepEnd[1])) / 2, 'single vertex radius');
assert.throws(() => surveyEnvelope(single.geometry, { x: 0, y: 0, z: 0 }, 3), RangeError, 'a level eye never crosses the plane');
assert.throws(() => surveyEnvelope(single.geometry, null, 3), TypeError, 'the eye is required');
assert.throws(() => surveyEnvelope({}, eye, 3), TypeError, 'the position attribute is required');
assert.throws(() => surveyEnvelope(single.geometry, eye, NaN), TypeError, 'the plane z is required');
console.log('✓ degenerate inputs: single vertex sweeps correctly, invalid inputs throw');

// 9. Efficiency: the dense regular grid the surface relief can actually hand over
// (MAX_EDGE 160 -> 161 x 161 = 25,921 vertices). O(n log n) plus a hull-sized
// minimal disc, so this is milliseconds rather than a per-candidate mesh scan.
const dense = heightfield({
  w: 3200,
  h: 3200,
  cols: 161,
  rows: 161,
  height: (x, y) => 20 + 90 * Math.sin(x * 0.004) * Math.cos(y * 0.0035) + 40 * Math.exp(-((x - 2200) ** 2 + (y - 900) ** 2) / 200000)
});
const denseTop = maxZ(dense) + 8;
for (let i = 0; i < 3; i++) surveyEnvelope(dense.geometry, eye, denseTop);
let best = Infinity;
for (let i = 0; i < 7; i++) {
  const start = process.hrtime.bigint();
  surveyEnvelope(dense.geometry, eye, denseTop);
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  if (ms < best) best = ms;
}
const denseEnv = check('dense 160x160 terrain', dense, denseTop, { exact: false });
assert(best < 150, `160x160 took ${best.toFixed(2)} ms, expected milliseconds`);
console.log(`  160x160: ${dense.count} vertices, ${best.toFixed(2)} ms per call (best of 7), radius ${denseEnv.radius.toFixed(2)}`);

console.log('survey-envelope: all fixtures pass');
