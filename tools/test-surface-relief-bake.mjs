// The relief bake runs in a short-lived module worker: same texels, same sun, no live TED buffer
// leaves the thread, and a worker that cannot run falls back to the identical time-sliced rows.
import assert from 'node:assert/strict';
import { bakeSpan, bakeSurface, reliefWater, rasterState, sunGrid, sunRows } from '../public/js/game/surface-relief-bake.js';

const same = (a, b, label) =>
  assert.ok(
    Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0,
    label
  );
const compact = (a, n, width, height, Ctor) => {
  const out = new Ctor(width * height);
  for (let y = 0; y < height; y++) out.set(a.subarray(y * n, y * n + width), y * width);
  return out;
};
const tick = () => new Promise(done => setTimeout(done, 0));

// ---- pure bake: the worker's compacted input must equal the fallback's full-stride grid ----
const n = 15,
  width = 11,
  height = 14,
  heights = new Float32Array(n * n),
  cells = new Uint8Array(n * n),
  shades = new Uint8Array(n * n);
for (let y = 0; y < n; y++)
  for (let x = 0; x < n; x++) {
    const i = y * n + x;
    heights[i] = Math.round(30 * Math.sin(x * 0.7) + 24 * Math.cos(y * 0.45) + 3 * x);
    cells[i] = x < width ? (x * 3 + y * 5) % 5 : 255;
    shades[i] = (x * 37 + y * 11) % 256;
  }
const layers = Array.from({ length: 6 }, (_, k) => ({ diffuse: [0.4 + 0.1 * k, 0.8 - 0.05 * k, 0.6] }));
const tile = (layer, size, seed, vz) => ({
  layer,
  w: size,
  h: size,
  data: Uint8ClampedArray.from({ length: size * size * 4 }, (_, i) => (i * seed + 7 * seed) % 256),
  ux: 1 / 40,
  uy: 0,
  vx: 0,
  vy: 1 / 40,
  vz,
  dr: 1,
  dg: 0.95,
  db: 0.9
});
const tiles = [tile(1, 12, 3, 0), tile(3, 16, 5, 0.02), tile(4, 8, 11, 0)],
  light = { dir: [-0.42, -0.52, 0.74], direct: [0.9, 0.88, 0.84], sky: [0.5, 0.52, 0.55] },
  span = bakeSpan(width, height, 1024),
  water = reliefWater({ mode: 1, level: 4, tint: [0.5, 0.7, 0.9], fade: 6 }),
  request = { ...span, width, height, light, water, layers, tiles },
  fallbackInput = { ...request, n, h: heights, cell: cells, shade: shades },
  workerInput = {
    ...request,
    n: width,
    h: compact(heights, n, width, height, Float32Array),
    cell: compact(cells, n, width, height, Uint8Array),
    shade: compact(shades, n, width, height, Uint8Array)
  };
assert.equal(workerInput.h.length, width * height, 'the worker copy carries the map, not the square backing store');
same(workerInput.h, compact(heights, n, width, height, Float32Array), 'heights copy changed a texel');

const fallback = bakeSurface(fallbackInput),
  worker = bakeSurface(workerInput);
assert.equal(fallback.pixels.length, span.cw * span.ch * 4);
same(worker.pixels, fallback.pixels, 'worker input bake differs from full-stride bake');
assert.ok(new Set(fallback.pixels.subarray(0, 40000)).size > 24, 'bake produced a flat image; the fixture no longer tests sampling');
same(
  sunGrid(workerInput.h, width, width, height, light.dir),
  sunGrid(heights, n, width, height, light.dir),
  'compaction changed the sun grid'
);

// ---- the fallback slices rows; slicing must not change a byte ----
const sun = new Float32Array(width * height);
for (const [a, b] of [
  [0, 5],
  [5, 9],
  [9, height]
])
  sunRows(heights, n, width, height, light.dir, sun, a, b);
same(sun, sunGrid(heights, n, width, height, light.dir), 'sliced sun rows differ from one pass');
const { rows } = rasterState({ ...fallbackInput, sun }),
  sliced = new Uint8ClampedArray(span.cw * span.ch * 4);
for (const [a, b] of [
  [0, 7],
  [7, 64],
  [64, span.ch]
])
  rows(a, b, sliced);
same(sliced, fallback.pixels, 'sliced pixel rows differ from one pass');

