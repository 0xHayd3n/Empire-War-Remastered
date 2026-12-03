import { Box3, Vector3 } from 'three';

// Measure the rendered TED, not the planet sphere or a guessed map size. The
// oblique plan camera can see low ground behind a raised lip only if there is
// room for its sightline. Sweep the relief to the highest piece of hardware.
export function tabletFootprint(geometry, eye) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox,
    w = max.x - min.x,
    h = max.y - min.y;
  const u = Math.min(w, h) * 0.035,
    deck = max.z + 0.52 * u,
    ceiling = deck + 0.23 * u,
    floor = min.z - 0.28 * u;
  let l = min.x,
    r = max.x,
    b = min.y,
    t = max.y;
  const p = geometry.attributes.position,
    dx = eye.x / eye.z,
    dy = eye.y / eye.z;
  for (let i = 0; i < p.count; i++) {
    const dz = ceiling - p.getZ(i),
      x = p.getX(i) + dz * dx,
      y = p.getY(i) + dz * dy;
    l = Math.min(l, x);
    r = Math.max(r, x);
    b = Math.min(b, y);
    t = Math.max(t, y);
  }
  // This much unbroken space is left even in projection, including at the
  // chamfered corners. All hardware begins outside this aperture.
  const gap = 0.72 * u,
    well = { l: l - gap, r: r + gap, b: b - gap, t: t + gap },
    over = 1.35 * u;
  return {
    geometry,
    w,
    h,
    u,
    deck,
    floor,
    well,
    bounds: new Box3(new Vector3(well.l - over, well.b - over, floor - 0.67 * u), new Vector3(well.r + over, well.t + over, ceiling))
  };
}

// In atlas order. Optical accents belong to the projector slits; the rest of
// the housing is metal/rubber, so the instrument never rivals the pieces.
const rubber = 0,
  graphite = 1,
  steel = 2,
  edge = 3,
  gunmetal = 4,
  dark = 5,
  phosphor = 6,
  glass = 7,
  inset = 8,
  nickel = 9;
