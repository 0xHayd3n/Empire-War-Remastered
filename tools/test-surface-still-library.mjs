// Focused harness for the pre-captured surface stills: the shared identity, the
// disk store and its mount guard, and the roster reading a captured PNG from the
// library instead of starting a bake. No browser and no GL context: the worker is
// the same stub protocol the portrait test uses, and fetch is a local stub.
//
// The cases that matter are the three states a planet can be in: a capture exists
// (paint it, no worker), a capture does not exist or is stale (bake as before),
// and the library is slow or broken (bake as before, bounded, nothing unhandled).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tick = (ms = 8) => new Promise(resolve => setTimeout(resolve, ms));
const until = async (check, what, ms = 2000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return;
    await tick(4);
  }
  throw Error('timed out waiting for ' + what);
};

// ---- the page the tiles live in -------------------------------------------
const metas = new Map();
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
    this.children = this.children.filter(child => child !== el);
  }
  get still() {
    return this.children.find(child => child.className === 'surface-portrait');
  }
}

globalThis.location = { href: 'http://127.0.0.1:8592/play.html', search: '' };
globalThis.document = {
  hidden: false,
  referrer: '',
  addEventListener() {},
  removeEventListener() {},
  querySelector: selector => {
    const name = /^meta\[name="([^"]+)"\]$/.exec(selector)?.[1];
    return name && metas.has(name) ? { content: metas.get(name) } : null;
  },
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
globalThis.SWR_OVERLAY = { names: [], whole: false, read: async () => null, readPart: async () => null, infoFor: async () => null, rank: async () => 0, find: async (regex, list) => list };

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
  postMessage(message) {
    this.sent.push(message);
  }
  terminate() {
    this.terminated = true;
  }
  send(message) {
    this.onmessage?.({ data: message });
  }
  all(kind) {
    return this.sent.filter(message => message && message.kind === kind);
  }
}
globalThis.Worker = StubWorker;
const noWorkers = () => {
  StubWorker.made.length = 0;
  return StubWorker.made;
};

const TRUE_FETCH = globalThis.fetch;
const { SurfacePortraits } = await import('../public/js/game/surface-portraits.js');
const { SurfaceStillLibrary, stillScopeInputs, stillIndexUrl } = await import('../public/js/game/surface-still-library.js');
const { STILL_SIZE, RECIPE, BAKE, modelKey, scopeOf, scopeHash, stillFile, stillKey } = await import('../public/js/game/surface-still-key.js');
const { surfaceStillStore, stillsServe } = await import('./surface-still-store.mjs');

const FACTION = [0.5, 0.25, 0.125];
const RIG = { override: 'TRAINEDINFANTRY', vehicle: false, foot: true };

// ---- 1. one identity, shared by the page, the tool and the store ----------
{
  assert.equal(RECIPE, 'v2-waist', 'the framing recipe version is the agreed v2-waist');
  assert.equal(STILL_SIZE, 192);
  // The roster's key and the store's key must be byte-identical, paint included.
  assert.equal(SurfacePortraits.key('Foo.alo', FACTION, 'unit', RIG), modelKey({ file: 'Foo.alo', paint: FACTION, kind: 'unit', rig: RIG }));
  assert.equal(SurfacePortraits.key('foo.ALO', FACTION, 'unit', RIG), SurfacePortraits.key('Foo.alo', FACTION, 'unit', RIG), 'a file name is case-insensitive');
  assert.notEqual(modelKey({ file: 'Foo.alo', paint: FACTION, kind: 'unit', rig: RIG }), modelKey({ file: 'Foo.alo', paint: FACTION, kind: 'infantry', rig: RIG }));
  assert.notEqual(modelKey({ file: 'Foo.alo', paint: FACTION, kind: 'unit', rig: RIG }), modelKey({ file: 'Foo.alo', paint: FACTION, kind: 'unit', rig: { ...RIG, override: 'MILITIA' } }));
  assert.notEqual(modelKey({ file: 'Foo.alo', paint: FACTION, kind: 'unit', rig: RIG }), modelKey({ file: 'Foo.alo', paint: [0.5, 0.25, 0.5], kind: 'unit', rig: RIG }));

  const base = scopeOf({ edition: 'foc', profile: 'stock', revision: 'stock' });
  assert.equal(scopeHash(base), scopeHash(scopeOf({ edition: 'foc', profile: 'stock', revision: 'stock' })), 'a scope hash is stable');
  for (const change of [
    { edition: 'eaw' },
    { profile: '1125571106' },
    { revision: 'abc' },
    { overlay: 'SOME MOD' },
    { overlay: 'SOME MOD|whole' },
    { refit: true },
    { recipe: 'v3-shoulders' },
    { bake: BAKE + 1 },
    { size: 256 }
  ])
    assert.notEqual(scopeHash(scopeOf({ ...base, ...change })), scopeHash(base), `the scope changes with ${Object.keys(change)[0]}`);
  const armed = modelKey({file:'Foo.alo',rig:{...RIG,parts:[{model:'rifle.alo',bone:'hand'}]}});
  assert.notEqual(armed, modelKey({file:'Foo.alo',rig:RIG}), 'an unarmed preview cannot satisfy this loadout');
  assert.notEqual(armed, modelKey({file:'Foo.alo',rig:{...RIG,parts:[{model:'pistol.alo',bone:'hand'}]}}));
  assert.match(stillKey(modelKey({ file: 'Foo.alo' })),  /^[0-9a-f]{16}$/);
  assert.match(stillFile('foo', 'abcdef012345'), /^[0-9a-f]{16}\.abcdef01\.png$/);
}

