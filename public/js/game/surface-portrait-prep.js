// Preparation of the posed land/space stills a battle is about to need, so the
// first tray, hero and selected-unit card of that battle can paint real art
// instead of an authored icon while a cold portrait is still being baked.
//
// Contract
//  - `prepare(entries, options)` is the only entry point that renders. It resolves
//    the entries to still jobs, reuses what this frame already has, then bakes the
//    remainder one at a time through the roster's own `SurfacePortraits` still
//    maker - the same worker, the same `bakePortrait`, the same authored pose. It
//    resolves with a report and never rejects: a model with broken art, a browser
//    with no offscreen GL and a storage that refuses to open all leave the caller
//    with the art it already had.
//  - It prepares the mounted profile the frame is running under, and nothing
//    else. There is no profile list, no scan of the local library and no batch
//    pass: a caller hands it the units of the coming battle, or nothing happens.
//    The pixels never leave this machine - they are baked from the mounted
//    install and kept in this mount origin's own browser storage.
//  - A still is identified by the roster's own key (`SurfacePortraits.key`:
//    mounted ALO + faction paint + framing kind + resolved rig, which carries the
//    borrowed animation and the held equipment) inside the shared still scope
//    (`scopeOf`: edition, mounted profile and revision, loose overlay, refit pack,
//    framing recipe, painter/pose version, size). Revision, assets and pose are
//    therefore already in the name; a rebuilt pack or a new pose version can never
//    serve an earlier still.
//  - Persistence is per mount origin, so the second battle of a session, a reload
//    or another tab of the same mount is warm. A frame whose mount uses a loose
//    in-place overlay keeps its stills in page memory only: that folder can change
//    without changing its name, and a stale PNG is worse than no PNG.
//  - Bounded and abandonable: at most `limit` stills per call, at most `budgetMs`
//    of wall clock, one bake at a time, and no work at all while the document is
//    hidden. Work the budget did not reach is reported `deferred`, not lost; the
//    next call resumes it.
//  - No T-pose, ever: a still only reaches this catalogue through
//    `SurfacePortraits`, whose `bakePortrait` refuses a person it could not give an
//    authored idle to (`surface-placement-pose.js` -> `poseStill`). An unposed
//    person is a failure here, never a picture.
//
// Wiring (the surfaces that draw the cards own their own resolution)
//  - `prepareSurfacePortraits()` returns this frame's one preparation. A battle
//    setup awaits `prep.prepare(...)` before it builds its cards, and any model
//    that is ready paints on that first build.
//  - The card that shows a still must ask for the same key. Pass the slot's own
//    resolver in - `prepareSurfacePortraits({ resolve })` - so preparation and the
//    card can never disagree: `resolve(entry)` returns `{ file, kind, rig }` or
//    null, exactly as the slot computes it.
//  - `prep.adopt(portraits)` hands the prepared stills to the `SurfacePortraits`
//    instance the cards use, so `bind()` shows them at once and never bakes them
//    again. `prep.library` is the same catalogue in the shape `SurfacePortraits`
//    accepts as `library:` for a surface that wants it at construction time.
import { SurfacePortraits } from './surface-portraits.js';
import { pageOverlay } from '../vfs.js';
import { stillScopeInputs } from './surface-still-library.js';
import { STILL_SIZE, scopeOf, scopeHash, stillKey } from './surface-still-key.js';

const DB_NAME = 'swr-surface-portrait-prep-v1';
const STORE = 'stills';
const OPEN_MS = 6000; // a storage that never opens must not hold a battle start
const LIMIT = 48; // stills one preparation may bake (a battle's own roster)
const BUDGET_MS = 8000; // wall clock one preparation may spend baking
const KEEP = 512; // stills this origin keeps on disk per scope
const RETRY_MS = 60000; // a model with broken art is not retried every battle

// A still is one model key inside one scope; the file name is the model key's
// hash, which is what the capture store and this catalogue both use.
const idOf = (hash, key) => hash + ':' + stillKey(key);

