// Deterministic habitat scatter planner.
//
// Pure: takes a seed, zone recipes and a terrain/margin probe, and returns stable
// plant instances. No terrain ownership, no renderer, no module state — the same
// inputs always produce the same array, and one zone's pins never depend on which
// other zones are present or on their order in the array.
//
// Zone recipe:
//   {
//     id, kind,                       // stable zone name + draw kind handed back on each pin
//     rect: [x0, y0, x1, y1],         // world-space box; nothing is emitted outside it
//     step,                           // grid pitch of jittered clump centres
//     radius,                         // no two pins in the zone are closer than 2 * radius
//     attempts,                       // placement tries per plant (bounds rejection work)
//     fill,                           // 0..1 clump presence and in-clump member count
//     minHeight, maxHeight,           // inclusive world-z band for every root
//     maxGrade,                       // maximum accepted |slope| at the root
//     scale: [min, max]               // uniform instance scale range
//   }
//
// sample(x, y, kind) is supplied by the caller and returns null where a root is
// blocked (lane, prop footprint, build margin), or {z, grade, fit} with fit in
// 0..1. fit thins the clump (forest edges, worn ground) without moving it.
//
// Output order is deterministic: zones sorted by id, then grid row-major, then
// in-clump index. Instance ids are `<zone id>:<n>` with n counted per zone.

const TAU = Math.PI * 2;

// Hard caps so a bad recipe can never turn into an unbounded planning loop.
const MAX_CELLS = 65536; // jittered clump centres per zone
const MAX_TRIES_PER_ZONE = 262144; // cells * attempts
const MAX_ATTEMPTS = 64; // placement tries per plant
const MAX_SCALE = 64; // instance scale upper bound
const MAX_PINS_PER_ZONE = 20000;
const MAX_ZONES = 256;

const MAX_JITTER = 0.6; // fraction of step a clump centre may wander
const CLUMP_SPREAD = 0.62; // fraction of step for the widest in-clump offset
const MEMBERS_MAX = 4;

const fail = (where, message, Kind = RangeError) => {
  throw new Kind(`planHabitat: ${where}: ${message}`);
};

/* ------------------------------------------------------------------ *
 * Small deterministic hash / noise helpers (integer-only, no globals)
 * ------------------------------------------------------------------ */

function mix32(h) {
  h = (h ^ (h >>> 16)) | 0;
  h = Math.imul(h, 0x7feb352d);
  h = (h ^ (h >>> 15)) | 0;
  h = Math.imul(h, 0x846ca68b);
  h = (h ^ (h >>> 16)) | 0;
  return h >>> 0;
}

function hashText(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  }
  return h >>> 0;
}

function hash3(a, b, c) {
  return mix32(mix32(mix32(a) ^ b) ^ c);
}

