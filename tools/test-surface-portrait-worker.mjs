// Focused harness for the roster portrait still maker: the off-main worker path,
// the page fallback, the VFS answer the worker reads mounted art through, and the
// orthographic framing both share. No browser, no GL context: the worker is a stub
// that speaks the module's protocol.
import assert from 'node:assert/strict';

const tick = (ms = 8) => new Promise(resolve => setTimeout(resolve, ms));
const until = async (check, what, ms = 1500) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return;
    await tick(4);
  }
  throw Error('timed out waiting for ' + what);
};

// ---- the page the tiles live in -------------------------------------------
const tiles = [];
const images = [];
const image = () => {
  const img = {
    complete: true,
    naturalWidth: 192,
    className: '',
    alt: '',
    draggable: true,
    decoding: '',
    src: '',
    parentElement: null,
    remove() {
      this.parentElement?.forget(this);
      this.parentElement = null;
    }
  };
  images.push(img);
  return img;
};
class Tile {
  constructor() {
    this.children = [];
    this.isConnected = true;
    tiles.push(this);
  }
  append(el) {
    el.parentElement = this;
    this.children.push(el);
  }
  contains(el) {
    return this.children.includes(el);
  }
  forget(el) {
    this.children = this.children.filter(c => c !== el);
  }
  get still() {
    return this.children.find(c => c.className === 'surface-portrait');
  }
}

globalThis.location = { href: 'http://127.0.0.1:8590/play.html' };
globalThis.document = {
  hidden: false,
  addEventListener() {},
  removeEventListener() {},
  querySelector: () => null,
  createElement: () => image()
};
globalThis.requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), 0);
globalThis.cancelAnimationFrame = id => clearTimeout(id);
globalThis.OffscreenCanvas = class OffscreenCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
  }
  convertToBlob() {
    return Promise.resolve(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }));
  }
};

// One page-owned range the worker must receive a copy of, never the original.
const PAGE_BYTES = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer;
const reads = [];
globalThis.SWR_OVERLAY = {
  names: ['Mounted pack'],
  whole: true,
  read: async (key, language, bytes) => {
    reads.push(['read', key, language, bytes]);
    return PAGE_BYTES;
  },
  readPart: async (key, from, length) => {
    reads.push(['readPart', key, from, length]);
    return PAGE_BYTES.slice(from, from + length);
  },
  infoFor: async () => null,
  rank: async () => 0,
  find: async (regex, list) => list
};

// ---- the worker stub -------------------------------------------------------
class StubWorker {
  static made = [];
  constructor(url, options) {
    this.url = String(url);
    this.options = options;
    this.sent = [];
    this.terminated = false;
    this.onmessage = null;
    this.onerror = null;
    this.onmessageerror = null;
    StubWorker.made.push(this);
  }
  postMessage(message, transfer) {
    this.sent.push({ message, transfer });
  }
  terminate() {
    this.terminated = true;
  }
  // What the real worker would post back.
  send(message) {
    this.onmessage?.({ data: message });
  }
  all(kind) {
    return this.sent.map(s => s.message).filter(m => m && m.kind === kind);
  }
  last(kind) {
    return this.all(kind).at(-1);
  }
}
globalThis.Worker = StubWorker;
const freshWorkers = () => {
  StubWorker.made.length = 0;
  return StubWorker.made;
};

const { SurfacePortraits } = await import('../public/js/game/surface-portraits.js');
const { frameCamera, VIEW } = await import('../public/js/game/surface-portrait-framing.js');
const T = await import('../public/vendor/three/build/three.module.js');

// ---- 1. a cold portrait is baked by the worker, not the page ---------------
{
  freshWorkers();
  const portraits = new SurfacePortraits({ idleMs: 4000 });
  const tile = new Tile();
  const rig = { override: 'TRAINEDINFANTRY', vehicle: false, foot: true };
  const key = portraits.bind(tile, 'Foo_Infantry.alo', [0.5, 0.25, 0.125], 'unit', rig);
  assert.equal(key, SurfacePortraits.key('Foo_Infantry.alo', [0.5, 0.25, 0.125], 'unit', rig));
  assert.notEqual(key, SurfacePortraits.key('Foo_Infantry.alo', [0.5, 0.25, 0.125], 'unit', { ...rig, override: 'MILITIA' }));
  await until(() => StubWorker.made.length === 1, 'a portrait worker');
  const worker = StubWorker.made[0];
  const open = worker.all('open')[0];
  assert.deepEqual(
    { width: open.width, height: open.height, refit: open.refit },
    { width: 192, height: 192, refit: false },
    'the worker opens at the roster size and carries the page refit state'
  );
  assert.match(open.base, /^https?:\/\/|^file:/, 'the page names the mount root');
  worker.send({ kind: 'ready' });
  await until(() => worker.all('bake').length === 1, 'the first bake');
  const bake = worker.last('bake');
  assert.deepEqual(
    { file: bake.file, paint: bake.paint, kind: bake.framing },
    { file: 'Foo_Infantry.alo', paint: [0.5, 0.25, 0.125], kind: 'unit' },
    'the job crosses as plain data: resolved file, paint triple, framing kind'
  );
  assert.deepEqual(bake.rig, rig, 'worker receives the actual formation member’s borrowed rig');
  // Nothing was drawn, read back or created on the page while the worker owned it.
  assert.equal(portraits.studio, null);
  worker.send({ kind: 'drawn', id: bake.id });
  assert.equal(worker.last('encode')?.id, bake.id, 'a still a tile names is encoded');
  worker.send({ kind: 'still', id: bake.id, png: new Uint8Array([9, 9, 9, 9]).buffer });
  await until(() => tile.still, 'the still on the tile');
  assert.match(tile.still.src, /^blob:/);
  assert.equal(portraits.cache.get(key), tile.still.src, 'the still is cached under its key');
  await portraits.whenIdle();
  assert.equal(portraits.jobs.size, 0);
  assert.equal(portraits.busy, null);
  portraits.dispose();
  assert.ok(worker.terminated, 'dispose stops the worker');
}

