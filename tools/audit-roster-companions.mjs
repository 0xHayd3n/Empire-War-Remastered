#!/usr/bin/env node
// Pack art census: one row per strategic roster product, per mounted scope, with
// the art a private companion pack could actually ship for it.
//
// Why this exists
//  - A companion pack must be able to answer, for every roster ID in every
//    installed profile and both stock editions, "what picture does this tile get,
//    and is that picture real?" A filename in an index is not evidence: a stale
//    entry, a zero-byte stub or a fully transparent bake all look like art to a
//    directory listing. This tool opens the bytes and measures the pixels.
//
// What it reads (never writes)
//  - The mounted Universal window's own mount API (POST /api/mount/<id>), one
//    loopback mount per profile, and that mount's own metas, so the scope it files
//    under is the scope the running game computes.
//  - The mounted profile's own game data through the game's own modules
//    (loadGameData, forceKind, rosterSubject, characterSlug, icons, the official
//    portrait cut), so identity is what the running roster resolves.
//  - The private still library on disk (surface-stills-v1), opened with the shared
//    surface-still-key module: scope hash, index, then the PNG bytes themselves.
//  - Optionally the earlier ring census JSON, used only as an identity source for
//    bodyless non-ADMIN people, never as an excuse to guess a model.
//
// Output
//  - One JSON per profile (<out>/census-<profile>.json), keyed by profile +
//    revision + edition, with every individual row and the totals.
//  - <out>/index.json: totals, tier counts, gaps and checks only (no rows), for a
//    planner to diff between runs.
//  - <out>/report.md: the same, readable.
//
// Usage
//   node tools/audit-roster-companions.mjs [--host http://127.0.0.1:8590/]
//
//   --host <url>        mounted Universal window (default http://127.0.0.1:8590/,
//                       or $SWR_HOST)
//   --repo <path>       Universal checkout (default: $SWR_REPO, cwd, the two usual
//                       install paths)
//   --library <path>    private Universal library (default: $SWR_LIBRARY,
//                       %LOCALAPPDATA%/EaWBrowserUniversal/library-v1)
//   --profiles <ids>    comma list, stock first (default: stock + every installed
//                       profile in the library)
//   --editions <list>   force editions (default: stock eaw+foc, packs from tags)
//   --out <dir>         output folder (default: <private library>/roster-audit)
//   --census <file>     prior ring census for identity cross-check (default: the
//                       gc-circle-census path when it exists)
//   --limit <n>         stop after n rows per scope (smoke test; totals then say so)
//   --no-icons          skip atlas pixel measurement (faster, icon tier unproven)
//   --channel <name>    Chromium channel (default chrome)
//   --timeout <ms>      per-scope page ceiling (default 600000)
//   --strict            exit 1 when any scope fails or any check fails
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { pngStats, pictureCheck } from './roster-png-stats.mjs';
import {libraryHome} from './universal-library.mjs';

const require = createRequire(import.meta.url);
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

// Display names for the profiles the library manifest does not carry. Kept here so
// the report reads like the mod list, not like a folder of Steam ids.
const KNOWN_NAMES = {
  '1397421866': "Awakening of the Rebellion",
  '3387971722': 'Awakening of the Clone Wars',
  '1770851727': 'Empire at War: Remake',
  '1125571106': "Thrawn's Revenge",
  '1976399102': 'Fall of the Republic',
  '3417277973': "Revan's Revenge"
};

const TIERS = {
  'databank-hd': 'Official Databank portrait, prepared to 768px (current BiRefNet recipe), filed under this exact profile+edition, PNG pixels verified.',
  'model-png': 'Captured model still for this exact scope, in the representative default paint, 192px PNG pixels verified.',
  'model-png-default': 'Captured model still for this exact scope, but only in other default faction paints (at least one), never the representative paint.',
  'deringed-icon': 'No still/HD. The mounted command atlas carries the I_BUTTON_*_ADMIN portrait family AND the production ring cut measured a real ring in those pixels.',
  'native-icon': 'No still/HD/dering. The mounted atlas holds real pixels at the icon rect the roster would draw (measured, not assumed from the name).',
  unresolved: 'No model body, no HD art, and no usable icon pixels in this mount. Nothing a pack could ship for this ID.'
};

const LIMITS = [
  'Default paints are the mounted profile\'s playable faction colours plus Player_Color, exactly the paint set the capture pass bakes. A tile in a live campaign asks for the human player\'s faction colour, so "model-png-default" means the pixels exist for another default paint, not for the seat you are sitting in.',
  'Icon evidence is the mounted MT_CommandBar atlas rect for the effective Icon_Name (declared, else the first Company_Units/Squadron_Units member). A rect that is absent, outside the atlas or blank is reported as such; names are never trusted.',
  'The disc/ring verdict runs the game\'s own cutOfficialPortrait over a 50x50 nearest sample, the same geometry derivedIconUrl uses. A ring cut that succeeds does not promise the cut looks good, only that the ring was measurable.',
  'Still verification decodes 8-bit non-interlaced PNG (grey, RGB, palette, grey+alpha, RGBA) and requires the scope\'s own square size, >=2% visible pixels and >=8 quantised colours. 16-bit, interlaced or exotic PNGs are reported as undecodable rather than passed.',
  'HD verification requires a 768x768 PNG with real pixels. Portraits prepared under the older official-character-hd-v1 recipe are reported separately as stale and are never counted as HD for this scope.',
  'A model file name is only what rosterSubject resolved from the mounted data. The tool proves the captured PNG, not that the ALO still exists in the mount.',
  'Only strategic products the roster subjects resolve are enumerated: company units, ground structures/station buildings, and the space kinds (starship, squadron, station, orbital structure). Abilities, projectiles and non-roster props are out of scope.',
  'This is a read-only audit: it mounts profiles, reads game data and library files, and writes only inside --out. It never bakes, captures, installs or touches a mount or a running campaign.'
];

