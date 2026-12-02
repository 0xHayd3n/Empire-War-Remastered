import * as T from 'three';
import { surveyEnvelope } from './survey-envelope.js';

// Circumscribe both the actual rectangular relief AND its sightlines to the
// elevated lip. Nothing inside the TED is cropped or reprojected into a disc.
export function circularFootprint(base, eye) {
  const { geometry, w, h, u, floor, deck } = base;
  const hardware = u * 1.65,
    top = deck + 0.23 * hardware,
    { cx, cy, radius: fit } = surveyEnvelope(geometry, eye, top);
  // The inner lamps project .022 hardware units into a 128-facet rim. Leave
  // room for the facets and a thin gasket, not an arbitrary scenery border.
  const radius = (fit + 0.18 * u + 0.022 * hardware) / Math.cos(Math.PI / 128),
    outer = radius + 2.55 * hardware;
  return {
    geometry,
    w,
    h,
    u,
    floor,
    deck,
    cx,
    cy,
    radius,
    outer,
    hardware,
    bounds: new T.Box3(new T.Vector3(cx - outer, cy - outer, floor - 1.4 * hardware), new T.Vector3(cx + outer, cy + outer, top))
  };
}

// Stitch an optical continuation to EVERY real boundary vertex, not a second
// landscape over the playable map. The first ring exactly shares its XYZ/UV.
// The outer rings decay into the projector glass. There are no models,
// sockets, water mask, physics, campaign records or picks in this margin.
export function projectionMargin({ geometry, cx, cy, radius, floor, deck, u, w, h }) {
  const p = geometry.attributes.position,
    { width, height } = geometry.userData.grid,
    { min } = geometry.boundingBox;
  const boundary = [];
  for (let x = 0; x < width; x++) boundary.push(x);
  for (let y = 1; y < height; y++) boundary.push(y * width + width - 1);
  for (let x = width - 2; x >= 0; x--) boundary.push((height - 1) * width + x);
  for (let y = height - 2; y > 0; y--) boundary.push(y * width);
  const n = boundary.length,
    pos = [],
    uv = [],
    idx = [],
    rings = 18;
  const vertex = (x, y, z) => {
    pos.push(x, y, z);
    uv.push((x - min.x) / w, 1 - (y - min.y) / h);
  };
  for (let row = 0; row <= rings; row++) {
    const t = row / rings,
      ease = t * t * (3 - 2 * t),
      fade = Math.sin(Math.PI * t) ** 2;
    for (const k of boundary) {
      const x0 = p.getX(k),
        y0 = p.getY(k),
        z0 = p.getZ(k),
        a = x0 - (min.x + w / 2),
        b = y0 - (min.y + h / 2),
        len = Math.hypot(a, b);
      // Cast spokes from INSIDE the rectangle, even when the best circle for
      // a narrow, mountainous field is not centred on the map.
      const ex = x0 - cx,
        ey = y0 - cy,
        v = (ex * a + ey * b) / len;
      const d = t * (Math.sqrt(Math.max(0, v * v + radius * radius - ex * ex - ey * ey)) - v),
        x = x0 + (d * a) / len,
        y = y0 + (d * b) / len;
      const px = (x - cx) / u,
        py = (y - cy) / u;
      // Carry a little of the measured slope across the joint. Perturb the
      // continuation in world space so it reads as ridges, not concentric ribs.
      const ix = k % width,
        iy = Math.floor(k / width),
        innerX = Math.max(1, Math.min(width - 2, ix)),
        innerY = Math.max(1, Math.min(height - 2, iy));
      const z1 = p.getZ(innerY * width + innerX);
      const spine = py * 0.71 + px * 0.34 + 1.25 * Math.sin(0.65 * px + 0.31 * py) + 0.53 * Math.sin(1.52 * py - 0.84 * px);
      const ridge = (1 - Math.abs(Math.sin(spine))) ** 2;
      const bluffs = 0.37 * ridge + 0.14 * Math.cos(px * 2.13 + py * 0.92) + 0.08 * Math.sin(py * 3.73 - px * 1.34);
      const inherited = Math.max(-0.43 * u, Math.min(0.43 * u, ((z0 - z1) * d) / geometry.userData.grid.step)) * Math.exp(-d / (u * 0.92));
      const z = (1 - ease) * z0 + ease * (floor + 0.1 * u) + inherited + fade * u * (0.22 + bluffs);
      const c = T.MathUtils.smoothstep(Math.hypot(x - cx, y - cy) / radius, 0.885, 0.985) * ease;
      const rimZ = T.MathUtils.lerp(Math.min(deck - 0.12 * u, z), deck - 0.58 * u, c);
      vertex(x, y, rimZ);
    }
    if (row === 0) continue;
    for (let i = 0; i < n; i++) {
      const a = (row - 1) * n + i,
        b = (row - 1) * n + ((i + 1) % n);
      idx.push(a, a + n, b + n, a, b + n, b);
    }
  }
  // A circular luminous datum beneath authored terrain holes, not a square
  // backing plate. No opaque cutaway wall along the original TED perimeter.
  const hub = pos.length / 3;
  vertex(cx, cy, floor + 0.009 * u);
  for (let i = 0; i < 192; i++) {
    const a = (2 * Math.PI * i) / 192;
    vertex(cx + radius * Math.cos(a), cy + radius * Math.sin(a), floor + 0.009 * u);
    idx.push(hub, hub + 1 + i, hub + 1 + ((i + 1) % 192));
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
