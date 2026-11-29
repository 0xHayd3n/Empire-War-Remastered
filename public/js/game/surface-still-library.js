// Reads the stills a local pre-capture pass left on disk, so a planet's roster
// can show finished unit and building art without starting a bake. The store is
// written by tools/capture-surface-stills.mjs and served by the game's own mount
// (server.mjs), under the scope the running frame computes here.
//
// Contract
//  - `stillScopeInputs()` names everything that changes the pixels but is not the
//    model: edition, mounted profile and revision, loose overlay, refit pack and
//    the framing/painter versions. The capture tool evaluates this same module,
//    so a capture is always filed under the scope that will look for it.
//  - `SurfaceStillLibrary` reads one small index per scope, bounded by
//    `timeoutMs` and by `limit` entries, and answers `get(modelKey)` with the
//    static PNG URL or `''`. Every failure (no capture pass yet, an older
//    profile, a broken index, an aborted read) leaves an empty library: the
//    caller keeps its own renderer and nothing is retried in a loop.
//  - The index is fetched with `no-store` once per page after the mount answers,
//    so a capture taken while the game is open is visible after a reload. The
//    PNGs behind it are content-addressed and answered `immutable`, so a reload,
//    a second tab or another client on this machine reads the same bytes without
//    any GPU work.
//  - `dispose()` aborts the read and drops the URLs. Static URLs are never
//    revoked; they are server files, not page object URLs.
//  - This module is optional by design: a frame whose mount does not advertise
//    `meta[name="swr-still-library"]` keeps the page/worker bake path untouched.

import { edition } from '../edition.js';
import { pageOverlay } from '../vfs.js';
import { usingRefit, active as texturePackActive, key as texturePackKey } from '../texture-showcase/store.js';
import { HASH, STILL_FILE, STILL_VERSION, scopeOf, scopeHash, stillKey } from './surface-still-key.js';

const OPEN_MS = 4000; // one small index; a slow mount must not hold the roster
const MAX_ENTRIES = 131072; // bounded memory even if a profile grew for years

// The mount only advertises the library when this server can serve it. A page
// without the meta bakes exactly as before, so the feature cannot half-exist.
export const stillLibraryMounted = () =>
  typeof document !== 'undefined' && !!document.querySelector('meta[name="swr-still-library"]');

// What the pixels depend on, read from the frame itself. `swr-still-scope` is
// written by server.mjs for every Universal mount (including stock, which has no
// pack meta); the pack meta is the fallback for a mount that predates it.
export async function stillScopeInputs() {
  const read = name => (typeof document === 'undefined' ? '' : document.querySelector(`meta[name="${name}"]`)?.content || '');
  const [profile, revision] = (read('swr-still-scope') || read('swr-pack-revision')).split(':');
  const overlay = await pageOverlay().catch(() => null);
  // A loose folder can change in place without changing its display name.
  // Never mix its art with the immutable mounted library.
  if (overlay?.whole || overlay?.names?.length) throw Error('Loose art overlays use live captures');
  return {
    edition: edition(),
    profile: profile || 'local',
    revision: revision || 'stock',
    overlay: texturePackActive ? texturePackKey : '',
    refit: !!usingRefit
  };
}

export const stillScope = async () => scopeOf(await stillScopeInputs());

// The mount root, exactly as vfs.js resolves it, so a worker-hosted page and the
// game frame agree on where the mount's own API lives.
const mountBase = () => {
  const base = globalThis.SWR_BASE || (typeof location !== 'undefined' ? new URL('.', location.href).href : '');
  return base.replace(/\/+$/, '') + '/';
};
export const stillIndexUrl = hash => mountBase() + 'api/universal/stills/' + hash + '/';
export const stillUrl = (hash, file) => stillIndexUrl(hash) + file;

export class SurfaceStillLibrary {
  constructor({ fetch: fetchImpl = null, timeoutMs = OPEN_MS, limit = MAX_ENTRIES } = {}) {
    // Bind the page's own fetch: calling it off another `this` is an illegal
    // invocation in every browser.
    this.fetch = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    this.timeoutMs = Math.max(200, timeoutMs | 0);
    this.limit = Math.max(0, limit | 0);
    this.stills = new Map(); // model key -> static PNG URL
    this.scope = null; // resolved scope, once
    this.abort = null; // the index read in flight
    this.opening = null;
    this.dead = false;
    this.failure = ''; // why this page keeps baking, for diagnostics only
  }

  get size() {
    return this.stills.size;
  }
  get hash() {
    return this.scope ? scopeHash(this.scope) : '';
  }

  // One index per page. Later calls share the first read, and a caller may pass a
  // scope it already resolved (the capture pass does) instead of reading the DOM.
  open(scope = null) {
    if (this.dead) return Promise.resolve(this);
    this.opening ||= this.load(scope);
    return this.opening;
  }

  async load(scope) {
    if (!this.fetch) return this;
    let resolved = scope;
    try {
      resolved = resolved || (await stillScope());
    } catch (error) {
      this.failure = error?.message || String(error);
      return this;
    }
    if (this.dead || !resolved) return this;
    this.scope = resolved;
    const hash = scopeHash(resolved),
      control = new AbortController(),
      timer = setTimeout(() => control.abort(), this.timeoutMs);
    this.abort = control;
    try {
      const response = await this.fetch(stillIndexUrl(hash) + 'index.json', {
        signal: control.signal,
        cache: 'no-store',
        credentials: 'same-origin'
      });
      if (!response.ok) {
        this.failure = 'HTTP ' + response.status;
        return this;
      }
      const index = await response.json();
      if (this.dead || !index || index.v !== STILL_VERSION || !index.entries || typeof index.entries !== 'object') {
        this.failure = 'index format';
        return this;
      }
      // The store proves a record belongs to its directory; the page proves the
      // answer belongs to the scope it asked about before it shows any of it.
      if (!index.scope || scopeHash(index.scope) !== hash) {
        this.failure = 'scope mismatch';
        return this;
      }
      for (const [key, file] of Object.entries(index.entries)) {
        if (this.stills.size >= this.limit) break;
        if (HASH.test(key) && typeof file === 'string' && STILL_FILE.test(file)) this.stills.set(key, stillUrl(hash, file));
      }
    } catch (error) {
      // Absent, stale or unreachable: keep the bake path and say so once.
      this.failure = error?.name === 'AbortError' ? 'timed out' : error?.message || String(error);
    } finally {
      clearTimeout(timer);
      if (this.abort === control) this.abort = null;
    }
    // "No capture pass yet" is the normal state, not a warning: only a broken
    // transport, timeout or malformed index is worth a line in the console.
    if (this.failure && !this.failure.startsWith('HTTP ')) console.info('Surface stills:', this.failure);
    return this;
  }

  // The model key the renderer uses, hashed the same way the store names files.
  get(key) {
    return this.stills.get(stillKey(key)) || '';
  }

  dispose() {
    this.dead = true;
    this.abort?.abort();
    this.abort = null;
    this.stills.clear();
  }
}