// mulberry32 — small, fast, and stable for a given 32-bit state.
function makeRng(state) {
  let s = state >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (t) => t * t * (3 - 2 * t);

// Smooth value noise in 0..1, used only for irregular clump density and spacing.
function noise2(seed, x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = smooth(x - xi);
  const fy = smooth(y - yi);
  const at = (i, j) => hash3(seed, i, j) / 4294967296;
  const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * fx;
  const bottom = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * fx;
  return top + (bottom - top) * fy;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/* ------------------------------------------------------------------ *
 * Recipe validation
 * ------------------------------------------------------------------ */

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);

function finite(where, label, value) {
  if (!isFiniteNumber(value)) fail(where, `${label} must be a finite number`);
  return value;
}

function positive(where, label, value) {
  finite(where, label, value);
  if (value <= 0) fail(where, `${label} must be greater than 0`);
  return value;
}

function integer(where, label, value, min, max) {
  if (!Number.isInteger(value)) fail(where, `${label} must be an integer`);
  if (value < min || value > max) fail(where, `${label} must be within ${min}..${max}`);
  return value;
}

function normalizeZone(raw, index) {
  const where = `zone ${index}`;
  if (!raw || typeof raw !== 'object') fail(where, 'must be an object', TypeError);

  if (typeof raw.id !== 'string' || raw.id.length === 0) {
    fail(where, 'id must be a non-empty string', TypeError);
  }
  const whereNamed = `zone "${raw.id}"`;

  if (typeof raw.kind !== 'string' || raw.kind.length === 0) {
    fail(whereNamed, 'kind must be a non-empty string', TypeError);
  }

  const { rect } = raw;
  if (!Array.isArray(rect) || rect.length !== 4) {
    fail(whereNamed, 'rect must be [x0, y0, x1, y1]', TypeError);
  }
  const [x0, y0, x1, y1] = rect.map((v, i) => finite(whereNamed, `rect[${i}]`, v));
  if (!(x1 > x0) || !(y1 > y0)) fail(whereNamed, 'rect must have x1 > x0 and y1 > y0');

  const step = positive(whereNamed, 'step', raw.step);
  const radius = finite(whereNamed, 'radius', raw.radius);
  if (radius < 0) fail(whereNamed, 'radius must be 0 or greater');
  const attempts = integer(whereNamed, 'attempts', raw.attempts, 1, MAX_ATTEMPTS);

  finite(whereNamed, 'fill', raw.fill);
  if (raw.fill < 0 || raw.fill > 1) fail(whereNamed, 'fill must be within 0..1');

  const minHeight = finite(whereNamed, 'minHeight', raw.minHeight);
  const maxHeight = finite(whereNamed, 'maxHeight', raw.maxHeight);
  if (maxHeight < minHeight) fail(whereNamed, 'maxHeight must be >= minHeight');

  const maxGrade = finite(whereNamed, 'maxGrade', raw.maxGrade);
  if (maxGrade < 0) fail(whereNamed, 'maxGrade must be 0 or greater');

  const { scale } = raw;
  if (!Array.isArray(scale) || scale.length !== 2) {
    fail(whereNamed, 'scale must be [min, max]', TypeError);
  }
  const [scaleMin, scaleMax] = scale.map((v, i) => positive(whereNamed, `scale[${i}]`, v));
  if (scaleMax < scaleMin) fail(whereNamed, 'scale max must be >= scale min');
  if (scaleMax > MAX_SCALE) fail(whereNamed, `scale max must be <= ${MAX_SCALE}`);

  const cols = Math.floor((x1 - x0) / step);
  const rows = Math.floor((y1 - y0) / step);
  if (cols < 1 || rows < 1) fail(whereNamed, 'rect is too small for step');
  const cells = cols * rows;
  if (cells > MAX_CELLS) {
    fail(whereNamed, `grid of ${cells} cells exceeds ${MAX_CELLS}; raise step or split the zone`);
  }
  if (cells * attempts > MAX_TRIES_PER_ZONE) {
    fail(whereNamed, `grid ${cells} x attempts ${attempts} exceeds ${MAX_TRIES_PER_ZONE} placement tries`);
  }

  return {
    id: raw.id,
    kind: raw.kind,
    x0,
    y0,
    x1,
    y1,
    step,
    radius,
    attempts,
    fill: raw.fill,
    minHeight,
    maxHeight,
    maxGrade,
    scaleMin,
    scaleMax,
    cols,
    rows
  };
}

/* ------------------------------------------------------------------ *
 * Per-zone planning
 * ------------------------------------------------------------------ */

function planZone(zone, seed, sample, out) {
  const { id, kind, x0, y0, x1, y1, step, radius, attempts, fill } = zone;
  const zoneSeed = mix32(seed ^ hashText(`${id}|${kind}`));
  const clumpSeed = mix32(zoneSeed ^ 0x51ed270b);
  const spacingSeed = mix32(zoneSeed ^ 0x2545f491);
  const spacing = radius * 2;
  const size = spacing > 0 ? spacing : 1;
  const buckets = new Map();
  const spread = Math.max(step * CLUMP_SPREAD, spacing);
  let count = 0;

  const bucketOf = (x, y) => `${Math.floor(x / size)},${Math.floor(y / size)}`;

  const fitsSpacing = (x, y) => {
    if (spacing <= 0) return true;
    const bx = Math.floor(x / size);
    const by = Math.floor(y / size);
    for (let j = by - 1; j <= by + 1; j++) {
      for (let i = bx - 1; i <= bx + 1; i++) {
        const cell = buckets.get(`${i},${j}`);
        if (!cell) continue;
        for (const p of cell) {
          const dx = p.x - x;
          const dy = p.y - y;
          if (dx * dx + dy * dy < spacing * spacing) return false;
        }
      }
    }
    return true;
  };

  const pin = (x, y, rng) => {
    const info = sample(x, y, kind, id);
    if (info === null || info === undefined) return null;
    if (typeof info !== 'object') {
      fail(`zone "${id}"`, 'sample() must return null or {z, grade, fit}', TypeError);
    }
    const z = info.z;
    const grade = info.grade;
    const fit = info.fit;
    if (!isFiniteNumber(z) || !isFiniteNumber(grade) || !isFiniteNumber(fit)) {
      fail(`zone "${id}"`, 'sample() must return finite z, grade and fit');
    }
    if (fit < 0 || fit > 1) fail(`zone "${id}"`, 'sample() fit must be within 0..1');
    if (z < zone.minHeight || z > zone.maxHeight) return null;
    if (Math.abs(grade) > zone.maxGrade) return null;
    if (rng() > fit) return null;
    return { z };
  };

  const emit = (x, y, rng) => {
    const accepted = pin(x, y, rng);
    if (!accepted) return false;
    if (!fitsSpacing(x, y)) return false;
    if (count >= MAX_PINS_PER_ZONE) {
      fail(`zone "${id}"`, `exceeded ${MAX_PINS_PER_ZONE} pins; raise step, radius or lower fill`);
    }
    const instance = {
      id: `${id}:${count}`,
      kind,
      x,
      y,
      z: accepted.z,
      angle: rng() * TAU,
      scale: zone.scaleMin + (zone.scaleMax - zone.scaleMin) * rng(),
      tint: rng()
    };
    count++;
    out.push(instance);
    const key = bucketOf(x, y);
    const cell = buckets.get(key);
    if (cell) cell.push(instance);
    else buckets.set(key, [instance]);
    return true;
  };

  for (let gy = 0; gy < zone.rows; gy++) {
    for (let gx = 0; gx < zone.cols; gx++) {
      const rng = makeRng(hash3(clumpSeed, gx, gy));
      const densityNoise = noise2(clumpSeed, gx * 0.37, gy * 0.31);
      const spacingNoise = noise2(spacingSeed, gx * 0.19 + 11.3, gy * 0.23 - 5.7);
      // Irregular presence: fill still controls the mean, noise makes clearings.
      if (rng() > clamp01(fill * (0.45 + 1.25 * densityNoise))) continue;

      const cx = Math.min(
        x1,
        Math.max(x0, x0 + (gx + 0.5) * step + (rng() - 0.5) * step * MAX_JITTER)
      );
      const cy = Math.min(
        y1,
        Math.max(y0, y0 + (gy + 0.5) * step + (rng() - 0.5) * step * MAX_JITTER)
      );
      const members =
        1 + Math.floor(rng() * (1 + (MEMBERS_MAX - 1) * fill * (0.55 + 0.9 * spacingNoise)));

      for (let m = 0; m < members; m++) {
        for (let t = 0; t < attempts; t++) {
          let x = cx;
          let y = cy;
          if (m > 0 || t > 0) {
            const a = rng() * TAU;
            const d = spread * (0.3 + 0.7 * Math.sqrt(rng()));
            x = Math.min(x1, Math.max(x0, cx + Math.cos(a) * d));
            y = Math.min(y1, Math.max(y0, cy + Math.sin(a) * d));
          }
          if (emit(x, y, rng)) break;
        }
      }
    }
  }
}

/* ------------------------------------------------------------------ *
 * Public entry point
 * ------------------------------------------------------------------ */

export function planHabitat(config, sample) {
  if (!config || typeof config !== 'object') {
    fail('recipe', 'config must be {seed, zones}', TypeError);
  }
  if (typeof sample !== 'function') {
    fail('recipe', 'sample must be a function (x, y, kind)', TypeError);
  }
  const seed = finite('recipe', 'seed', config.seed);
  const seed32 = seed >>> 0; // accepts negative / fractional seeds, rejects NaN and Infinity

  const zones = config.zones;
  if (!Array.isArray(zones) || zones.length === 0) {
    fail('recipe', 'zones must be a non-empty array', TypeError);
  }
  if (zones.length > MAX_ZONES) fail('recipe', `zones must be at most ${MAX_ZONES} entries`);

  const normalized = zones.map(normalizeZone);
  const seen = new Set();
  for (const zone of normalized) {
    if (seen.has(zone.id)) {
      fail(`zone "${zone.id}"`, 'duplicate zone id; ids must be unique so pins stay stable');
    }
    seen.add(zone.id);
  }

  // Sorted processing makes the output independent of the caller's zone order.
  normalized.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const out = [];
  // Each zone builds its own spacing state, so one zone's pins never shift another's.
  for (const zone of normalized) planZone(zone, seed32, sample, out);
  return out;
}
