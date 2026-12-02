// One captured roster still's identity, shared by the browser, the capture tool
// and the local still store so all three always agree about what a PNG is. Pure
// functions only: no DOM, no three.js and no Node built-ins, so this module is
// safe in the page, in the portrait worker's graph and in Node tooling.
//
// A still is named twice.
//  - `modelKey(file, paint, kind, rig)` names the picture a tile asks for: the
//    mounted ALO, the faction paint, the framing kind and the rig the borrowed
//    animation came from. The page keeps its in-memory stills by this key.
//  - `scopeOf({ ... })` names the art that picture was made from: the framing
//    recipe, the painter version, the still size, the game edition, the mounted
//    profile and its revision, the loose overlay and the refit texture pack.
//    Captures live under one scope and are only ever served under that same
//    scope, so a rebuilt pack, a switched edition, another overlay or a new
//    framing can never paint a tile with stale pixels.
//
// Bump RECIPE with any change to surface-portrait-framing.js, and BAKE with any
// change to surface-portrait-bake.js, its pose or its materials. Either bump
// makes every earlier capture unreachable instead of subtly wrong; no file has
// to be deleted, and a capture pass under the new version fills the new scope.

export const STILL_VERSION = 1; // index schema and directory layout
export const STILL_SIZE = 192; // px, square: the roster tile and the card lens
export const RECIPE = 'v2-waist'; // framing recipe version
export const BAKE = 6; // painter, pose and texture-readback version

// Names travel in URLs, so both hashes and file names are lowercase hex.
export const HASH = /^[0-9a-f]{16}$/;
export const STILL_FILE = /^[0-9a-f]{16}\.[0-9a-f]{8}\.png$/;

const round = n => Math.round(n * 1000) / 1000;

export const kindOf = kind =>
  /^(?:building|structure|prop)$/i.test(kind || '') ? 'building' : kind === 'infantry' || kind === 'ship' ? kind : 'unit';

// Paint identity, not a color object: the same faction tint must key the same
// still whether the caller passes a THREE.Color, an rgb triple or a hex string.
export const paintKey = paint => (paint ? [round(paint[0]), round(paint[1]), round(paint[2])].join() : '-');

export function modelKey({ file, paint, kind, rig } = {}) {
  const parts = (rig?.parts || []).map(({model,bone}) => [model.toUpperCase(), bone.toUpperCase()]);
  return JSON.stringify([String(file).toUpperCase(), paintKey(paint), kindOf(kind), rig?.override || '', !!rig?.foot, !!rig?.vehicle, ...(rig?.spawn ? [rig.spawn] : []), ...(rig?.drawn ? ['drawn:'+rig.drawn] : []), ...(rig?.cinematic ? ['cinematic'] : []), ...parts]);
}

// 64 bits from two interleaved FNV-1a runs: deterministic in every engine and
// synchronous, so a tile can look a captured still up without SubtleCrypto.
const fnv = (text, seed) => {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
};
export const hash64 = text =>
  fnv(text, 0x811c9dc5).toString(16).padStart(8, '0') + fnv(text, 0x050c5d1f).toString(16).padStart(8, '0');

// A scope is plain data, so the index can carry it and the store can prove that
// a record still belongs to the directory it was found in.
export function scopeOf({
  recipe = RECIPE,
  bake = BAKE,
  size = STILL_SIZE,
  edition = 'foc',
  profile = 'local',
  revision = 'stock',
  overlay = '',
  refit = false
} = {}) {
  return {
    v: STILL_VERSION,
    recipe: String(recipe),
    bake: bake | 0,
    size: Math.round(size) || STILL_SIZE,
    edition: String(edition || 'foc').toLowerCase(),
    profile: String(profile || 'local'),
    revision: String(revision || 'stock'),
    overlay: String(overlay || ''),
    refit: !!refit
  };
}

export const isScope = scope =>
  !!scope &&
  typeof scope === 'object' &&
  scope.v === STILL_VERSION &&
  typeof scope.recipe === 'string' &&
  typeof scope.edition === 'string' &&
  typeof scope.profile === 'string' &&
  typeof scope.revision === 'string' &&
  typeof scope.overlay === 'string' &&
  Number.isInteger(scope.bake) &&
  Number.isInteger(scope.size) &&
  typeof scope.refit === 'boolean';

export const scopeKey = scope =>
  JSON.stringify([scope.v, scope.recipe, scope.bake, scope.size, scope.edition, scope.profile, scope.revision, scope.overlay, scope.refit]);

export const scopeHash = scope => hash64(scopeKey(scopeOf(scope)));

// A model key is long; the directory and the index use its 16 hex digits.
export const stillKey = key => hash64(String(key));
export const stillFile = (key, digest) => `${stillKey(key)}.${String(digest).slice(0, 8)}.png`;
