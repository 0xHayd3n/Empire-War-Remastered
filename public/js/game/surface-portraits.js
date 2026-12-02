// Small stills of the mounted ground company, unit or building, painted in the
// player's faction colour for the planet roster tiles. The caller resolves the
// file; this module only renders, caches and covers the tile's own icon once the
// pixels exist. No portrait TGA, downloaded image or battlefield unit stands in
// for the model the tile actually names.
//
// Contract
//  - `bind(tile, file, color, kind)` is the only entry point and expects an
//    already-resolved ALO name. Create one `SurfacePortraits` per surface and share
//    it across every tile, so one renderer and one cache serve the roster. Bind
//    never removes or hides the tile's own icon, so a model with no art, an
//    unsupported paint or a lost GL context leaves the mod's icon and the tile's
//    controls intact. `kind` chooses the framing: `'building'` looks down on the
//    footprint, vehicles keep a full silhouette, and 'infantry' frames the
//    crown to the waist with a soft hem. Each unit uses its own mounted animation rig.
//  - The cache is keyed by resolved file + faction paint + kind + rig and holds at most
//    `limit` PNG object URLs, least recently used first, plus any still a tile is
//    showing right now. One still serves every tile that names that key, and a
//    URL is only revoked once no tile shows it, so eviction never blanks live art.
//    `reset()` keeps the cache: rebuilding a roster costs no GPU work.
//  - One still maker serves the whole surface and bakes one portrait at a time.
//    Where the browser can run a module worker with an OffscreenCanvas GL context,
//    the worker owns the renderer, the draw and the PNG: creating a cold context
//    and reading its pixels back never blocks the roster's own thread. It is
//    started on the first miss, answers one job at a time and is terminated after
//    `idleMs` without work, so its context closes with it. Browsers without
//    offscreen worker GL keep the page renderer as the fallback, and a worker that
//    cannot start, dies or hangs is retired once and that job finishes there
//    instead. Either way nothing is created on the activation event, and there is
//    no animation clock and no frame loop.
//  - Stale work is dropped before it is encoded: the worker reports the drawn
//    still to the page, and the page answers `encode` only while a tile still names
//    that key. A recycled button rebound to another model is therefore never
//    updated with the previous model's still, and no second GL context is opened.
//  - `release(tile)` forgets one tile, `reset(root)` forgets a rebuilt roster,
//    `dispose()` revokes every still, closes the renderer and stops the worker.
//    Call `reset(roster)` before `replaceChildren`, `release(tile)` for a single
//    retired tile and `dispose()` when leaving the surface. A tile may be bound
//    before it is mounted; its overlay is ready when it is appended.
//  - A still that was already captured is shown instead of baked: the local still
//    library (surface-still-library.js) holds the PNGs a pre-capture pass left on
//    disk under this mount's profile, revision, edition, overlay, refit pack and
//    framing version. Its index is read once, in the background, and its answers
//    are usable even while rendering is deferred, so the first paint prefers art
//    that already exists. A queued bake for a key the library has is dropped
//    rather than rendered. The library is optional and never authoritative: an
//    absent, stale or unreachable index leaves the mounted icon intact. Gameplay
//    defaults to `bakeMissing: false`; offline capture and optional live rendering
//    may bake a miss. `library: 'off'` disables lookups for the capture pass.
//  - Stills this machine prepared earlier (surface-portrait-prep.js) arrive through
//    `adoptStills(map)`: they join the same captured-still map under the same model key,
//    so a prepared still is shown at once and never baked a second time.
//  - The game's renderer and the global `lighting` uniforms are never touched:
//    each material is an isolated copy (previewmaterial.js) whose shadow lookups
//    point at that context's own empty depth map. A bake writes nothing to the
//    project, the mount or disk: baked stills live only in page memory as object
//    URLs, while a captured still is a static file the mount already had. The
//    page's bytes stay the page's: a worker request is answered with a copy of the
//    mounted VFS range, and only the worker's own PNG buffer is transferred.
//
// CSS (the tile must be the containing block; the mod icon stays underneath as
// the fallback and keeps taking the clicks):
//   .sc-sites button { position: relative; overflow: hidden; }
//   .surface-portrait {
//     position: absolute;
//     inset: 0;
//     width: 100%;
//     height: 100%;
//     object-fit: contain;
//     pointer-events: none;
//   }
// A still is 192 px square for the larger roster and construction previews. Give
// a tile label its own `z-index` if it must sit above the portrait, and do not set
// `display: none` on the icon this covers. Nothing here needs reduced motion.
//
// Mounted integration and transparent-pixel checks: tools/check-surface-command.cjs.
import { fetchBinary, fetchPart, pageOverlay } from '../vfs.js';
import { usingRefit, readMaterialFile } from '../texture-showcase/store.js';
import { paintTriple, openStudio, bakePortrait } from './surface-portrait-bake.js';
import { resolveSurfaceRig } from './surface-company-kit.js';
import { STILL_SIZE, kindOf, modelKey } from './surface-still-key.js';
import { SurfaceStillLibrary, stillLibraryMounted } from './surface-still-library.js';

