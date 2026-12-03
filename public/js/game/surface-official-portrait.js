// A few mounted rosters have no land body to photograph: a noncombat senator or
// governor is only a definition plus an official portrait in the command atlas
// (`I_BUTTON_*_ADMIN.TGA`). Those arts are round *buttons*, not stills — a light
// metal ring around a circular crop of the face. Under a roster tile, where every
// modelled company shows a cut-out bust, the ring reads as a halo on the one
// subject that has no 3D art at all.
//
// This module answers that one case and nothing else. It measures where the ring
// is, keeps only the portrait inside it, keys the studio backdrop out to
// transparent and ends the bust on the same soft hem the modelled stills use.
//
// Contract
//  - Only the `I_BUTTON_*_ADMIN` fallback family is considered, and only when the
//    art really carries a bright ring. Anything else returns '' and the caller
//    keeps its own icon: a normal unit or ability icon is never touched, and the
//    atlas pixels are never written back.
//  - The result is a separate image data URL, cached per atlas and name. `iconUrl()`
//    keeps answering for the same art, so nothing that already draws the button
//    changes, and no tile can lose art to an eviction.
//  - The cut is measured, never assumed: ring radius, backdrop colour and the
//    small leader chevron are all found in the pixels. When the backdrop will not
//    separate — a bright studio wall, a run of similar tones — the portrait keeps
//    its interior and only loses the ring plus a wider edge taper, so a portrait
//    is never blanked and no waist is invented for it.
//  - `placeOfficialPortrait(tile, name, hasStill)` is the DOM half: it appends or
//    removes the overlay `<img class="surface-portrait">` the roster CSS already
//    styles, and never removes a still baked by `SurfacePortraits`.
//  - No canvas, no renderer and no clock is created on import; the atlas is read
//    once per name, on the first tile that names it.
import { derivedIconUrl } from '../icons.js';
import { fadeRows, featherCuts } from './surface-portrait-bust.js';

const FALLBACK = /^I_BUTTON_.+_ADMIN(?:_[A-Z]+)?\.TGA$/i;
const CLASS = "surface-portrait";

// True for the portrait family this module owns: the ADMIN fallback arts.
export const fallbackPortrait = (name) =>
  FALLBACK.test(String(name || "").trim());

const lum = (d, i) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
const apart = (d, i, j) =>
  Math.hypot(d[i] - d[j], d[i + 1] - d[j + 1], d[i + 2] - d[j + 2]);
const median = (list) => {
  const sorted = list.slice().sort((a, b) => a - b);
  return sorted[sorted.length >> 1] ?? 0;
};

// How much of each ring of pixels is opaque, and how bright it is. The button's
// metal ring is the brightest circle in the art, which is what makes it findable
// without a name, a size or a hard-coded radius.
function rings(data, width, height) {
  const cx = (width - 1) / 2,
    cy = (height - 1) / 2,
    rows = [],
    reach = Math.min(width, height) / 2 + 0.5;
  for (let radius = 0.5; radius <= reach; radius += 0.5) {
    let seen = 0,
      solid = 0,
      light = 0;
    for (let a = 0; a < 360; a += 3) {
      const x = Math.round(cx + Math.cos((a * Math.PI) / 180) * radius),
        y = Math.round(cy + Math.sin((a * Math.PI) / 180) * radius);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const i = (y * width + x) * 4;
      seen++;
      if (data[i + 3] >= 100) solid++;
      light += lum(data, i);
    }
    rows.push({
      radius,
      solid: seen ? solid / seen : 0,
      light: seen ? light / seen : 0,
    });
  }
  return rows;
}

// The portrait ends where the metal starts: walk in from the ring's peak until the
// circle stops being bright, then step inside that anti-aliased edge. Cropping
// here removes the band by construction, so no later stage can put it back.
function ringEdge(rows) {
  let outer = 0;
  for (const row of rows) if (row.solid >= 0.5) outer = row.radius;
  const peak = rows
    .filter((row) => row.radius >= outer * 0.8 && row.solid > 0.3)
    .sort((a, b) => b.light - a.light)[0];
  if (!peak) return null;
  let lit = peak;
  for (let k = rows.indexOf(peak); k >= 0; k--) {
    const row = rows[k];
    if (row.light < peak.light - 55 || row.radius < outer * 0.72) break;
    lit = row;
  }
  const radius = Math.max(4, lit.radius - 0.6);
  // A real rim is a bright circle over something darker; art that stays bright to
  // the middle has no rim to remove and is left alone.
  const inside = rows.filter(
    (row) => row.radius <= radius - 0.5 && row.radius >= radius - 4,
  );
  const floor = inside.length
    ? Math.min(...inside.map((row) => row.light))
    : peak.light;
  if (peak.light - floor < 45 || !(lit.radius < peak.radius)) return null;
  return { radius: radius, outer: outer, rim: peak.radius };
}

