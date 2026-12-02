// Focused harness for battle-start portrait preparation: the shared still
// identity, the bounded bake, the local store, and the cold/warm difference that
// is the whole point of the module. No browser and no GL context: the portrait
// worker is a stub that speaks surface-portrait-worker.js's protocol, browser
// storage is a small IndexedDB stub, and fetch is local.
//
// The cases that matter are the states a battle start can be in: nothing prepared
// yet (bake what the battle needs, bounded), everything prepared (no renderer at
// all), a model with no compatible pose (no picture, no T-pose, no retry storm), a
// loose in-place overlay (memory only), and storage that refuses to open (memory
// only, still usable).
import assert from 'node:assert/strict';

const tick = (ms = 8) => new Promise(resolve => setTimeout(resolve, ms));
const until = async (check, what, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return;
    await tick(4);
  }
  throw Error('timed out waiting for ' + what);
};

// ---- the page the cards live in -------------------------------------------
const metas = new Map();
const images = [];
const image = () => {
  const img = {
    complete: true,
    naturalWidth: 96,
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

globalThis.location = { href: 'http://127.0.0.1:8591/play.html', search: '' };
globalThis.document = {
  hidden: false,
  referrer: '',
  addEventListener() {},
  removeEventListener() {},
  querySelector: selector => {
    const name = /^meta\[name="([^"]+)"\]$/.exec(selector)?.[1];
    return name && metas.has(name) ? { content: metas.get(name) } : null;
  },
  createElement: tag => (tag === 'button' ? new Tile() : image())
};
globalThis.requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), 0);
globalThis.cancelAnimationFrame = id => clearTimeout(id);
globalThis.OffscreenCanvas = class OffscreenCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
  }
  convertToBlob() {
    return Promise.resolve(new Blob([PNG], { type: 'image/png' }));
  }
};
globalThis.SWR_OVERLAY = {
  names: [],
  whole: false,
  read: async () => null,
  readPart: async () => null,
  infoFor: async () => null,
  rank: async () => 0,
  find: async (regex, list) => list
};

const PNG = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]);

// Object URLs are the page's own handle on a still; the catalogue and the roster
// both create them, so the harness keeps the blob behind each one.
const blobs = new Map();
let serial = 0;
URL.createObjectURL = blob => {
  const url = 'blob:prep/' + ++serial;
  blobs.set(url, blob);
  return url;
};
URL.revokeObjectURL = url => blobs.delete(url);
const TRUE_FETCH = globalThis.fetch;
globalThis.fetch = async url => {
  const blob = blobs.get(String(url));
  return blob ? { ok: true, status: 200, blob: async () => blob } : { ok: false, status: 404, blob: async () => null };
};

