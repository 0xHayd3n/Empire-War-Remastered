// Tight aperture for the mounted terrain plate.
//
// What must survive inside the circular opening is the authored XY relief plus
// every sightline from that relief up to the highest piece of hardware (the
// sweep measured by circularFootprint). Centring the disc on the map can waste
// glass on one side, especially with steep or asymmetric terrain. Find the
// smallest safe disc for the unchanged field; circularFootprint adds the gasket.
//
// World XY is horizontal and Z is up. `eye` is any vector along the line of
// sight to the eye (the oblique plan view direction the chassis is built for);
// only eye.x / eye.z and eye.y / eye.z matter, exactly as in the two helpers
// above. `top` is the world z of the highest hardware plane. The result is a
// plain {cx, cy, radius} in world coordinates, before padding, with no scene,
// DOM or mesh side effects.
//
// The candidate set is built in one pass over the vertices and never touches a
// triangle:
//   * every vertex pressed onto the sightline plane,
//     p.xy + (top - p.z) * eye.xy / eye.z;
//   * the four corners of the terrain's XY bounds, unswept. They hold every
//     unswept vertex and every vertical sweep segment, so the unswept relief
//     costs four points instead of one per vertex, and a mesh whose XY bounds
//     are not all vertices still encloses the whole rectangle it spans.
// A triangle projects to the triangle of its projected vertices, so enclosing
// the candidates encloses the entire swept surface, not only its vertices.
//
// Cost: O(n) gather, O(n log n) convex hull, then Welzl's minimal disc on the
// hull (expected O(h), shuffled from a fixed seed). No candidate rescans the
// mesh, so a dense regular grid cannot degrade this into an O(n^3) search. The
// hull starts at the lexicographically smallest point and the shuffle is seeded,
// so reordered vertices give the same answer and runs are reproducible.

const SEED = 0x9e3779b9;
const TOLERANCE = 1e-9;

export function surveyEnvelope(geometry, eye, top) {
  const position = geometry?.attributes?.position;
  if (!position || typeof position.getX !== 'function' || typeof position.getY !== 'function' || typeof position.getZ !== 'function')
    throw new TypeError('surveyEnvelope needs geometry.attributes.position with getX, getY and getZ');
  const vertices = position.count;
  if (!(vertices >= 1)) throw new RangeError('surveyEnvelope needs at least one vertex');
  const ex = eye?.x,
    ey = eye?.y,
    ez = eye?.z;
  if (!Number.isFinite(ex) || !Number.isFinite(ey) || !Number.isFinite(ez))
    throw new TypeError('surveyEnvelope needs a finite eye {x, y, z}');
  if (Math.abs(ez) < 1e-12) throw new RangeError('surveyEnvelope needs eye.z != 0, or the sightline never reaches the plane');
  if (!Number.isFinite(top)) throw new TypeError('surveyEnvelope needs a finite top plane z');
  const dx = ex / ez,
    dy = ey / ez,
    xs = new Float64Array(vertices + 4),
    ys = new Float64Array(vertices + 4);
  let used = 0,
    minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (let i = 0; i < vertices; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    const sx = x + (top - z) * dx,
      sy = y + (top - z) * dy;
    if (!Number.isFinite(sx) || !Number.isFinite(sy)) continue;
    xs[used] = sx;
    ys[used] = sy;
    used++;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!used) throw new RangeError('surveyEnvelope found no finite vertices');
  // Unswept map corners. Cheap, and enough for all the relief that does not move.
  xs[used] = minX;
  ys[used] = minY;
  xs[used + 1] = minX;
  ys[used + 1] = maxY;
  xs[used + 2] = maxX;
  ys[used + 2] = minY;
  xs[used + 3] = maxX;
  ys[used + 3] = maxY;
  const total = used + 4,
    { cx, cy } = minimalDisc(xs, ys, convexHull(xs, ys, total));
  // Linear safety net. The hull is exact, but re-measuring the radius from every
  // candidate (hull, base corners, and any point a tolerance dropped) means the
  // returned circle cannot crop a vertex or a sightline even after rounding.
  let far = 0;
  for (let i = 0; i < total; i++) {
    const px = xs[i] - cx,
      py = ys[i] - cy,
      d2 = px * px + py * py;
    if (d2 > far) far = d2;
  }
  return { cx, cy, radius: Math.sqrt(far) };
}

