// Dark circular command holotable for the surface scene, described as one fused
// textured mesh. Anatomy, from the inside out: a fine machined inner rail around
// the clear aperture with thick broken banks of cyan light facing inward, a
// sloped gunmetal operator ring with radial panel seams, a few inset angled
// readout windows, tiny status lamps and long blank runs, then a shadow gap, a
// rolled outer drum and a lower pedestal shoulder carrying instrument ports.
//
// World XY is horizontal and Z is up. `radius` is the inner aperture radius at
// the inside lip; `u` is one hardware module (about 6% of the radius). The
// aperture stays empty above `floor`, closed by an opaque dark well floor a hair
// under it. Every triangle/quad goes through face(p, q, r, s, tile), where p q r
// s are [x, y, z] and a null s marks a triangle. Nothing here is text, HTML or
// interactive, and no lights or centre props are generated.
//
// Tiles: 0 rubber, 1 graphite, 2 steel, 3 rim silver, 4 gunmetal, 5 dark,
// 6 bright cyan, 7 optical dark glass, 8 inset, 9 nickel, 10 readout indigo,
// 11 red status, 12 ivory lamp, 13 blue display, 14 deep navy.

const TAU = Math.PI * 2;
const SEGMENTS = 128;

export function drawSurfaceDrum({ cx = 0, cy = 0, radius, u, deck = 0, floor = 0 }, face) {
  if (typeof face !== 'function' || !Number.isFinite(radius) || radius <= 0) return 0;

  const R = radius;
  const m = Number.isFinite(u) && u > 0 ? u : R * 0.06;
  const ox = Number.isFinite(cx) ? cx : 0;
  const oy = Number.isFinite(cy) ? cy : 0;
  const D = Number.isFinite(deck) ? deck : 0;
  const G = Number.isFinite(floor) ? floor : 0;

  // Vertical datum. The lip sits just proud of the deck, the aperture well closes
  // barely under the floor, and the plinth is buried so the drum reads as seated.
  const zLip = D + 0.16 * m;
  const zWell = Math.min(G - 0.03 * m, zLip - 0.16 * m);
  const zUnder = Math.min(G + 0.12 * m, D - 0.95 * m);
  const zBase = Math.max(G - 1.3 * m, Math.min(zUnder - 0.18 * m, G - 0.26 * m));
  const wallH = zLip - zWell;
  const collarH = Math.min(0.1 * m, wallH * 0.28);
  const glassTop = zLip - Math.min(0.44 * m, wallH * 0.6);

  const EPS = 1e-9 * m * m;
  let tris = 0;

  // Triangle with an outward-direction hint: winding is fixed up when the caller
  // hands in a clockwise triple, and true slivers are dropped rather than kept.
  function tri(a, b, c, tile, hx, hy, hz) {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const n2 = nx * nx + ny * ny + nz * nz;
    if (!(n2 > EPS * EPS)) return;
    if (nx * hx + ny * hy + nz * hz < 0) face(a, c, b, null, tile);
    else face(a, b, c, null, tile);
    tris++;
  }

  function quad(a, b, c, d, tile, hx, hy, hz) {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const n2 = nx * nx + ny * ny + nz * nz;
    if (!(n2 > EPS * EPS)) return;
    if (nx * hx + ny * hy + nz * hz < 0) face(a, d, c, b, tile);
    else face(a, b, c, d, tile);
    tris += 2;
  }

  const COS = new Float64Array(SEGMENTS + 1);
  const SIN = new Float64Array(SEGMENTS + 1);
  const COSM = new Float64Array(SEGMENTS);
  const SINM = new Float64Array(SEGMENTS);
  for (let i = 0; i <= SEGMENTS; i++) {
    const a = (i / SEGMENTS) * TAU;
    COS[i] = Math.cos(a);
    SIN[i] = Math.sin(a);
    if (i < SEGMENTS) {
      const b = ((i + 0.5) / SEGMENTS) * TAU;
      COSM[i] = Math.cos(b);
      SINM[i] = Math.sin(b);
    }
  }

  const at = (r, a, z) => [ox + r * Math.cos(a), oy + r * Math.sin(a), z];
  const ringAt = (r, z) => {
    const out = new Array(SEGMENTS + 1);
    for (let i = 0; i <= SEGMENTS; i++) out[i] = [ox + r * COS[i], oy + r * SIN[i], z];
    return out;
  };

  // ---- lathe body ---------------------------------------------------------
  // Two long, quiet panel runs on the operator ring, kept clear of the readout
  // clusters so the ring reads as big machined panels rather than stripes.
  const blankRuns = [
    [5.08, 6.34],
    [1.68, 2.52]
  ];
  const ringTile = i => {
    const a = ((i + 0.5) / SEGMENTS) * TAU;
    for (const [a0, a1] of blankRuns) if (a >= a0 && a <= a1) return 1;
    return 4;
  };

  // Profile runs from the bottom of the aperture wall up over the rail and the
  // operator ring, around the rolled edge, down the pedestal and under the base.
  // Each point carries the tile of the strip that leaves it. The well floor and
  // the buried underside close the solid with fans.
  const profile = [
    [R, zWell, 7],
    [R, glassTop, 7],
    [R, zLip - collarH, 5],
    [R, zLip, 3],
    [R + 0.09 * m, zLip, 3],
    [R + 0.31 * m, D + 0.146 * m, i => ((i & 3) === 0 ? 2 : 3)],
    [R + 0.43 * m, D + 0.14 * m, 1],
    [R + 0.5 * m, D + 0.085 * m, 5],
    [R + 0.56 * m, D + 0.062 * m, 5],
    [R + 0.6 * m, D + 0.08 * m, 3],
    [R + 0.66 * m, D + 0.052 * m, 4],
    [R + 0.72 * m, D + 0.028 * m, ringTile],
    [R + 1.32 * m, D - 0.081 * m, ringTile],
    [R + 1.9 * m, D - 0.19 * m, 4],
    [R + 2.02 * m, D - 0.198 * m, 5],
    [R + 2.16 * m, D - 0.18 * m, 3],
    [R + 2.32 * m, D - 0.216 * m, 2],
    [R + 2.42 * m, D - 0.29 * m, 1],
    [R + 2.45 * m, D - 0.37 * m, 5],
    [R + 2.41 * m, D - 0.448 * m, 1],
    [R + 2.34 * m, D - 0.482 * m, 4],
    [R + 2.04 * m, D - 0.79 * m, 4],
    [R + 1.98 * m, zUnder, 5],
    [R + 2.12 * m, zUnder - 0.07 * m, 9],
    [R + 2.15 * m, zBase + 0.05 * m, 4],
    [R + 2.1 * m, zBase, 5]
  ];

  const rings = profile.map(([r, z]) => ringAt(r, z));
  for (let k = 0; k < profile.length - 1; k++) {
    const A = rings[k],
      B = rings[k + 1],
      tile = profile[k][2];
    const nr = -(profile[k + 1][1] - profile[k][1]),
      nz = profile[k + 1][0] - profile[k][0];
    for (let i = 0; i < SEGMENTS; i++) {
      const j = i + 1;
      quad(A[i], B[i], B[j], A[j], typeof tile === 'function' ? tile(i) : tile, nr * COSM[i], nr * SINM[i], nz);
    }
  }

  // Opaque dark well floor, a hair under the terrain, and the buried underside.
  const well = rings[0];
  const capCentre = [ox, oy, zWell];
  const base = rings[rings.length - 1];
  const baseCentre = [ox, oy, zBase];
  for (let i = 0; i < SEGMENTS; i++) {
    const j = (i + 1) % SEGMENTS;
    tri(capCentre, well[i], well[j], 5, 0, 0, 1);
    tri(baseCentre, base[i], base[j], 5, 0, 0, -1);
  }

  // ---- broken cyan light banks on the inner rail ---------------------------
  const bankTop = zLip - Math.min(0.07 * m, wallH * 0.14);
  const bankBot = bankTop - Math.min(0.34 * m, wallH * 0.62);
  const bankR = R - 0.022 * m;
  const bankRuns = [
    [0, 4],
    [8, 11],
    [15, 20],
    [26, 29],
    [34, 37],
    [41, 46],
    [55, 58],
    [63, 66],
    [71, 76],
    [84, 88],
    [93, 96],
    [103, 108],
    [114, 117],
    [122, 127]
  ];

  for (const [i0, i1] of bankRuns) {
    for (let i = i0; i < i1; i++) {
      const a0 = (i / SEGMENTS) * TAU,
        a1 = ((i + 1) / SEGMENTS) * TAU;
      const midX = COSM[i],
        midY = SINM[i];
      quad(at(bankR, a0, bankBot), at(bankR, a0, bankTop), at(bankR, a1, bankTop), at(bankR, a1, bankBot), 6, -midX, -midY, 0);
      quad(at(R, a0, bankTop), at(bankR, a0, bankTop), at(bankR, a1, bankTop), at(R, a1, bankTop), 2, 0, 0, 1);
      quad(at(R, a0, bankBot), at(bankR, a0, bankBot), at(bankR, a1, bankBot), at(R, a1, bankBot), 2, 0, 0, -1);
    }
    const a0 = (i0 / SEGMENTS) * TAU,
      a1 = (i1 / SEGMENTS) * TAU;
    quad(at(R, a0, bankBot), at(bankR, a0, bankBot), at(bankR, a0, bankTop), at(R, a0, bankTop), 2, Math.sin(a0), -Math.cos(a0), 0);
    quad(at(R, a1, bankBot), at(bankR, a1, bankBot), at(bankR, a1, bankTop), at(R, a1, bankTop), 2, -Math.sin(a1), Math.cos(a1), 0);
  }

  // ---- operator ring surface helpers --------------------------------------
  const ringR0 = R + 0.72 * m,
    ringZ0 = D + 0.028 * m;
  const ringR1 = R + 1.9 * m,
    ringZ1 = D - 0.19 * m;
  const ringSlope = (ringZ1 - ringZ0) / (ringR1 - ringR0);
  const ringZ = r => ringZ0 + (r - ringR0) * ringSlope;
  const ringSpot = (phi, rc) => (a, b, lift) => {
    const r = rc + a,
      t = phi + b / rc;
    return [ox + r * Math.cos(t), oy + r * Math.sin(t), ringZ(r) + lift];
  };
  const ringNormal = phi => [-ringSlope * Math.cos(phi), -ringSlope * Math.sin(phi), 1];

  // Fine radial seams, drawn just proud of the gunmetal so they catch a highlight.
  for (let s = 0; s < 24; s++) {
    const phi = (s / 24) * TAU + 0.13;
    const rIn = R + 0.78 * m,
      rOut = R + 1.84 * m;
    const wIn = (0.013 * m) / rIn,
      wOut = (0.013 * m) / rOut;
    quad(
      at(rIn, phi - wIn, ringZ(rIn) + 0.004 * m),
      at(rOut, phi - wOut, ringZ(rOut) + 0.004 * m),
      at(rOut, phi + wOut, ringZ(rOut) + 0.004 * m),
      at(rIn, phi + wIn, ringZ(rIn) + 0.004 * m),
      1,
      ...ringNormal(phi)
    );
  }

  // Raised bezel with a recessed face. Walls always face away from the panel
  // centre so the opening reads as an inset well from any approach angle.
  function bezel(spot, nx, ny, nz, ha, hb, spin, faceTile) {
    const co = Math.cos(spin),
      si = Math.sin(spin);
    const corners = (ea, eb, lift) => {
      const out = [];
      for (let i = 0; i < 4; i++) {
        const sa = i === 0 || i === 3 ? -1 : 1,
          sb = i < 2 ? -1 : 1;
        const a = sa * ea,
          b = sb * eb;
        out.push(spot(a * co - b * si, a * si + b * co, lift));
      }
      return out;
    };
    const centre = spot(0, 0, 0);
    const foot = corners(ha + 0.06 * m, hb + 0.06 * m, 0.002 * m);
    const lip = corners(ha + 0.012 * m, hb + 0.012 * m, 0.042 * m);
    const cell = corners(ha, hb, 0.016 * m);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) & 3;
      const mx = (foot[i][0] + foot[j][0]) * 0.5 - centre[0];
      const my = (foot[i][1] + foot[j][1]) * 0.5 - centre[1];
      const mz = (foot[i][2] + foot[j][2]) * 0.5 - centre[2];
      quad(foot[i], foot[j], lip[j], lip[i], 9, mx, my, mz);
      quad(lip[i], lip[j], cell[j], cell[i], 8, -mx, -my, -mz);
    }
    quad(cell[0], cell[1], cell[2], cell[3], faceTile, nx, ny, nz);
  }

  // Inset angled readout windows, spaced so long smooth runs stay blank.
  const windows = [
    [-2.62, 0.3, 13],
    [-1.3, -0.32, 10],
    [0.42, 0.28, 13],
    [1.55, -0.28, 14],
    [2.72, 0.34, 10]
  ];
  for (const [phi, spin, tile] of windows) {
    const n = ringNormal(phi);
    bezel(ringSpot(phi, R + 1.3 * m), n[0], n[1], n[2], 0.37 * m, 0.63 * m, spin, tile);
  }

  // Tiny white and red indicator lamps, in short clusters on otherwise blank runs.
  const lamps = [
    [-2.94, 0.12, 0.34, 11],
    [-2.36, -0.06, 0.18, 12],
    [-1.72, 0.14, 0.5, 12],
    [-0.96, -0.1, 0.2, 11],
    [-0.24, 0.16, 0.7, 12],
    [0.86, -0.12, 0.3, 11],
    [1.16, 0.14, 0.2, 12],
    [1.94, 0.04, 0.55, 12],
    [2.32, -0.08, 0.25, 11],
    [3.06, 0.12, 0.4, 12],
    [3.42, -0.04, 0.6, 11]
  ];
  for (const [phi, dr, spin, tile] of lamps) {
    const spot = ringSpot(phi, R + 1.3 * m + dr);
    const co = Math.cos(spin),
      si = Math.sin(spin);
    const pts = [];
    for (let i = 0; i < 4; i++) {
      const sa = i === 0 || i === 3 ? -1 : 1,
        sb = i < 2 ? -1 : 1;
      const a = sa * 0.055 * m,
        b = sb * 0.055 * m;
      pts.push(spot(a * co - b * si, a * si + b * co, 0.006 * m));
    }
    const n = ringNormal(phi);
    quad(pts[0], pts[1], pts[2], pts[3], tile, n[0], n[1], n[2]);
  }

  // ---- pedestal shoulder instrument ports ---------------------------------
  const portR0 = R + 2.34 * m,
    portZ0 = D - 0.482 * m;
  const portR1 = R + 2.04 * m,
    portZ1 = D - 0.79 * m;
  const portSlope = (portZ1 - portZ0) / (portR1 - portR0);
  const portZ = r => portZ0 + (r - portR0) * portSlope;
  const portSpot = (phi, rc) => (a, b, lift) => {
    const r = rc + a,
      t = phi + b / rc;
    return [ox + r * Math.cos(t), oy + r * Math.sin(t), portZ(r) + lift];
  };
  const ports = [
    [0.62, 13],
    [2.18, 11],
    [3.72, 13],
    [5.2, 10]
  ];
  const portNormal = [portSlope, -1];
  for (const [phi, tile] of ports) {
    const n = [portNormal[0] * Math.cos(phi), portNormal[0] * Math.sin(phi), portNormal[1]];
    bezel(portSpot(phi, R + 2.19 * m), n[0], n[1], n[2], 0.05 * m, 0.17 * m, 0, tile);
  }

  return tris;
}
