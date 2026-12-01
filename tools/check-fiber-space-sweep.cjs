// Sample real Instant Battles using each mounted edition/Workshop order's own
// eligible map list. Uses ephemeral Universal playset servers and fresh browser
// contexts; never changes the installed game, saved collections or player data.
const assert = require('node:assert/strict');
const { mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { chromium } = require('playwright-core');
const { imageStats, listen, readBattle, verifyOrbital } = require('./check-fiber-mod-orbits.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

const count = Number(process.env.ORBIT_MAPS || 10);
const workers = Number(process.env.ORBIT_JOBS || 3);
const only = (process.env.ORBIT_MOUNTS || '').split(',').filter(Boolean);
assert(Number.isInteger(count) && count >= 1 && count <= 20, 'ORBIT_MAPS must be 1–20');
assert(Number.isInteger(workers) && workers >= 1 && workers <= 5, 'ORBIT_JOBS must be 1–5');
const bootTimeout = 90000;
const fastBoot = process.env.ORBIT_FAST_BOOT === '1';
const resume = process.env.ORBIT_RESUME ? JSON.parse(readFileSync(process.env.ORBIT_RESUME, 'utf8')) : null;

function sampleMaps(names, count) {
  const maps = [...new Map(names.map(name => [name.toUpperCase(), name])).values()].sort();
  const picked = [];
  // Keep shared control planets where available, then spread the remaining
  // sample across the exact filenames rather than choosing the first ten variants.
  for (const pattern of [/^_MP_SPACE_KUAT\.TED$/i, /abregado.*\.ted$/i, /hoth.*\.ted$/i]) {
    if (picked.length >= count) break;
    const name = maps.find(n => pattern.test(n));
    if (name && !picked.includes(name)) picked.push(name);
  }
  const other = maps.filter(m => !picked.includes(m));
  const fill = Math.min(other.length, count - picked.length);
  for (let i = 0; i < fill; i++) picked.push(other[Math.floor((i + 0.5) * other.length / fill)]);
  return picked;
}

async function client(context, url, edition, mapFile) {
  const page = await context.newPage();
  try {
    // Set only the same private draft the Instant Battle editor restores. The
    // game's own map eligibility and normal Launch button still apply.
    await page.addInitScript(({ edition, mapFile }) => {
      if (location.pathname !== '/play.html') return;
      if (edition === 'eaw') localStorage.setItem('swr.game', 'eaw');
      if (mapFile) localStorage.setItem('swr-instant-setup', JSON.stringify({ mapFile, turn: 0, budget: 8500, fog: false }));
      else localStorage.removeItem('swr-instant-setup');
    }, { edition, mapFile });
    const log = { errors: [], fallbacks: [] };
    listen(page, log);
    const launch = new URL(url);
    // Skip the optional prewarm only when requested. Models/shaders still have
    // to load and the live compositor must draw the real battle to pass.
    if (fastBoot && launch.pathname === '/play.html') {
      launch.searchParams.set('nowarm', '');
      launch.searchParams.set('preload', '96');
    }
    await page.goto(launch.href, { timeout: bootTimeout, waitUntil: 'domcontentloaded' });
    return { page, log };
  } catch (error) {
    await page.close();
    throw error;
  }
}

async function openBoard(page, mount) {
  const ui = page.frameLocator('#game');
  await ui.locator('[data-id="TITLE_PLAY"]:visible').first().waitFor({ timeout: bootTimeout });
  const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
  await frame.evaluate(id => {
    const host = document.querySelector('meta[name="swr-universal"]').content;
    parent.postMessage({ kind: 'universal-select', id, mode: 'instant' }, host);
  }, mount.key);
  const board = ui.locator(`.op-setup[data-profile="${mount.key}"]`);
  await board.getByRole('searchbox').waitFor({ timeout: bootTimeout });
  return { board, frame };
}

async function inventory(context, url, mount) {
  const { page } = await client(context, url, mount.edition);
  try {
    if (mount.mounted) {
      const { frame } = await openBoard(page, mount);
      const fields = await frame.evaluate(async id => {
        const { soloLibrary, battlefieldEntries } = await import('/js/game/solooperationlibrary.js');
        const { loadMapHeader } = await import('/js/ted.js');
        const fields = battlefieldEntries(await soloLibrary()).filter(row => row.p.id === id && row.domain === 'space');
        const checked = await Promise.all(fields.map(async ({ file, world }) => (await loadMapHeader(file))?.kind === 2 ? [file, world.name] : null));
        return checked.filter(Boolean);
      }, mount.key);
      mount.worlds = Object.fromEntries(fields);
      return fields.map(([file]) => file);
    }
    await page.locator('[data-id="TITLE_PLAY"]:visible').first().waitFor({ timeout: bootTimeout });
    return await page.evaluate(async () => (await (await import('/js/ted.js')).skirmishMaps()).space);
  } finally { await page.close(); }
}

async function play(context, url, mount, row, out) {
  const { page, log } = await client(context, url, mount.edition, row.map);
  try {
    row.stage = 'launch';
    let frame = page.mainFrame();
    if (mount.mounted) {
      const opened = await openBoard(page, mount);
      frame = opened.frame;
      await opened.board.getByRole('searchbox').fill(`${mount.worlds[row.map]} space`);
      await opened.board.locator(`[data-source="${mount.key}"][data-domain="space"][data-file=${JSON.stringify(row.map)}]`).first().click({ timeout: bootTimeout });
      await opened.board.locator('.op-go:enabled').click({ timeout: bootTimeout });
    } else {
      for (const id of ['TITLE_PLAY', 'IDC_INSTANT_BATTLE_BUTTON'])
        await page.locator(`[data-id="${id}"]:visible`).first().click({ timeout: bootTimeout });
      await page.locator('.ib-go:visible').click({ timeout: bootTimeout });
    }
    row.stage = 'battle';
    await frame.waitForFunction(() => window.game?.renderer?.draw && game.world?.time > 0.4 &&
      document.querySelector('#loading.hidden') && game.world.units?.some(u => u.player?.id >= 0 && u.model), null, { timeout: bootTimeout });
    await frame.evaluate(async () => {
      if (game.cine?.on) game.cine.stop();
      for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    });
    const ev = await readBattle(frame);
    assert.equal(ev.map.toUpperCase(), row.map.toUpperCase(), 'The battle is on the selected exact TED');
    assert.equal(ev.edition, mount.edition, 'Wrong game edition');
    assert.deepEqual(ev.mounts, mount.order.slice().reverse(), 'Wrong mounted source order');
    assert.deepEqual(ev.canvas, [840, 560], 'Bad canvas size');
    row.branch = verifyOrbital(ev);
    if (row.branch === 'planet') assert(ev.sample.atmosphere, 'Modeled planet did not draw Takram scattering');
    const next = await frame.evaluate(async () => {
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
      return { time: game.world.time, sample: game.renderer.fiberOrbital?.sample(), frames: game.renderer.fiberOrbital?.frames };
    });
    assert(next.frames > ev.orbitalFrames && next.time >= ev.time - 0.001, 'The mounted renderer must keep drawing');
    assert.match(next.sample.sky, /stars=9096\b/, 'Missing catalog sky');
    row.stage = 'image';
    const shot = join(out, `${mount.key}-${row.index}.png`);
    const stats = imageStats(await frame.locator('canvas:not(.overlay)').first().screenshot({ path: shot, timeout: 12000 }));
    assert(stats.colors >= 120 && stats.stdDev >= 2, `Blank or insufficient scene color: ${JSON.stringify(stats)}`);
    assert.deepEqual(log.errors, [], 'Browser or shader errors');
    assert.deepEqual(log.fallbacks, [], 'Renderer failed over to the authored draw');
    Object.assign(row, { status: 'PASS', units: ev.units, sample: ev.sample, orbitalFrames: ev.orbitalFrames, fastBoot, stats, shot });
  } catch (error) {
    row.status = error.code === 'ERR_ASSERTION' ? 'FAIL' : 'NOT VERIFIED';
    row.reason = String(error.message).split('Call log:')[0].trim().slice(0, 500);
    row.errors = log.errors.slice(0, 4);
    row.fallbacks = log.fallbacks.slice(0, 4);
    if (!page.isClosed()) {
      row.state = await page.evaluate(() => ({
        setup: window.game?.setup?.mapFile, time: window.game?.world?.time,
        load: document.querySelector('#loading:not(.hidden)')?.innerText.trim().slice(0, 200),
        menu: document.querySelector('.ib-go')?.textContent,
        message: document.querySelector('.ib-error')?.textContent
      })).catch(() => null);
    }
  } finally { await page.close(); }
}

async function main() {
  const [{ startGame }, { readLibrary }, { primaries, libraryHome, loadPack }, { steamRevision }] = await Promise.all([
    import('../server.mjs'), import('./workshop-library.mjs'), import('./universal-library.mjs'), import('./workshop-status.mjs')
  ]);
  const lib = readLibrary(), revision = steamRevision(lib.roots);
  assert(lib.game, 'The installed stock game is required');
  const catalogUrl = new URL(process.env.ORBIT_CATALOG_URL || 'http://127.0.0.1:8591/api/title-workshop/catalog');
  assert.equal(catalogUrl.hostname, '127.0.0.1');
  const resp = await fetch(catalogUrl);
  assert(resp.ok, `Local catalog HTTP ${resp.status}`);
  const catalog = await resp.json();
  const mounts = [
    { key: 'eaw', name: 'Empire at War', edition: 'eaw', order: [] },
    { key: 'foc', name: 'Forces of Corruption', edition: 'foc', order: [] },
    ...Array.from(primaries, ([key, name]) => ({ key, name, edition: 'foc', order: [key], packed: true, mounted: ['1397421866', '3387971722'].includes(key) })),
    ...catalog.collections.filter(c => c.order.length > 1).map(c => ({ key: 'collection-' + c.primary, name: c.name + ' (saved collection)', edition: 'foc', order: c.order, problem: c.problem }))
  ].filter(m => !only.length || only.includes(m.key));
  assert(mounts.length, 'No mounts selected');
  const out = mkdtempSync(join(tmpdir(), 'ew-fiber-space-sweep-'));
  console.log('Evidence:', out);
  let next = 0;
  const report = { sampleSize: count, route: 'isolated Universal playset game server, real Instant Battle UI', mounts };
  const save = () => writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
  report.browser = browser.version();
  save();
  try {
    await Promise.all(Array.from({ length: Math.min(workers, mounts.length) }, async () => {
      while (next < mounts.length) {
        const mount = mounts[next++];
        let server, context;
        try {
          if (mount.problem) throw Error(mount.problem);
          const folders = mount.order.map(id => {
            const item = lib.items.get(id);
            assert(item && !lib.ambiguous.has(id), `Missing or ambiguous Workshop item: ${id}`);
            return item.folder;
          });
          mount.revisions = mount.order.map(id => [id, revision(lib.items.get(id))]);
          const pack = mount.packed ? loadPack(libraryHome(), mount.key, folders[0]) : undefined;
          mount.packRevision = pack?.revision;
          if (!mount.mounted) server = await startGame(lib.game, pack ? [] : folders.reverse(), { port: 0, universalPlayset: true, pack });
          context = await browser.newContext({ viewport: { width: 840, height: 560 }, serviceWorkers: 'block' });
          if (mount.mounted) await useCheckout(context, { fiber: true });
          const url = server?.url || 'http://127.0.0.1:8590/';
          const names = await inventory(context, url, mount);
          mount.eligible = new Set(names.map(n => n.toUpperCase())).size;
          const prior = resume?.mounts?.find(m => m.key === mount.key && m.edition === mount.edition &&
            JSON.stringify(m.revisions) === JSON.stringify(mount.revisions) && m.packRevision === mount.packRevision);
          const previous = new Map((prior?.maps || []).filter(r => r.status === 'PASS').map(r => [r.map.toUpperCase(), r]));
          mount.maps = sampleMaps(names, count).map((map, i) => previous.get(map.toUpperCase()) || { map, index: i + 1, status: 'NOT RUN' });
          console.log('START', mount.key, `${mount.maps.length}/${mount.eligible} eligible`);
          save();
          for (const row of mount.maps) {
            if (row.status === 'PASS') continue;
            try { await play(context, url, mount, row, out); }
            catch (error) { Object.assign(row, { status: 'NOT VERIFIED', reason: String(error.message).slice(0, 400) }); }
            console.log(row.status, mount.key, row.map, row.branch || '', row.reason || '');
            save();
          }
        } catch (error) {
          mount.blocked = error.message.split('Call log:')[0].trim().slice(0, 400);
          console.log('BLOCKED', mount.key, mount.blocked);
        } finally {
          if (context) await context.close();
          if (server) await server.close();
          save();
        }
      }
    }));
  } finally { await browser.close(); }
  const after = steamRevision(lib.roots);
  for (const mount of mounts) if (mount.revisions?.some(([id, manifest]) => after(lib.items.get(id)) !== manifest)) {
    for (const row of mount.maps || []) row.status = 'NOT VERIFIED';
    mount.blocked = 'Installed revision changed during the sweep';
  }
  save();
  console.table(mounts.map(m => ({ name: m.name, eligible: m.eligible, sampled: m.maps?.length || 0, passed: m.maps?.filter(r => r.status === 'PASS').length || 0, blocked: m.blocked || '' })));
  if (mounts.some(m => m.blocked || !m.maps?.length || m.maps.some(r => r.status !== 'PASS'))) process.exitCode = 1;
}
main().catch(error => { console.error(error); process.exitCode = 1; });