function parse(argv) {
  const args = {
    host: process.env.SWR_HOST || 'http://127.0.0.1:8590/',
    repo: process.env.SWR_REPO || '',
    library: process.env.SWR_LIBRARY || '',
    profiles: [],
    editions: [],
    out: '',
    census: '',
    limit: 0,
    icons: true,
    channel: 'chrome',
    timeout: 600000,
    strict: false,
    dryRun: false
  };
  const value = (flag, i) => {
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) throw Error(`${flag} needs a value.`);
    return next;
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--help' || flag === '-h') args.help = true;
    else if (flag === '--strict') args.strict = true;
    else if (flag === '--no-icons') args.icons = false;
    else if (flag === '--dry-run') args.dryRun = true;
    else if (flag === '--host') args.host = value(flag, i++);
    else if (flag === '--repo') args.repo = value(flag, i++);
    else if (flag === '--library') args.library = value(flag, i++);
    else if (flag === '--out') args.out = value(flag, i++);
    else if (flag === '--census') args.census = value(flag, i++);
    else if (flag === '--channel') args.channel = value(flag, i++);
    else if (flag === '--profiles') args.profiles.push(...value(flag, i++).split(',').map(s => s.trim()).filter(Boolean));
    else if (flag === '--editions') args.editions.push(...value(flag, i++).split(',').map(s => s.trim()).filter(Boolean));
    else if (flag === '--limit') args.limit = Math.max(0, Number(value(flag, i++)) | 0);
    else if (flag === '--timeout') args.timeout = Math.max(30000, Number(value(flag, i++)) | 0);
    else throw Error(`Unknown option ${flag}. Try --help.`);
  }
  if (!/^https?:\/\//.test(args.host)) throw Error('--host must be an http URL to the mounted Universal window.');
  if (!args.host.endsWith('/')) args.host += '/';
  return args;
}

function resolveRepo(explicit) {
  const candidates = [
    explicit,
    process.env.SWR_REPO,
    process.cwd(), path.dirname(HERE)
  ];
  for (const candidate of candidates)
    if (candidate && fs.existsSync(path.join(candidate, 'public', 'js', 'game', 'surface-still-key.js')))
      return path.resolve(candidate);
  throw Error('No Universal checkout found. Pass --repo <path> (needs public/js/game/surface-still-key.js).');
}

// The checkout is edited by hand between runs, and the recipe versions it exports
// decide which folders the art lives in, so every result records what it read.
function provenance(repo) {
  const git = args => {
    try {
      return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
      return '';
    }
  };
  const head = git(['rev-parse', 'HEAD']),
    branch = git(['rev-parse', '--abbrev-ref', 'HEAD']),
    dirty = git(['status', '--porcelain']).split('\n').filter(Boolean).length;
  return { head: head.slice(0, 12), branch, dirtyFiles: dirty };
}

function resolveLibrary(explicit) {
  const candidates = [
    explicit,
    process.env.SWR_LIBRARY,
    libraryHome(),
    process.env.APPDATA && path.join(process.env.APPDATA, 'EaWBrowserUniversal', 'library-v1')
  ];
  for (const candidate of candidates)
    if (candidate && fs.existsSync(candidate)) return path.resolve(candidate);
  throw Error('No private Universal library found. Pass --library <path>.');
}

const stillsHome = library => path.resolve(process.env.SWR_SURFACE_STILLS || path.join(library, 'surface-stills-v1'));

// One mount per profile through the same request the Universal library sends.
async function mountProfile(host, id) {
  const response = await fetch(host + 'api/mount/' + encodeURIComponent(id), {
    method: 'POST',
    headers: { origin: new URL(host).origin, 'content-type': 'application/json' },
    body: '{}'
  });
  if (!response.ok) throw Error((await response.text()).trim() || `mount failed (${response.status})`);
  const { url } = await response.json();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/play\.html$/.test(url || '')) throw Error(`unexpected mount ${url}`);
  return url;
}

async function mountMetas(url) {
  const html = await (await fetch(url)).text(),
    metas = [];
  for (const match of html.matchAll(/<meta\s+name="(swr-[a-z-]+)"\s+content="([^"]*)"/g)) metas.push([match[1], match[2]]);
  if (!metas.length) throw Error('the mount returned no swr-* metas');
  return metas;
}

const pageHtml = metas =>
  '<!doctype html><meta charset="utf-8"><title>Pack art census</title>\n' +
  metas.map(([name, content]) => `<meta name="${name}" content="${content}">`).join('\n') +
  '\n<script type="importmap">{ "imports": { "three": "./vendor/three/build/three.module.js" } }</script>\n<body></body>';