const SIZE = STILL_SIZE;
const LIMIT = 64; // cached stills, one per model + paint + kind
const IDLE_MS = 2400; // close the GL context once the roster stops asking
const RETRY_MS = 15000; // a model with broken art does not retry on every sync
const BROKEN_MS = 60000; // no second GL context available on this machine
const OPEN_MS = 12000; // an offscreen worker that never reports ready
const JOB_MS = 40000; // a worker that never answers a job, textures included
const RECORD_LIMIT = 256; // safety valve for tiles the caller never released
const LIBRARY_GRACE_MS = 250; // let a captured still beat a cold bake
const CLASS = 'surface-portrait';
const keyOf = path => String(path).replace(/[\\/]+/g, '\\').toUpperCase();

// Off-main stills need a module worker that can own a GL context on an
// OffscreenCanvas. Anything else keeps the page renderer.
const offMain = () =>
  typeof Worker === 'function' &&
  typeof OffscreenCanvas === 'function' &&
  typeof OffscreenCanvas.prototype.convertToBlob === 'function';

// A transport failure ends this worker, and that job finishes on the page.
const transportError = message => Object.assign(Error(message), { stalled: true });

export class SurfacePortraits {
  constructor({ size = SIZE, limit = LIMIT, idleMs = IDLE_MS, library = 'auto', bakeMissing = true } = {}) {
    this.width = this.height = Math.max(32, Math.round(size));
    this.limit = Math.max(1, limit | 0);
    this.idleMs = Math.max(200, idleMs);
    this.records = new Map(); // tile -> { key, img, url }
    this.jobs = new Map(); // key -> { key, file, paint, kind }, awaited in turn
    this.cache = new Map(); // key -> object URL, most recently used last
    this.stills = new Map(); // used capture URLs, never revoked
    this.missingStills = new Set(); // do not keep rebinding a missing static file
    this.bakeMissing = bakeMissing;
    this.libraryOption = library; // 'auto' | 'off' | a SurfaceStillLibrary
    this.stillLibrary = undefined; // resolved on the first miss
    this.libraryState = 'idle'; // idle | opening | done | off
    this.libraryGraced = false; // the index read has had its head start
    this.retry = new Map(); // key -> earliest time to try that model again
    this.busy = null;
    this.studio = null; // page fallback renderer
    this.worker = null; // off-main still maker
    this.ready = null; // resolves once the worker reports its context
    this.opened = null;
    this.openTimer = 0;
    this.remoteDead = false; // this browser cannot run off-main stills
    this.serial = 0;
    this.pending = new Map(); // worker job id -> { job, resolve, reject, timer }
    this.timer = 0;
    this.drain = null;
    this.brokenUntil = 0;
    this.dead = false;
    this.onVisibility = () => {
      if (!document.hidden) this.pump();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility);
  }

  static key(file, color, kind, rig) {
    return modelKey({ file, paint: paintTriple(color), kind, rig });
  }

