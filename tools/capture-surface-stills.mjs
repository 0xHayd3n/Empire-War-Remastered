// Bulk pre-capture of the surface roster stills for every mounted Universal
// profile, so the base game and installed mods can paint finished unit and
// building art from disk instead of baking during play.
//
// It runs locally, off the game loop, and never distributes art: the models come
// from the mounted install, the PNGs land in the private Universal library
// (<library>/surface-stills-v1), and only the local server serves them back to
// the same machine. Nothing in the checkout is written.
//
// How it works
//  - The host window (127.0.0.1:8590) is asked to mount every ready profile with
//    the same POST the Universal library uses; each mount answers with its own
//    loopback URL.
//  - A disposable Chromium page opens on that mount's origin with the header
//    metas copied from the mount's own play.html, so the scope a capture is
//    filed under is the scope the game computes at runtime (edition, profile,
//    revision, overlay, refit, framing recipe, painter version, size).
//  - The page reads this mount's game data and lists mounted ground companies,
//    buildings, warships, squadron representatives and orbital structures. It bakes one still per model,
//    tile kind and rig in each playable faction's paint, through the roster's own
//    SurfacePortraits bake path with the captured-still library switched off, one
//    still at a time, and hands each PNG back to this process.
//  - Model identity is computed here from the shared surface-still-key module,
//    so a capture is always filed under the key the running roster looks up, and
//    the PNG is written through tools/surface-still-store.mjs.
//
// Usage
//   NODE_PATH=C:/Windows/Temp/gc-perf-deps/node_modules node tools/capture-surface-stills.mjs --help
//   # a small real sample first (a few stills, stock profile)
//   NODE_PATH=... node tools/capture-surface-stills.mjs --profile stock --limit 8
//   # the whole library, every ready installed profile, then drop superseded PNGs
//   NODE_PATH=... node tools/capture-surface-stills.mjs --all --prune
//
// Flags
//   --all                 every ready installed profile (default: stock only)
//   --profile <id|stock>  one profile by id (repeatable)
//   --limit <n>           stop after n stills per profile (a smoke test)
//   --model <text>        only models whose file name contains text
//   --faction <name>      only this faction's paint (repeatable)
//   --base <url>          mounted window (default http://127.0.0.1:8590/)
//   --channel <name>      Chromium channel (default chrome)
//   --timeout <seconds>   per-still bake ceiling (default 90)
//   --prune               delete PNGs the rebuilt index no longer names
//   --dry-run             report each profile's plan and write nothing
//   --json <file>         write a summary (counts and failures, no pixels)
//
// Exit code 0 when every planned still was written or already present, 1 on any
// failure. A model with broken art is reported and skipped, never retried.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { listPacks, libraryHome } from './universal-library.mjs';
import { surfaceStillStore, stillsHome } from './surface-still-store.mjs';
import { modelKey, scopeOf, scopeHash, stillKey } from '../public/js/game/surface-still-key.js';

const require = createRequire(import.meta.url);

const HELP = `Surface still capture: bake the roster stills for the mounted profiles.

  node tools/capture-surface-stills.mjs --all [--limit N] [--prune] [--dry-run]

  --all                every ready installed profile (default: stock only)
  --profile <id>       one profile id, repeatable
  --limit <n>          stop after n stills per profile
  --model <text>       only models whose file name contains text
  --faction <name>     only this faction's paint, repeatable
  --base <url>         mounted window (default http://127.0.0.1:8590/)
  --channel <name>     Chromium channel (default chrome)
  --timeout <seconds>  per-still bake ceiling (default 90)
  --prune              delete PNGs the rebuilt index no longer names
  --dry-run            report each profile's plan and write nothing
  --json <file>        write a summary

The PNGs stay in ${stillsHome()} and are served only by the local mount.`;