// ---- 2. a tile rebound mid-bake never encodes or shows the stale still ------
{
  freshWorkers();
  const portraits = new SurfacePortraits({ idleMs: 4000 });
  const tile = new Tile();
  portraits.bind(tile, 'Stale_Unit.alo', null, 'unit');
  await until(() => StubWorker.made.length === 1, 'the worker for the stale bake');
  const worker = StubWorker.made[0];
  worker.send({ kind: 'ready' });
  await until(() => worker.all('bake').length === 1, 'the stale bake');
  const bake = worker.last('bake');
  portraits.bind(tile, 'Fresh_Unit.alo', null, 'unit'); // the button now names another model
  assert.equal(tile.still, undefined, 'the old still is dropped from the tile at once');
  worker.send({ kind: 'drawn', id: bake.id });
  assert.equal(worker.last('drop')?.id, bake.id, 'the drawn still is dropped before it is encoded');
  assert.equal(worker.last('encode'), undefined);
  assert.equal(portraits.cache.size, 0, 'a stale still is never cached');
  await until(() => worker.all('bake').length === 2, 'the replacement bake');
  const fresh = worker.last('bake');
  worker.send({ kind: 'drawn', id: fresh.id });
  worker.send({ kind: 'still', id: fresh.id, png: new Uint8Array([4]).buffer });
  await portraits.whenIdle();
  portraits.dispose();
}

// ---- 3. the worker reads mounted art through the page's own VFS ------------
{
  freshWorkers();
  const portraits = new SurfacePortraits({ idleMs: 4000 });
  portraits.bind(new Tile(), 'Vfs_Unit.alo', null, 'unit');
  await until(() => StubWorker.made.length === 1, 'the worker that asks for art');
  const worker = StubWorker.made[0];
  reads.length = 0;
  worker.send({ k: 'vfs', id: 7, op: 'meta', args: [] });
  worker.send({ k: 'vfs', id: 8, op: 'readPart', args: ['Data\\Art\\Models\\Vfs_Unit.alo', 2, 3] });
  await until(() => worker.sent.filter(s => s.message?.k === 'vfsr').length === 2, 'both VFS answers');
  const answers = worker.sent.filter(s => s.message?.k === 'vfsr').map(s => s.message);
  assert.deepEqual(answers[0].result, { names: ['Mounted pack'], whole: true }, 'the page answers its own mount meta');
  assert.deepEqual([...new Uint8Array(answers[1].result)], [3, 4, 5], 'a range read answers with the requested bytes');
  assert.deepEqual(reads[0], ['readPart', 'DATA\\ART\\MODELS\\VFS_UNIT.ALO', 2, 3]);
  assert.notEqual(answers[1].result, PAGE_BYTES, 'the page never hands its own buffer to another thread');
  const transfer = worker.sent.filter(s => s.message?.k === 'vfsr').at(-1).transfer;
  assert.deepEqual(transfer, [answers[1].result], 'the copy is what is transferred');
  const list = ['DATA\\ART\\MODELS\\TRAINEDINFANTRY_IDLE_02.ALA'];
  worker.send({ k: 'vfs', id: 9, op: 'find', args: ['ALA$', list] });
  await until(() => worker.sent.some(s => s.message?.id === 9), 'mounted clip listing');
  assert.deepEqual(worker.sent.find(s => s.message?.id === 9).message.result, list);
  portraits.dispose();
}

// ---- 4. idle teardown closes the context, the next miss starts a new one ---
{
  freshWorkers();
  const portraits = new SurfacePortraits({ idleMs: 40 });
  portraits.bind(new Tile(), 'Idle_Unit.alo', null, 'unit');
  await until(() => StubWorker.made.length === 1, 'the idle worker');
  const worker = StubWorker.made[0];
  worker.send({ kind: 'ready' });
  await until(() => worker.all('bake').length === 1, 'the idle bake');
  const bake = worker.last('bake');
  portraits.release(tiles.at(-1));
  worker.send({ kind: 'drawn', id: bake.id });
  worker.send({ kind: 'still', id: bake.id, png: new Uint8Array([4]).buffer });
  await portraits.whenIdle();
  await until(() => worker.terminated, 'the idle worker to close');
  portraits.bind(new Tile(), 'Idle_Again.alo', null, 'unit');
  await until(() => StubWorker.made.length === 2, 'a fresh worker on the next miss');
  portraits.dispose();
}

