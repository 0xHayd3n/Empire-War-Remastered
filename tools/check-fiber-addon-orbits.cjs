// Verify installed Workshop combinations against the real Universal playset
// game server. Each order gets a fresh browser context and an ephemeral port;
// this bypasses the title desk's preparation and persistent port allocation,
// not the mounted gameplay, asset resolver, or renderer.
const assert = require('node:assert/strict');
const { mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const { chromium } = require('playwright-core');
const { imageStats, listen, readBattle, settle, verifyOrbital, waitOrbital } = require('./check-fiber-mod-orbits.cjs');

async function main() {
  const [{ startGame }, { sourceOracle }, { readLibrary }, { steamRevision }] = await Promise.all([
    import('../server.mjs'), import('./compatibility-orders.mjs'), import('./workshop-library.mjs'), import('./workshop-status.mjs')
  ]);
  const lib = readLibrary(), oracle = sourceOracle(lib), revisions = steamRevision(lib.roots);
  assert(lib.game, 'Installed stock game required');
  const catalogUrl = new URL(process.env.ORBIT_CATALOG_URL || 'http://127.0.0.1:8591/api/title-workshop/catalog');
  assert.equal(catalogUrl.hostname, '127.0.0.1', 'Use the local mounted Universal catalog');
  const response = await fetch(catalogUrl);
  assert(response.ok, `Catalog HTTP ${response.status}`);
  const catalog = await response.json();
  const cases = [];
  for (const { name, primary, order, disabled, problem } of catalog.collections) {
    if (order.length > 1) cases.push({ key: `collection-${primary}`, name, order, problem });
    for (const id of disabled) {
      // Preserve the saved order, except for adding this one disabled item at
      // highest priority in the test mount. Never enable it in the collection.
      cases.push({ key: id, name: `${name} + disabled ${id}`, order: [id, ...order], problem });
    }
  }
  // The saved Fall collection completely masks this resource-template add-on.
  // Test it with its parent by itself; the collection still uses its saved order.
  const fall = catalog.collections.find(c => c.primary === '1976399102' && c.order.includes('3451902172'));
  if (fall) cases.push({ key: '3451902172', name: 'Fall + resource templates (unmasked)', order: ['3451902172', fall.primary], problem: fall.problem });
  const only = process.env.ORBIT_ADDON_ONLY;
  const selected = cases.filter(c => !only || c.key === only);
  assert(selected.length, 'No selected add-on orders');
  const out = mkdtempSync(join(tmpdir(), 'ew-addon-orbits-'));
  console.log('Reports:', out);
  const inventory = catalog.mods.filter(m => m.installed).map(m => ({ id: m.id, name: m.name, manifest: revisions(lib.items.get(m.id)) }));
  const summary = { route: 'isolated Universal playset server', inventory, cases: selected.map(c => ({ ...c, status: 'NOT RUN' })) };
  const save = () => writeFileSync(join(out, 'report.json'), JSON.stringify(summary, null, 2) + '\n');
  save();
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    for (const row of summary.cases) {
      let server, context, stage = 'preflight';
      console.log('START', row.key, row.order.join(','));
      try {
        if (row.problem) throw Error(row.problem);
        assert(row.order.every(id => lib.items.has(id) && !lib.ambiguous.has(id)), 'An installed source is missing or ambiguous');
        const files = oracle(row.order);
        row.shadowed = files.shadowed;
        row.effectivePaths = files.effectivePaths;
        stage = 'mount';
        server = await startGame(lib.game, row.order.slice().reverse().map(id => lib.items.get(id).folder), { port: 0, universalPlayset: true });
        const mounted = await (await fetch(new URL('/api/mounted', server.url))).json();
        assert.deepEqual(mounted.map(m => m.workshop), row.order.slice().reverse(), 'Exact mounted order');
        context = await browser.newContext({ viewport: { width: 1100, height: 760 }, serviceWorkers: 'block' });
        const page = await context.newPage();
        const log = { errors: [], fallbacks: [] };
        listen(page, log);
        stage = 'launch';
        await page.goto(server.url);
        for (const id of ['TITLE_PLAY', 'IDC_INSTANT_BATTLE_BUTTON']) await page.locator(`[data-id="${id}"]:visible`).first().click({ timeout: 60000 });
        await page.locator('.ib-go:visible').click({ timeout: 60000 });
        stage = 'battle';
        await settle(page.mainFrame());
        await waitOrbital(page.mainFrame(), log);
        const ev = await readBattle(page.mainFrame());
        row.branch = verifyOrbital(ev);
        assert.deepEqual(ev.mounts, row.order.slice().reverse(), 'The game loaded the exact order');
        const sourceDigests = await page.evaluate(async probes => {
          const { fetchBinary } = await import('/js/vfs.js');
          return Promise.all(probes.map(async ({ path }) => {
            const bytes = await fetchBinary(path);
            if (!bytes) return null;
            const hash = await crypto.subtle.digest('SHA-256', bytes);
            return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
          }));
        }, files.probes);
        files.probes.forEach((p, i) => assert.equal(sourceDigests[i], p.sha256, `${p.path} must use Workshop winner ${p.winner}`));
        stage = 'image';
        const shot = join(out, row.key + '.png');
        const stats = imageStats(await page.locator('canvas:not(.overlay)').first().screenshot({ path: shot }));
        assert(stats.colors >= 200 && stats.stdDev >= 2, `Battle canvas is insufficiently detailed: ${JSON.stringify(stats)}`);
        assert.deepEqual(log.errors, [], 'Browser or shader errors');
        assert.deepEqual(log.fallbacks, [], 'Cinematic compositor fallback');
        Object.assign(row, { status: 'PASS', map: ev.map, edition: ev.edition, sample: ev.sample, units: ev.units, orbitalFrames: ev.orbitalFrames, shot, stats, probes: files.probes });
      } catch (error) {
        row.stage = stage;
        row.status = stage === 'preflight' || stage === 'mount' ? 'BLOCKED' : error.code === 'ERR_ASSERTION' ? 'FAIL' : 'NOT VERIFIED';
        row.reason = error.message.split('Call log:')[0].trim().slice(0, 450);
      } finally {
        if (context) await context.close();
        if (server) await server.close();
      }
      save();
      console.log(row.status, row.key, row.map || '', row.branch || '', row.reason || '');
    }
    const after = steamRevision(lib.roots);
    for (const row of summary.cases) if (row.order.some(id => revisions(lib.items.get(id)) !== after(lib.items.get(id)))) {
      row.status = 'NOT VERIFIED';
      row.reason = 'An installed Steam manifest changed during the test';
    }
    save();
    if (summary.cases.some(row => row.status !== 'PASS')) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