// ---- 2. the store writes what the mount may read, and nothing else --------
{
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'still-store-')),
    store = surfaceStillStore({ home }),
    scope = scopeOf({ edition: 'foc', profile: 'stock', revision: 'stock' }),
    other = scopeOf({ edition: 'eaw', profile: 'stock', revision: 'stock' }),
    hash = scopeHash(scope),
    key = stillKey(modelKey({ file: 'Guard.alo', paint: FACTION, kind: 'building', rig: {} })),
    png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  try {
    assert.equal(store.index(hash), null, 'no capture pass means no library');
    const name = store.put(scope, key, png);
    assert.match(name, /^[0-9a-f]{16}\.[0-9a-f]{8}\.png$/);
    assert.equal(store.index(hash).entries[key], name);
    assert.deepEqual(store.still(hash, name), png, 'the entry the index names is readable');
    assert.equal(store.still(hash, name.replace(/\.\w+\.png$/, '.00000000.png')), null, 'an unlisted name is never read');
    assert.equal(store.still(other && scopeHash(other), name), null, 'a name from another scope is never read');
    assert.deepEqual(store.still(hash, name), png, 'the bytes are stable across reads');

    // The mount guard: only its own profile and revision, so a switch cannot mix.
    assert.equal(stillsServe(store.index(hash), { profile: 'stock', revision: 'stock' }), true);
    assert.equal(stillsServe(store.index(hash), { profile: '1125571106', revision: 'stock' }), false);
    assert.equal(stillsServe(store.index(hash), { profile: 'stock', revision: 'rebuilt' }), false);
    assert.equal(stillsServe(null, { profile: 'stock', revision: 'stock' }), false);

    // A record whose scope does not hash to its own directory is rejected.
    const tampered = JSON.parse(fs.readFileSync(path.join(home, hash, 'index.json'), 'utf8'));
    tampered.scope = { ...tampered.scope, edition: 'eaw' };
    fs.writeFileSync(path.join(home, hash, 'index.json'), JSON.stringify(tampered));
    assert.equal(store.index(hash), null, 'a moved record is not trusted');

    // Re-capturing the same key publishes new content-addressed bytes.
    fs.writeFileSync(path.join(home, hash, 'index.json'), JSON.stringify({ v: 1, scope, entries: { [key]: name } }));
    const next = store.put(scope, key, Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 9]));
    assert.notEqual(next, name, 'new pixels, new file: a browser cache stays valid');
    assert.equal(store.prune(scope), 1, 'the superseded PNG is pruned on request');
    assert.deepEqual(store.still(hash, next), Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 9]));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
}