// ---- the real entry point: worker path, copies, cancellation, fallback ----
// A synthetic DXT1 file with different flat colours at each mip. The survey must
// decode the actual 64px mip, while other callers still get the full-size image.
const levelSizes = [256, 128, 64, 32];
const dds = new ArrayBuffer(128 + levelSizes.reduce((n, edge) => n + edge * edge / 2, 0));
const head = new Uint32Array(dds, 0, 32);
head[0] = 0x20534444;
head[2] = 0x20000;
head[3] = head[4] = levelSizes[0];
head[7] = levelSizes.length;
head[20] = 4;
head[21] = 0x31545844;
let offset = 128;
for (const [i, edge] of levelSizes.entries()) {
  const blocks = new Uint16Array(dds, offset, edge * edge / 4);
  for (let block = 0; block < blocks.length; block += 4) blocks[block] = [0xf800, 0xffff, 0x07e0, 0x001f][i];
  offset += edge * edge / 2;
}
globalThis.SWR_OVERLAY = { read: async path => (/SURVEY-MIP-FIXTURE\.DDS$/i.test(path) ? dds : null) };
globalThis.innerWidth = 1280;
globalThis.ImageData ??= class {
  constructor(data, width, height) {
    Object.assign(this, { data, width, height });
  }
};
globalThis.document = {
  querySelector: () => null,
  createElement() {
    const ctx = {
      imageSmoothingEnabled: false,
      imageSmoothingQuality: 'low',
      put: null,
      drawImage() {},
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      putImageData(img) {
        this.put = img;
      }
    };
    const canvas = { width: 0, height: 0, ctx, getContext: (_kind, opts) => { ctx.opts = opts; return ctx; } };
    return canvas;
  }
};
const { loadTextureCanvas } = await import('../public/js/dds.js');
const mip = await loadTextureCanvas('survey-mip-fixture.dds', { maxEdge: 64, readback: true });
assert.deepEqual([mip.width, mip.height, mip.ctx.opts.willReadFrequently], [64, 64, true]);
assert.deepEqual([...mip.ctx.put.data.slice(0, 4)], [0, 255, 0, 255]);
const native = await loadTextureCanvas('survey-mip-fixture.dds');
assert.deepEqual([native.width, native.height], [256, 256]);
assert.deepEqual([...native.ctx.put.data.slice(0, 4)], [255, 0, 0, 255]);
const { surfaceRelief } = await import('../public/js/game/surface-relief.js');
const light3 = { ...light, dir: [-0.42, -0.52, 0.74] },
  expected = bakeSpan(11, 14, 1024),
  field = () => ({
    size: 15,
    width: 11,
    height: 14,
    heights: new Float32Array(225),
    layerIndex: new Uint8Array(225),
    shade: new Uint8Array(225),
    layers: [{ diffuse: [0.6, 0.7, 0.5], tile: 215 }],
    water: { mode: 0 }
  }),
  fill = terrain => {
    for (let y = 0; y < terrain.size; y++)
      for (let x = 0; x < terrain.size; x++) {
        const i = y * terrain.size + x;
        terrain.heights[i] = Math.round(18 * Math.sin(x / 2) + 12 * Math.cos(y / 3));
        terrain.layerIndex[i] = x < terrain.width ? x % 2 : 255;
        terrain.shade[i] = (x * 19 + y * 7) % 256;
      }
    return terrain;
  },
  pixelsOf = relief => Array.from(relief.mesh.material.map.image.ctx.put.data);

// A worker double that answers with the real worker module's bake, like a module worker would.
const posted = [];
class BakeWorker {
  constructor() {
    posted.push(this);
    this.stopped = false;
  }
  postMessage(message, transfer) {
    this.message = message;
    this.transfer = transfer;
    queueMicrotask(() => {
      if (!this.hold) this.onmessage?.({ data: bakeSurface(message) });
    });
  }
  terminate() {
    this.stopped = true;
  }
}
const terrain = fill(field()),
  liveHeights = terrain.heights,
  liveCells = terrain.layerIndex,
  liveShade = terrain.shade;