// The page half. It runs inside the mount, so every identity is the game's own:
// forceKind decides the strategic domain, rosterSubject picks the file/pose/rig,
// characterSlug names the Databank identity and the icon module owns the atlas.
const PAGE_MODULE = String.raw`
import { db, loadGameData } from './js/gamedata.js';
import { forceKind } from './js/game/galaxy.js';
import { rosterSubject } from './js/game/surface-roster-subject.js';
import { stillScopeInputs } from './js/game/surface-still-library.js';
import { modelKey, stillKey } from './js/game/surface-still-key.js';
import { characterSlug, characterKey } from './js/game/character-portrait-library.js';
import { loadIcons, iconAtlas, iconCanvasRect } from './js/icons.js';
import { cutOfficialPortrait, fallbackPortrait } from './js/game/surface-official-portrait.js';

const rgb = value => {
  const parts = String(value || '').split(/[\s,]+/).map(parseFloat).filter(Number.isFinite);
  return parts.length >= 3 ? [parts[0] / 255, parts[1] / 255, parts[2] / 255] : [0.5, 0.5, 0.5];
};

// The effective icon the roster draws: the declared name, else the first mounted
// member's name. Same rule the native panel applies, kept local so this page
// pulls no panel/three graph.
const effectiveIcon = type => {
  let name = type.str('Icon_Name');
  if (!name) for (const key of ['Company_Units', 'Squadron_Units']) {
    const first = type.list(key)[0];
    name = first ? db.type(first) && db.type(first).str('Icon_Name') : '';
    if (name) break;
  }
  return name || '';
};

const SPACE_KINDS = ['starship', 'squadron', 'station', 'orbital structure'];

window.__packCensus = (async () => {
  const inputs = await stillScopeInputs();
  await loadGameData(() => {}, { universalProfile: inputs.profile === 'local' ? undefined : inputs.profile });
  await loadIcons();

  // The same paint set the capture pass bakes: every playable faction's colour,
  // then the shared player tint. Order defines the representative paint.
  const paints = [];
  const seen = new Set();
  for (const faction of db.factions.values()) {
    if (!faction.bool('Is_Playable')) continue;
    const paint = rgb(faction.str('Color')),
      key = paint.join();
    if (seen.has(key)) continue;
    seen.add(key);
    paints.push({ faction: faction.name, paint });
  }
  const player = db.constants.str('Player_Color');
  if (player) {
    const paint = rgb(player),
      key = paint.join();
    if (!seen.has(key)) {
      seen.add(key);
      paints.push({ faction: 'Relative player color', paint });
    }
  }

  // One model entry per distinct (file, framing, rig). Every capture key in this
  // scope is derived here with the shared key module, so the audit looks up
  // exactly the names the capture pass writes.
  const models = new Map();
  const modelRows = [];
  const modelOf = subject => {
    const identity = modelKey(subject);
    let entry = models.get(identity);
    if (entry) return entry;
    const rig = subject.rig || {};
    entry = {
      id: 'm' + (models.size + 1),
      file: subject.file,
      kind: subject.kind,
      rig: {
        override: rig.override || '',
        foot: !!rig.foot,
        vehicle: !!rig.vehicle,
        parts: (rig.parts || []).length,
        spawn: rig.spawn || '',
        drawn: rig.drawn || '',
        cinematic: !!rig.cinematic
      },
      keys: paints.map(p => stillKey(modelKey({ file: subject.file, paint: p.paint, kind: subject.kind, rig })))
    };
    models.set(identity, entry);
    modelRows.push(entry);
    return entry;
  };

  const rows = [];
  const iconNames = new Map();
  const add = (type, domain) => {
    const subject = rosterSubject(type, domain),
      icon = effectiveIcon(type),
      row = {
        id: type.name,
        domain,
        kind: subject.kind || '',
        model: subject.file ? modelOf(subject).id : '',
        slug: characterSlug(type, domain) || '',
        tag: type.tag || '',
        cls: type.str('Class') || '',
        named: !!(type.bool('Is_Named_Hero') || type.bool('HERO')),
        iconDeclared: type.str('Icon_Name') || '',
        icon
      };
    if (icon && !iconNames.has(icon.trim().toUpperCase())) iconNames.set(icon.trim().toUpperCase(), icon);
    rows.push(row);
  };

  for (const type of db.types.values()) {
    const kind = forceKind(type);
    if (kind === 'company') add(type, 'unit');
    else if (kind === 'ground structure' || kind === 'station') add(type, 'building');
    if (SPACE_KINDS.includes(kind)) add(type, 'space');
  }

  // Pixel evidence for the atlas: the rect, its real alpha/colour spread, and
  // whether the production ring cut finds a ring there.
  const atlas = iconAtlas();
  const context = atlas ? atlas.getContext('2d', { willReadFrequently: true }) : null;
  const measured = {};
  const measure = name => {
    const out = {
      declared: name,
      admin: fallbackPortrait(name),
      rect: null,
      square: false,
      visible: 0,
      opaque: 0,
      colours: 0,
      lum: 0,
      ring: 'n/a',
      verdict: 'no-rect'
    };
    const rect = iconCanvasRect(name);
    if (!rect) return out;
    out.rect = [rect.x, rect.y, rect.w, rect.h];
    out.square = rect.w === rect.h && rect.w >= 24;
    if (!atlas || !context) return Object.assign(out, { verdict: 'no-atlas' });
    if (rect.w < 1 || rect.h < 1 || rect.x < 0 || rect.y < 0 || rect.x + rect.w > atlas.width || rect.y + rect.h > atlas.height)
      return Object.assign(out, { verdict: 'rect-outside-atlas' });
    let image;
    try {
      image = context.getImageData(rect.x, rect.y, rect.w, rect.h);
    } catch (error) {
      return Object.assign(out, { verdict: 'unreadable' });
    }
    const data = image.data,
      count = data.length / 4,
      buckets = new Set();
    let visible = 0,
      opaque = 0,
      lum = 0;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha >= 200) opaque++;
      if (alpha > 8) {
        visible++;
        lum += 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
      }
      buckets.add(((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4));
    }
    out.visible = Math.round((visible / count) * 1000) / 1000;
    out.opaque = Math.round((opaque / count) * 1000) / 1000;
    out.colours = buckets.size;
    out.lum = visible ? Math.round((lum / visible) * 10) / 10 : 0;
    // The 50x50 nearest sample derivedIconUrl uses, then the game's own cut.
    const side = Math.min(50, rect.w, rect.h),
      square = new Uint8ClampedArray(side * side * 4);
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const sx = Math.floor(((x + 0.5) * rect.w) / side),
          sy = Math.floor(((y + 0.5) * rect.h) / side),
          from = 4 * (sy * rect.w + sx),
          to = 4 * (y * side + x);
        square[to] = data[from];
        square[to + 1] = data[from + 1];
        square[to + 2] = data[from + 2];
        square[to + 3] = data[from + 3];
      }
    out.ring = cutOfficialPortrait({ data: square, width: side, height: side }) ? 'ring-measured' : 'no-ring';
    out.verdict = out.visible < 0.02 || out.colours < 3 ? 'blank-rect' : out.ring === 'ring-measured' ? 'ringed' : 'art';
    return out;
  };
  for (const name of iconNames.values()) measured[name.trim().toUpperCase()] = measure(name);

  // What the character registry actually binds in this mount, independent of which
  // of those types the strategic roster lists. A registry name with no live type
  // anywhere cannot grant art, and a slug bound to a non-roster type is a planner
  // question, not an art gap.
  const registry = {};
  for (const type of db.types.values()) {
    const slug = characterSlug(type, 'unit');
    if (!slug) continue;
    if (!registry[slug]) registry[slug] = [];
    registry[slug].push(type.name);
  }

  return {
    inputs,
    paints: paints.map(entry => ({ faction: entry.faction, paint: entry.paint })),
    dbTypes: db.types.size,
    atlas: atlas ? { width: atlas.width, height: atlas.height } : null,
    models: modelRows,
    rows,
    icons: measured,
    registry
  };
})();
`;