  // The tile keeps its own icon; a still is shown only after it was actually
  // rendered, so every failure path leaves the roster exactly as the mod drew it.
  bind(tile, file, color, kind = 'unit', rig, reference = null) {
    if (this.dead || !tile?.append) return '';
    const key = typeof file === 'string' && file ? SurfacePortraits.key(file, color, kind, rig) : '';
    let rec = this.records.get(tile);
    if (!rec) this.records.set(tile, (rec = { key: '', img: null, url: '' }));
    rec.reference = reference;
    if (rec.key !== key) {
      rec.job = null;
      rec.key = key;
      this.cover(tile, rec, ''); // the previous still belongs to another model
    }
    if (!key) return '';
    rec.job = { key, file, paint: paintTriple(color), kind: kindOf(kind), rig };
    // Captured art first: it needs no renderer, so it is shown even while the
    // roster is deferred. A baked still already in memory is equally immediate.
    const hit = this.cache.get(key);
    if (hit) {
      this.cache.delete(key);
      this.cache.set(key, hit); // LRU
      this.cover(tile, rec, hit);
      return key;
    }
    this.openLibrary();
    const captured = !this.missingStills.has(key) && (this.stills.get(key) || this.stillLibrary?.get?.(key));
    if (captured) {
      this.cover(tile, rec, captured);
      return key;
    }
    if (!this.bakeMissing) return key; // Read-only extensions: never start a renderer for an absent PNG.
    if ((this.retry.get(key) || 0) > performance.now()) { rec.reference?.(false); return key; }
    if (this.busy?.key === key || this.jobs.has(key)) return key;
    // A job is plain data: the worker receives the resolved file and the paint as
    // a triple, never a page object.
    this.jobs.set(key, rec.job);
    // Never create a GL context or compile a portrait in the activation event.
    // Cached stills are immediate; let the real roster icons paint before a cold bake.
    if (!this.scheduled && !this.busy)
      this.scheduled = requestAnimationFrame(() => {
        this.scheduled = 0;
        setTimeout(() => this.pump(), 0);
      });
    return key;
  }

  // One retired tile: drop its overlay so the mod icon shows again.
  release(tile) {
    const rec = this.records.get(tile);
    if (!rec) return;
    this.records.delete(tile);
    rec.reference?.('released');
    rec.img?.remove();
    rec.url = '';
    this.trim();
  }

  // A rebuilt roster. Detached buttons are forgotten here and nowhere else, so a
  // caller that binds before mounting still gets its still; the cache is kept.
  reset(root = null) {
    for (const tile of [...this.records.keys()]) if (!root || root.contains(tile)) this.release(tile);
    for (const key of [...this.jobs.keys()]) if (!this.wanted(key)) this.jobs.delete(key);
    this.trim();
  }

  whenIdle() {
    if (this.dead || (!this.busy && !this.jobs.size)) return Promise.resolve();
    return new Promise(resolve => {
      const prior = this.drain;
      this.drain = () => {
        prior?.();
        resolve();
      };
    });
  }