// Byte-level cut. `source` is any { data, width, height } of RGBA, so the page and
// a node test run the same maths. Returns the cropped, keyed square or null when
// the art is not a ringed portrait, or when nothing legible would be left.
export function cutOfficialPortrait(source, options = {}) {
  const { data, width, height } = source || {};
  if (!data || !width || !height || data.length < width * height * 4)
    return null;
  const o = {
    badge: true,
    taper: 2,
    hem: 0.22,
    step: 20,
    far: 110,
    ...options,
  };
  const edge = ringEdge(rings(data, width, height));
  if (!edge) return null;
  const rc = edge.radius,
    side = Math.ceil(rc * 2),
    cx = (width - 1) / 2,
    cy = (height - 1) / 2,
    ox = Math.round((width - side) / 2),
    oy = Math.round((height - side) / 2),
    inside = (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= rc * rc,
    at = (x, y) => (y * width + x) * 4;
  const out = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const sx = x + ox,
        sy = y + oy;
      if (sx < 0 || sy < 0 || sx >= width || sy >= height || !inside(sx, sy))
        continue;
      const s = at(sx, sy),
        t = (y * side + x) * 4;
      out[t] = data[s];
      out[t + 1] = data[s + 1];
      out[t + 2] = data[s + 2];
      out[t + 3] = data[s + 3];
    }

  // The backdrop is whatever grows in from the rim above the shoulders. Seeding
  // from the rim rather than from a chosen corner keeps the studio light and the
  // vignette; the subject is never a seed because it does not reach that arc.
  const seeds = [];
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const sx = x + ox,
        sy = y + oy;
      if (!inside(sx, sy)) continue;
      const radius = Math.hypot(sx - cx, sy - cy);
      if (radius < rc - 1.6 || radius > rc - 0.2 || sy > cy + 0.15 * height)
        continue;
      if (data[at(sx, sy) + 3] < 200) continue;
      seeds.push([sx, sy]);
    }
  const backdrop = [0, 1, 2].map((channel) =>
    median(seeds.map(([x, y]) => data[at(x, y) + channel])),
  );
  const key = [backdrop[0], backdrop[1], backdrop[2], 255];
  const gone = new Uint8Array(side * side),
    front = [];
  for (const [sx, sy] of seeds) {
    const t = (sy - oy) * side + (sx - ox);
    if (!gone[t]) {
      gone[t] = 1;
      front.push(t);
    }
  }
  // A blurred backdrop moves slowly, so a step is enough to follow its gradient;
  // the distance cap stops the walk from crossing into the subject's own tone.
  while (front.length) {
    const t = front.pop(),
      x = t % side,
      y = (t - x) / side,
      here = at(x + ox, y + oy);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx,
        ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= side || ny >= side) continue;
      const nt = ny * side + nx;
      if (gone[nt]) continue;
      const sx = nx + ox,
        sy = ny + oy;
      if (!inside(sx, sy)) continue;
      const s = at(sx, sy);
      if (data[s + 3] < 180) continue;
      if (apart(data, s, key) > o.far || apart(data, s, here) > o.step)
        continue;
      gone[nt] = 1;
      front.push(nt);
    }
  }

  // Backdrop texture that the walk could not cross survives as islands. A bust is
  // one figure, so only the largest body and anything held inside its silhouette
  // are kept; leftovers fall away with the noise.
  const kept = new Uint8Array(side * side),
    seen = new Uint8Array(side * side),
    blobs = [];
  for (let i = 0; i < side * side; i++) {
    if (seen[i] || gone[i]) continue;
    seen[i] = 1;
    if (!out[i * 4 + 3]) continue;
    const blob = [],
      bodyFront = [i];
    while (bodyFront.length) {
      const t = bodyFront.pop();
      blob.push(t);
      const x = t % side,
        y = (t - x) / side;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx,
          ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= side || ny >= side) continue;
        const nt = ny * side + nx;
        if (seen[nt] || gone[nt] || !out[nt * 4 + 3]) continue;
        seen[nt] = 1;
        bodyFront.push(nt);
      }
    }
    blobs.push(blob);
  }
  blobs.sort((a, b) => b.length - a.length);
  if (blobs[0]) {
    for (const t of blobs[0]) kept[t] = 1;
    for (const blob of blobs.slice(1)) {
      const middle = blob.filter(
        (t) => t % side > side * 0.3 && t % side < side * 0.7,
      ).length;
      if (blob.length > side * side * 0.004 && middle > blob.length * 0.5)
        for (const t of blob) kept[t] = 1;
    }
  }

  // The leader chevron is a saturated blue button sitting on the backdrop, not on
  // the figure. Measured as a disc so its white slash and rim go with it.
  let badge = null;
  if (o.badge) {
    const blue = [];
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const t = (y * side + x) * 4;
        if (!out[t + 3]) continue;
        if (out[t + 2] - Math.max(out[t], out[t + 1]) > 40 && out[t + 2] > 60)
          blue.push([x, y]);
      }
    // A chevron is a compact disc, not a blue tint in the art: find the densest
    // cluster and only believe it when the cluster is round and full.
    let best = null;
    for (const [px, py] of blue) {
      const near = blue.filter(([qx, qy]) => Math.hypot(qx - px, qy - py) <= 7);
      if (!best || near.length > best.near.length) best = { near };
    }
    if (best && best.near.length >= 25) {
      const bx = best.near.reduce((sum, [x]) => sum + x, 0) / best.near.length,
        by = best.near.reduce((sum, [, y]) => sum + y, 0) / best.near.length;
      if (bx > side * 0.5 && by > side * 0.5) {
        const reach = best.near.reduce(
          (far, [x, y]) => Math.max(far, Math.hypot(x - bx, y - by)),
          0,
        );
        badge = {
          x: bx,
          y: by,
          radius: Math.min(side * 0.24, reach + 2.2),
          pixels: best.near.length,
        };
      }
    }
  }

  // Feather the mask one pixel, then dissolve the rim and the hem: a bust that
  // stops on the button's circle would only trade one ring for another.
  const alpha0 = new Float32Array(side * side),
    mask = new Float32Array(side * side);
  for (let i = 0; i < side * side; i++) alpha0[i] = out[i * 4 + 3];
  const paint = (keep, taper) => {
    let opaque = 0;
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const i = y * side + x;
        if (!alpha0[i]) continue;
        let sum = 0;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const nx = Math.min(side - 1, Math.max(0, x + dx)),
              ny = Math.min(side - 1, Math.max(0, y + dy)),
              weight = (2 - Math.abs(dx)) * (2 - Math.abs(dy));
            sum += keep[ny * side + nx] ? weight : 0;
          }
        let a = Math.min(1, sum / 16),
          radius = Math.hypot(x + ox - cx, y + oy - cy);
        if (a && radius > rc - taper)
          a = Math.min(a, Math.max(0, (rc - radius) / taper));
        if (a && badge) {
          const d = Math.hypot(x - badge.x, y - badge.y);
          if (d < badge.radius - 1) a = 0;
          else if (d < badge.radius + 0.5)
            a = Math.min(a, (d - badge.radius + 1) / 1.5);
        }
        mask[i] = a;
        if (a * alpha0[i] > 8) opaque++;
      }
    return opaque;
  };
  // A kept figure must reach the bottom of the circle and stay most of the tile;
  // anything thinner means the backdrop walk ate the subject, so the whole disc is
  // kept and only its edge is tapered.
  const bust = blobs[0]
    ? blobs[0].filter((t) => {
        const y = Math.floor(t / side),
          x = t % side;
        return y >= side * 0.88 && Math.abs(x - side / 2) < side * 0.28;
      }).length
    : 0;
  let keyed = bust > side * side * 0.01,
    opaque = paint(kept, o.taper);
  if (!keyed || opaque < side * side * 0.3) {
    kept.fill(1);
    keyed = false;
    opaque = paint(kept, Math.max(o.taper, 4));
  }
  if (opaque < side * side * 0.05) return null; // never blank a portrait
  for (let i = 0; i < side * side; i++) out[i * 4 + 3] = alpha0[i] * mask[i];
  featherCuts(out, side, side, false);
  fadeRows(out, side, side, o.hem);
  return {
    data: out,
    width: side,
    height: side,
    radius: rc,
    keyed: keyed,
    badge: badge,
    edge: edge,
  };
}

// The roster-facing answer: a transparent bust for this atlas name, or '' when the
// name is not a ringed fallback portrait. Cached per name, so one cut serves every
// tile and every planet.
export function officialPortraitUrl(name) {
  return fallbackPortrait(name) ? derivedIconUrl(name, 'official-bust', cutOfficialPortrait) : '';
}

// The DOM half. `hasStill` is true when the tile's own model can be photographed,
// in which case the baked still keeps the tile and the button art stays
// underneath. Also idempotent: a roster repaint reuses the same element.
export function placeOfficialPortrait(tile, name, hasStill = false) {
  if (!tile?.querySelector) return null;
  const url = hasStill ? "" : officialPortraitUrl(name),
    held = tile.querySelector(`img.${CLASS}[data-official-portrait]`);
  if (!url) {
    held?.remove();
    return null;
  }
  let img = held;
  if (!img) {
    img = document.createElement("img");
    img.className = CLASS;
    img.dataset.officialPortrait = "";
    img.alt = "";
    img.draggable = false;
    img.decoding = "async";
    tile.append(img);
  }
  if (img.getAttribute("src") !== url) img.src = url;
  return img;
}