// Andrew's monotone chain. Returns hull indices in counter-clockwise order,
// starting at the lexicographically smallest point, without collinear points.
function convexHull(xs, ys, count) {
  if (count === 1) return [0];
  const order = new Array(count);
  for (let i = 0; i < count; i++) order[i] = i;
  order.sort((a, b) => xs[a] - xs[b] || ys[a] - ys[b]);
  const lower = [],
    upper = [];
  for (let k = 0; k < count; k++) {
    const i = order[k];
    while (lower.length > 1 && turn(xs, ys, lower[lower.length - 2], lower[lower.length - 1], i) <= 0) lower.pop();
    lower.push(i);
  }
  for (let k = count - 1; k >= 0; k--) {
    const i = order[k];
    while (upper.length > 1 && turn(xs, ys, upper[upper.length - 2], upper[upper.length - 1], i) <= 0) upper.pop();
    upper.push(i);
  }
  lower.pop();
  upper.pop();
  lower.push(...upper);
  return lower.length ? lower : [order[0]];
}

// Welzl's algorithm, in the incremental form that is easy to audit: grow the
// disc one hull point at a time, pinning a point that falls outside, then a pair,
// then a triple. Canonical hull order plus a seeded shuffle keeps it
// reproducible; only the hull is ever visited.
function minimalDisc(xs, ys, hull) {
  const order = hull.slice(),
    random = mulberry32(SEED);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1)),
      swap = order[i];
    order[i] = order[j];
    order[j] = swap;
  }
  let cx = xs[order[0]],
    cy = ys[order[0]],
    radius = 0;
  for (let i = 1; i < order.length; i++) {
    const pi = order[i];
    if (covered(xs[pi], ys[pi], cx, cy, radius)) continue;
    cx = xs[pi];
    cy = ys[pi];
    radius = 0;
    for (let j = 0; j < i; j++) {
      const pj = order[j];
      if (covered(xs[pj], ys[pj], cx, cy, radius)) continue;
      ({ cx, cy, radius } = diameterDisc(xs, ys, pi, pj));
      for (let k = 0; k < j; k++) {
        const pk = order[k];
        if (covered(xs[pk], ys[pk], cx, cy, radius)) continue;
        ({ cx, cy, radius } = circumcircle(xs, ys, pi, pj, pk));
      }
    }
  }
  return { cx, cy };
}

const covered = (x, y, cx, cy, radius) => {
  const px = x - cx,
    py = y - cy,
    slack = radius + TOLERANCE * (1 + radius);
  return px * px + py * py <= slack * slack;
};

const turn = (xs, ys, a, b, c) => (xs[b] - xs[a]) * (ys[c] - ys[a]) - (ys[b] - ys[a]) * (xs[c] - xs[a]);

function diameterDisc(xs, ys, i, j) {
  const cx = (xs[i] + xs[j]) / 2,
    cy = (ys[i] + ys[j]) / 2,
    px = xs[i] - cx,
    py = ys[i] - cy;
  return { cx, cy, radius: Math.sqrt(px * px + py * py) };
}

function circumcircle(xs, ys, i, j, k) {
  const ax = xs[i],
    ay = ys[i],
    bx = xs[j],
    by = ys[j],
    ex = xs[k],
    ey = ys[k],
    d = 2 * (ax * (by - ey) + bx * (ey - ay) + ex * (ay - by)),
    scale = Math.abs(ax) + Math.abs(ay) + Math.abs(bx) + Math.abs(by) + Math.abs(ex) + Math.abs(ey) + 1;
  // Collinear (or numerically so): the widest of the three pairs bounds all three.
  if (!(Math.abs(d) > 1e-14 * scale * scale)) return widestDisc(xs, ys, i, j, k);
  const a2 = ax * ax + ay * ay,
    b2 = bx * bx + by * by,
    e2 = ex * ex + ey * ey,
    cx = (a2 * (by - ey) + b2 * (ey - ay) + e2 * (ay - by)) / d,
    cy = (a2 * (ex - bx) + b2 * (ax - ex) + e2 * (bx - ax)) / d,
    px = ax - cx,
    py = ay - cy;
  return { cx, cy, radius: Math.sqrt(px * px + py * py) };
}

function widestDisc(xs, ys, i, j, k) {
  const dij = (xs[i] - xs[j]) ** 2 + (ys[i] - ys[j]) ** 2,
    dik = (xs[i] - xs[k]) ** 2 + (ys[i] - ys[k]) ** 2,
    djk = (xs[j] - xs[k]) ** 2 + (ys[j] - ys[k]) ** 2;
  if (dij >= dik && dij >= djk) return diameterDisc(xs, ys, i, j);
  return dik >= djk ? diameterDisc(xs, ys, i, k) : diameterDisc(xs, ys, j, k);
}

const mulberry32 = seed => {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