// ---- storage --------------------------------------------------------------
//
// One IndexedDB file per mount origin, keyed by scope hash + still key. Anything
// that can go wrong with browser storage (no IndexedDB, a private window that
// refuses to open, a half-written record) degrades to memory for this page and
// to a still that is simply reset on the next load.

function idbBackend({ name = DB_NAME, store = STORE, timeoutMs = OPEN_MS } = {}) {
  if (typeof indexedDB === 'undefined' || !indexedDB) return null;
  let opening = null;
  const open = () =>
    (opening ||= new Promise((resolve, reject) => {
      let request;
      try {
        request = indexedDB.open(name, 1);
      } catch (error) {
        return reject(error);
      }
      const timer = setTimeout(() => reject(Error('Portrait storage did not open')), timeoutMs);
      request.onupgradeneeded = () => {
        const made = request.result.createObjectStore(store);
        made.createIndex('scope', 'hash');
      };
      request.onsuccess = () => {
        clearTimeout(timer);
        resolve(request.result);
      };
      request.onerror = () => {
        clearTimeout(timer);
        reject(request.error || Error('Portrait storage unavailable'));
      };
    }).catch(error => {
      opening = null;
      throw error;
    }));
  const run = async (mode, work) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = db.transaction(store, mode);
      } catch (error) {
        return reject(error);
      }
      let result;
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error || Error('Portrait storage failed'));
      try {
        result = work(transaction.objectStore(store));
      } catch (error) {
        reject(error);
      }
    });
  };
  return {
    kind: 'local',
    open,
    async get(id) {
      const db = await open();
      return new Promise((resolve, reject) => {
        let request;
        try {
          request = db.transaction(store, 'readonly').objectStore(store).get(id);
        } catch (error) {
          return reject(error);
        }
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error || Error('Portrait storage read failed'));
      });
    },
    // Only the record, never the blob twice: a put of the same id replaces it.
    put: (record, id) => run('readwrite', objects => objects.put(record, id)),
    list: hash =>
      run('readonly', objects => {
        const index = objects.index('scope');
        return new Promise((resolve, reject) => {
          const request = index.getAll(hash);
          request.onsuccess = () => resolve(request.result || []);
          request.onerror = () => reject(request.error || Error('Portrait storage list failed'));
        });
      }),
    forget: ids => run('readwrite', objects => ids.forEach(id => objects.delete(id))),
    close() {}
  };
}

// The page-memory backend is also what an unsupported browser gets: the stills
// live as long as this frame and are rebuilt (bounded) on the next battle.
function memoryBackend() {
  const files = new Map();
  return {
    kind: 'memory',
    open: async () => {},
    get: async id => files.get(id) || null,
    put: async (record, id) => void files.set(id, record),
    list: async hash => [...files.values()].filter(record => record.hash === hash),
    forget: async ids => ids.forEach(id => files.delete(id)),
    close() {}
  };
}

// ---- the catalogue ---------------------------------------------------------
//
// `open()` resolves the running frame's scope and loads that scope's stills into
// object URLs; `get(modelKey)` then answers synchronously, which is what
// `SurfacePortraits.applyStills` needs. A caller that resolved the scope already
// (the check tool does) may pass it in instead of reading the DOM.
export class PreparedStills {
  constructor({ size = STILL_SIZE, backend, keep = KEEP, timeoutMs = OPEN_MS } = {}) {
    this.width = Math.max(32, Math.round(size));
    this.keep = Math.max(8, keep | 0);
    this.timeoutMs = Math.max(200, timeoutMs | 0);
    this.backend = backend || null; // resolved on open
    this.scope = null;
    this.failure = ''; // why this page keeps its stills in memory only
    this.urls = new Map(); // model key -> object URL
    this.records = new Map(); // model key -> { id, at }
    this.opening = null;
    this.dead = false;
  }

  get hash() {
    return this.scope ? scopeHash(this.scope) : '';
  }

  get size() {
    return this.urls.size;
  }

  get persisted() {
    return this.backend?.kind === 'local';
  }

  // One read per page. `scope` may be supplied by a caller that already resolved
  // it, which is also how the check tool proves a warm second load.
  open(scope = null) {
    if (this.dead) return Promise.resolve(this);
    return (this.opening ||= this.load(scope));
  }