// --- library reads -----------------------------------------------------------

function readIndex(home, hash, scopeHash) {
  const file = path.join(home, hash, 'index.json');
  if (!fs.existsSync(file)) return { state: 'absent', file };
  let record;
  try {
    record = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    return { state: 'unreadable', file, why: error.message };
  }
  if (!record || record.v !== 1 || !record.scope) return { state: 'unreadable', file, why: 'bad index schema' };
  if (scopeHash(record.scope) !== hash) return { state: 'mismatch', file, why: 'index scope does not hash to its folder' };
  const entries = {};
  for (const [key, name] of Object.entries(record.entries || {}))
    if (/^[0-9a-f]{16}$/.test(key) && /^[0-9a-f]{16}\.[0-9a-f]{8}\.png$/.test(String(name))) entries[key] = name;
  return { state: 'ok', file, scope: record.scope, takenAt: record.takenAt || 0, entries };
}

function makeVerifier() {
  const cache = new Map();
  return function verify(file, options) {
    if (cache.has(file)) return cache.get(file);
    let out;
    try {
      const buffer = fs.readFileSync(file);
      const stats = pngStats(buffer);
      const problem = pictureCheck(stats, options);
      out = {
        ok: !problem,
        why: problem,
        bytes: buffer.length,
        width: stats.width,
        height: stats.height,
        visible: stats.visible,
        colours: stats.colours,
        lum: stats.lum
      };
    } catch (error) {
      out = { ok: false, why: error.message, bytes: 0 };
    }
    cache.set(file, out);
    return out;
  };
}