function parse(argv) {
  const args = {
    base: 'http://127.0.0.1:8590/',
    profiles: [],
    factions: [],
    channel: 'chrome',
    timeout: 90,
    limit: 0,
    prune: false,
    dryRun: false,
    all: false,
    model: '',
    json: ''
  };
  const next = (flag, i) => {
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw Error(`${flag} needs a value.`);
    return value;
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--all') args.all = true;
    else if (flag === '--prune') args.prune = true;
    else if (flag === '--dry-run') args.dryRun = true;
    else if (flag === '--help' || flag === '-h') args.help = true;
    else if (flag === '--profile') args.profiles.push(next(flag, i++));
    else if (flag === '--faction') args.factions.push(next(flag, i++));
    else if (flag === '--base') args.base = next(flag, i++);
    else if (flag === '--channel') args.channel = next(flag, i++);
    else if (flag === '--model') args.model = next(flag, i++);
    else if (flag === '--json') args.json = next(flag, i++);
    else if (flag === '--limit') args.limit = Math.max(0, Number(next(flag, i++)) | 0);
    else if (flag === '--timeout') args.timeout = Math.max(10, Number(next(flag, i++)) | 0);
    else throw Error(`Unknown option ${flag}. Try --help.`);
  }
  if (!/^https?:\/\//.test(args.base)) throw Error('--base must be an http URL to the mounted window.');
  if (!args.base.endsWith('/')) args.base += '/';
  return args;
}

async function withDeadline(task, ms) {
  let timer;
  try { return await Promise.race([task,new Promise(done=>{timer=setTimeout(()=>done({ok:false,why:'timed out',file:'?'}),ms);})]); }
  finally { clearTimeout(timer); }
}

// The host window owns the mounts. This is the same request the Universal
// library sends, so a profile that is already mounted answers at once.
async function mountProfile(base, id) {
  const response = await fetch(base + 'api/mount/' + encodeURIComponent(id), {
    method: 'POST',
    headers: { origin: new URL(base).origin, 'content-type': 'application/json' },
    body: '{}'
  });
  if (!response.ok) throw Error(`${id}: ${(await response.text()).trim() || 'mount failed'}`);
  const { url } = await response.json();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/play\.html$/.test(url)) throw Error(`${id}: unexpected mount ${url}`);
  return url;
}

// The metas server.mjs writes into this mount's own play.html: the one source of
// truth for the scope the game will compute at runtime.
async function mountMetas(url) {
  const html = await (await fetch(url)).text(),
    metas = [];
  for (const m of html.matchAll(/<meta\s+name="(swr-[a-z-]+)"\s+content="([^"]*)"/g)) metas.push([m[1], m[2]]);
  return metas;
}

// The disposable capture page. Metas and the import map are inline; the module
// is added as a module script, so its relative specifiers resolve against the
// mount's own root and every import comes from the mount, never from the checkout.
const pageHtml = metas =>
  `<!doctype html><meta charset="utf-8"><title>Surface still capture</title>\n` +
  metas.map(([name, content]) => `<meta name="${name}" content="${content}">`).join('\n') +
  `\n<script type="importmap">{ "imports": { "three": "./vendor/three/build/three.module.js" } }</script>\n<body></body>`;