// ---- 5. a lost context retires that worker and keeps art off the main thread
{
  freshWorkers();
  const portraits = new SurfacePortraits({ idleMs: 4000 });
  portraits.bind(new Tile(), 'Lost_Unit.alo', null, 'unit');
  await until(() => StubWorker.made.length === 1, 'the worker before the loss');
  const worker = StubWorker.made[0];
  worker.send({ kind: 'ready' });
  await until(() => worker.all('bake').length === 1, 'the bake before the loss');
  worker.send({ kind: 'lost', id: worker.last('bake').id });
  assert.ok(worker.terminated, 'a lost context stops that worker');
  assert.equal(portraits.remoteDead, false, 'the page keeps off-main stills available');
  await portraits.whenIdle();
  portraits.bind(new Tile(), 'Lost_Again.alo', null, 'unit');
  await until(() => StubWorker.made.length === 2, 'a new worker after the loss');
  assert.equal(portraits.brokenUntil, 0, 'no page GL context was needed');
  portraits.dispose();
}

// ---- 6. a worker that dies leaves no job, no promise and no stale retry ----
{
  freshWorkers();
  const portraits = new SurfacePortraits({ idleMs: 4000 });
  const tile = new Tile();
  const key = portraits.bind(tile, 'Dying_Unit.alo', null, 'unit');
  await until(() => StubWorker.made.length === 1, 'the dying worker');
  const worker = StubWorker.made[0];
  worker.send({ kind: 'ready' });
  await until(() => worker.all('bake').length === 1, 'the bake that dies');
  worker.onerror?.({ message: 'boom' });
  await portraits.whenIdle();
  assert.ok(worker.terminated);
  assert.equal(portraits.pending.size, 0, 'no request is left pending');
  assert.equal(portraits.jobs.size, 0);
  assert.ok(tile.still === undefined, 'the mod icon and the tile stay intact');
  assert.ok(portraits.remoteDead, 'a dead worker is not started again for every tile');
  assert.ok(portraits.brokenUntil > performance.now(), 'an unavailable fallback context backs off');
  portraits.dispose();
}

// ---- 7. browsers without an offscreen worker keep the page fallback --------
{
  const saved = globalThis.Worker;
  delete globalThis.Worker;
  freshWorkers();
  const portraits = new SurfacePortraits({ idleMs: 4000 });
  const tile = new Tile();
  portraits.bind(tile, 'Fallback_Unit.alo', null, 'unit');
  await portraits.whenIdle();
  assert.equal(StubWorker.made.length, 0, 'no worker is started without support');
  assert.equal(tile.still, undefined, 'no GL here, so the tile keeps its own icon');
  assert.ok(portraits.brokenUntil > performance.now(), 'the page renderer backs off instead of retrying each tile');
  globalThis.Worker = saved;
  portraits.dispose();
}

// ---- 8. dispose mid-bake hangs nothing and revokes what it cached ----------
{
  freshWorkers();
  const portraits = new SurfacePortraits({ idleMs: 4000 });
  const tile = new Tile();
  portraits.bind(tile, 'Dispose_Unit.alo', null, 'unit');
  await until(() => StubWorker.made.length === 1, 'the worker to dispose');
  const worker = StubWorker.made[0];
  worker.send({ kind: 'ready' });
  await until(() => worker.all('bake').length === 1, 'the bake to dispose');
  portraits.dispose();
  await portraits.whenIdle();
  assert.ok(worker.terminated);
  assert.equal(portraits.pending.size, 0, 'the in-flight request was settled');
  assert.equal(portraits.cache.size, 0);
  assert.equal(tile.still, undefined);
}

// ---- 9. one orthographic frame fits the posed box the worker draws ---------
{
  const box = new T.Box3(new T.Vector3(-1.2, -0.4, 0), new T.Vector3(1.2, 0.4, 2.6));
  for (const aspect of [1, 0.75, 1.6]) {
    const camera = new T.OrthographicCamera();
    frameCamera(camera, box, VIEW.unit, aspect, 1.06);
    camera.updateMatrixWorld();
    let edge = 0;
    for (let i = 0; i < 8; i++) {
      const corner = new T.Vector3(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z
      ).project(camera);
      edge = Math.max(edge, Math.abs(corner.x), Math.abs(corner.y));
    }
    assert.ok(edge <= 1 + 1e-6, 'every corner sits inside the frame at aspect ' + aspect);
    assert.ok(edge > 0.9, 'the silhouette fills the tile at aspect ' + aspect);
  }
}

console.log('PASS: off-main portrait stills, stale-drop, VFS answer, idle teardown, lost worker, fallback, dispose and framing.');
