// The disk-backed library of pre-captured surface stills. A capture pass writes
// one PNG per model key under the scope it was made in; the mounted game only
// reads, and only ever reads its own profile's scope.
//
// Layout (private, outside the checkout, never shipped):
//   <home>/<scopeHash>/index.json                 { v, scope, takenAt, entries }
//   <home>/<scopeHash>/<keyHash>.<sha8>.png       immutable, content addressed
//
// Contract
//  - `index(hash)` returns the verified record for one scope or null. A record is
//    only accepted when its schema version matches and `scopeHash(scope)` proves
//    it really belongs to the directory it was found in, so a hand-edited or
//    half-copied library cannot mix two profiles.
//  - `still(hash, name)` returns the PNG bytes for an entry the index names. The
//    name is content addressed, so a re-capture of the same key publishes new
//    bytes instead of overwriting the ones a browser already cached.
//  - `put(scope, key, bytes)` is the capture pass's only writer: PNG then index,
//    both atomic, so a client can never read a half-written index.
//  - `serves(record, { profile, revision })` is the mount guard: a stock mount
//    serves only stock captures, a packed mount only that pack's revision. The
//    guard lives here so the server route and its test share one decision.
//  - Reads are bounded: an index is cached by mtime, and the cache is capped.
//    Nothing here throws at a client; an absent library is simply empty.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { HASH, STILL_FILE, STILL_VERSION, isScope, scopeHash } from '../public/js/game/surface-still-key.js';
import { libraryHome } from './universal-library.mjs';

export const stillsHome = () =>
  path.resolve(process.env.SWR_SURFACE_STILLS || path.join(libraryHome(), 'surface-stills-v1'));

// One writer, one atomic rename: a reader sees the old bytes or the new ones.
function atomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

// A mount serves only the captures of its own profile and revision.
export const stillsServe = (record, { profile = 'local', revision = 'stock' } = {}) =>
  !!record && String(record.scope.profile) === String(profile) && String(record.scope.revision) === String(revision);

export function surfaceStillStore({ home = stillsHome() } = {}) {
  const cache = new Map(); // scope hash -> { at, record }
  const folder = hash => path.join(home, hash);

  function read(hash) {
    if (!HASH.test(String(hash))) return null;
    const file = path.join(folder(hash), 'index.json');
    let at;
    try {
      at = fs.statSync(file).mtimeMs;
    } catch {
      cache.delete(hash);
      return null;
    }
    const cached = cache.get(hash);
    if (cached && cached.at === at) return cached.record;
    let record;
    try {
      const index = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (index?.v === STILL_VERSION && isScope(index.scope) && scopeHash(index.scope) === hash) {
        const entries = {};
        for (const [key, name] of Object.entries(index.entries && typeof index.entries === 'object' ? index.entries : {}))
          if (HASH.test(key) && typeof name === 'string' && STILL_FILE.test(name)) entries[key] = name;
        record = { v: index.v, scope: index.scope, takenAt: Number(index.takenAt) || 0, entries };
      }
    } catch {
      record = null;
    }
    if (!record) {
      cache.delete(hash);
      return null;
    }
    cache.set(hash, { at, record });
    if (cache.size > 32) cache.delete(cache.keys().next().value);
    return record;
  }

  return {
    home,
    // What a client may see: the scope it asked for and nothing else.
    index(hash) {
      const record = read(hash);
      return record ? { v: record.v, scope: record.scope, entries: { ...record.entries } } : null;
    },
    still(hash, name) {
      const record = read(hash);
      if (!record || !STILL_FILE.test(String(name))) return null;
      // Only a name the index actually lists is readable from this directory.
      if (record.entries[name.slice(0, 16)] !== name) return null;
      try {
        return fs.readFileSync(path.join(folder(hash), name));
      } catch {
        return null;
      }
    },
    owns(hash, mount) { return stillsServe(read(hash), mount); },
    serves: (record, mount) => stillsServe(record, mount),
    // The capture pass's writer. Returns the content-addressed file name written.
    put(scope, key, bytes) {
      if (!isScope(scope)) throw Error('A still needs a valid scope.');
      if (!HASH.test(String(key))) throw Error('A still needs a 16 hex key.');
      if (!bytes || !bytes.length) throw Error('A still needs PNG bytes.');
      const hash = scopeHash(scope),
        name = `${key}.${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.png`,
        prior = read(hash),
        entries = { ...(prior?.entries || {}), [key]: name };
      atomic(path.join(folder(hash), name), bytes);
      atomic(
        path.join(folder(hash), 'index.json'),
        JSON.stringify({ v: STILL_VERSION, scope, takenAt: Date.now(), entries })
      );
      cache.delete(hash);
      return name;
    },
    // Housekeeping for the capture pass: drop PNGs no entry names any more.
    prune(scope) {
      const hash = scopeHash(scope),
        record = read(hash);
      if (!record) return 0;
      const keep = new Set(Object.values(record.entries));
      let names = [];
      try {
        names = fs.readdirSync(folder(hash));
      } catch {
        return 0;
      }
      let dropped = 0;
      for (const name of names) {
        if (!STILL_FILE.test(name) || keep.has(name)) continue;
        try {
          fs.unlinkSync(path.join(folder(hash), name));
          dropped++;
        } catch {}
      }
      return dropped;
    },
    scopes() {
      try {
        return fs.readdirSync(home).filter(name => HASH.test(name));
      } catch {
        return [];
      }
    }
  };
}