const PAGE_MODULE = String.raw`
import { db, loadGameData } from './js/gamedata.js';
import { SurfacePortraits } from './js/game/surface-portraits.js';
import { rosterSubject, reservationPaint } from './js/game/surface-roster-subject.js';
import { forceKind } from './js/game/galaxy.js';
import { stillScopeInputs } from './js/game/surface-still-library.js';
import { stillKey,modelKey } from './js/game/surface-still-key.js';

const rgb = value => {
  const parts = String(value || '').split(/[\s,]+/).map(parseFloat).filter(Number.isFinite);
  return parts.length >= 3 ? [parts[0] / 255, parts[1] / 255, parts[2] / 255] : [0.5, 0.5, 0.5];
};
const base64 = bytes => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return btoa(text);
};

let portraits = null,
  jobs = [];

// The scope inputs the runtime frame would derive. The caller turns them into a
// scope with the shared key module, so both sides use one implementation.
const scopeInputs = stillScopeInputs;

// Enumerate the mounted strategic products. The shared resolver chooses exactly
// the file, pose and framing the corresponding roster tile will request.
const plan = async ({ model = '', factions = [] } = {}) => {
  const models = new Map(), reserved = new Set(),
    add = (type, kind) => {
      const subject = rosterSubject(type, kind);
      if (!subject.file || (model && !subject.file.toUpperCase().includes(model.toUpperCase()))) return;
      const tag = modelKey(subject);
      if (!models.has(tag)) models.set(tag, subject);
    };
  for (const type of db.types.values()) {
    for (const name of type.list('Marker_For_Specific_Object_Type')) reserved.add(name);
    const kind = forceKind(type);
    if (kind === 'company') add(type, 'unit');
    else if (kind === 'ground structure' || kind === 'station') add(type, 'building');
    if (['starship', 'squadron', 'station', 'orbital structure'].includes(kind)) add(type, 'space');
  }
  const playable = [...db.factions.values()].filter(faction => faction.bool('Is_Playable')).map(faction => faction.name),
    wanted = factions.length ? factions.map(name => db.faction(name)?.name || name) : playable.length ? playable : [...db.factions.keys()],
    paints = wanted
      .map(name => ({ faction: db.faction(name)?.name || name, paint: rgb(db.faction(name)?.str('Color')) }))
      .filter((entry, at, all) => all.findIndex(other => other.faction === entry.faction) === at);
  if(!factions.length && db.constants.str('Player_Color')) paints.push({faction:'Relative player color',paint:rgb(db.constants.str('Player_Color'))});
  jobs = [];
  const paintSet=new Set();
  for (const paint of paints) { if(paintSet.has(paint.paint.join()))continue;paintSet.add(paint.paint.join());
    for (const m of models.values()) jobs.push({ ...m, faction: paint.faction, paint: paint.paint }); }
  const keys = new Set(jobs.map(job => stillKey(modelKey(job))));
  if (!factions.length) for (const name of reserved) {
    const { file } = rosterSubject(db.type(name), 'building');
    if (!file || (model && !file.toUpperCase().includes(model.toUpperCase()))) continue;
    const job = { file, kind: 'building', paint: reservationPaint, faction: 'Reservation preview' };
    const key = stillKey(modelKey(job));
    if (!keys.has(key)) { keys.add(key); jobs.push(job); }
  }
  return { models: models.size, factions: [...paintSet], jobs: jobs.length, keys: [...keys] }; 
};

// One still, exactly as the roster would bake it: the same baker, materials and
// framing, with the captured-still library off so a rebuilt still is real work.
const capture = async index => {
  const job = jobs[index];
  if (!job) return { ok: false, file: '?', why: 'no such still in the plan' };
  const tile = document.createElement('button'),
    key = portraits.bind(tile, job.file, job.paint, job.kind, job.rig),
    job_ = { file: job.file, kind: job.kind, rig: job.rig, paint: job.paint, faction: job.faction };
  portraits.pump();
  await portraits.whenIdle();
  const url = portraits.cache.get(key);
  if (!url) {
    portraits.release(tile);
    return { ok: false, ...job_, why: 'no still' };
  }
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  portraits.release(tile);
  return { ok: true, ...job_, png: base64(bytes), size: bytes.length };
};

window.__stillsReady = (async () => {
  const inputs = await scopeInputs();
  await loadGameData(() => {}, { universalProfile: inputs.profile === 'local' ? undefined : inputs.profile });
  portraits = new SurfacePortraits({ library: 'off' });
  return { inputs, plan, capture };
})();
`;


async function captureProfile({ args, store, id, name, page, api }) {
  const inputs = api.inputs,
    scope = scopeOf(inputs),
    hash = scopeHash(scope),
    report = {
      id,
      name,
      scope: hash,
      profile: scope.profile,
      revision: scope.revision,
      edition: scope.edition,
      refit: scope.refit,
      planned: 0,
      written: 0,
      present: 0,
      failed: 0,
      skipped: []
    };
  const plan = await page.evaluate(options => window.__stillsReady.then(api => api.plan(options)), {
    model: args.model,
    factions: args.factions
  });
  report.planned = plan.jobs;
  console.log(
    `${name}: ${plan.models} roster models, ${plan.factions.length} faction paints; ${plan.jobs} planned PNGs including site previews ` +
      `[scope ${hash}] -> ${path.join(store.home, hash)}`
  );
  if (args.dryRun) return report;
  const ceiling = Math.min(args.limit || plan.jobs, plan.jobs),
    index = store.index(hash) || { entries: {} };
  for (let at = 0; at < ceiling; at++) {
    // Resume a partial library without rendering or reading back completed PNGs.
    const prior = index.entries[plan.keys[at]];
    if (prior && fs.existsSync(path.join(store.home,hash,prior))) {report.present++;continue;}
    let out;
    try {
      out = await withDeadline(page.evaluate(index => window.__stillsReady.then(api => api.capture(index)), at),args.timeout*1000);
    } catch (error) {
      out = { ok: false, why: error?.message || String(error), file: '?' };
    }
    if (!out.ok) {
      report.failed++;
      report.skipped.push(`${out.file} (${out.kind || '?'}, ${out.faction || '?'}): ${out.why}`);
      if (out.why === 'timed out') break; // the page is stuck; do not queue behind it
      continue;
    }
    const key = stillKey(modelKey({ file: out.file, paint: out.paint, kind: out.kind, rig: out.rig })),
      bytes = Buffer.from(out.png, 'base64');
    index.entries[key] = store.put(scope, key, bytes);
    report.written++;
    if ((report.written + report.present) % 25 === 0)
      console.log(`  ${name}: ${report.written} written, ${report.present} already present, ${report.failed} failed`);
  }
  if (args.prune) {
    const dropped = store.prune(scope);
    if (dropped) console.log(`  ${name}: pruned ${dropped} superseded PNG${dropped === 1 ? '' : 's'}`);
  }
  return report;
}

