// Sample real battles using each mounted edition/Workshop order's own eligible
// map list. Default: space Instant Battle. ORBIT_DOMAIN=land: land Instant Battle
// through Universal, and land Skirmish for standalone Workshop playsets.
// Uses fresh browser contexts; never changes installed assets or player saves.
const assert = require('node:assert/strict');
const { mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { launchBrave } = require('./brave-browser.cjs');
const { PNG } = require('pngjs');
const { imageStats, listen, readBattle, verifyOrbital } = require('./check-fiber-mod-orbits.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');
const { observeReveal, readReveal, checkReveal } = require('./remaster/first-battlefield.cjs');

const count = Number(process.env.ORBIT_MAPS || 10);
const workers = Number(process.env.ORBIT_JOBS || 3);
const only = (process.env.ORBIT_MOUNTS || '').split(',').filter(Boolean);
const domain = process.env.ORBIT_DOMAIN || 'space';
const exactMap = process.env.ORBIT_MAP;
const physics = process.env.ORBIT_PHYSICS === '1';
const includeAddons = process.env.ORBIT_ADDONS === '1';
const mountedUrl = new URL(process.env.ORBIT_BASE_URL || 'http://127.0.0.1:8590/');
assert.equal(mountedUrl.hostname, '127.0.0.1', 'Use a local mounted Universal host');
const built = process.argv.includes('--built');
if (built) assert(process.env.ORBIT_BASE_URL, 'Point ORBIT_BASE_URL at a Universal server launched with --built');
assert(['land', 'space'].includes(domain), 'ORBIT_DOMAIN must be land or space');
const expectRemaster = process.argv.includes('--expect-remaster');
if (expectRemaster) assert(domain === 'land' && exactMap, 'Pin the released land map with ORBIT_MAP');
assert(Number.isInteger(count) && count >= 1 && count <= 20, 'ORBIT_MAPS must be 1–20');
assert(Number.isInteger(workers) && workers >= 1 && workers <= 5, 'ORBIT_JOBS must be 1–5');
const bootTimeout = Number(process.env.ORBIT_TIMEOUT || 90000);
assert(Number.isInteger(bootTimeout) && bootTimeout > 0, 'ORBIT_TIMEOUT must be positive milliseconds');
const fastBoot = process.env.ORBIT_FAST_BOOT === '1';
const resume = process.env.ORBIT_RESUME ? JSON.parse(readFileSync(process.env.ORBIT_RESUME, 'utf8')) : null;

function sampleMaps(names, count) {
  const maps = [...new Map(names.map(name => [name.toUpperCase(), name])).values()].sort();
  const picked = [];
  // Keep shared control planets where available, then spread the remaining
  // sample across the exact filenames rather than choosing the first ten variants.
  if (exactMap) return maps.filter(name => name.toUpperCase() === exactMap.toUpperCase());
  const controls = domain === 'land' ? [/^_MP_LAND_ENDOR\.TED$/i, /tatooine/i, /hoth/i] : [/^_MP_SPACE_KUAT\.TED$/i, /abregado/i, /hoth/i];
  for (const pattern of controls) {
    if (picked.length >= count) break;
    const name = maps.find(n => pattern.test(n));
    if (name && !picked.includes(name)) picked.push(name);
  }
  const other = maps.filter(m => !picked.includes(m));
  const fill = Math.min(other.length, count - picked.length);
  for (let i = 0; i < fill; i++) picked.push(other[Math.floor((i + 0.5) * other.length / fill)]);
  return picked;
}

async function client(context, url, edition, mapFile, custom = false) {
  const page = await context.newPage();
  try {
    // Set only the same private draft the Instant Battle editor restores. The
    // game's own map eligibility and normal Launch button still apply.
    await page.addInitScript(({ edition, mapFile, domain, custom }) => {
      if (location.pathname !== '/play.html') return;
      if (edition === 'eaw') localStorage.setItem('swr.game', 'eaw');
      if (mapFile && domain === 'land')
        localStorage.setItem('swr-skirmish-setup', JSON.stringify({ mapFile, mode: 'land', custom, fog: false }));
      else if (mapFile)
        localStorage.setItem('swr-instant-setup', JSON.stringify({ mapFile, turn: 0, budget: 8500, fog: false }));
    }, { edition, mapFile, domain, custom });
    if (expectRemaster && mapFile) await page.addInitScript(observeReveal);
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

async function openBoard(page, mount, map) {
  const ui = page.frameLocator('#game');
  await ui.locator('[data-id="TITLE_PLAY"]:visible').first().waitFor({ timeout: bootTimeout });
  const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
  const source = mount.order[0] || 'stock';
  if (map) {
    // This is the same exact-field handoff used when the picker opens another
    // source. It also works for variants below the virtual list viewport.
    const { world, name } = mount.fields[map];
    await frame.evaluate(({ source, world, name, map }) => {
      const host = document.querySelector('meta[name="swr-universal"]').content;
      parent.postMessage({ kind: 'universal-field', id: source, mode: 'instant', domain: 'land', world, file: map, query: `${name} land` }, host);
    }, { source, world, name, map });
  } else if (source === 'stock') {
    for (const id of ['TITLE_PLAY', 'IDC_INSTANT_BATTLE_BUTTON'])
      await ui.locator(`[data-id="${id}"]:visible`).first().click({ timeout: bootTimeout });
  } else {
    await frame.evaluate(id => {
      const host = document.querySelector('meta[name="swr-universal"]').content;
      parent.postMessage({ kind: 'universal-select', id, mode: 'instant' }, host);
    }, source);
  }
  const board = ui.locator(`.op-setup[data-profile="${source}"]`);
  await board.getByRole('searchbox').waitFor({ timeout: bootTimeout });
  return { board, frame: page.frames().find(f => f.parentFrame() === page.mainFrame()), source };
}

async function inventory(context, url, mount) {
  const { page } = await client(context, url, mount.edition);
  try {
    if (mount.mounted) {
      const { frame, source } = await openBoard(page, mount);
      const fields = await frame.evaluate(async ({ source, domain }) => {
        const { soloLibrary, battlefieldEntries } = await import('/js/game/solooperationlibrary.js');
        const { loadMapHeader } = await import('/js/ted.js');
        const fields = battlefieldEntries(await soloLibrary()).filter(row => row.p.id === source && row.domain === domain);
        const kind = domain === 'land' ? 1 : 2;
        const checked = await Promise.all(fields.map(async ({ file, world }) => (await loadMapHeader(file))?.kind === kind ? [file, { world: world.id, name: world.name }] : null));
        return checked.filter(Boolean);
      }, { source, domain });
      mount.fields = Object.fromEntries(fields);
      return fields.map(([file]) => file);
    }
    await page.locator('[data-id="TITLE_PLAY"]:visible').first().waitFor({ timeout: bootTimeout });
    const maps = await page.evaluate(async () => (await import('/js/ted.js')).skirmishMaps());
    if (domain === 'land') mount.customLand = maps.custom.land;
    return domain === 'land' ? [...maps.land, ...mount.customLand] : maps.space;
  } finally { await page.close(); }
}

// A sky or HUD can make a terrain-less frame look nonblank. Require the land
// mesh to reach the native draw on the player's camera with a nonempty range.
async function readGround(frame) {
  return frame.evaluate(async () => {
    const { loadContent } = await import('/js/content.js');
    const { ground, world, scene, camera, renderer, setup } = game;
    const direct = renderer.renderBufferDirect;
    const before = renderer.fiberFrames;
    let groundTriangles = 0;
    renderer.renderBufferDirect = function (c, s, geom, mat, obj, group) {
      const watch = (obj === ground || obj.parent === ground) && c === camera && s === scene;
      const beforeDraw = this.info.render.triangles;
      const result = direct.call(this, c, s, geom, mat, obj, group);
      if (watch) groundTriangles += this.info.render.triangles - beforeDraw;
      return result;
    };
    try {
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    } finally {
      renderer.renderBufferDirect = direct;
    }
    const content = await loadContent();
    return {
      map: setup.mapFile, edition: content.edition, mounts: content.mods.map(m => m.workshop),
      units: world.units.length, size: world.terrain?.size, fiber: renderer.isFiberRenderer === true,
      frames: renderer.fiberFrames - before, groundTriangles
    };
  });
}

async function openLandSkirmish(page) {
  for (const id of ['TITLE_PLAY', 'IDC_SKIRMISH_GAMES_BUTTON', 'IDC_SKIRMISH_START_GAME_BUTTON'])
    await page.locator(`[data-id="${id}"]:visible`).first().click({ timeout: bootTimeout });
}

async function selectBattlefield(board, source, world, map) {
  await board.getByRole('searchbox').fill(`${world} ${domain}`);
  const leaf = board.locator(`[data-source="${source}"][data-domain="${domain}"][data-file=${JSON.stringify(map)} i]`).first();
  if (!(await leaf.isVisible())) {
    const list = board.locator('.op-field-index');
    await list.locator('.op-field-parent').first().waitFor({ timeout: 10000 });
    // The list is virtualized. Step through the rendered viewport until the
    // pinned variant (not just any battlefield in the group) is selectable.
    for (let i = 0; i < 60 && !(await leaf.isVisible()); i++) {
      const advanced = await list.evaluate(el => {
        const previous = el.scrollTop;
        el.scrollTop += el.clientHeight * 0.75;
        return el.scrollTop > previous;
      });
      if (!advanced) break;
      await list.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    }
  }
  await leaf.click({ timeout: 10000 });
  await board.locator('.op-go:enabled').click({ timeout: 20000 });
}

async function groundPixels(frame, canvas, withGround) {
  const wasVisible = await frame.evaluate(() => {
    const prior = game.ground.visible;
    game.ground.visible = false;
    return prior;
  });
  let hidden;
  try {
    await frame.evaluate(async () => {
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    });
    hidden = PNG.sync.read(await canvas.screenshot({ timeout: 12000 }));
  } finally {
    await frame.evaluate(visible => { game.ground.visible = visible; }, wasVisible);
  }
  const { width, height, data } = PNG.sync.read(withGround);
  assert.deepEqual([hidden.width, hidden.height], [width, height], 'Canvas changed size during visibility probe');
  let changed = 0, count = 0;
  // The central tactical view excludes the HUD, minimap, and border.
  for (let y = Math.floor(height * 0.22); y < height * 0.63; y += 3)
    for (let x = Math.floor(width * 0.25); x < width * 0.75; x += 3) {
      const i = (y * width + x) * 4;
      if ([0, 1, 2].some(c => Math.abs(data[i + c] - hidden.data[i + c]) > 12)) changed++;
      count++;
    }
  return changed / count;
}

async function livePhysics(frame) {
  const start = await frame.evaluate(() => ({ time: game.world.time, frame: game.mirror?.arrivedAt ?? null }));
  await frame.waitForFunction(({ time, frame }) => game.world.time > time + 0.05 &&
    (frame === null || game.mirror?.arrivedAt > frame), start, { timeout: bootTimeout, polling: 250 });
  const result = await frame.evaluate(async () => {
    const { motionRule } = await import('/js/game/battle-physics.js');
    const { world, setup, mirror } = game;
    const layer = setup.mode === 'land' ? game.vehicleWrecks : game.renderer.spaceWrecks;
    return {
      time: world.time,
      expected: motionRule(setup),
      rule: mirror?.battlePhysicsRule ?? world.battlePhysicsRule,
      authority: mirror ? 'worker' : 'page',
      collision: mirror ? mirror.ready && mirror.ramRule === 1 : !!world.ramImpacts && !!world.weaponCasts,
      groundTravel: setup.mode !== 'land' || !!world.ramImpacts?.terrain,
      engine: layer?.R.version(),
      separateWreckWorld: !!layer?.world && layer.world !== world
    };
  });
  return { ...result, advanced: result.time - start.time };
}

async function play(context, url, mount, row, out) {
  const { page, log } = await client(context, url, mount.edition, row.map, mount.customLand?.includes(row.map));
  const forbidden = new Set();
  page.on('response', response => {
    if (response.status() === 403) forbidden.add(new URL(response.url()).pathname);
  });
  page.on('console', m => {
    if (/land load:|failed to start|TypeError:|terrain.*error/i.test(m.text()) && log.errors.length < 12)
      log.errors.push(m.text().slice(0, 300));
  });
  let frame = page.mainFrame();
  try {
    row.stage = 'launch';
    if (mount.mounted) {
      const handoff = domain === 'land' && mount.order.length > 0;
      const opened = await openBoard(page, mount, handoff ? row.map : null);
      frame = opened.frame;
      if (handoff) await opened.board.locator('.op-go:enabled').click({ timeout: bootTimeout });
      else await selectBattlefield(opened.board, opened.source, mount.fields[row.map].name, row.map);
    } else if (domain === 'land') {
      await openLandSkirmish(page);
    } else {
      for (const id of ['TITLE_PLAY', 'IDC_INSTANT_BATTLE_BUTTON'])
        await page.locator(`[data-id="${id}"]:visible`).first().click({ timeout: bootTimeout });
      await page.locator('.ib-go:visible').click({ timeout: bootTimeout });
    }
    row.stage = 'battle';
    await frame.waitForFunction(domain => {
      const g = window.game;
      if (!g?.world || !document.querySelector('#loading.hidden')) return false;
      return domain === 'land'
        ? g.ground && g.renderer?.fiberFrames > 0
        : g.renderer?.draw && g.world.time > 0.4 && g.world.units?.some(u => u.model);
    }, domain, { timeout: bootTimeout, polling: 250 });
    await frame.evaluate(async () => {
      if (game.cine?.on) game.cine.stop();
      for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    });
    const ev = domain === 'land' ? await readGround(frame) : await readBattle(frame);
    if (domain === 'land') row.draw = ev;
    if (expectRemaster) {
      row.firstVisible = await readReveal(frame.locator('body'));
      checkReveal(row.firstVisible, { file: row.map, mode: 'remaster', backend: 'webgl', width: 2048 });
    }
    assert.equal(ev.map.toUpperCase(), row.map.toUpperCase(), 'The battle is on the selected exact TED');
    assert.equal(ev.edition, mount.edition, 'Wrong game edition');
    assert.deepEqual(ev.mounts, mount.order.slice().reverse(), 'Wrong mounted source order');
    if (domain === 'land') {
      assert(ev.fiber && ev.frames > 0, 'Fiber must draw advancing land frames');
      assert(ev.size > 1, 'Missing terrain surface data');
    } else {
      assert.deepEqual(ev.canvas, [840, 560], 'Bad canvas size');
      row.branch = verifyOrbital(ev);
      if (row.branch === 'planet') assert(ev.sample.atmosphere, 'Modeled planet did not draw Takram scattering');
      const next = await frame.evaluate(async () => {
        for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
        return { time: game.world.time, sample: game.renderer.fiberOrbital?.sample(), frames: game.renderer.fiberOrbital?.frames };
      });
      assert(next.frames > ev.orbitalFrames && next.time >= ev.time - 0.001, 'The mounted renderer must keep drawing');
      assert.match(next.sample.sky, /stars=9096\b/, 'Missing catalog sky');
    }
    if (physics) {
      row.stage = 'physics';
      row.physics = await livePhysics(frame);
      const r = row.physics;
      assert(r.expected > 0 && r.rule === r.expected && r.collision && r.groundTravel && r.advanced > 0,
        `Battle did not advance under the current physics rule: ${JSON.stringify(r)}`);
      assert.equal(r.engine, '0.17.3', 'Mounted Rapier version');
      assert(r.separateWreckWorld, 'Expected the live battle to have a separate wreck simulation');
    }
    row.stage = 'image';
    const shot = join(out, `${mount.key}-${row.index}.png`);
    const canvas = frame.locator('canvas:not(.overlay)').first();
    if (domain === 'land') await frame.evaluate(() => { game.paused = true; });
    const image = await canvas.screenshot({ path: shot, timeout: 12000 });
    row.shot = shot;
    const stats = imageStats(image);
    if (domain === 'land') {
      row.groundPixelShare = await groundPixels(frame, canvas, image);
      assert(row.groundPixelShare > 0.08, `Terrain did not visibly paint the tactical view (${(row.groundPixelShare * 100).toFixed(1)}% changed)`);
      assert(ev.groundTriangles > 0, 'Terrain did not reach the native draw');
    }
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
      row.state = await frame.evaluate(() => ({
        setup: window.game?.setup?.mapFile, time: window.game?.world?.time,
        ground: !!window.game?.ground, units: window.game?.world?.units?.length,
        fiberFrames: window.game?.renderer?.fiberFrames, warming: window.game?.warming, paused: window.game?.paused,
        load: document.querySelector('#loading:not(.hidden)')?.innerText.trim().slice(0, 200),
        menu: document.querySelector('.ib-go')?.textContent,
        message: document.querySelector('.op-status, .ib-error')?.textContent,
        search: document.querySelector('.op-search')?.value,
        fields: Array.from(document.querySelectorAll('.op-field-leaf[data-file]'), n => [n.dataset.source, n.dataset.file]).slice(0, 12)
      })).catch(() => null);
    }
  } finally {
    if (forbidden.size) row.forbidden = [...forbidden];
    await page.close();
  }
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
  const addonMounts = [];
  if (includeAddons) for (const { primary, order, disabled, problem } of catalog.collections) {
    for (const id of disabled) addonMounts.push({ key: id, name: `${catalog.mods.find(m => m.id === id)?.name || id} (test with saved collection)`, edition: 'foc', order: [id, ...order], problem });
    // The saved Fall order masks this add-on; also exercise it with only its parent.
    const masked = '3451902172';
    if (order.includes(masked)) addonMounts.push({ key: masked, name: `${catalog.mods.find(m => m.id === masked)?.name || masked} (unmasked)`, edition: 'foc', order: [masked, primary], problem });
  }
  const mounts = [
    { key: 'eaw', name: 'Empire at War', edition: 'eaw', order: [] },
    { key: 'foc', name: 'Forces of Corruption', edition: 'foc', order: [] },
    ...Array.from(primaries, ([key, name]) => ({ key, name, edition: 'foc', order: [key], packed: true, mounted: ['1397421866', '3387971722'].includes(key) })),
    ...catalog.collections.filter(c => c.order.length > 1).map(c => ({ key: 'collection-' + c.primary, name: c.name + ' (saved collection)', edition: 'foc', order: c.order, problem: c.problem })),
    ...addonMounts
  ].filter(m => !only.length || only.includes(m.key));
  if (domain === 'land') for (const mount of mounts) mount.mounted = mount.order.length <= 1;
  assert(mounts.length, 'No mounts selected');
  const out = mkdtempSync(join(tmpdir(), `ew-fiber-${domain}-sweep-`));
  console.log('Evidence:', out);
  let next = 0;
  const report = { domain, sampleSize: count, exactMap, physics, built, expectRemaster, route: 'Mounted Universal or isolated playset game server, real battle UI', mounts };
  const save = () => writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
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
          if (mount.mounted && !built) await useCheckout(context, { fiber: true });
          const url = server ? new URL(fastBoot ? 'play.html' : '', server.url).href : mountedUrl.href;
          const names = await inventory(context, url, mount);
          mount.eligible = new Set(names.map(n => n.toUpperCase())).size;
          const selected = sampleMaps(names, count);
          if (!selected.length) throw Error(exactMap ? `Map not eligible on this route: ${exactMap}` : `No eligible ${domain} battlefields on this route`);
          const prior = (resume?.domain || 'space') === domain && !!resume?.built === built && !!resume?.physics === physics &&
            !!resume?.expectRemaster === expectRemaster && resume?.mounts?.find(m => m.key === mount.key && m.edition === mount.edition &&
            JSON.stringify(m.revisions) === JSON.stringify(mount.revisions) && m.packRevision === mount.packRevision);
          const previous = new Map((prior?.maps || []).filter(r => r.status === 'PASS' &&
            (domain !== 'land' || r.groundPixelShare > 0.08 && r.draw?.groundTriangles > 0)).map(r => [r.map.toUpperCase(), r]));
          mount.maps = selected.map((map, i) => previous.get(map.toUpperCase()) || { map, index: i + 1, status: 'NOT RUN' });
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