// A prior census is an identity source only: which body a bodyless non-ADMIN
// person had, and what its icon measured. It never supplies art by guesswork.
function loadPriorCensus(file) {
  if (!file || !fs.existsSync(file)) return null;
  let record;
  try {
    record = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
  const byProfile = new Map();
  for (const profile of record.profiles || []) {
    const map = new Map();
    for (const row of profile.compact || []) map.set(String(row.type).toUpperCase(), row);
    byProfile.set(String(profile.id), map);
  }
  return { file, generatedAt: record.generatedAt, threshold: record.thresholds, byProfile };
}

// --- one scope ---------------------------------------------------------------

function classifyScope({ data, edition, profile, name, revision, stills, hd, verifier, prior, args, scopeOf, scopeHash, stillKey, characterKey, characterScope }) {
  const scope = scopeOf({ ...data.inputs, profile, revision, edition });
  const hash = scopeHash(scope);
  const index = readIndex(stills.home, hash, scopeHash);
  const entries = index.state === 'ok' ? index.entries : {};
  const paints = data.paints.map(entry => entry.faction);

  // HD scope: the current curated recipe only. The older recipe is reported apart.
  const hdScope = characterScope({ profile, revision, edition });
  const hdHash = scopeHash(hdScope);
  const hdIndex = readIndex(stills.home, hdHash, scopeHash);
  const staleHdScope = scopeOf({ profile, revision, edition, recipe: 'official-character-hd-v1', bake: 1, size: 768 });
  const staleHdIndex = readIndex(stills.home, scopeHash(staleHdScope), scopeHash);

  const stillFile = (key, expectSide) => {
    const file = entries[key];
    if (!file) return null;
    const full = path.join(stills.home, hash, file);
    const check = verifier(full, { side: expectSide, minVisible: 0.02, minColours: 8 });
    return { key, file, full, check };
  };
  const hdFile = (key, expectSide) => {
    const file = hdIndex.state === 'ok' ? hdIndex.entries[key] : null;
    if (!file) return null;
    const full = path.join(stills.home, hdHash, file);
    const check = verifier(full, { side: expectSide, minVisible: 0.02, minColours: 16 });
    return { key, file, full, check };
  };

  const keep = args.limit ? data.rows.slice(0, args.limit) : data.rows;
  const modelById = new Map(data.models.map(model => [model.id, model]));
  const modelCache = new Map();

  // Per model: which default paints resolve to a verified still in this scope.
  const modelEvidence = model => {
    if (modelCache.has(model.id)) return modelCache.get(model.id);
    const hits = [];
    for (let at = 0; at < model.keys.length; at++) {
      const still = stillFile(model.keys[at], 192);
      if (still && still.check.ok) hits.push({ faction: paints[at], paint: at, file: still.file, bytes: still.check.bytes });
    }
    const evidence = { hits, rep: hits.some(hit => hit.paint === 0) };
    modelCache.set(model.id, evidence);
    return evidence;
  };

  const rows = [];
  const bundle = new Map(); // absolute file -> bytes, the art a pack would ship
  const gaps = {
    modelNoStill: [], // a roster model exists but this scope holds no verified still for it
    noBodyNoArt: [], // no model file and no usable pixels: nothing to ship under this ID
    bodylessNonAdmin: [], // no model, non-ADMIN icon that really draws: identity candidate, not a model guess
    adminNoRing: [], // ADMIN filename family whose pixels carry no measurable ring, so no dering applies
    hdMissing: [],
    hdStaleOnly: [],
    bodyNoSlug: [],
    slugWithoutBody: [],
    censusIdentity: [], // this mount resolves neither body nor icon, the prior census measured one
    slugOutsideRoster: [], // the registry binds this slug to a type the strategic roster does not list
    totals: { modelNoStill: 0, noBodyNoArt: 0, bodylessNonAdmin: 0, adminNoRing: 0, hdMissing: 0, hdStaleOnly: 0, bodyNoSlug: 0, slugWithoutBody: 0, censusIdentity: 0, slugOutsideRoster: 0 }
  };
  const tiers = { 'databank-hd': 0, 'model-png': 0, 'model-png-default': 0, 'deringed-icon': 0, 'native-icon': 0, unresolved: 0 };
  const tiersByDomain = {};
  const domains = {};
  const paintCoverage = {};
  let artifacts = 0,
    artifactBytes = 0,
    censusAgree = 0,
    censusDiffer = 0;

  for (const row of keep) {
    const model = row.model ? modelById.get(row.model) : null;
    const evidence = model ? modelEvidence(model) : { hits: [], rep: false };
    const icon = row.icon ? data.icons[String(row.icon).trim().toUpperCase()] : null;
    const hdEntry = row.slug
      ? hdFile(stillKey(characterKey(row.slug, 'databank')), 768) || hdFile(stillKey(characterKey(row.slug, 'model')), 768)
      : null;
    const hdVerified = hdEntry && hdEntry.check.ok ? hdEntry : null;

    let tier;
    if (hdVerified) tier = 'databank-hd';
    else if (evidence.rep) tier = 'model-png';
    else if (evidence.hits.length) tier = 'model-png-default';
    else if (icon && icon.admin && icon.ring === 'ring-measured') tier = 'deringed-icon';
    else if (icon && !icon.admin && icon.visible >= 0.02 && icon.colours >= 3) tier = 'native-icon';
    else if (icon && icon.admin && icon.visible >= 0.02 && icon.colours >= 3) tier = 'native-icon';
    else tier = 'unresolved';
    tiers[tier]++;
    domains[row.domain] = (domains[row.domain] || 0) + 1;
    tiersByDomain[row.domain] = tiersByDomain[row.domain] || { 'databank-hd': 0, 'model-png': 0, 'model-png-default': 0, 'deringed-icon': 0, 'native-icon': 0, unresolved: 0 };
    tiersByDomain[row.domain][tier]++;
    // Why a row did not get the art its model deserves, in one word for the planner.
    const why =
      tier === 'databank-hd' || tier === 'model-png'
        ? ''
        : tier === 'model-png-default'
          ? 'other-paint-only'
          : model
            ? 'still-missing'
            : tier === 'unresolved'
              ? icon
                ? 'blank-icon'
                : 'no-icon'
              : 'no-body';

    const art =
      tier === 'databank-hd'
        ? { source: 'hd', file: hdVerified.file, bytes: hdVerified.check.bytes, origin: hdEntry.key === stillKey(characterKey(row.slug, 'databank')) ? 'databank' : 'model' }
        : tier === 'model-png' || tier === 'model-png-default'
          ? { source: 'still', file: (evidence.rep ? evidence.hits.find(hit => hit.paint === 0) : evidence.hits[0]).file, bytes: (evidence.rep ? evidence.hits.find(hit => hit.paint === 0) : evidence.hits[0]).bytes, paint: (evidence.rep ? evidence.hits.find(hit => hit.paint === 0) : evidence.hits[0]).faction }
          : null;
    if (art && art.file) {
      artifacts++;
      artifactBytes += art.bytes || 0;
      const folder = tier === 'databank-hd' ? hdHash : hash;
      const full = path.join(stills.home, folder, art.file);
      bundle.set(full, art.bytes || 0);
    }

    const coverage = evidence.hits.length;
    paintCoverage[coverage] = (paintCoverage[coverage] || 0) + 1;

    // The prior census is an identity source: it says whether that earlier run
    // measured a land body or an icon for this ID. It never supplies art here, and
    // it is compared only against the land roster, since that run never resolved a
    // hull or a structure.
    const previous = row.domain === 'unit' ? prior?.byProfile.get(String(profile))?.get(String(row.id).toUpperCase()) || null : null;
    let census = '';
    let priorBody = '';
    if (previous) {
      const priorHadBody = !!previous.surfaceFile;
      const priorHadIcon = String(previous.verdict || '') !== 'no-level-art';
      if (priorHadBody && model) census = 'agree-body';
      else if (priorHadBody && !model) census = 'body-only-in-prior';
      else if (!priorHadBody && model) census = 'body-only-now';
      else if (priorHadIcon === !!icon) census = 'agree-no-body';
      else census = 'icon-differs';
      if (priorHadBody) priorBody = previous.surfaceFile;
      if (census.startsWith('agree')) censusAgree++;
      else censusDiffer++;
    }

    rows.push({
      id: row.id,
      domain: row.domain,
      kind: row.kind,
      model: row.model || '',
      tier,
      file: model ? model.file : '',
      art: art ? { source: art.source, file: art.file, bytes: art.bytes, paint: art.paint || '', origin: art.origin || '' } : null,
      paints: evidence.hits.map(hit => hit.faction),
      icon: row.icon || '',
      iconDeclared: row.iconDeclared || '',
      slug: row.slug || '',
      tag: row.tag || '',
      cls: row.cls || '',
      named: row.named ? 1 : 0,
      why,
      census,
      priorBody
    });

    // Gaps, kept bounded so a broken profile cannot produce a 10MB list, with an
    // exact total beside every capped list.
    const gapTotals = gaps.totals;
    const note = (name, text) => {
      gapTotals[name] = (gapTotals[name] || 0) + 1;
      const list = gaps[name];
      if (list && list.length < 500) list.push(text);
    };
    if (model && !evidence.hits.length) note('modelNoStill', `${row.id} (${model.file}, ${tier}, ${why})`);
    if (!model && tier === 'unresolved') note('noBodyNoArt', `${row.id} (${row.domain}${row.icon ? ', icon ' + row.icon : ', no icon'})`);
    if (!model && icon && !icon.admin && (tier === 'native-icon' || tier === 'unresolved'))
      note('bodylessNonAdmin', `${row.id} ${row.icon} (${icon.verdict}, colours ${icon.colours})`);
    if (icon && icon.admin && icon.ring !== 'ring-measured') note('adminNoRing', `${row.id} ${row.icon} (${icon.verdict}, ring ${icon.ring})`);
    if (row.slug && !hdVerified) note('hdMissing', `${row.id} -> ${row.slug}` + (hdEntry ? ` (${hdEntry.check.why})` : ' (no entry)'));
    if (row.slug && !hdVerified && staleHdIndex.state === 'ok') {
      const stale =
        staleHdIndex.entries[stillKey(characterKey(row.slug, 'databank'))] || staleHdIndex.entries[stillKey(characterKey(row.slug, 'model'))];
      if (stale) note('hdStaleOnly', `${row.id} -> ${row.slug} (${stale})`);
    }
    if (row.domain === 'unit' && model && !row.slug && !/structure|spaceunit|squadron/i.test(row.tag))
      note('bodyNoSlug', `${row.id} (${model.file})`);
    if (row.slug && !model) note('slugWithoutBody', `${row.id} -> ${row.slug}`);
    if (!model && !icon && !hdVerified && priorBody) note('censusIdentity', `${row.id}: prior census measured ${priorBody}`);
  }

  // Registry bindings this mount makes outside the strategic roster: the HD art can
  // bind, but no roster tile asks for it. A planner decision, reported not fixed.
  const rowTypes = new Set(data.rows.map(row => row.id.toUpperCase()));
  for (const [slug, ids] of Object.entries(data.registry || {})) {
    const outside = ids.filter(id => !rowTypes.has(String(id).toUpperCase()));
    if (outside.length && gaps.slugOutsideRoster.length < 500) {
      gaps.slugOutsideRoster.push(`${slug} -> ${outside.join(', ')}`);
      gaps.totals.slugOutsideRoster++;
    } else if (outside.length) gaps.totals.slugOutsideRoster++;
  }

  // Index hygiene: a key no current roster row claims is a capture of a model the
  // mounted data no longer asks for. Those bytes must never enter a pack.
  const claimed = new Set();
  for (const model of data.models) for (const key of model.keys) if (entries[key]) claimed.add(key);
  const orphanKeys = Object.keys(entries).filter(key => !claimed.has(key));

  const bundleBytes = [...bundle.values()].reduce((sum, value) => sum + value, 0);
  return {
    key: `${profile}:${revision}:${edition}`,
    profile,
    name,
    edition,
    revision,
    scope,
    hash,
    status: 'ok',
    atlas: data.atlas,
    dbTypes: data.dbTypes,
    paints,
    representativePaint: paints[0] || '',
    index: {
      state: index.state,
      file: index.file,
      takenAt: index.takenAt || 0,
      entries: index.state === 'ok' ? Object.keys(index.entries).length : 0,
      claimed: claimed.size,
      orphans: orphanKeys.length,
      orphanBytes: orphanKeys.reduce((sum, key) => sum + verifier(path.join(stills.home, hash, entries[key]), { side: 192 }).bytes, 0),
      why: index.why || ''
    },
    hd: {
      scope: hdScope,
      hash: hdHash,
      state: hdIndex.state,
      entries: hdIndex.state === 'ok' ? Object.keys(hdIndex.entries).length : 0,
      stale: { hash: scopeHash(staleHdScope), state: staleHdIndex.state, entries: staleHdIndex.state === 'ok' ? Object.keys(staleHdIndex.entries).length : 0 }
    },
    truncated: args.limit && data.rows.length > keep.length ? { kept: keep.length, total: data.rows.length } : null,
    totals: {
      rows: rows.length,
      tiers,
      tiersByDomain,
      domains,
      coverage: paintCoverage,
      covered: tiers['databank-hd'] + tiers['model-png'] + tiers['model-png-default'] + tiers['deringed-icon'] + tiers['native-icon'],
      unresolved: tiers.unresolved,
      modelNoStill: rows.reduce((count, row) => count + (row.file && !row.paints.length ? 1 : 0), 0),
      artifacts,
      artifactBytes,
      bundleFiles: bundle.size,
      bundleBytes
    },
    census: prior ? { agree: censusAgree, differ: censusDiffer } : null,
    registry: data.registry || {},
    gaps,
    models: data.models,
    icons: data.icons,
    rows
  };
}

// --- main --------------------------------------------------------------------

async function main() {
  const args = parse(process.argv.slice(2));
  if (args.help) return console.log(fs.readFileSync(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), 'utf8').split('\n').slice(0, 60).join('\n'));

  const repo = resolveRepo(args.repo);
  const library = resolveLibrary(args.library);
  const home = stillsHome(library);
  const out = path.resolve(args.out || path.join(library,'roster-audit'));
  fs.mkdirSync(out, { recursive: true });

  const { scopeOf, scopeHash, stillKey } = await import(pathToFileURL(path.join(repo, 'public', 'js', 'game', 'surface-still-key.js')).href);
  const { characterScope, characterKey } = await import(
    pathToFileURL(path.join(repo, 'public', 'js', 'game', 'character-portrait-library.js')).href
  );

  const prior = loadPriorCensus(args.census);
  const verifier = makeVerifier();

  // Installed profiles come from the private library, so the run does not depend
  // on a UI being open on any particular profile.
  const profilesDir = path.join(library, 'profiles');
  const installed = fs.existsSync(profilesDir)
    ? fs.readdirSync(profilesDir).filter(file => file.endsWith('.json')).map(file => {
        const id = file.replace(/\.json$/, '');
        let info = null,
          revision = '';
        try {
          const record = JSON.parse(fs.readFileSync(path.join(profilesDir, file), 'utf8'));
          info = record.info || null;
          revision = record.revision || '';
        } catch {}
        const tags = (info?.steamdata?.tags || []).map(tag => String(tag).toLowerCase());
        return { id, name: info?.name || KNOWN_NAMES[id] || id, revision, tags };
      })
    : [];

  const wanted = args.profiles.length ? args.profiles : ['stock', ...installed.map(entry => entry.id)];
  const unknown = wanted.filter(id => id !== 'stock' && !installed.some(entry => entry.id === id));
  if (unknown.length) throw Error(`Not installed in ${library}: ${unknown.join(', ')}`);
  if (!installed.length) throw Error(`No profile manifests in ${profilesDir}.`);

  console.log(`Pack art census · host ${args.host} · repo ${repo}`);
  console.log(`Library ${library}`);
  console.log(`Scopes: ${wanted.join(', ')} · prior census ${prior ? prior.file : 'none'}`);
  console.log(`Stills recipe ${scopeOf().recipe}/${scopeOf().bake} size ${scopeOf().size}\n`);

  const { chromium } = require('playwright-core');
  const started = Date.now();
  const browser = await chromium.launch({ channel: args.channel, args: ['--enable-unsafe-swiftshader'] });
  const perProfile = new Map();
  const failures = [];

  try {
    for (const id of [...new Set(wanted)]) {
      const meta = installed.find(entry => entry.id === id);
      const name = id === 'stock' ? 'Stock' : meta?.name || KNOWN_NAMES[id] || id;
      const editions = args.editions.length
        ? args.editions
        : id === 'stock'
          ? ['eaw', 'foc']
          : meta?.tags?.includes('eaw') && !meta.tags.includes('foc')
            ? ['eaw']
            : ['foc'];
      let mountUrl;
      try {
        mountUrl = await mountProfile(args.host, id);
      } catch (error) {
        failures.push({ profile: id, edition: '*', why: error.message });
        console.log(`${name}: MOUNT FAILED — ${error.message}`);
        continue;
      }
      const metas = await mountMetas(mountUrl);
      const scopeMeta = metas.find(([key]) => key === 'swr-still-scope')?.[1] || metas.find(([key]) => key === 'swr-pack-revision')?.[1] || '';
      const [mountedProfile, mountedRevision] = (scopeMeta || ':').split(':');
      if (String(mountedProfile || 'local') !== String(id)) {
        failures.push({ profile: id, edition: '*', why: `mount reports ${mountedProfile || 'local'}` });
        console.log(`${name}: mount reports profile ${mountedProfile || 'local'}, skipping`);
        continue;
      }
      const revision = mountedRevision || meta?.revision || 'stock';
      const page = await browser.newPage({ viewport: { width: 480, height: 320 } });
      const scopes = [];
      try {
        await page.route(
          url => url.pathname === '/__pack-census',
          route => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml(metas) })
        );
        await page.goto(new URL('__pack-census', mountUrl).href);
        for (const edition of editions) {
          const at = Date.now();
          try {
            await page.evaluate(value => localStorage.setItem('swr.game', value), edition);
            await page.reload();
            await page.addScriptTag({ type: 'module', content: PAGE_MODULE });
            await page.waitForFunction(() => !!window.__packCensus, null, { timeout: args.timeout });
            const data = await page.evaluate(() => window.__packCensus);
            const scope = classifyScope({
              data,
              edition,
              profile: id,
              name,
              revision,
              stills: { home },
              hd: { home },
              verifier,
              prior,
              args,
              scopeOf,
              scopeHash,
              stillKey,
              characterKey,
              characterScope
            });
            scopes.push(scope);
            const totals = scope.totals;
            console.log(
              `${name} · ${edition} · scope ${scope.hash}: ${totals.rows} rows (${data.models.length} models) · ` +
                `hd ${totals.tiers['databank-hd']} · still ${totals.tiers['model-png']} · ` +
                `still-other-paint ${totals.tiers['model-png-default']} · deringed ${totals.tiers['deringed-icon']} · ` +
                `icon ${totals.tiers['native-icon']} · unresolved ${totals.tiers.unresolved} · ` +
                `index ${scope.index.state}/${scope.index.entries} · hd ${scope.hd.state}/${scope.hd.entries} · ${Date.now() - at}ms`
            );
          } catch (error) {
            failures.push({ profile: id, edition, why: error.message });
            console.log(`${name} · ${edition}: FAILED — ${error.message}`);
          }
        }
      } finally {
        await page.close().catch(() => {});
      }
      perProfile.set(id, { id, name, revision, scopes });
    }
  } finally {
    await browser.close();
  }

  // Write one file per profile, then the aggregate index.
  const summaryScopes = [];
  for (const [id, entry] of perProfile) {
    const file = path.join(out, `census-${id}.json`);
    const body = {
      tool: 'audit-pack-census.mjs',
      generatedAt: new Date().toISOString(),
      host: args.host,
      repo,
      library,
      stillsHome: home,
      profile: entry.id,
      name: entry.name,
      revision: entry.revision,
      scopes: entry.scopes
    };
    fs.writeFileSync(file, JSON.stringify(body, null, 1));
    for (const scope of entry.scopes) {
      const { rows, models, icons, gaps, ...rest } = scope;
      summaryScopes.push({
        ...rest,
        gapCounts: gaps.totals,
        gapListsCapped: Object.entries(gaps)
          .filter(([key, list]) => key !== 'totals' && list.length >= 500)
          .map(([key]) => key)
      });
    }
    console.log(`Wrote ${file} (${entry.scopes.length} scope${entry.scopes.length === 1 ? '' : 's'})`);
  }

  // Cross-scope gaps: what no scope resolves, and what the registry names but no
  // mounted profile has. This is the planner-facing part.
  const allScopes = [...perProfile.values()].flatMap(entry => entry.scopes);
  const slugSeen = new Map();
  const bodyNoSlugEver = new Map();
  for (const scope of allScopes) {
    for (const row of scope.rows) {
      if (row.slug) slugSeen.set(row.slug, (slugSeen.get(row.slug) || 0) + 1);
      if (row.domain === 'unit' && row.file && !row.slug && !/structure|spaceunit|squadron/i.test(row.tag))
        bodyNoSlugEver.set(row.id, (bodyNoSlugEver.get(row.id) || 0) + 1);
    }
  }
  const registrySources = [
    path.join(repo, 'public', 'js', 'game', 'character-portrait-library.js')
  ];
  // Registry names, parsed as the alias *type ids* only: a slug is not a type.
  let registryNames = [];
  for (const file of registrySources) {
    try {
      const text = fs.readFileSync(file, 'utf8');
      const start = text.indexOf('const aliases');
      const block = text.slice(start, text.indexOf('};', start));
      for (const array of block.matchAll(/\[([^\]]*)\]/g))
        for (const quoted of array[1].matchAll(/'([^']+)'/g)) registryNames.push(quoted[1]);
      registryNames = [...new Set(registryNames)];
    } catch {}
  }
  const liveTypes = new Set(allScopes.flatMap(scope => scope.rows.map(row => row.id.toUpperCase())));
  const boundIds = new Set(
    allScopes
      .flatMap(scope => Object.values(scope.registry || {}).flat())
      .map(id => String(id).toUpperCase())
  );
  const registryDead = registryNames.filter(name => !boundIds.has(name.toUpperCase()));
  const slugHdGap = {};
  for (const scope of allScopes)
    for (const slug of Object.keys(scope.registry || {}))
      if (!scope.rows.some(row => row.slug === slug && row.tier === 'databank-hd')) (slugHdGap[slug] = (slugHdGap[slug] || 0) + 1);

  const aggregate = {
    tool: 'audit-pack-census.mjs',
    version: 1,
    generatedAt: new Date().toISOString(),
    elapsedMs: Date.now() - started,
    host: args.host,
    repo,
    library,
    stillsHome: home,
    repo: { path: repo, ...provenance(repo) },
    recipe: {
      still: `${scopeOf().recipe}/${scopeOf().bake}`,
      stillSize: scopeOf().size,
      hd: `${characterScope({ profile: 'stock', revision: 'stock', edition: 'foc' }).recipe}/${characterScope({ profile: 'stock', revision: 'stock', edition: 'foc' }).size}`
    },
    tiers: TIERS,
    limits: LIMITS,
    priorCensus: prior ? { file: prior.file, generatedAt: prior.generatedAt } : null,
    scopes: summaryScopes,
    failures,
    crossScope: {
      scopes: allScopes.length,
      ids: [...new Set(allScopes.flatMap(scope => scope.rows.map(row => row.id.toUpperCase())))].length,
      slugsSeen: slugSeen.size,
      registryNames: registryNames.length,
      registryBoundIds: boundIds.size,
      registryDead,
      slugsWithoutHd: slugHdGap,
      bodyNoSlugEverywhere: [...bodyNoSlugEver.entries()]
        .filter(([, count]) => count === allScopes.length)
        .map(([id]) => id)
        .slice(0, 300)
    }
  };
  fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(aggregate, null, 1));

  // Human-readable report: totals, examples, and the planner gaps.
  const lines = [];
  lines.push(`# Pack art census`, '');
  lines.push(`Generated ${aggregate.generatedAt} in ${(aggregate.elapsedMs / 1000).toFixed(1)}s against ${args.host}.`, '');
  lines.push(`Stills ${aggregate.recipe.still} @${aggregate.recipe.stillSize}px · HD ${aggregate.recipe.hd}`, '');
  lines.push(
    '| profile | name | revision | edition | rows | HD | still | still-other-paint | deringed | icon | unresolved | model-no-still | bundle files | bundle MB |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'
  );
  for (const scope of summaryScopes) {
    const tiers = scope.totals.tiers;
    lines.push(
      `| ${scope.profile} | ${scope.name} | ${scope.revision.slice(0, 10)} | ${scope.edition} | ${scope.totals.rows} | ${tiers['databank-hd']} | ` +
        `${tiers['model-png']} | ${tiers['model-png-default']} | ${tiers['deringed-icon']} | ${tiers['native-icon']} | ${tiers.unresolved} | ` +
        `${scope.totals.modelNoStill} | ${scope.totals.bundleFiles} | ${(scope.totals.bundleBytes / 1048576).toFixed(1)} |`
    );
  }
  lines.push('', '## Tiers', '');
  for (const [tier, note] of Object.entries(TIERS)) lines.push(`- **${tier}** — ${note}`);
  lines.push('', '## Examples', '');
  for (const scope of allScopes) {
    for (const tier of ['databank-hd', 'model-png', 'model-png-default', 'deringed-icon', 'native-icon', 'unresolved']) {
      const row = scope.rows.find(candidate => candidate.tier === tier);
      if (row)
        lines.push(
          `- ${scope.profile}/${scope.edition} **${tier}**: \`${row.id}\` (${row.domain}${row.file ? ', ' + row.file : ''}${row.slug ? ', slug ' + row.slug : ''}) -> ` +
            `${row.art ? row.art.file + ' (' + row.art.bytes + ' B' + (row.art.paint ? ', ' + row.art.paint : '') + ')' : row.icon || 'nothing'}`
        );
    }
  }
  lines.push('', '## Limits', '');
  for (const limit of LIMITS) lines.push(`- ${limit}`);
  lines.push('', '## Planner gaps', '');
  for (const scope of summaryScopes) {
    const counts = scope.gapCounts;
    lines.push(
      `- ${scope.profile}/${scope.edition}: roster model with no verified still ${counts.modelNoStill}, nothing to ship ${counts.noBodyNoArt}, ` +
        `bodyless non-ADMIN with real icon pixels ${counts.bodylessNonAdmin}, ADMIN family without a measurable ring ${counts.adminNoRing}, ` +
        `HD missing ${counts.hdMissing} (older recipe only ${counts.hdStaleOnly}), unit body with no registry slug ${counts.bodyNoSlug}, ` +
        `registry slug with no body ${counts.slugWithoutBody}, prior-census identity only ${counts.censusIdentity}, ` +
        `registry slug bound outside the roster ${counts.slugOutsideRoster}, ` +
        `index orphans ${scope.index.orphans}/${scope.index.entries}`
    );
  }
  if (aggregate.crossScope.registryDead.length)
    lines.push(`- Registry names that no mounted profile defines: ${aggregate.crossScope.registryDead.join(', ')}`);
  if (failures.length) {
    lines.push('', '## Failures', '');
    for (const failure of failures) lines.push(`- ${failure.profile}/${failure.edition}: ${failure.why}`);
  }
  fs.writeFileSync(path.join(out, 'report.md'), lines.join('\n') + '\n');

  console.log(`\n${summaryScopes.length} scope${summaryScopes.length === 1 ? '' : 's'} · ${failures.length} failure${failures.length === 1 ? '' : 's'} · ${((Date.now() - started) / 1000).toFixed(1)}s`);
  console.log(`Wrote ${path.join(out, 'index.json')} and ${path.join(out, 'report.md')}`);
  if (args.strict && (failures.length || allScopes.some(scope => scope.totals.unresolved))) process.exitCode = 1;
}

main().catch(error => {
  console.error(error?.stack || error?.message || error);
  process.exitCode = 1;
});