async function main() {
  const args = parse(process.argv.slice(2));
  if (args.help) return console.log(HELP);

  const packs = listPacks(libraryHome()),
    ready = packs.filter(pack => pack.ready).map(pack => pack.id),
    wanted = args.profiles.length ? args.profiles : args.all ? ['stock', ...ready] : ['stock'],
    unknown = wanted.filter(id => id !== 'stock' && !ready.includes(id));
  if (unknown.length) throw Error(`Not ready in the local library: ${unknown.join(', ')}. Build those packs first.`);

  const store = surfaceStillStore(),
    summary = { base: args.base, home: store.home, dryRun: args.dryRun, profiles: [], failures: 0 },
    { chromium } = require('playwright-core'),
    browser = await chromium.launch({ channel: args.channel, args: ['--enable-unsafe-swiftshader'] });
  try {
    for (const id of [...new Set(wanted)]) {
      const mountUrl = await mountProfile(args.base, id),
        metas = await mountMetas(mountUrl),
        scoped = metas.find(([meta]) => meta === 'swr-still-scope')?.[1] || metas.find(([meta]) => meta === 'swr-pack-revision')?.[1] || '',
        [profile] = (scoped || ':').split(':');
      if (String(profile || 'local') !== String(id))
        throw Error(
          `${id}: the mount reports profile ${profile || 'local'}. Restart Universal Library to enable portrait extensions, then retry.`
        );
      const name = id === 'stock' ? 'stock' : packs.find(pack => pack.id === id)?.name || id,
        page = await browser.newPage({ viewport: { width: 480, height: 320 } });
      try {
        await page.route(
          url => url.pathname === '/__surface-stills',
          route => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml(metas) })
        );
        await page.goto(new URL('__surface-stills', mountUrl).href);
        for(const edition of (id==='stock' ? ['foc','eaw'] : ['foc'])) {
          await page.evaluate(e=>localStorage.setItem('swr.game',e),edition);
          await page.reload();
          await page.addScriptTag({ type: 'module', content: PAGE_MODULE });
          await page.waitForFunction(() => !!window.__stillsReady, null, { timeout: 600000 });
          const api = await page.evaluate(() => window.__stillsReady.then(a=>({inputs:a.inputs})));
          summary.profiles.push(await captureProfile({ args, store, id, name:name+' ('+edition+')', page, api }));
        }
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
  summary.failures = summary.profiles.reduce((sum, entry) => sum + entry.failed, 0);
  if (args.json) fs.writeFileSync(args.json, JSON.stringify(summary, null, 2));
  const wrote = summary.profiles.reduce((sum, entry) => sum + entry.written, 0),
    present = summary.profiles.reduce((sum, entry) => sum + entry.present, 0);
  console.log(
    args.dryRun
      ? `Dry run: ${summary.profiles.reduce((sum, entry) => sum + entry.planned, 0)} stills planned, nothing written.`
      : `Captured ${wrote} still${wrote === 1 ? '' : 's'}, ${present} already present, ${summary.failures} failure${summary.failures === 1 ? '' : 's'}.`
  );
  if (summary.failures) process.exitCode = 1;
}

main().catch(error => {
  console.error(error?.stack || error?.message || error);
  process.exitCode = 1;
});