  dispose() {
    if (this.dead) return;
    this.reset();
    this.dead = true;
    if (this.scheduled) cancelAnimationFrame(this.scheduled);
    this.jobs.clear();
    this.busy = null;
    this.clearIdle();
    this.closeStudio();
    // A stopped worker settles every request it held, so no promise is left open.
    this.stopWorker('Surface portraits disposed', { stalled: true });
    for (const url of this.cache.values()) URL.revokeObjectURL(url);
    this.cache.clear();
    this.stills.clear();
    this.stillLibrary?.dispose?.();
    this.libraryState = 'off';
    this.retry.clear();
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility);
    const done = this.drain;
    this.drain = null;
    done?.();
  }

  cover(tile, rec, url) {
    if (rec.url === url) return;
    rec.img?.remove();
    rec.img = null;
    rec.url = url;
    if (!url) return;
    const img = rec.img = document.createElement('img');
    img.className = CLASS;
    img.alt = '';
    img.draggable = false;
    img.decoding = 'async';
    const current = () => !this.dead && this.records.get(tile) === rec && rec.img === img;
    // Appending a not-yet-loaded .surface-portrait hides the mounted icon via
    // CSS. Leave the icon painted until this exact replacement has pixels.
    const show = () => {
      if (!current() || img.parentElement === tile) return;
      tile.append(img);
      rec.reference?.(true);
    };
    img.onload = show;
    img.onerror = () => {
      if (!current()) return;
      img.remove();
      rec.img = null;
      rec.url = '';
      if (url.startsWith('blob:')) return;
      this.stills.delete(rec.key);
      this.missingStills.add(rec.key);
      if (this.bakeMissing && rec.job && this.busy?.key !== rec.key) {
        this.jobs.set(rec.key, rec.job);
        this.pump();
      }
    };
    img.src = url;
    if (img.complete && img.naturalWidth) show();
  }

  wanted(key) {
    if (!this.bakeMissing) return false;
    for (const rec of this.records.values()) if (rec.key === key) return true;
    return false;
  }

  // ---- captured stills ------------------------------------------------------

  // One bounded index read per page, in the background. A frame whose mount does
  // not advertise the library, or a caller that passed `library: 'off'`, never
  // builds a reader and never waits for one.
  openLibrary() {
    if (this.dead) return null;
    if (this.libraryState === 'opening') return this.libraryOpening;
    if (this.libraryState !== 'idle') return null;
    const option = this.libraryOption;
    if (this.width !== SIZE || option === 'off' || option === false) {
      this.libraryState = 'off';
      return null;
    }
    const library = option && option !== 'auto' ? option : stillLibraryMounted() ? new SurfaceStillLibrary() : null;
    if (!library) {
      this.libraryState = 'off';
      return null;
    }
    this.stillLibrary = library;
    if (typeof library.open !== 'function') {
      this.libraryState = 'done';
      return null;
    }
    this.libraryState = 'opening';
    // A rejected or slow read is not an error the roster can act on: keep the
    // bake path. The library itself is bounded and logs its own failure once.
    this.libraryOpening = Promise.resolve(library.open())
      .then(() => {
        this.libraryState = 'done';
        this.applyStills();
        // Whatever the capture did not answer is baked now, without waiting for
        // the grace timer.
        if (this.jobs.size && !this.busy && !this.scheduled) this.pump();
      })
      .catch(() => (this.libraryState = 'done'));
    return this.libraryOpening;
  }

  // Front of the queue: every bound tile whose still already exists is covered
  // now, even while rendering is deferred, and its queued bake is dropped. Work
  // never started, and the first paint is the captured art.
  applyStills() {
    if (this.dead) return false;
    const library = this.stillLibrary;
    if (!library || typeof library.get !== 'function') return false;
    let applied = 0;
    for (const [tile, rec] of [...this.records]) {
      if (!rec.key || this.missingStills.has(rec.key) || this.cache.has(rec.key)) continue;
      const url = library.get(rec.key);
      if (!url) continue;
      this.jobs.delete(rec.key);
      this.retry.delete(rec.key);
      this.stills.set(rec.key, url);
      this.cover(tile, rec, url);
      applied++;
    }
    // A dropped job may have been the only reason a caller was waiting.
    if (applied && !this.busy && !this.jobs.size) this.settle();
    return applied > 0;
  }

  inUse(url) {
    if (!url) return false;
    for (const rec of this.records.values()) if (rec.url === url) return true;
    return false;
  }

  // Stills that were prepared earlier on this machine (surface-portrait-prep.js).
  // They are held exactly like a captured library answer - keyed by model key, and
  // `bind` shows one at once and never bakes it again - but they belong to the
  // caller, so no eviction here revokes them and `dispose()` leaves them alone.
  adoptStills(stills) {
    let added = 0;
    for (const [key, url] of Object.entries(stills && typeof stills === 'object' ? stills : {}))
      if (key && url && this.stills.get(key) !== url) {
        this.stills.set(key, url);
        added++;
      }
    if (added) this.applyStills();
    return added;
  }

  publish(key, url) {
    for (const [tile, rec] of [...this.records]) if (rec.key === key) this.cover(tile, rec, url);
    // Tiles the caller never released would otherwise pin their elements forever.
    for (const tile of [...this.records.keys()]) {
      if (this.records.size <= RECORD_LIMIT) break;
      if (!tile.isConnected) this.release(tile);
    }
  }

  store(key, url) {
    this.retry.delete(key);
    this.cache.delete(key);
    this.cache.set(key, url);
    this.trim(key);
  }

  // Evict least recently used stills only: the one just baked and any still a tile
  // is currently showing must survive, or the roster would lose art it displays.
  trim(keep = null) {
    for (const [old, stale] of this.cache) {
      if (this.cache.size <= this.limit) break;
      if (old === keep || this.inUse(stale)) continue;
      URL.revokeObjectURL(stale);
      this.cache.delete(old);
    }
  }

  // Cached art and native icons remain usable. Never open a second WebGL
  // context for an optional roster still during a camera flight or hidden roster.
  setBakeMissing(on) {
    if (on === this.bakeMissing) return;
    this.bakeMissing = on;
    if (!on) {
      this.jobs.clear();
      this.settle();
      return;
    }
    for (const rec of this.records.values())
      if (!rec.url && rec.job && this.busy?.key !== rec.key && !(this.retry.get(rec.key) > performance.now())) this.jobs.set(rec.key, rec.job);
    if (this.jobs.size && !this.deferred) this.pump();
  }

  setDeferred(on) {
    if (on === this.deferred) return;
    this.deferred = on;
    // Captured stills are already here: paint them now, deferred or not.
    this.applyStills();
    if (!on && this.jobs.size && !this.busy && !this.scheduled)
      this.scheduled = requestAnimationFrame(() => { this.scheduled = 0; setTimeout(() => this.pump(), 0); });
  }

  pump() {
    if (this.dead) return;
    if (this.deferred || !this.bakeMissing) return this.settle();
    // A still that already exists should beat a cold bake, so the bounded index
    // read gets a short head start. Past the grace, bake what it does not have
    // and let a late answer drop the work that has not started yet.
    if (this.libraryState === 'opening' && !this.libraryGraced) {
      this.clearIdle();
      this.timer = setTimeout(() => {
        this.libraryGraced = true;
        this.pump();
      }, LIBRARY_GRACE_MS);
      return;
    }
    if (performance.now() < this.brokenUntil) {
      // No second GL context on this machine: keep the queued models waiting
      // instead of burning a bind on each one.
      if (!this.jobs.size) return this.settle();
      this.clearIdle();
      this.timer = setTimeout(() => this.pump(), Math.max(250, this.brokenUntil - performance.now() + 50));
      return;
    }
    const job = this.jobs.values().next().value;
    if (!job || this.busy || (typeof document !== 'undefined' && document.hidden)) return this.settle();
    this.jobs.delete(job.key);
    this.busy = job;
    this.clearIdle();
    this.work(job);
  }

  async work(job) {
    try {
      const blob = await this.still(job);
      if (this.dead) return;
      if (!blob) { for (const r of this.records.values()) if(r.key===job.key) r.reference?.(false); return; }
      const url = URL.createObjectURL(blob);
      // Show it first: a still on a tile must never be evicted before it is seen.
      this.publish(job.key, url);
      this.store(job.key, url);
    } catch (error) {
      if (this.dead) return;
      // A model with broken art must not be retried on every roster sync, and a
      // lost context cannot poison the next figure.
      for(const r of this.records.values()) if(r.key===job.key) r.reference?.(false);
      this.retry.set(job.key, performance.now() + RETRY_MS);
      for (const [key, at] of this.retry) if (at <= performance.now()) this.retry.delete(key);
      this.closeStudio();
      console.warn('Surface portrait:', job.file, error?.message || error);
    } finally {
      this.busy = null;
      this.pump();
    }
  }

  // Off-main first. Only a worker that cannot be started, or dies under this job,
  // hands the still to the page renderer.
  async still(job) {
    if (job.rig?.spawn) job = {...job, rig:await resolveSurfaceRig(job.file,job.rig)};
    if (this.dead || !this.wanted(job.key)) return null;
    const worker = this.startWorker();
    if (worker && (await this.ready) && this.worker === worker) {
      try {
        return await this.askWorker(worker, job);
      } catch (error) {
        if (!error?.stalled) throw error; // a model with broken art: retry later
        if (this.dead) return null;
        this.stopWorker(error.message, { disable: true, stalled: true });
      }
    }
    return this.wanted(job.key) ? this.bakeOnPage(job) : null;
  }

  // The current main-thread fallback, unchanged: one detached renderer that is
  // opened on the first miss and closed once the roster stops asking.
  bakeOnPage(job) {
    if (this.dead) return null;
    const studio = this.openStudio();
    if (!studio) return null;
    return bakePortrait(job, studio, {
      width: this.width,
      height: this.height,
      wanted: () => this.wanted(job.key)
    });
  }

  openStudio() {
    if (this.studio) return this.studio;
    try {
      return (this.studio = openStudio({ width: this.width, height: this.height }));
    } catch (error) {
      // One context per view is a hard browser limit. Keep the mod icons and stop
      // asking for a while instead of failing every tile in turn.
      this.brokenUntil = performance.now() + BROKEN_MS;
      console.warn('Surface portrait renderer unavailable:', error?.message || error);
      return null;
    }
  }

  closeStudio() {
    this.clearIdle();
    const studio = this.studio;
    this.studio = null;
    studio?.dispose();
  }

  // ---- off-main still maker -------------------------------------------------

  startWorker() {
    if (this.dead || this.remoteDead || !offMain()) return null;
    if (this.worker) return this.worker;
    let worker;
    try {
      worker = new Worker(new URL('./surface-portrait-worker.js', import.meta.url), {
        type: 'module',
        name: 'Surface portrait'
      });
    } catch (error) {
      // No module worker here: the page renderer stays the still maker.
      this.remoteDead = true;
      console.warn('Surface portrait worker unavailable:', error?.message || error);
      return null;
    }
    this.worker = worker;
    this.ready = new Promise(resolve => (this.opened = resolve));
    this.openTimer = setTimeout(
      () => this.stopWorker('Portrait worker did not start', { disable: true, stalled: true }),
      OPEN_MS
    );
    worker.onmessage = ({ data }) => this.answer(worker, data);
    worker.onerror = worker.onmessageerror = () =>
      this.stopWorker('Portrait worker failed', { disable: true, stalled: true });
    worker.postMessage({
      kind: 'open',
      width: this.width,
      height: this.height,
      // The page names the mount root: the worker reads the same VFS overlay, so
      // the edition, the active pack and loose overlays choose the art.
      base: typeof location !== 'undefined' ? new URL('.', location.href).href : '',
      refit: usingRefit
    });
    return worker;
  }

  askWorker(worker, job) {
    const id = ++this.serial;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.stopWorker('Portrait worker did not answer', { disable: true, stalled: true }), JOB_MS);
      this.pending.set(id, { job, resolve, reject, timer });
      // `framing` carries the kind: the message's own kind names the request.
      worker.postMessage({ kind: 'bake', id, file: job.file, paint: job.paint, framing: job.kind, rig: job.rig });
    });
  }

  answer(worker, m) {
    if (this.worker !== worker || !m) return;
    // The worker owns no mount: the page's own overlay answers its reads.
    if (m.k === 'vfs') return void this.answerFile(worker, m);
    if (m.kind === 'ready') {
      clearTimeout(this.openTimer);
      this.openTimer = 0;
      const opened = this.opened;
      this.opened = null;
      opened?.(true);
      return;
    }
    if (m.kind === 'fail')
      return void this.stopWorker(m.message || 'No offscreen portrait context', { disable: true, stalled: true });
    if (m.kind === 'lost') return void this.stopWorker('Lost portrait context');
    const pending = this.pending.get(m.id);
    if (m.kind === 'drawn') {
      // The pixels exist, but only a still a tile still names may be encoded.
      if (pending && !this.dead && this.wanted(pending.job.key)) return worker.postMessage({ kind: 'encode', id: m.id });
      if (pending) {
        this.pending.delete(m.id);
        clearTimeout(pending.timer);
        pending.resolve(null);
      }
      return worker.postMessage({ kind: 'drop', id: m.id });
    }
    if (!pending) return;
    this.pending.delete(m.id);
    clearTimeout(pending.timer);
    if (m.kind === 'still')
      pending.resolve(this.dead || !this.wanted(pending.job.key) ? null : new Blob([m.png], { type: 'image/png' }));
    else if (m.kind === 'error') pending.reject(Error(m.message || 'Portrait failed'));
  }

  // A worker request is answered from the page's VFS overlay, which knows the
  // edition, the mounted profile and the loose overlays. Reads are ranges, and the
  // page keeps the buffer it owns: the worker gets a copy.
  async answerFile(worker, m) {
    let result;
    try {
      if (m.op === 'meta') {
        const overlay = await pageOverlay();
        // Even an HTTP-only mount needs the page's edition and refit selection.
        result = { names: overlay?.names || [], whole: !!overlay?.whole };
      } else if (m.op === 'find') {
        const [regex, list] = m.args, overlay = await pageOverlay();
        result = overlay ? await overlay.find(regex, list) : list;
      } else if (m.op === 'read' || m.op === 'readPart') result = await this.materialBytes(m.op, m.args || []);
      else result = null;
    } catch (error) {
      result = null;
      console.warn('Surface portrait file', m.op, error?.message || error);
    }
    if (this.dead || this.worker !== worker) return;
    if (result instanceof ArrayBuffer) result = result.slice(0);
    else if (ArrayBuffer.isView(result)) result = result.slice().buffer;
    worker.postMessage({ k: 'vfsr', id: m.id, result }, result instanceof ArrayBuffer ? [result] : []);
  }

  // A refit colour/normal pair travels by material identity (store.js); the page
  // resolves that identity to the verified pair in the selected pack, exactly as
  // the armory's preview worker does.
  async materialBytes(op, [raw, ...rest]) {
    const path = keyOf(raw).replaceAll('\\', '/');
    if (!/^DATA\/ART\/(MODELS|TEXTURES|SHADERS)\//.test(path) || path.split('/').includes('..')) return null;
    const refit = usingRefit && /^DATA\/ART\/TEXTURES\/(SWR_SHIPYARD__[^/]+)$/.exec(path);
    const range = op === 'readPart' ? rest : rest[1] == null ? null : [0, rest[1]];
    if (refit) {
      const bytes = await readMaterialFile(refit[1], file => fetchBinary('Data/Art/Textures/' + file, { keep: false }));
      return range && bytes ? bytes.slice(range[0], range[0] + range[1]) : bytes;
    }
    if (range) return (await fetchPart(path, ...range))?.bytes ?? null;
    return fetchBinary(path, { keep: false });
  }

  // Retire the worker and settle its request. `stalled` says the transport failed
  // (the job falls back to the page); otherwise the failure belongs to the model.
  stopWorker(message, { disable = false, stalled = false } = {}) {
    clearTimeout(this.openTimer);
    this.openTimer = 0;
    const worker = this.worker;
    this.worker = null;
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
    }
    const opened = this.opened;
    this.opened = null;
    this.ready = null;
    opened?.(false);
    if (disable) this.remoteDead = true;
    const pending = this.pending;
    this.pending = new Map();
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(stalled ? transportError(message) : Error(message));
    }
  }

  clearIdle() {
    clearTimeout(this.timer);
    this.timer = 0;
  }

  settle() {
    if (this.dead || this.busy || this.jobs.size) return;
    this.clearIdle();
    this.timer = setTimeout(() => {
      this.closeStudio();
      this.stopWorker('Portrait studio idle');
    }, this.idleMs);
    const done = this.drain;
    this.drain = null;
    done?.();
  }
}
