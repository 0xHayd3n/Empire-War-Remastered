// Real pixels, not filenames.
//
// The companion packs are built from PNGs on disk, so the audit has to prove that
// a file the index names actually decodes to a picture: the expected square size,
// a meaningful share of opaque pixels, and more than a couple of flat colours.
// A zero-byte stub, a fully transparent bake or a renamed placeholder must fail
// here rather than reach a pack.
//
// Pure Node (node:zlib only), so it runs on any machine that has the tool. It
// reads 8-bit, non-interlaced PNG in the four channel layouts a browser canvas
// and Pillow actually emit: grey (0), RGB (2), palette (3), grey+alpha (4) and
// RGBA (6). Anything else is reported as undecodable instead of guessed at.
import { inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function paeth(a, b, c) {
  const p = a + b - c,
    pa = Math.abs(p - a),
    pb = Math.abs(p - b),
    pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

// Undo the per-row filters, in place, exactly as the PNG spec orders them.
function unfilter(raw, width, height, bpp) {
  const stride = width * bpp,
    out = Buffer.alloc(stride * height);
  let at = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[at++],
      row = y * stride,
      prev = row - stride;
    if (at + stride > raw.length) return null;
    for (let x = 0; x < stride; x++) {
      const value = raw[at + x],
        left = x >= bpp ? out[row + x - bpp] : 0,
        up = y ? out[prev + x] : 0,
        upLeft = y && x >= bpp ? out[prev + x - bpp] : 0;
      let add = 0;
      if (filter === 1) add = left;
      else if (filter === 2) add = up;
      else if (filter === 3) add = (left + up) >> 1;
      else if (filter === 4) add = paeth(left, up, upLeft);
      else if (filter !== 0) return null;
      out[row + x] = (value + add) & 0xff;
    }
    at += stride;
  }
  return out;
}

export function pngStats(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8 || !buffer.subarray(0, 8).equals(SIGNATURE))
    return { ok: false, why: 'not a PNG (bad signature)', bytes: buffer?.length || 0 };
  let at = 8,
    width = 0,
    height = 0,
    depth = 0,
    color = 0,
    interlace = 0,
    palette = null,
    transparency = null;
  const idat = [];
  while (at + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(at),
      type = buffer.toString('latin1', at + 4, at + 8),
      data = buffer.subarray(at + 8, Math.min(buffer.length, at + 8 + length));
    at += 12 + length;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      depth = data[8];
      color = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') transparency = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  const base = { ok: true, width, height, depth, color, bytes: buffer.length };
  if (!width || !height) return { ok: false, why: 'no IHDR', bytes: buffer.length };
  if (!CHANNELS[color]) return { ...base, decoded: false, why: `colour type ${color} unsupported` };
  if (depth !== 8) return { ...base, decoded: false, why: `bit depth ${depth} unsupported` };
  if (interlace) return { ...base, decoded: false, why: 'interlaced' };
  if (!idat.length) return { ok: false, why: 'no IDAT', bytes: buffer.length };
  let raw;
  try {
    raw = inflateSync(Buffer.concat(idat));
  } catch (error) {
    return { ok: false, why: `inflate failed: ${error.message}`, bytes: buffer.length };
  }
  const channels = CHANNELS[color],
    pixels = unfilter(raw, width, height, channels);
  if (!pixels) return { ...base, decoded: false, why: 'bad row filter or truncated data' };

  const total = width * height;
  let opaque = 0,
    visible = 0,
    sumLum = 0;
  const buckets = new Set();
  for (let i = 0, p = 0; i < total; i++, p += channels) {
    let r, g, b, a = 255;
    if (color === 0 || color === 4) {
      r = g = b = pixels[p];
      if (color === 4) a = pixels[p + 1];
    } else if (color === 2) {
      r = pixels[p];
      g = pixels[p + 1];
      b = pixels[p + 2];
    } else if (color === 6) {
      r = pixels[p];
      g = pixels[p + 1];
      b = pixels[p + 2];
      a = pixels[p + 3];
    } else {
      const index = pixels[p],
        base3 = index * 3;
      r = palette && base3 + 2 < palette.length ? palette[base3] : index;
      g = palette && base3 + 2 < palette.length ? palette[base3 + 1] : index;
      b = palette && base3 + 2 < palette.length ? palette[base3 + 2] : index;
      a = transparency && index < transparency.length ? transparency[index] : 255;
    }
    if (a >= 200) opaque++;
    if (a > 8) {
      visible++;
      sumLum += 0.3 * r + 0.59 * g + 0.11 * b;
    }
    buckets.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
  }
  return {
    ...base,
    decoded: true,
    pixels: total,
    opaque: opaque / total,
    visible: visible / total,
    colours: buckets.size,
    lum: visible ? sumLum / visible : 0
  };
}

// One reusable predicate: does this file hold a picture a pack can ship?
// `side` and `minVisible` are the caller's contract for that store, so the same
// checks cover 768px Databank portraits and 192px surfaced stills.
export function pictureCheck(stats, { side = 0, minVisible = 0.02, minColours = 8 } = {}) {
  if (!stats?.ok) return stats?.why || 'unreadable';
  if (!stats.decoded) return stats.why || 'undecodable';
  if (side && (stats.width !== side || stats.height !== side)) return `wrong size ${stats.width}x${stats.height}`;
  if (stats.visible < minVisible) return `only ${(stats.visible * 100).toFixed(1)}% of pixels visible`;
  if (stats.colours < minColours) return `flat art (${stats.colours} colours)`;
  return '';
}