// ---- 3. a captured still paints without any renderer ---------------------
{
  metas.set('swr-still-library', '1');
  metas.set('swr-still-scope', 'stock:stock');
  const inputs = await stillScopeInputs();
  assert.deepEqual(inputs.profile, 'stock');
  assert.deepEqual(inputs.revision, 'stock');
  const scope = scopeOf(inputs),
    hash = scopeHash(scope),
    key = SurfacePortraits.key('Shown_Unit.alo', FACTION, 'unit', RIG),
    file = stillFile(key, 'deadbeef'),
    png = 'http://127.0.0.1:8592/api/universal/stills/' + hash + '/' + file,
    requests = [];
  globalThis.fetch = async url => {
    requests.push(String(url));
    assert.equal(String(url), stillIndexUrl(hash) + 'index.json', 'the page asks its own mount for its own scope');
    return { ok: true, status: 200, json: async () => ({ v: 1, scope, entries: { [stillKey(key)]: file } }) };
  };
  noWorkers();
  const portraits = new SurfacePortraits({ idleMs: 4000 }),
    tile = new Tile();
  try {
    const bound = portraits.bind(tile, 'Shown_Unit.alo', FACTION, 'unit', RIG);
    assert.equal(bound, key);
    await until(() => tile.still, 'the captured still on the tile');
    assert.equal(tile.still.src, png, 'the tile reads the captured PNG from disk, not a blob');
    assert.equal(requests.length, 1, 'one bounded index read per page');
    assert.equal(StubWorker.made.length, 0, 'no portrait worker was started');
    assert.equal(portraits.studio, null, 'no page GL context was opened');
    assert.equal(portraits.jobs.size, 0, 'no bake was queued');
    assert.equal(portraits.cache.size, 0, 'nothing was baked into page memory');

    // A fresh page (a reload, a second tab, another client) finds the same file.
    const second = new SurfacePortraits({ idleMs: 4000 }),
      fresh = new Tile();
    try {
      second.bind(fresh, 'Shown_Unit.alo', FACTION, 'unit', RIG);
      await until(() => fresh.still, 'the still after a reload');
      assert.equal(fresh.still.src, png);
      assert.equal(StubWorker.made.length, 0, 'a reload still does not bake');
    } finally {
      second.dispose();
    }

    // Deferred rendering still paints what already exists: first paint wins.
    const third = new SurfacePortraits({ idleMs: 4000 }),
      deferredTile = new Tile();
    try {
      third.setDeferred(true);
      await third.openLibrary(); // the campaign warmed the index, before any planet was selected
      third.bind(deferredTile, 'Shown_Unit.alo', FACTION, 'unit', RIG);
      assert(deferredTile.still, 'an already indexed capture is bound synchronously, not on the next queue pump');
      assert.equal(deferredTile.still.src, png);
      assert.equal(third.jobs.size, 0, 'a deferred roster does not queue work for art it has');
      assert.equal(StubWorker.made.length, 0);
      await third.whenIdle();
      deferredTile.still.onerror();
      assert.equal(third.jobs.size,1,'broken static PNG requeues exactly one live bake');
      assert(!deferredTile.still, 'return to the real icon until fallback completes');
      third.applyStills();
      assert(!deferredTile.still && third.jobs.size===1,'do not rerequest a missing PNG on each refresh');
    } finally {
      third.dispose();
    }
    portraits.dispose();
  } finally {
    portraits.dispose();
    globalThis.fetch = TRUE_FETCH;
  }
}

// The gameplay default is lookup-only, even for a broken or missing PNG. A
// slow image must not cover the mounted icon, including after a tile is reused.
{
  const lib = { get: key => key.includes('SAVED') ? 'http://localhost/saved.png' : '' };
  const portraits = new SurfacePortraits({ library: lib, bakeMissing: false });
  const tile = new Tile();
  const create = document.createElement;
  document.createElement = () => Object.assign(image(), { complete: false, naturalWidth: 0 });
  noWorkers();
  try {
    portraits.bind(tile, 'SAVED.alo', FACTION, 'ship');
    const late = images.at(-1);
    assert(!tile.still, 'native art remains while the PNG is in flight');
    portraits.bind(tile, 'ABSENT.alo', FACTION, 'ship');
    late.onload();
    assert(!tile.still, 'a delayed image cannot paint a recycled button');
    portraits.bind(tile, 'SAVED.alo', FACTION, 'ship');
    images.at(-1).onload();
    assert(tile.still, 'the ready extension replaces the native icon');
    tile.still.onerror();
    assert(!tile.still);
    portraits.applyStills();
    portraits.pump();
    await portraits.whenIdle();
    assert.equal(portraits.jobs.size, 0);
    assert.equal(StubWorker.made.length, 0);
    assert.equal(portraits.studio, null);
    portraits.setDeferred(true);
    portraits.setBakeMissing(true);
    assert.equal(portraits.jobs.size, 1, 'live rendering can be enabled for a missing still');
    portraits.setBakeMissing(false);
    await portraits.whenIdle();
    assert.equal(portraits.jobs.size, 0);
    assert.notEqual(SurfacePortraits.key('SAVED.alo', FACTION, 'unit'), SurfacePortraits.key('SAVED.alo', FACTION, 'ship'));
  } finally { document.createElement = create; portraits.dispose(); }
}

// ---- 4. an absent library keeps the bake path exactly as it was -----------
{
  metas.set('swr-still-library', '1');
  metas.set('swr-still-scope', 'stock:stock');
  globalThis.fetch = async () => ({ ok: false, status: 404, json: async () => null });
  noWorkers();
  const portraits = new SurfacePortraits({ idleMs: 4000 }),
    tile = new Tile();
  try {
    portraits.bind(tile, 'Absent_Unit.alo', null, 'unit');
    await until(() => StubWorker.made.length === 1, 'the bake after a missing library');
    assert.ok(tile.still === undefined, 'the mod icon stays until the bake lands');
    assert.equal(portraits.libraryState, 'done');
    const worker = StubWorker.made[0];
    worker.send({ kind: 'ready' });
    await until(() => worker.all('bake').length === 1, 'the bake');
    worker.send({ kind: 'drawn', id: worker.all('bake')[0].id });
    worker.send({ kind: 'still', id: worker.all('bake')[0].id, png: new Uint8Array([1, 2, 3]).buffer });
    await until(() => tile.still, 'the baked still');
    assert.match(tile.still.src, /^blob:/, 'a missing capture falls back to a real bake');
    portraits.dispose();
  } finally {
    portraits.dispose();
    globalThis.fetch = TRUE_FETCH;
  }
}

