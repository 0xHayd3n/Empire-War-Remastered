// Focused check for battle-start portrait preparation, in a real browser: the
// mounted stock profile is asked what its ground companies look like, the first
// few stills are prepared once, and a reload of the same mount is then proved to
// paint the same cards with no renderer at all.
//
// It is the cold/warm evidence for surface-portrait-prep.js: the first pass is
// real work (game data, textures, the authored pose, an offscreen GL context), and
// the second pass is the same keys answered out of this mount origin's own browser
// storage.
//
// Nothing leaves the machine and nothing is distributed: the models come from the
// mounted install, the PNGs stay in this origin's IndexedDB, and the checkout is
// not written. The host is disposable - the tool starts its own Universal host on
// the given port and stops it again, so the shared window on 8590 is untouched.
//
// Usage
//   NODE_PATH=C:/Windows/Temp/gc-perf-deps/node_modules node tools/check-surface-portrait-prep.mjs
//   NODE_PATH=... node tools/check-surface-portrait-prep.mjs --port 8330 --count 3 --keep
//   # a mounted Workshop profile, by id from the local library
//   NODE_PATH=... node tools/check-surface-portrait-prep.mjs --profile 1125571106 --count 2
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { listPacks, libraryHome } from './universal-library.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = { port: 8330, count: 3, channel: 'chrome', keep: false, profile: 'stock' };
for (let i = 2; i < process.argv.length; i++) {
  const flag = process.argv[i];
  if (flag === '--profile') args.profile = process.argv[++i];
  else if (flag === '--port') args.port = Number(process.argv[++i]);
  else if (flag === '--count') args.count = Math.max(1, Number(process.argv[++i]) | 0);
  else if (flag === '--channel') args.channel = process.argv[++i];
  else if (flag === '--keep') args.keep = true;
  else if (flag === '--help' || flag === '-h') {
    console.log('node tools/check-surface-portrait-prep.mjs [--profile stock|<id>] [--port 8330] [--count 3] [--channel chrome] [--keep]');
    process.exit(0);
  } else throw Error(`Unknown option ${flag}.`);
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const HOST = `http://127.0.0.1:${args.port}`;

async function up(url, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {}
    await sleep(250);
  }
  throw Error('the disposable host did not answer on ' + url);
}