  async load(scope) {
    let resolved = scope;
    if (!resolved && (await looseOverlay())) {
      // A loose in-place overlay: keep this frame's stills in memory instead of
      // filing them under a name that can change underneath them.
      this.failure = 'Loose in-place overlay';
      this.backend ||= memoryBackend();
      return this;
    }
    try {
      resolved = resolved || (await stillScopeInputs());
    } catch (error) {
      // The same rule, reached through the shared scope reader: an overlay it
      // refuses is an overlay this catalogue must not store.
      this.failure = error?.message || String(error);
      this.backend ||= memoryBackend();
      return this;
    }
    if (this.dead || !resolved) return this;
    this.scope = scopeOf({ ...resolved, size: this.width });
    try {
      this.backend ||= idbBackend({ timeoutMs: this.timeoutMs }) || memoryBackend();
      await this.backend.open();
    } catch (error) {
      this.failure = error?.message || String(error);
      this.backend = memoryBackend();
    }
    const hash = this.hash;
    try {
      for (const record of await this.backend.list(hash)) {
        if (this.dead || !record?.key || !record.blob || this.urls.has(record.key)) continue;
        this.adopt(record.key, record.blob, record.id, record.at);
      }
    } catch (error) {
      this.failure ||= error?.message || String(error);
    }
    return this;
  }

  adopt(key, blob, id = '', at = 0) {
    if (!key || !blob || this.urls.has(key)) return this;
    this.urls.set(key, makeUrl(blob));
    this.records.set(key, { id, at: Number(at) || 0 });
    return this;
  }

  // The model key the still maker uses, answered as an object URL or ''.
  get(key) {
    return this.urls.get(key) || '';
  }

  // Persist one baked still: blob first, then the record, so a reader never finds
  // a record whose bytes are not there. A store that refuses keeps the still in
  // memory for this frame.
  async put(key, blob) {
    if (this.dead || !key || !blob) return '';
    this.adopt(key, blob, '', Date.now());
    if (!this.persisted || !this.scope) return this.get(key);
    const id = idOf(this.hash, key);
    try {
      await this.backend.put({ id, hash: this.hash, key, blob, at: Date.now(), scope: this.scope }, id);
      this.records.set(key, { id, at: Date.now() });
      const stale = this.over();
      if (stale.length) await this.backend.forget(stale.map(entry => entry.id));
    } catch (error) {
      this.failure ||= error?.message || String(error);
    }
    return this.get(key);
  }

  // Oldest entries past the cap, deleted from storage so one origin cannot grow
  // without bound while a profile stays mounted.
  over() {
    if (this.records.size <= this.keep) return [];
    const ordered = [...this.records].sort((a, b) => (a[1].at || 0) - (b[1].at || 0)),
      stale = ordered.slice(0, ordered.length - this.keep);
    for (const [key] of stale) this.drop(key);
    return stale.map(([, record]) => record);
  }

  drop(key) {
    const url = this.urls.get(key);
    if (url) revokeUrl(url);
    this.urls.delete(key);
    this.records.delete(key);
  }

  urlsOf() {
    return Object.fromEntries(this.urls);
  }

  dispose() {
    if (this.dead) return;
    this.dead = true;
    for (const url of this.urls.values()) revokeUrl(url);
    this.urls.clear();
    this.records.clear();
    this.backend?.close?.();
  }
}

// A loose folder overlay can change in place without changing its display name,
// so it has no still scope a stored PNG can be trusted against.
export const looseOverlay = async () => {
  const overlay = await pageOverlay().catch(() => null);
  return !!(overlay?.whole || overlay?.names?.length);
};

const makeUrl = blob =>
  typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
    ? URL.createObjectURL(blob)
    : 'prepared:' + (blob?.size ?? 0);
const revokeUrl = url => {
  if (!url || url.startsWith('prepared:')) return;
  try {
    URL.revokeObjectURL(url);
  } catch {}
};

// ---- preparation -----------------------------------------------------------