// ---- 5. a stale or foreign scope is ignored, never mixed in ---------------
{
  metas.set('swr-still-library', '1');
  metas.set('swr-still-scope', 'stock:stock');
  const key = SurfacePortraits.key('Stale_Unit.alo', null, 'unit'),
    stale = scopeOf({ edition: 'eaw', profile: 'stock', revision: 'stock', refit: true });
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ v: 1, scope: stale, entries: { [stillKey(key)]: stillFile(key, 'cafebabe') } })
  });
  noWorkers();
  const portraits = new SurfacePortraits({ idleMs: 4000 }),
    tile = new Tile();
  try {
    portraits.bind(tile, 'Stale_Unit.alo', null, 'unit');
    await until(() => portraits.libraryState === 'done', 'the stale index read');
    // A different edition/refit hashes to another scope: the page refuses it.
    assert.equal(portraits.stills.size, 0, 'stale captures are not adopted');
    await until(() => StubWorker.made.length === 1, 'a real bake under the current scope');
    assert.ok(tile.still === undefined);
    portraits.dispose();
  } finally {
    portraits.dispose();
    globalThis.fetch = TRUE_FETCH;
  }
}

// ---- 6. a slow or unreachable library is bounded and aborts ---------------
{
  let aborted = false;
  const library = new SurfaceStillLibrary({
    fetch: (url, init) =>
      new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          aborted = true;
          reject(Object.assign(Error('aborted'), { name: 'AbortError' }));
        });
      }),
    timeoutMs: 60
  });
  const started = Date.now();
  await library.open(scopeOf({ edition: 'foc', profile: 'stock', revision: 'stock' }));
  assert.ok(Date.now() - started < 1500, 'a stuck mount does not hold the roster');
  assert.equal(library.size, 0);
  assert.equal(library.failure, 'timed out');
  assert.ok(aborted, 'the read is aborted, not left hanging');
  library.dispose();

  const broken = new SurfaceStillLibrary({
    fetch: async () => {
      throw Error('ECONNREFUSED');
    }
  });
  await broken.open(scopeOf({ edition: 'foc', profile: 'nowhere', revision: 'stock' }));
  assert.equal(broken.size, 0, 'an unreachable mount is simply empty');
  assert.match(broken.failure, /ECONNREFUSED/);

  const capped = new SurfaceStillLibrary({
    limit: 2,
    fetch: async () => ({
      ok: true,
      json: async () => ({
        v: 1,
        scope: scopeOf({ edition: 'foc', profile: 'stock', revision: 'stock' }),
        entries: { aaaaaaaabbbbbbbb: stillFile('x', '00000000'), bbbbbbbbcccccccc: stillFile('y', '00000000'), ccccccccdddddddd: stillFile('z', '00000000') }
      })
    })
  });
  await capped.open(scopeOf({ edition: 'foc', profile: 'stock', revision: 'stock' }));
  assert.equal(capped.size, 2, 'the index read is capped');
  capped.dispose();
}

// ---- 7. a caller outside the roster can drive the identity and the scope ---
{
  metas.delete('swr-still-library');
  metas.set('swr-still-scope', '1125571106:abc123');
  const inputs = await stillScopeInputs();
  assert.deepEqual([inputs.profile, inputs.revision, inputs.edition], ['1125571106', 'abc123', 'foc']);
  const scope = scopeOf(inputs);
  assert.equal(scopeHash(scope).length, 16);
  // Without the mount's meta the roster never builds a reader at all.
  noWorkers();
  const portraits = new SurfacePortraits({ idleMs: 4000 });
  portraits.bind(new Tile(), 'Opt_Out.alo', null, 'unit');
  assert.equal(portraits.libraryState, 'off', 'a frame whose mount does not advertise stills never reads one');
  await until(() => StubWorker.made.length === 1, 'the ordinary bake');
  portraits.dispose();
  // `library: 'off'` is what the capture pass uses: a rebuilt still is real work.
  const capture = new SurfacePortraits({ library: 'off', idleMs: 4000 });
  capture.bind(new Tile(), 'Capture_Unit.alo', null, 'unit');
  assert.equal(capture.libraryState, 'off');
  capture.dispose();
  metas.clear();
}

console.log('PASS: still identity and scope, disk store and mount guard, captured still without a worker, fresh reload read, deferred first paint, absent and stale fallback, bounded abort.');
