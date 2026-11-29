import * as THREE from 'three';
import { loadTextureCanvas } from '../dds.js';
import { firstLight } from './surface-first-light.js';
import { CELL, TILE_PX, MAX_LAYERS, clamp, bakeSpan, reliefWater, rasterState, sunRows } from './surface-relief-bake.js';

// Overhead relief preview of a parsed TED land terrain (map.terrain from ../ted.js). One low-poly
// indexed mesh whose whole look, the map's own painted layers, their blend across cells, slope and
// authored shade lighting, and its water tint, is baked once into a single canvas at most 1024 px on
// its longest side. Only the mounted terrain is drawn: no scenery, no extra assets, no per-frame
// work. Conventions follow game/terrain.js: CELL, the layer tile/turn/tilt planes and raw layer
// texels (the renderer outputs LinearSRGB, so canvas textures stay NoColorSpace).

const longestEdge = () => (globalThis.innerWidth >= 1000 ? 1024 : 768);
const CHUNK = 26000;
const ROWS = 32;
// How often a running bake re-checks the caller's predicate; a cancelled bake drops its worker.
const CANCEL_POLL_MS = 100;
// Match the ground and miniatures to the same authored land light. Preserve readability in a night setting.
export function surfaceLight(env) {
  const source = env?.lights?.[0];
  return {
    dir: new THREE.Vector3(...(source?.dir || [-0.42, -0.52, 0.74])).normalize().toArray(),
    direct: (source?.color || [0.75, 0.73, 0.69]).map(c => clamp(c * 1.35, 0.16, 1.08)),
    sky: (env?.ambient || [0.43, 0.46, 0.5]).map(c => clamp(0.29 + c * 0.55, 0.3, 0.68))
  };
}
const MAX_EDGE = 160; // Amortize relief detail in the bake rather than redrawing a million-cell mod map.

// Yield on elapsed CPU time, not every 32 rows. Nested zero-delay timers used
// to add dozens of browser timer clamps even to small/empty maps.
const timeSlice = () => {
  let deadline = performance.now() + 5;
  return async () => {
    if (performance.now() < deadline) return;
    if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
    else await new Promise(done => setTimeout(done, 0));
    deadline = performance.now() + 5;
  };
};
const watched = wanted => () => (typeof wanted === 'function' ? wanted() !== false : !(wanted === false || wanted?.aborted === true));

/**
 * @param {object} terrain map.terrain: { width, height, size, heights, layerIndex, shade, layers, water }
 * @param {() => boolean|AbortSignal} [wanted] falsy return or aborted signal cancels the build
 * @returns {Promise<{mesh: THREE.Mesh, dispose: () => void} | null>} null when cancelled or unbuildable
 */