// The host window owns the mounts. This is the same request Universal sends.
async function mount(id) {
  const response = await fetch(`${HOST}/api/mount/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { origin: HOST, 'content-type': 'application/json' },
    body: '{}'
  });
  if (!response.ok) throw Error(`${id}: ${(await response.text()).trim() || 'mount failed'}`);
  const { url } = await response.json();
  if (!/^http:\/\/127\.0\.0\.1:\d+\/play\.html$/.test(url)) throw Error(`${id}: unexpected mount ${url}`);
  return url;
}

// The metas server.mjs writes into the mount's own play.html are the one source of
// truth for the scope a still is filed under.
async function mountMetas(url) {
  const html = await (await fetch(url)).text();
  const metas = [];
  for (const m of html.matchAll(/<meta\s+name="(swr-[a-z-]+)"\s+content="([^"]*)"/g)) metas.push([m[1], m[2]]);
  return metas;
}

const pageHtml = metas =>
  `<!doctype html><meta charset="utf-8"><title>Portrait prep check</title>\n` +
  metas.map(([name, content]) => `<meta name="${name}" content="${content}">`).join('\n') +
  `\n<script type="importmap">{ "imports": { "three": "./vendor/three/build/three.module.js" } }</script>\n<body></body>`;

// The disposable page. Metas and the import map are inline, and the module is a
// module script, so every import comes from the mount and never from the checkout.
const PAGE_MODULE = String.raw`
import { db, loadGameData } from './js/gamedata.js';
import { SurfacePortraitPrep } from './js/game/surface-portrait-prep.js';
import { SurfacePortraits } from './js/game/surface-portraits.js';
import { rosterSubject } from './js/game/surface-roster-subject.js';
import { forceKind } from './js/game/galaxy.js';

// The ground companies the coming battle would field. Paint stays null: that is
// what a tactical card asks for.
const plan = () => {
  const jobs = [], seen = new Set();
  for (const type of db.types.values()) {
    if (forceKind(type) !== 'company') continue;
    let subject;
    try { subject = rosterSubject(type, 'unit'); } catch { continue; }
    const file = subject?.file;
    if (!file || seen.has(file.toUpperCase())) continue;
    seen.add(file.toUpperCase());
    jobs.push({ file, kind: subject.kind, rig: subject.rig, paint: null, name: type.name });
  }
  return jobs;
};

window.__prepReady = (async () => {
  const meta = name => document.querySelector('meta[name="' + name + '"]')?.content || '';
  const [profile] = (meta('swr-still-scope') || ':').split(':');
  await loadGameData(() => {}, { universalProfile: profile === 'local' || !profile ? undefined : profile });
  const jobs = plan();
  const prep = new SurfacePortraitPrep({ size: 96, limit: 6, budgetMs: 60000 });
  window.__prep = prep;
  window.__plan = jobs;
  return { profile, planned: jobs.length, files: jobs.slice(0, 6).map(job => job.file) };
})();

// One preparation of the first n planned stills.
window.__cold = async n => {
  await window.__prepReady;
  const report = await window.__prep.prepare(window.__plan.slice(0, n));
  return { ...report, keys: window.__plan.slice(0, n).map(job => SurfacePortraits.key(job.file, job.paint, job.kind, job.rig)) };
};

// The card surface a battle builds: does a prepared still paint on the first bind,
// with no renderer started for it?
window.__card = async n => {
  await window.__prepReady;
  const portraits = new SurfacePortraits({ size: 96, limit: 8 });
  portraits.adoptStills(window.__prep.urls());
  // The registry answered synchronously; the <img> paints once it has decoded, so
  // wait for it instead of assuming the same tick.
  const settle = async (tile, ms) => {
    const end = performance.now() + ms;
    while (performance.now() < end) {
      const src = tile.querySelector('img.surface-portrait')?.src || '';
      if (src) return src;
      await new Promise(r => setTimeout(r, 20));
    }
    return '';
  };
  const tile = document.createElement('div');
  for (const job of window.__plan.slice(0, n)) {
    tile.replaceChildren();
    const key = portraits.bind(tile, job.file, job.paint, job.kind, job.rig);
    const shown = await settle(tile, 4000);
    if (shown) {
      const rendered = portraits.jobs.size;
      portraits.dispose();
      return { file: job.file, key, shown, rendered };
    }
  }
  portraits.dispose();
  return { file: '', key: '', shown: '', rendered: -1 };
};
`;

// Both passes run in one browser context: that context is this mount origin's
// storage, so the reload reads the IndexedDB the cold pass wrote. A page of its
// own (`browser.newPage()`) would be a fresh context and would prove nothing.
async function runPage(context, mountUrl, metas) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(300000);
  try {
    await page.route(
      url => url.pathname === '/__surface-prep',
      route => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageHtml(metas) })
    );
    await page.goto(new URL('__surface-prep', mountUrl).href);
    await page.addScriptTag({ type: 'module', content: PAGE_MODULE });
    await page.waitForFunction(() => !!window.__prepReady, null, { timeout: 600000 });
    const api = await page.evaluate(() => window.__prepReady);
    const cold = await page.evaluate(count => window.__cold(count), args.count);
    const card = await page.evaluate(count => window.__card(count), args.count);
    return { api, cold, card, errors };
  } finally {
    await page.close();
  }
}

async function main() {
  if (args.profile !== 'stock') {
    const ready = listPacks(libraryHome()).filter(pack => pack.ready).map(pack => pack.id);
    if (!ready.includes(args.profile))
      throw Error(`${args.profile} is not a ready profile in the local library (${ready.join(', ')})`);
  }
  const host = spawn(process.execPath, ['server.mjs', '--universal', '--port', String(args.port)], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const hostLog = [];
  host.stdout.on('data', bytes => hostLog.push(String(bytes)));
  host.stderr.on('data', bytes => hostLog.push(String(bytes)));
  let browser = null,
    context = null;
  try {
    await up(HOST + '/', 90000);
    const mountUrl = await mount(args.profile),
      metas = await mountMetas(mountUrl);
    const scope = metas.find(([name]) => name === 'swr-still-scope')?.[1] || '';
    if ((scope.split(':')[0] || 'local') !== args.profile)
      throw Error(`the mount reports profile ${scope || 'none'}, not ${args.profile}`);

    const { chromium } = require('playwright-core');
    browser = await chromium.launch({ channel: args.channel, args: ['--enable-unsafe-swiftshader'] });
    context = await browser.newContext({ viewport: { width: 480, height: 320 } });

    console.log(`${args.profile} mount ${mountUrl} [scope ${scope}]`);
    // ---- cold: real work on a page that has never prepared anything ----------
    const first = await runPage(context, mountUrl, metas);
    assert.ok(first.api.planned > 0, 'the mounted profile lists ground companies to prepare');
    assert.equal(first.cold.planned, args.count, `the check prepares ${args.count} stills`);
    assert.equal(first.cold.reused, 0, 'a cold page reuses nothing');
    // A mod model with no compatible authored pose is a reported failure, not art.
    assert.equal(
      first.cold.baked + first.cold.failures.length + first.cold.deferred,
      args.count,
      'every planned still is baked, reported or deferred: ' + JSON.stringify(first.cold.failures)
    );
    assert.ok(first.cold.baked >= 1, 'a cold page bakes the stills the mounted art can pose');
    assert.equal(first.cold.ready, first.cold.baked, 'every prepared still is usable');
    if (first.cold.failures.length) console.log(`  skipped ${JSON.stringify(first.cold.failures)}`);
    assert.ok(first.cold.persisted, 'the mounted profile persists to this origin');
    assert.ok(first.cold.ms > 0);
    assert.ok(first.card.shown, 'a card paints a prepared still on its first bind');
    assert.equal(first.card.rendered, 0, 'and starts no renderer for it');
    console.log(
      `  cold  planned ${first.cold.planned}  baked ${first.cold.baked}  reused ${first.cold.reused}  ` +
        `${first.cold.ms}ms  card ${first.card.file}`
    );

    // ---- warm: a reload of the same mount -----------------------------------
    const second = await runPage(context, mountUrl, metas);
    assert.equal(second.cold.scope, first.cold.scope, 'a reload resolves the same still scope');
    assert.equal(second.cold.reused, first.cold.ready, 'a reloaded mount reuses every prepared still');
    assert.equal(second.cold.baked, 0, 'a reloaded mount bakes nothing');
    assert.equal(second.cold.ready, first.cold.ready, 'and every one of them is usable');
    // A model the mounted art cannot pose is refused again on a new page - once,
    // not per battle - because the refusal is not persisted as art.
    assert.deepEqual(
      second.cold.failures.map(entry => entry.file).sort(),
      first.cold.failures.map(entry => entry.file).sort(),
      'a reloaded mount refuses the same models and nothing else'
    );
    assert.ok(second.card.shown, 'a reloaded card paints the stored still on its first bind');
    assert.equal(second.card.rendered, 0, 'with no renderer');
    assert.equal(second.card.key, first.card.key, 'the same model key is painted after the reload');
    console.log(
      `  warm  planned ${second.cold.planned}  baked ${second.cold.baked}  reused ${second.cold.reused}  ` +
        `${second.cold.ms}ms  card ${second.card.file}`
    );
    const noise = [...first.errors, ...second.errors].filter(message => !/ResizeObserver/.test(message));
    assert.deepEqual(noise, [], 'the page reported no errors');
    console.log(
      `PASS: prepared stills are baked once for the mounted ${args.profile} profile and reused with no renderer after a reload.`
    );
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
    if (args.keep) {
      console.log(`host kept on ${HOST}`);
      host.unref();
      host.stdout.destroy();
      host.stderr.destroy();
    } else {
      host.kill();
      await sleep(250);
    }
  }
}

main().catch(error => {
  console.error(error?.stack || error?.message || error);
  process.exitCode = 1;
});