globalThis.Worker = BakeWorker;
const offThread = await surfaceRelief(terrain, () => true, light3, false);
assert.ok(offThread?.mesh, 'worker-path relief was not built');
assert.equal(posted.length, 1, 'one bake must use one worker');
const message = posted[0].message;
assert.notEqual(message.h, liveHeights, 'posted the live TED heights buffer');
assert.notEqual(message.cell, liveCells, 'posted the live TED layer buffer');
assert.notEqual(message.shade, liveShade, 'posted the live TED shade buffer');
assert.equal(message.h.length, terrain.width * terrain.height, 'posted grid is not compacted to the map width');
assert.equal(message.n, terrain.width, 'worker stride is not the compacted width');
assert.equal(posted[0].transfer.length, 3, 'grid copies must be transferred, not cloned');
same(message.h, compact(liveHeights, terrain.size, terrain.width, terrain.height, Float32Array), 'heights copy changed a texel');
same(message.cell, compact(liveCells, terrain.size, terrain.width, terrain.height, Uint8Array), 'layer cells changed');
same(message.shade, compact(liveShade, terrain.size, terrain.width, terrain.height, Uint8Array), 'shade changed');
assert.equal(liveHeights.byteLength, terrain.size * terrain.size * 4, 'the live TED heights buffer was detached');
assert.equal(liveCells.byteLength, terrain.size * terrain.size, 'the live TED layer buffer was detached');
const workerPixels = pixelsOf(offThread);
assert.ok(workerPixels.length > 4000, 'worker-path canvas is empty');
assert.deepEqual(offThread.mesh.userData.surfaceRelief.baked, [expected.cw, expected.ch]);
assert.equal(offThread.mesh.userData.surfaceRelief.textures, 0);
offThread.dispose();
assert.ok(posted[0].stopped, 'a finished bake kept its worker');

// No worker available at all: identical pixels from the time-sliced main-thread rows.
delete globalThis.Worker;
const onThread = await surfaceRelief(fill(field()), () => true, light3, false);
assert.deepEqual(pixelsOf(onThread), workerPixels, 'main-thread fallback texels differ from the worker bake');
onThread.dispose();

// Cancelling a pending detailed print drops its worker instead of leaving it running.
class SlowWorker extends BakeWorker {
  postMessage(message) {
    this.message = message;
    this.hold = true;
  }
}
globalThis.Worker = SlowWorker;
let keep = true;
const progressive = await surfaceRelief(fill(field()), () => keep, light3, true);
assert.ok(progressive?.refine, 'progressive relief has no detailed print');
const refining = progressive.refine();
progressive.refine = null;
await tick();
assert.equal(posted.at(-1).hold, true, 'the detailed print did not start its worker');
keep = false;
assert.equal(await refining, null, 'a cancelled detailed print still produced an image');
await tick();
assert.ok(posted.at(-1).stopped, 'a cancelled bake kept its worker');
progressive.dispose();
// A worker that answers unusable data falls back to the same texels.
class GarbageWorker extends BakeWorker {
  postMessage(message) {
    this.message = message;
    queueMicrotask(() => this.onmessage?.({ data: { error: 'boom' } }));
  }
}
globalThis.Worker = GarbageWorker;
const garbage = await surfaceRelief(fill(field()), () => true, light3, false);
assert.deepEqual(pixelsOf(garbage), workerPixels, 'a failed worker answer changed the texels');
assert.ok(posted.at(-1).stopped);
garbage.dispose();

// A worker whose module cannot load yields, and is not retried on every planet.
class LoadErrorWorker extends BakeWorker {
  postMessage(message) {
    this.message = message;
    queueMicrotask(() => this.onerror({ preventDefault() {} }));
  }
}
globalThis.Worker = LoadErrorWorker;
const broke = await surfaceRelief(fill(field()), () => true, light3, false);
assert.deepEqual(pixelsOf(broke), workerPixels, 'a worker load failure changed the texels');
broke.dispose();
const attempts = posted.length;
const afterLoadError = await surfaceRelief(fill(field()), () => true, light3, false);
assert.equal(posted.length, attempts, 'a worker that already failed is retried for every planet');
assert.deepEqual(pixelsOf(afterLoadError), workerPixels);
afterLoadError.dispose();

const survivors = posted.filter(w => !w.stopped);
assert.equal(survivors.length, 0, `${survivors.length} relief workers were left running`);
console.log('PASS relief bake moved off-thread: identical texels, copies only, cancelled workers dropped');