export async function surfaceRelief(terrain, wanted, light = surfaceLight(), progressive = false) {
  const alive = watched(wanted);
  if (!alive() || !terrain) return null;
  const n = terrain.size | 0,
    width = (terrain.width ?? n) | 0,
    height = (terrain.height ?? n) | 0,
    h = terrain.heights,
    cell = terrain.layerIndex,
    shade = terrain.shade;
  if (width < 2 || height < 2 || width > n || height > n || !h || !cell || !shade || [h, cell, shade].some(a => a.length < n * height))
    return null;
  const layers = terrain.layers || [],
    water = terrain.water,
    wet = !!water && water.mode === 1 && Number.isFinite(water.level),
    level = wet ? water.level : 0,
    rest = timeSlice(),
    geo = await reliefGeometry({ h, cell, layers, n, width, height, wet, level }, alive, rest);
  if (!geo || !alive()) {
    geo?.dispose();
    return null;
  }
  let live = true;
  const detailed = async () => {
    const keep = () => live && alive(),
      baked = await bakeDetailed({ h, cell, shade, layers, water, light, n, width, height, alive: keep, rest: timeSlice() });
    return baked && keep() ? baked : null;
  };
  let baked = null;
  try {
    baked = progressive ? { canvas: firstLight(terrain, light), textures: 0 } : await detailed();
  } catch (err) {
    geo.dispose();
    throw err;
  }
  if (!baked || !alive()) {
    geo.dispose();
    return null;
  }
  const tex = new THREE.CanvasTexture(baked.canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  const material = new THREE.MeshBasicMaterial({ map: tex });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'surface-relief';
  mesh.userData.surfaceRelief = {
    baked: [baked.canvas.width, baked.canvas.height],
    textures: baked.textures,
    triangles: geo.userData.triangles
  };
  return {
    mesh,
    refine: progressive ? detailed : null,
    dispose() {
      if (!live) return;
      live = false;
      geo.dispose();
      material.dispose();
      tex.dispose();
    }
  };
}

// The detailed bake: rank the painted layers and downsample their textures here (a worker has no
// DOM), then rasterise the sun grid and the pixels off-thread. Only copies of the authored rows
// the bake reads leave this thread, and one short-lived worker serves one bake.
async function bakeDetailed(s) {
  const { h, cell, shade, layers, water, light, n, width, height, alive, rest } = s,
    span = bakeSpan(width, height, longestEdge()),
    used = await layerRanking(cell, layers, n, width, height, alive, rest);
  if (!used || !alive()) return null;
  const tiles = await layerTiles(used, layers, span.worldPerPx, alive);
  if (!tiles || !alive()) return null;
  const out = await runBake(
    {
      ...span,
      n,
      width,
      height,
      light,
      water: reliefWater(water),
      layers: layers.map(layer => ({ diffuse: layer?.diffuse || null })),
      tiles: tiles.map((tile, index) => ({ ...tile, layer: used[index] })),
      h,
      cell,
      shade
    },
    alive,
    rest
  );
  if (!out || !alive()) return null;
  const canvas = document.createElement('canvas');
  canvas.width = span.cw;
  canvas.height = span.ch;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.putImageData(new ImageData(out.pixels, span.cw, span.ch), 0, 0);
  return { canvas, textures: tiles.filter(tile => tile.data).length };
}

// A worker that cannot start, or whose module fails to load, is not retried on every planet: the
// time-sliced main-thread bake yields the same bytes and keeps the preview working.
let workersBroken = false;

async function runBake(request, alive, rest) {
  if (!workersBroken && typeof Worker === 'function') {
    const out = await workerBake(request, alive);
    if (out.cancelled) return null;
    if (out.pixels) return out;
    if (!alive()) return null;
  }
  return mainThreadBake(request, alive, rest);
}

// Copies of just the authored rows the bake reads, compacted from the TED's square backing store to
// the map width. Live TED buffers are never posted, shared or transferred.
function reliefCopies(h, cell, shade, n, width, height) {
  const size = width * height,
    heights = new Float32Array(size),
    cells = new Uint8Array(size),
    shades = new Uint8Array(size),
    row = (a, from, count) => (a.subarray ? a.subarray(from, from + count) : a.slice(from, from + count));
  for (let y = 0; y < height; y++) {
    const from = y * n,
      to = y * width;
    heights.set(row(h, from, width), to);
    cells.set(row(cell, from, width), to);
    shades.set(row(shade, from, width), to);
  }
  return { heights, cells, shades };
}

function workerBake(request, alive) {
  return new Promise(done => {
    const { heights, cells, shades } = reliefCopies(request.h, request.cell, request.shade, request.n, request.width, request.height),
      message = {
        cw: request.cw,
        ch: request.ch,
        spanX: request.spanX,
        spanY: request.spanY,
        n: request.width,
        width: request.width,
        height: request.height,
        light: request.light,
        water: request.water,
        layers: request.layers,
        tiles: request.tiles,
        h: heights,
        cell: cells,
        shade: shades
      },
      transfer = [heights.buffer, cells.buffer, shades.buffer];
    let worker = null,
      poll = 0,
      settled = false;
    const finish = out => {
      if (settled) return;
      settled = true;
      clearInterval(poll);
      worker?.terminate();
      worker = null;
      done(out);
    };
    try {
      worker = new Worker(new URL('./surface-relief-worker.js', import.meta.url), { type: 'module' });
    } catch {
      workersBroken = true;
      return finish({ failed: true });
    }
    worker.onmessage = ({ data }) => {
      const pixels = data?.pixels;
      if (pixels && pixels.length === request.cw * request.ch * 4) finish({ pixels });
      else finish({ failed: true });
    };
    worker.onerror = event => {
      event.preventDefault?.();
      workersBroken = true;
      finish({ failed: true });
    };
    worker.onmessageerror = () => finish({ failed: true });
    // The caller's predicate has no event, so poll it: a cancelled bake must not keep a worker.
    poll = setInterval(() => {
      if (!alive()) finish({ cancelled: true });
    }, CANCEL_POLL_MS);
    try {
      worker.postMessage(message, transfer);
    } catch {
      return finish({ failed: true });
    }
    if (!alive()) finish({ cancelled: true });
  });
}

// Identical rows, sliced between yields. Used when no module worker can run.
async function mainThreadBake(request, alive, rest) {
  const { h, cell, shade, n, width, height, cw, ch } = request,
    sun = new Float32Array(width * height);
  for (let y = 0; y < height; y += ROWS) {
    if (!alive()) return null;
    sunRows(h, n, width, height, request.light.dir, sun, y, Math.min(height, y + ROWS));
    await rest();
  }
  const { rows } = rasterState({ ...request, sun }),
    pixels = new Uint8ClampedArray(cw * ch * 4),
    rowsPerYield = Math.max(1, Math.round(CHUNK / cw));
  for (let py = 0; py < ch; py += rowsPerYield) {
    if (!alive()) return null;
    rows(py, Math.min(ch, py + rowsPerYield), pixels);
    await rest();
  }
  return alive() ? { pixels } : null;
}

// Sample the authored grid including both far edges. Omit fully empty sampled quads.
async function reliefGeometry(s, alive, rest) {
  const { h, cell, layers, n, width: cols, height: rows, wet, level } = s,
    stride = Math.max(1, Math.ceil((Math.max(cols, rows) - 1) / MAX_EDGE)),
    width = Math.ceil((cols - 1) / stride) + 1,
    height = Math.ceil((rows - 1) / stride) + 1,
    count = width * height,
    pos = new Float32Array(count * 3),
    uv = new Float32Array(count * 2),
    idx = new Uint16Array((width - 1) * (height - 1) * 6),
    bare = new Uint8Array(count);
  for (let y = 0; y < height; y++) {
    if (y % ROWS === 0) {
      if (!alive()) return null;
      await rest();
    }
    for (let x = 0; x < width; x++) {
      const gx = Math.min(cols - 1, x * stride),
        gy = Math.min(rows - 1, y * stride),
        i = gy * n + gx,
        v = y * width + x,
        top = h[i];
      pos[v * 3] = gx * CELL;
      pos[v * 3 + 1] = gy * CELL;
      pos[v * 3 + 2] = wet && top < level ? level : top;
      uv[v * 2] = gx / (cols - 1);
      uv[v * 2 + 1] = 1 - gy / (rows - 1);
      bare[v] = layers[cell[i]]?.hole ? 1 : 0;
    }
  }
  let used = 0;
  for (let y = 0; y < height - 1; y++) {
    if (y % ROWS === 0) {
      if (!alive()) return null;
      await rest();
    }
    for (let x = 0; x < width - 1; x++) {
      const a = y * width + x,
        b = a + 1,
        c = a + width,
        d = c + 1;
      if (bare[a] && bare[b] && bare[c] && bare[d]) continue;
      idx[used++] = a;
      idx[used++] = b;
      idx[used++] = d;
      idx[used++] = a;
      idx[used++] = d;
      idx[used++] = c;
    }
  }
  if (!alive()) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.setDrawRange(0, used);
  geo.computeBoundingSphere();
  geo.userData.triangles = used / 3;
  geo.userData.grid = { width, height, step: stride * CELL };
  return geo;
}

// Sample the triangles actually shown (including flattened water and the shorter
// final cells), not the higher-resolution map the relief was sampled from.
export function reliefHeight(geo, x, y) {
  const g = geo.userData.grid,
    p = geo.attributes.position;
  const col = clamp(Math.floor(x / g.step), 0, g.width - 2),
    row = clamp(Math.floor(y / g.step), 0, g.height - 2);
  const a = row * g.width + col,
    b = a + 1,
    c = a + g.width,
    d = c + 1;
  const u = clamp((x - p.getX(a)) / (p.getX(b) - p.getX(a)), 0, 1),
    v = clamp((y - p.getY(a)) / (p.getY(c) - p.getY(a)), 0, 1);
  return p.getZ(a) * (1 - Math.max(u, v)) + p.getZ(d) * Math.min(u, v) + (u > v ? p.getZ(b) * (u - v) : p.getZ(c) * (v - u));
}

// Most used painted layer textures, so a large map cannot pull every layer in the map.
async function layerRanking(cell, layers, n, width, height, alive, rest) {
  const seen = new Map();
  for (let y = 0; y < height; y++) {
    if (y % ROWS === 0) {
      if (!alive()) return null;
      await rest();
    }
    for (let x = 0; x < width; x++) {
      const i = cell[y * n + x];
      if (layers[i]?.texture) seen.set(i, (seen.get(i) || 0) + 1);
    }
  }
  return [...seen]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_LAYERS)
    .map(e => e[0]);
}