const corners = (l, r, b, t, c) => [
  [l + c, b],
  [r - c, b],
  [r, b + c],
  [r, t - c],
  [r - c, t],
  [l + c, t],
  [l, t - c],
  [l, b + c]
];
export function drawTabletChassis({ well: { l, r, b, t }, u, deck, floor }, face) {
  const ring = (offset, z) =>
    corners(l - offset * u, r + offset * u, b - offset * u, t + offset * u, (0.32 + offset * 0.72) * u).map(([x, y]) => [x, y, z]);
  function band(a, b, tile) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      face(a[i], a[j], b[j], b[i], tile);
    }
  }
  function cap(poly, tile) {
    for (let i = 1; i + 1 < poly.length; i++) face(poly[0], poly[i], poly[i + 1], null, tile);
  }
  // Cross-section of a single milled case. A lower rubber boot, shadow gap,
  // inset fascia and bright top bevel are visible in silhouette. The inside
  // wall steps down past the projection slit into a continuous dark well.
  const section = [
    [0.91, floor - 0.67 * u],
    [1.1, floor - 0.53 * u],
    [1.1, floor - 0.39 * u],
    [1.17, floor - 0.34 * u],
    [1.17, floor - 0.22 * u],
    [1.03, floor - 0.12 * u],
    [1.03, deck - 0.34 * u],
    [1.18, deck - 0.24 * u],
    [1.18, deck - 0.13 * u],
    [1.05, deck],
    [0.16, deck],
    [0.06, deck - 0.1 * u],
    [0.06, deck - 0.21 * u],
    [0.11, deck - 0.25 * u],
    [0.11, deck - 0.31 * u],
    [0, deck - 0.39 * u],
    [0, floor + 0.12 * u],
    [-0.08, floor]
  ];
  const finishes = [
    rubber,
    rubber,
    edge,
    gunmetal,
    graphite,
    inset,
    graphite,
    steel,
    edge,
    gunmetal,
    steel,
    dark,
    graphite,
    glass,
    dark,
    graphite,
    gunmetal
  ];
  const rings = section.map(([s, z]) => ring(s, z));
  for (let i = 0; i < finishes.length; i++) band(rings[i], rings[i + 1], finishes[i]);
  cap(rings.at(-1), dark);
  cap(rings[0].slice().reverse(), rubber);
  // One folded crash guard across each clipped corner. The folds bridge the
  // two rail ends, from the top shoulder down past the recessed case seam.
  const towards = (a, b, d) => {
    const k = d / Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2]];
  };
  for (const i of [1, 3, 5, 7]) {
    const fold = (offset, z, run) => {
      const v = ring(offset, z),
        a = v[i],
        b = v[(i + 1) % 8];
      return [towards(a, v[i - 1], run * u), a, b, towards(b, v[(i + 2) % 8], run * u)];
    };
    const layers = [
      fold(1.08, floor - 0.53 * u, 0.56),
      fold(1.31, floor - 0.3 * u, 0.81),
      fold(1.31, floor - 0.16 * u, 0.81),
      fold(1.2, floor - 0.05 * u, 0.68),
      fold(1.2, deck - 0.37 * u, 0.68),
      fold(1.31, deck - 0.22 * u, 0.81),
      fold(1.31, deck - 0.11 * u, 0.81),
      fold(1.05, deck + 0.016 * u, 0.58)
    ];
    const finish = [graphite, gunmetal, rubber, inset, graphite, steel, edge];
    const under = v => [v[0] - 0.29 * u * Math.sign(v[0] - (l + r) / 2), v[1] - 0.29 * u * Math.sign(v[1] - (b + t) / 2), v[2]];
    for (let k = 0; k < finish.length; k++) {
      const a = layers[k],
        next = layers[k + 1];
      for (let j = 0; j < 3; j++) face(a[j], a[j + 1], next[j + 1], next[j], finish[k]);
      for (const j of [0, 3]) face(under(a[j]), a[j], next[j], under(next[j]), graphite);
    }
  }

  // Use one edge-local coordinate system for all four rails. s is along the
  // rail, d out from its inside wall, z above the deck, all in rail units.
  const rails = [
    [(l + r) / 2, b, 0, -1, r - l],
    [r, (b + t) / 2, 1, 0, t - b],
    [(l + r) / 2, t, 0, 1, r - l],
    [l, (b + t) / 2, -1, 0, t - b]
  ];
  for (const [cx, cy, nx, ny, length] of rails) {
    const at = (s, d, z) => [cx + u * (ny * s + nx * d), cy + u * (-nx * s + ny * d), deck + u * z];
    const half = length / (2 * u),
      base = (floor - deck) / u;
    const panel = (s, d, wide, deep, z, bevel, top, side = steel) => {
      const loop = (w, h, k) => corners(s - w / 2, s + w / 2, d - h / 2, d + h / 2, Math.min(w, h) * 0.23).map(([x, y]) => at(x, y, k));
      const a = loop(wide, deep, z),
        f = loop(wide - bevel, deep - bevel, z + bevel * 0.55);
      band(a, f, side);
      cap(f, top);
    };
    const stripe = (s, d, w, h, z, tile) =>
      face(at(s - w / 2, d - h / 2, z), at(s + w / 2, d - h / 2, z), at(s + w / 2, d + h / 2, z), at(s - w / 2, d + h / 2, z), tile);
    // Screw head with a bevelled washer and a recessed slot.
    const bolt = (s, d, z) => {
      const disk = (radius, k) =>
        Array.from({ length: 8 }, (_, i) => at(s + radius * Math.cos((i * Math.PI) / 4), d + radius * Math.sin((i * Math.PI) / 4), k));
      const a = disk(0.104, z),
        f = disk(0.075, z + 0.027);
      band(a, f, nickel);
      cap(f, steel);
      stripe(s, d, 0.106, 0.026, z + 0.029, rubber);
    };
    // Shouldered corner guards wrap both rails. Broad shapes read on a phone;
    // bevel, grip grooves and captive fasteners resolve at inspection zoom.
    for (const sign of [-1, 1]) {
      const s = sign * (half - 0.97);
      panel(s, 0.64, 2.1, 0.92, 0.002, 0.21, steel, graphite);
      for (let j = -1; j <= 1; j++) stripe(s + j * 0.21, 0.64, 0.072, 0.44, 0.12, graphite);
      bolt(s - 0.72, 0.64, 0.12);
      bolt(s + 0.72, 0.64, 0.12);
    }
    const count = Math.max(2, Math.min(9, Math.round((half * 2 - 5) / 6.6))),
      pitch = (length / u - 5) / count;
    for (let j = 0; j < count; j++) {
      const s = -half + 2.5 + (j + 0.5) * pitch;
      // Projector cassettes sit on top, with a dark bezel and a line of light
      // facing the map. The outer wall below has recessed vent bays between
      // the load-bearing ribs; these are faces at depth, not a screen decal.
      const a = pitch * 0.76;
      panel(s, 0.58, a, 0.72, 0.004, 0.1, graphite, steel);
      if (nx === 0) {
        panel(s, 0.54, a * 0.72, 0.31, 0.061, 0.047, rubber, gunmetal);
        stripe(s, 0.53, a * 0.58, 0.085, 0.09, phosphor);
        bolt(s - a * 0.43, 0.62, 0.064);
        bolt(s + a * 0.43, 0.62, 0.064);
      } else {
        for (let k = -2; k <= 2; k++) panel(s + k * a * 0.13, 0.57, 0.13, 0.47, 0.064, 0.056, gunmetal, rubber);
      }
      // Major/minor registration marks engraved into the inner lip.
      for (let k = -2; k <= 2; k++) stripe(s + (pitch * k) / 5, 0.204, 0.048, k === 0 ? 0.18 : 0.09, 0.003, k === 0 ? nickel : steel);
      const d = 1.038,
        zHi = -0.46,
        zLo = base + 0.05,
        zMid = (zHi + zLo) / 2;
      const slot = (x1, x2, depth, z1, z2, tile) => face(at(x1, depth, z1), at(x1, depth, z2), at(x2, depth, z2), at(x2, depth, z1), tile);
      // Chamfered vent surround and inclined louvres catch the key light even
      // on the outward face. Limit blade count on deep mountain-map housings.
      const spread = Math.min(0.68, (zHi - zLo) * 0.39),
        wide = a * 0.48;
      const bezel = (ww, hh, dd) =>
        corners(s - ww, s + ww, zMid - hh, zMid + hh, Math.min(0.13, hh * 0.45))
          .reverse()
          .map(([x, z]) => at(x, dd, z));
      const v = bezel(wide, spread, d),
        inside = bezel(wide - 0.1, spread * 0.8, d + 0.065);
      band(v, inside, gunmetal);
      cap(inside, rubber);
      if (ny === -1 && j === Math.floor(count / 2)) {
        // Recessed service coupling: turned collar, black bore, twin contact
        // pins. A short comb beside it is the connector key, not a HUD icon.
        const coupling = (radius, depth) =>
          Array.from({ length: 12 }, (_, i) => {
            const a = (i * Math.PI) / 6;
            return at(s - wide * 0.38 + Math.cos(a) * radius, depth, zMid + Math.sin(a) * radius);
          });
        const m = spread * 0.66;
        const seat = coupling(m * 1.14, d + 0.075),
          flange = coupling(m, d + 0.23),
          bore = coupling(m * 0.67, d + 0.23),
          lining = coupling(m * 0.55, d + 0.09);
        band(seat, flange, gunmetal);
        band(flange, bore, nickel);
        band(bore, lining, graphite);
        cap(lining, rubber);
        for (const dir of [-1, 1]) {
          const x = s - wide * 0.38 + dir * m * 0.23;
          slot(x - 0.04, x + 0.04, d + 0.102, zMid - m * 0.12, zMid + m * 0.12, nickel);
        }
        for (let k = 0; k < 4; k++) {
          const x = s + wide * (0.08 + k * 0.16);
          slot(x, x + 0.09, d + 0.087, zMid - spread * 0.43, zMid + spread * 0.43, steel);
        }
      } else
        for (let k = -1; k <= 1; k++) {
          const z = zMid + k * spread * 0.41;
          face(
            at(s - wide * 0.85, d + 0.07, z),
            at(s - wide * 0.85, d + 0.14, z + 0.08),
            at(s + wide * 0.85, d + 0.14, z + 0.08),
            at(s + wide * 0.85, d + 0.07, z),
            steel
          );
        }
      const rib = s + pitch * 0.46;
      slot(rib - 0.09, rib + 0.09, 1.112, zLo, zHi, gunmetal);
      for (const side of [-1, 1])
        face(
          at(rib + side * 0.15, d, zLo),
          at(rib + side * 0.09, 1.112, zLo),
          at(rib + side * 0.09, 1.112, zHi),
          at(rib + side * 0.15, d, zHi),
          side > 0 ? steel : graphite
        );
      for (const z of [zLo, zHi])
        face(at(rib - 0.15, d, z), at(rib + 0.15, d, z), at(rib + 0.09, 1.112, z), at(rib - 0.09, 1.112, z), steel);
      // An aperture visible from across the table, on the *inner* wall.
      slot(s - a * 0.36, s + a * 0.36, 0.055, -0.206, -0.127, glass);
      slot(s - a * 0.28, s + a * 0.28, 0.052, -0.181, -0.149, phosphor);
    }
  }
}