// ---- browser storage ------------------------------------------------------
//
// A small IndexedDB: one database, one object store with an out-of-line key and a
// 'scope' index. It is deliberately literal about the API surface the module uses
// so the real backend code path is what runs here.
function fakeIndexedDB({ refuse = false } = {}) {
  const databases = new Map();
  const later = fn => setTimeout(fn, 0);
  return {
    open(name) {
      const request = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
      later(() => {
        if (refuse) {
          request.error = Error('QuotaExceededError');
          request.onerror?.();
          return;
        }
        if (!databases.has(name)) databases.set(name, new Map());
        const records = databases.get(name);
        const db = {
          createObjectStore: () => ({ createIndex() {} }),
          transaction() {
            const transaction = { error: null, oncomplete: null, onerror: null, onabort: null };
            const objects = {
              put: (record, id) => records.set(id, record),
              delete: id => records.delete(id),
              get: id => {
                const read = { result: records.get(id) || undefined, error: null, onsuccess: null, onerror: null };
                later(() => read.onsuccess?.());
                return read;
              },
              index: () => ({
                getAll: hash => {
                  const read = {
                    result: [...records.values()].filter(record => record.hash === hash),
                    error: null,
                    onsuccess: null,
                    onerror: null
                  };
                  later(() => read.onsuccess?.());
                  return read;
                }
              })
            };
            transaction.objectStore = () => objects;
            later(() => transaction.oncomplete?.());
            return transaction;
          }
        };
        request.result = db;
        request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    }
  };
}

// ---- the worker stub ------------------------------------------------------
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
    if (message?.kind === 'open') setTimeout(() => this.send({ kind: 'ready' }), 0);
    if (message?.kind === 'bake')
      setTimeout(() => {
        // A model the mounted art cannot pose, and a slow still: both are states
        // the real worker and the real baker can be in.
        if (StubWorker.failFor.has(message.file))
          return this.send({ kind: 'error', id: message.id, message: 'No compatible authored unit pose' });
        this.send({ kind: 'drawn', id: message.id });
        setTimeout(() => this.send({ kind: 'still', id: message.id, png: PNG.buffer.slice(0) }), 0);
      }, StubWorker.delay);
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
StubWorker.failFor = new Set(); // models this stub refuses to pose
StubWorker.delay = 0; // how long one drawn still takes
globalThis.Worker = StubWorker;
const freshWorkers = () => {
  StubWorker.made.length = 0;
  StubWorker.failFor.clear();
  StubWorker.delay = 0;
  return StubWorker.made;
};

const { SurfacePortraits } = await import('../public/js/game/surface-portraits.js');
const { SurfacePortraitPrep, PreparedStills, prepareSurfacePortraits, releaseSurfacePortraits } = await import(
  '../public/js/game/surface-portrait-prep.js'
);
const { scopeOf, scopeHash, stillKey, STILL_SIZE, RECIPE, BAKE } = await import('../public/js/game/surface-still-key.js');

const FACTION = [0.5, 0.25, 0.125];
const RIG = { override: 'TRAINEDINFANTRY', vehicle: false, foot: true };
const OWNER = `stock:stock`;

// A battle's roster: a posed trooper, a vehicle, a structure, a hull.
const BATTLE = [
  { file: 'Trained_Infantry.alo', kind: 'infantry', rig: RIG, paint: FACTION },
  { file: 'Repulsor_Tank.alo', kind: 'unit', rig: { vehicle: true }, paint: FACTION },
  { file: 'Guard_Tower.alo', kind: 'building', rig: {}, paint: FACTION },
  { file: 'Nebulon.alo', kind: 'ship', rig: undefined, paint: FACTION }
];
const keysOf = jobs => jobs.map(job => SurfacePortraits.key(job.file, job.paint, job.kind, job.rig));

const backend = () => {
  globalThis.indexedDB = fakeIndexedDB();
  metas.set('swr-still-scope', OWNER);
  metas.set('swr-still-library', '1');
};

let passed = 0;
const ok = what => (passed++, console.log('  ok', what));

// ---- 1. one identity, and the revision/assets/pose are in it --------------
{
  const prep = new SurfacePortraitPrep({ size: 96 });
  const jobs = await prep.jobsOf(BATTLE);
  assert.equal(jobs.length, 4, 'each battle unit is one still');
  assert.deepEqual(keysOf(jobs), keysOf(BATTLE), 'a prepared key is the key the card asks for');
  // Pose: the borrowed rig, the held equipment and the framing all change the key.
  assert.notEqual(
    SurfacePortraits.key('Trained_Infantry.alo', FACTION, 'infantry', RIG),
    SurfacePortraits.key('Trained_Infantry.alo', FACTION, 'infantry', { ...RIG, override: 'MILITIA' }),
    'a different authored clip is a different still'
  );
  assert.notEqual(
    SurfacePortraits.key('Trained_Infantry.alo', FACTION, 'infantry', RIG),
    SurfacePortraits.key('Trained_Infantry.alo', FACTION, 'infantry', { ...RIG, parts: [{ model: 'Rifle.alo', bone: 'B_HAND_R' }] }),
    'a drawn weapon is part of the pose'
  );
  // Repeating an entry is one job, never two bakes.
  assert.equal((await prep.jobsOf([...BATTLE, BATTLE[0]])).length, 4, 'a duplicate entry is one still');
  // A model the mounted frame cannot name is not a job.
  assert.equal((await prep.jobsOf([{ type: 'not a still job' }])).length, 0, 'an unresolvable entry is skipped');
  assert.equal((await prep.jobsOf([{ file: 'None', kind: 'unit' }])).length, 0, 'an empty model name is skipped');
  prep.dispose();
  ok('prepared stills use the cards’ own key, and the rig, loadout and kind are in it');
}

// ---- 2. the scope carries revision, assets and pose version ----------------
{
  const base = scopeOf({ edition: 'foc', profile: '1125571106', revision: 'abc123' });
  const same = scopeOf({ edition: 'foc', profile: '1125571106', revision: 'abc123' });
  assert.equal(scopeHash(base), scopeHash(same), 'the same mount hashes to the same scope');
  for (const [what, change] of [
    ['revision', { revision: 'def456' }],
    ['profile', { profile: 'stock' }],
    ['edition', { edition: 'eaw' }],
    ['loose overlay', { overlay: 'SOME MOD' }],
    ['refit pack', { refit: true }],
    ['framing recipe', { recipe: 'v3-shoulders' }],
    ['pose/painter version', { bake: BAKE + 1 }],
    ['still size', { size: STILL_SIZE * 2 }]
  ])
    assert.notEqual(scopeHash(scopeOf({ ...base, ...change })), scopeHash(base), `a new ${what} is a new scope`);
  assert.equal(RECIPE, 'v2-waist');
  ok('the store scope separates revision, assets, pose version and size');
}

// ---- 3. cold: bake exactly this battle, bounded, one at a time ------------
let coldKeys = [];
{
  backend();
  freshWorkers();
  const prep = new SurfacePortraitPrep({ size: 96 }),
    portrait = new SurfacePortraits({ size: 96, library: 'off', idleMs: 40 });
  try {
    const report = await prep.prepare(BATTLE);
    assert.equal(report.planned, 4, 'four stills were planned');
    assert.equal(report.baked, 4, 'four stills were baked');
    assert.equal(report.ready, 4, 'four stills are usable');
    assert.equal(report.reused, 0, 'a cold page reuses nothing');
    assert.equal(report.deferred, 0);
    assert.deepEqual(report.failures, []);
    assert.equal(report.persisted, true, 'the mounted profile persists to this origin');
    assert.equal(report.scope, scopeHash(scopeOf({ edition: 'foc', profile: 'stock', revision: 'stock', size: 96 })));
    assert.ok(report.ms >= 0 && report.ms < 30000);
    coldKeys = keysOf(BATTLE);
    for (const key of coldKeys) assert.ok(prep.url(key), 'every prepared still answers with a URL');
    // Exactly one still maker served the whole battle, and one model at a time.
    assert.equal(StubWorker.made.length, 1, 'one worker serves the preparation');
    assert.equal(StubWorker.made[0].all('bake').length, 4, 'one bake per still');
    assert.equal(portrait.studio, null, 'no page GL context was opened');
    prep.dispose();
    await portrait.whenIdle();
  } finally {
    portrait.dispose();
    prep.dispose();
  }
  assert.equal(blobs.size, 0, 'the preparation owns no object URL after dispose');
  ok('cold: the battle’s stills are baked once each, by the worker, and stored');
}

// ---- 4. warm: the same battle paints with no renderer at all --------------
{
  // Same origin storage, a new page: this is what a reload or a second battle sees.
  freshWorkers();
  const prep = new SurfacePortraitPrep({ size: 96 }),
    portrait = new SurfacePortraits({ size: 96, library: 'off', idleMs: 40 });
  try {
    const report = await prep.prepare(BATTLE);
    assert.equal(report.reused, 4, 'a warm page reuses every still');
    assert.equal(report.baked, 0, 'a warm page bakes nothing');
    assert.equal(report.ready, 4);
    assert.equal(StubWorker.made.length, 0, 'no portrait worker was started');
    assert.equal(portrait.studio, null, 'no GL context was opened');
    assert.equal(portrait.jobs.size, 0, 'no bake was queued');
    for (const key of coldKeys) assert.ok(prep.url(key), 'the warm page answers the same keys');
    // The cards' own portraits show the prepared art at once, from storage.
    const added = prep.adopt(portrait);
    assert.equal(added, 4, 'the prepared stills are handed to the card portraits');
    const tile = new Tile();
    portrait.bind(tile, 'Trained_Infantry.alo', FACTION, 'infantry', RIG);
    assert(tile.still, 'a bound card shows the prepared still on the same tick');
    assert.match(tile.still.src, /^blob:/);
    assert.equal(StubWorker.made.length, 0, 'showing a prepared still never renders');
    assert.equal(portrait.cache.size, 0, 'and never caches a second copy');
  } finally {
    portrait.dispose();
    prep.dispose();
  }
  ok('warm: the same battle reuses storage, shows at once and starts no renderer');
}

// ---- 5. an unposed person is a failure, never a picture --------------------
{
  backend();
  freshWorkers();
  const prep = new SurfacePortraitPrep({ size: 96 }),
    portrait = new SurfacePortraits({ size: 96, library: 'off', idleMs: 40 });
  try {
    // The mounted art for this person has no compatible authored clip.
    StubWorker.failFor.add('Unposed_Trooper.alo');
    const jobs = [{ file: 'Unposed_Trooper.alo', kind: 'infantry', rig: RIG, paint: FACTION }];
    const report = await prep.prepare(jobs);
    assert.equal(report.baked, 0, 'an unposed person is not baked');
    assert.equal(report.ready, 0, 'and never becomes art');
    assert.equal(report.failures.length, 1, 'the failure is reported, not thrown');
    assert.match(report.failures[0].why, /pose/i);
    const key = SurfacePortraits.key('Unposed_Trooper.alo', FACTION, 'infantry', RIG);
    assert.equal(prep.url(key), '', 'nothing was stored for it');
    assert.equal(prep.catalogue.get(key), '');
    // The same model is not retried on the next battle start in this session.
    const again = await prep.prepare(jobs);
    assert.equal(again.skipped, 1, 'a failed model waits instead of retrying every battle');
    assert.equal(again.failures.length, 0);
  } finally {
    portrait.dispose();
    prep.dispose();
  }
  ok('a person with no compatible authored pose is a reported failure, never a T-pose');
}

// ---- 6. bounded: the limit and the budget defer, the next call resumes ----
{
  backend();
  freshWorkers();
  const many = Array.from({ length: 6 }, (_, i) => ({ file: `Line_${i}.alo`, kind: 'unit', rig: { vehicle: true }, paint: FACTION }));
  const first = new SurfacePortraitPrep({ size: 96, limit: 2 });
  try {
    const report = await first.prepare(many);
    assert.equal(report.planned, 6);
    assert.equal(report.baked, 2, 'the limit is a ceiling, not a target');
    assert.equal(report.deferred, 4, 'work the limit stopped is deferred, not dropped');
    assert.equal(StubWorker.made[0].all('bake').length, 2);
    const second = await first.prepare(many);
    assert.equal(second.baked, 2, 'the next call resumes where the limit stopped');
    assert.equal(second.reused, 2, 'and reuses what the first call stored');
    // A spent budget stops the loop, and one still is always let through so a slow
    // frame still learns something instead of deferring everything.
    StubWorker.delay = 300;
    const third = await first.prepare(many, { limit: 8, budgetMs: 250 });
    StubWorker.delay = 0;
    assert.equal(third.baked, 1, 'the budget lets the still it started finish');
    assert.equal(third.deferred, 1, 'and defers the one it could not afford');
    const fourth = await first.prepare(many, { limit: 8 });
    assert.equal(fourth.baked, 1, 'the next call finishes the battle');
    assert.equal(fourth.ready, 6, 'the whole battle is prepared across four bounded calls');
    assert.equal(fourth.reused, 5);
  } finally {
    first.dispose();
  }
  ok('the limit and the budget bound one call, and the next call resumes');
}

// ---- 7. a hidden document defers instead of burning the budget -----------
{
  backend();
  freshWorkers();
  const prep = new SurfacePortraitPrep({ size: 96 });
  try {
    await prep.prepare([{ file: 'Ready_Unit.alo', kind: 'unit', paint: FACTION }]);
    document.hidden = true;
    const report = await prep.prepare([{ file: 'Hidden_Unit.alo', kind: 'unit', paint: FACTION }]);
    assert.equal(report.baked, 0, 'a hidden frame bakes nothing');
    assert.equal(report.deferred, 1, 'it is deferred, not failed');
  } finally {
    document.hidden = false;
    prep.dispose();
  }
  ok('a hidden document defers the work instead of failing it');
}

// ---- 8. a loose in-place overlay is memory only --------------------------
{
  globalThis.indexedDB = fakeIndexedDB();
  metas.set('swr-still-scope', '1125571106:abc123');
  // vfs.js resolves the overlay once, so the page's own object is what changes.
  const overlay = globalThis.SWR_OVERLAY;
  overlay.names = ['Loose folder'];
  overlay.whole = true;
  freshWorkers();
  const prep = new SurfacePortraitPrep({ size: 96 });
  try {
    const report = await prep.prepare([{ file: 'Loose_Unit.alo', kind: 'unit', paint: FACTION }]);
    assert.equal(report.persisted, false, 'a loose folder is never filed under a name that can change');
    assert.equal(report.baked, 1, 'it is still prepared for this frame');
    assert.ok(prep.url(SurfacePortraits.key('Loose_Unit.alo', FACTION, 'unit')), 'and usable right now');
    assert.match(prep.catalogue.failure, /loose/i);
    assert.equal(prep.hash, '', 'a loose folder has no stored scope');
  } finally {
    overlay.names = [];
    overlay.whole = false;
    prep.dispose();
  }
  ok('a loose in-place overlay keeps its stills in memory, never in the store');
}

// ---- 9. storage that refuses to open is recoverable ----------------------
{
  globalThis.indexedDB = fakeIndexedDB({ refuse: true });
  metas.set('swr-still-scope', OWNER);
  freshWorkers();
  const prep = new SurfacePortraitPrep({ size: 96 });
  try {
    const report = await prep.prepare([{ file: 'No_Store.alo', kind: 'unit', paint: FACTION }]);
    assert.equal(report.persisted, false, 'the page falls back to memory');
    assert.equal(report.baked, 1, 'the still is still prepared');
    assert.equal(report.ready, 1);
    assert.match(prep.catalogue.failure, /QuotaExceededError/);
    // And a second preparation in the same frame is warm off memory.
    const again = await prep.prepare([{ file: 'No_Store.alo', kind: 'unit', paint: FACTION }]);
    assert.equal(again.reused, 1);
    assert.equal(again.baked, 0);
  } finally {
    prep.dispose();
  }
  ok('a store that refuses to open degrades to memory and still prepares the battle');
}

// ---- 10. the catalogue is a drop-in still library ------------------------
//
// `SurfacePortraits` only builds a library reader at the roster size, because the
// capture index is filed at that size; a smaller card surface adopts instead.
{
  backend();
  freshWorkers();
  const prep = new SurfacePortraitPrep({ size: STILL_SIZE });
  try {
    await prep.prepare([{ file: 'Library_Unit.alo', kind: 'unit', paint: FACTION }]);
    // A surface may take the catalogue at construction time instead of adopting.
    const portraits = new SurfacePortraits({ size: STILL_SIZE, library: prep.library, idleMs: 40 });
    try {
      const tile = new Tile();
      portraits.bind(tile, 'Library_Unit.alo', FACTION, 'unit');
      assert.equal(portraits.libraryState, 'opening', 'the catalogued scope is read on the first miss');
      await until(() => portraits.libraryState === 'done', 'the catalogue read');
      assert(tile.still, 'a constructed library answers bind() the same way a capture does');
      assert.equal(StubWorker.made.length, 1, 'the library answered, so nothing was re-rendered');
      portraits.dispose(); // a surface disposing its own portraits must not empty the catalogue
      assert.ok(prep.url(SurfacePortraits.key('Library_Unit.alo', FACTION, 'unit')), 'the catalogue survives the surface');
    } finally {
      portraits.dispose();
    }
  } finally {
    prep.dispose();
  }
  ok('the catalogue is a drop-in library and survives a surface disposing its portraits');
}

// ---- 11. the slot's own resolver decides, so preparation cannot drift -----
{
  backend();
  freshWorkers();
  // A card slot that resolves its own request. The preparation asks that same
  // function, so the still it bakes is the still the card looks up.
  const resolved = [];
  const resolve = request => {
    resolved.push(request.type);
    return request.type === 'A_Squad' ? { file: 'Squad_Member.alo', kind: 'infantry', rig: RIG } : null;
  };
  const prep = new SurfacePortraitPrep({ size: 96, resolve });
  try {
    const report = await prep.prepare([{ type: 'A_Squad' }, { type: 'No_Model' }], { paint: FACTION });
    assert.deepEqual(resolved, ['A_Squad', 'No_Model'], 'the card’s own resolver answered every request');
    assert.equal(report.planned, 1, 'only the request the slot could resolve is a still');
    assert.equal(report.baked, 1);
    const key = SurfacePortraits.key('Squad_Member.alo', FACTION, 'infantry', RIG);
    assert.ok(prep.url(key), 'the still is filed under the key the card will ask for');
    const tile = new Tile();
    const portraits = new SurfacePortraits({ size: 96, library: 'off', idleMs: 40 });
    try {
      prep.adopt(portraits);
      portraits.bind(tile, 'Squad_Member.alo', FACTION, 'infantry', RIG);
      assert(tile.still, 'the card shows the prepared still, keyed by the same resolver');
    } finally {
      portraits.dispose();
    }
    // A resolver that throws is one skipped request, not a failed battle.
    const broken = new SurfacePortraitPrep({ size: 96, resolve: () => { throw Error('no such type'); } });
    try {
      const quiet = await broken.prepare([{ type: 'Explodes' }]);
      assert.equal(quiet.planned, 0);
      assert.deepEqual(quiet.failures, []);
    } finally {
      broken.dispose();
    }
  } finally {
    prep.dispose();
  }
  ok('the slot’s resolver decides the key, and a broken one skips instead of failing');
}

// ---- 12. one preparation per page ---------------------------------------
{
  backend();
  releaseSurfacePortraits();
  const a = prepareSurfacePortraits({ size: 96 });
  assert.equal(prepareSurfacePortraits(), a, 'every battle start asks the same preparation');
  releaseSurfacePortraits();
  assert.notEqual(prepareSurfacePortraits({ size: 96 }), a, 'releasing builds the next one');
  releaseSurfacePortraits();
  ok('one preparation is shared by the frame’s battle starts');
}

globalThis.fetch = TRUE_FETCH;
console.log(
  `PASS (${passed}): prepared still identity and scope, bounded cold bake, warm reuse with no renderer, no T-pose, ` +
    `memory-only loose overlay, refusing storage, drop-in library, shared resolver.`
);