async function layerTiles(used, layers, worldPerPx, alive) {
  const art = await Promise.all(used.map(i => loadTextureCanvas(layers[i].texture, { maxEdge: TILE_PX, readback: true }).catch(() => null)));
  if (!alive()) return null;
  return art.map((cv, k) => tileOf(layers[used[k]], cv, worldPerPx));
}

// Downsample one real layer texture to at most 64 px and prepare its authored tiling planes, so
// per-pixel sampling never reads a full-size texture. Prefiltered to the bake's pixel footprint.
function tileOf(L, cv, worldPerPx) {
  const tile = L.tile > 0 ? L.tile : 215,
    k = 1 / tile,
    sin = Math.sin(L.tilt || 0),
    cos = Math.cos(L.tilt || 0),
    S = Math.sin(L.turn || 0),
    C = Math.cos(L.turn || 0),
    diffuse = Array.isArray(L.diffuse) && L.diffuse.length === 3 ? L.diffuse : [1, 1, 1],
    t = {
      data: null,
      w: 0,
      h: 0,
      ux: k * C,
      uy: -k * S,
      vx: k * cos * S,
      vy: k * cos * C,
      vz: -k * sin,
      dr: diffuse[0],
      dg: diffuse[1],
      db: diffuse[2]
    };
  if (!cv) return t;
  const size = clamp(Math.round(TILE_PX / Math.max(1, worldPerPx * (TILE_PX / tile))), 4, TILE_PX);
  const small = document.createElement('canvas');
  small.width = small.height = size;
  const g = small.getContext('2d', { willReadFrequently: true });
  if (!g) return t;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(cv, 0, 0, size, size);
  t.data = g.getImageData(0, 0, size, size).data;
  t.w = t.h = size;
  return t;
}