export class SurfacePortraitPrep {
  constructor({ size = STILL_SIZE, limit = LIMIT, budgetMs = BUDGET_MS, resolve = null, stills = null, store = null } = {}) {
    this.width = Math.max(32, Math.round(size));
    this.limit = Math.max(1, limit | 0);
    this.budgetMs = Math.max(250, budgetMs | 0);
    this.resolve = typeof resolve === 'function' ? resolve : null;
    // One still maker for the whole preparation. The caller may share the frame's
    // own instance; either way it is the roster's baker, worker and pose.
    this.ownsStills = !stills;
    this.stills = stills || new SurfacePortraits({ size: this.width, limit: Math.max(8, this.limit), library: 'off' });
    this.catalogue = store || new PreparedStills({ size: this.width });
    this.failed = new Map(); // model key -> earliest time to try again
    this.pending = null;
    this.report = null;
    this.dead = false;
  }

  // The catalogue in the shape `SurfacePortraits({ library })` accepts. It is
  // owned here: a surface disposing its own portraits must not empty it.
  get library() {
    return {
      open: () => this.load(),
      get: key => this.catalogue.get(key),
      dispose: () => {}
    };
  }

  get hash() {
    return this.catalogue.hash;
  }

  load() {
    return this.catalogue.open();
  }

  // Model key -> prepared object URL, for a caller that paints its own element.
  urls() {
    return this.catalogue.urlsOf();
  }

  url(key) {
    return this.catalogue.get(key);
  }

  // Hand the prepared stills to the `SurfacePortraits` the cards use: its `bind`
  // then shows them at once and never bakes them again, exactly like a capture.
  adopt(portraits = this.stills) {
    return portraits.adoptStills ? portraits.adoptStills(this.catalogue.urlsOf()) : 0;
  }

  // Resolve whatever the caller has into still jobs: an explicit
  // `{ file, kind, rig, paint }`, or anything the frame's own `resolve` answers.
  async jobsOf(entries, { paint = null, land = true } = {}) {
    const jobs = [],
      seen = new Set();
    for (const entry of Array.isArray(entries) ? entries : entries ? [entries] : []) {
      let job = null;
      if (entry && typeof entry.file === 'string') job = entry;
      else if (entry && this.resolve) {
        try {
          job = await this.resolve(entry, { land, paint });
        } catch (error) {
          console.warn('Surface portrait prep:', error?.message || error);
        }
      }
      if (!job?.file || /^(?:none|null)$/i.test(String(job.file).trim())) continue;
      const kind = job.kind || (land ? 'unit' : 'ship'),
        rig = job.rig,
        color = job.paint ?? paint,
        key = SurfacePortraits.key(job.file, color, kind, rig);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      jobs.push({ key, file: job.file, kind, rig, paint: color });
    }
    return jobs;
  }

  // Bounded, sequential, abandonable. Never rejects: a preparation that could not
  // even plan its jobs answers an empty report.
  prepare(entries, options = {}) {
    const run = this.run(entries, options).catch(error => {
      console.warn('Surface portrait prep:', error?.message || error);
      this.pending = null;
      return { ...this.empty(), failures: [{ file: '', kind: '', why: error?.message || String(error) }] };
    });
    this.pending = run;
    return run;
  }

  empty() {
    return {
      scope: '',
      size: this.width,
      persisted: false,
      planned: 0,
      ready: 0,
      baked: 0,
      reused: 0,
      deferred: 0,
      skipped: 0,
      failures: [],
      ms: 0
    };
  }

  async run(entries, { limit = this.limit, budgetMs = this.budgetMs, paint = null, land = true } = {}) {
    const started = now(),
      report = this.empty();
    this.report = report;
    if (this.dead) return report;
    const jobs = await this.jobsOf(entries, { paint, land });
    report.planned = jobs.length;
    if (!jobs.length) return this.finish(report, started);
    await this.load();
    if (this.dead) return report;
    report.scope = this.hash;
    report.persisted = this.catalogue.persisted;
    // A still this frame already has - prepared earlier, baked for a card, or
    // shown from the mount's capture library - is not rendered again.
    if (this.catalogue.size) this.adopt();
    const ceiling = Math.min(this.limit, Math.max(1, limit | 0)),
      deadline = started + Math.max(250, budgetMs | 0);
    let attempted = 0;
    for (const job of jobs) {
      if (this.dead) break;
      if (this.has(job.key)) {
        report.reused++;
        continue;
      }
      if ((this.failed.get(job.key) || 0) > now()) {
        report.skipped++;
        continue;
      }
      if (attempted >= ceiling) {
        report.deferred++;
        continue;
      }
      // One bounded budget for the whole call, but always try the first still so a
      // slow frame still learns something instead of deferring everything.
      if (attempted && now() >= deadline) {
        report.deferred++;
        continue;
      }
      if (typeof document !== 'undefined' && document.hidden) {
        report.deferred++;
        continue;
      }
      attempted++;
      const outcome = await this.bake(job);
      if (outcome.ready) report.baked++;
      else if (outcome.why === 'hidden' || outcome.why === 'budget') report.deferred++;
      else report.failures.push({ file: job.file, kind: job.kind, why: outcome.why });
    }
    report.ready = jobs.filter(job => this.has(job.key)).length;
    return this.finish(report, started);
  }

  // A still this frame can already show: prepared and catalogued, baked for a
  // card earlier in this page, or answered by the mount's capture library.
  has(key) {
    return !!(this.catalogue.get(key) || this.stills.cache.get(key) || this.stills.stills.get(key));
  }

  finish(report, started) {
    report.ms = Math.round(now() - started);
    this.pending = null;
    return report;
  }

  // One still, through the roster's own maker: bind a detached tile, let the
  // serial queue finish, take the still the maker cached, persist its bytes.
  async bake(job) {
    const tile = typeof document !== 'undefined' ? document.createElement('button') : null;
    if (!tile?.append) return { ready: false, why: 'no page' };
    try {
      const key = this.stills.bind(tile, job.file, job.paint, job.kind, job.rig);
      if (!key || key !== job.key) return { ready: false, why: 'unresolved model' };
      this.stills.pump();
      await this.stills.whenIdle();
      if (this.dead) return { ready: false, why: 'disposed' };
      const url = this.stills.cache.get(key) || '';
      if (!url) {
        this.failed.set(key, now() + RETRY_MS);
        return { ready: false, why: this.stills.retry.get(key) ? 'no compatible authored pose or art' : 'no still' };
      }
      const blob = await this.bytes(url);
      if (!blob) return { ready: false, why: 'still bytes unavailable' };
      await this.catalogue.put(key, blob);
      this.failed.delete(key);
      return { ready: !!this.catalogue.get(key), why: this.catalogue.get(key) ? '' : 'not stored' };
    } catch (error) {
      this.failed.set(job.key, now() + RETRY_MS);
      console.warn('Surface portrait prep:', job.file, error?.message || error);
      return { ready: false, why: error?.message || String(error) };
    } finally {
      // A still that never reached the catalogue leaves nothing on the tile, the
      // queue or the cache, so the card keeps its authored icon.
      this.stills.release(tile);
    }
  }

  async bytes(url) {
    try {
      const response = await fetch(url);
      if (!response?.ok && response?.ok !== undefined) return null;
      const blob = await response.blob();
      return blob && blob.size ? blob : null;
    } catch {
      return null;
    }
  }

  // Resolves once the running preparation has settled, whichever way it went.
  whenIdle() {
    const settled = this.pending;
    return settled ? settled.then(() => this.report, () => this.report) : Promise.resolve(this.report);
  }

  dispose() {
    if (this.dead) return;
    this.dead = true;
    this.failed.clear();
    this.catalogue.dispose();
    if (this.ownsStills) this.stills.dispose();
  }
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// One preparation per page: every battle start asks the same one, so the stills
// and the storage read are shared instead of rebuilt per battle.
let shared = null;
export function prepareSurfacePortraits(options) {
  if (options || !shared || shared.dead) shared = new SurfacePortraitPrep(options);
  return shared;
}
export const surfacePortraitPrep = () => shared;
export const releaseSurfacePortraits = () => {
  shared?.dispose();
  shared = null;
};
