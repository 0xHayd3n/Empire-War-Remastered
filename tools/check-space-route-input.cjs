// Stock Kuat, through mounted Universal. --built tests the launcher’s served bundle.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

async function run(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  try {
    page.setDefaultTimeout(25000);
    if (!process.argv.includes('--built')) await useCheckout(page, { fiber: true });
    const base = process.env.BASE_URL || 'http://127.0.0.1:8590/';
    for (let attempt = 0; ; ++attempt) {
      try { await page.goto(base, { waitUntil: 'commit', timeout: 12000 }); break; }
      catch (error) { if (attempt >= 2) throw error; }
    }
    const ui = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON'])
      await ui.locator(`[data-id="${id}"]:visible`).click();
    const setup = ui.locator('.op-setup');
    await setup.getByRole('searchbox', { name: 'Search battlefields' }).fill('Kuat Forces of Corruption space');
    await setup.locator('[data-source="stock"][data-domain="space"][data-file="_MP_SPACE_KUAT.TED" i]').first().click();
    await setup.locator('.op-go:enabled').click();
    const frame = await page.locator('#game').elementHandle().then(el => el.contentFrame());
    await frame.waitForFunction(() => window.game?.world?.time > 1 && !game.controlsLocked && !game.cine.on && !document.querySelector('.battle-plate'), null, { timeout: 90000 });
    const pin = await frame.evaluate(async () => ({
      map: game.map.file, edition: (await import('/js/edition.js')).edition(),
      profile: document.querySelector('meta[name="swr-still-scope"]')?.content,
      fiber: game.renderer.renderer.isFiberRenderer, worker: !!game.mirror, seed: game.setup.seed
    }));
    assert.equal(pin.map.toUpperCase(), '_MP_SPACE_KUAT.TED');
    assert.deepEqual([pin.edition, pin.profile, pin.fiber, pin.worker], ['foc', 'stock:stock', true, true]);
    console.log('Ready', JSON.stringify(pin));
    const box = await page.locator('#game').boundingBox();
    const click = ({ x, y }, button = 'left') => page.mouse.click(box.x + x, box.y + y, { button });
    const press = key => page.keyboard.press(key);
    const focusOn = locator => locator.evaluate(el => el === document.activeElement);

    // Select the starting station so the incorrect shortcut would enter tracking mode.
    await click({ x: 450, y: 320 });
    assert(await frame.evaluate(() => game.ui.selection[0]?.isStation));
    await press('Pause');
    const planner = ui.locator('.tactical-plan > summary');
    await planner.waitFor();
    await planner.press('Space');
    assert.deepEqual(await planner.evaluate(el => [el.parentElement.open, game.paused, !!game.ui.track?.on, game.cine.on, el === document.activeElement]),
      [true, true, false, false, true]);
    await press('Enter');
    assert(!(await planner.evaluate(el => el.parentElement.open)));
    await press('Pause');
    await frame.waitForFunction(() => !game.paused);
    console.log('PASS planner Space and Enter activate the disclosure; Pause still resumes');

    // Pin selection only; every route change below is an actual pointer or keyboard command.
    await frame.waitForFunction(() => game.world.selectables().some(u => u.player === game.human && u.type.name === 'TIE_Interceptor_Squadron' && !u.hyper));
    const points = await frame.evaluate(() => {
      const { renderer, ui } = game;
      const u = game.world.selectables().find(u => u.player === game.human && u.type.name === 'TIE_Interceptor_Squadron' && !u.hyper);
      ui.select([u]);
      const found = [];
      for (let y = 100; y < 625; y += 35) for (let x = 350; x < 970; x += 39) {
        if (document.elementFromPoint(x, y) !== renderer.dom || ui.pick(x, y)) continue;
        const at = renderer.pickGround(x, y);
        if (at && Math.hypot(at.x - u.x, at.y - u.y) > 500) found.push({ x, y });
      }
      return [found[1], found[Math.floor(found.length / 2)], found.at(-1)];
    });
    assert(points.every(Boolean), 'expected three unobstructed ground points');
    const waitQueue = n => frame.waitForFunction(n => (game.ui.selection[0]?.queue?.length || 0) === n, n);
    const route = () => frame.evaluate(() => {
      const u = game.ui.selection[0], point = o => [o.kind, o.x, o.y];
      return { active: point(u.order), queued: (u.queue || []).map(point) };
    });
    await click(points[0], 'right');
    await page.keyboard.down('Shift');
    try { await click(points[1], 'right'); await click(points[2], 'right'); }
    finally { await page.keyboard.up('Shift'); }
    await waitQueue(2);
    const original = await route();

    const hud = ui.locator('.tactical-desk');
    const tactical = hud.locator(':scope > summary');
    const waypoints = hud.locator(':scope details > summary').filter({ hasText: 'Edit queued waypoints' });
    await tactical.click();
    await waypoints.click();
    const remove = hud.getByRole('button', { name: 'Remove', exact: true });
    await remove.first().press('Enter');
    await waitQueue(1);
    assert.deepEqual(await route(), { active: original.active, queued: original.queued.slice(1) });
    await frame.waitForFunction(() => document.activeElement?.closest('.tactical-desk li') && document.activeElement.textContent === 'Remove');
    assert(await focusOn(remove));
    await press('Enter');
    await waitQueue(0);
    await frame.waitForFunction(() => document.activeElement?.textContent === 'Edit queued waypoints');
    assert(await focusOn(waypoints));
    console.log('PASS removing waypoints retains focus on the next Remove, then the empty editor disclosure');
    await tactical.click();

    const minimap = ui.locator('#minimap');
    const target = async (fx, fy) => minimap.evaluate((el, { fx, fy }) => {
      const r = el.getBoundingClientRect(), x = r.left + r.width * fx, y = r.top + r.height * fy;
      return el.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
    }, { fx, fy });
    await page.keyboard.down('Shift');
    try { await click(points[1], 'right'); }
    finally { await page.keyboard.up('Shift'); }
    await waitQueue(1);
    const before = await route();
    const append = await target(0.68, 0.42), replace = await target(0.50, 0.25);
    assert(append && replace, 'minimap order must hit the minimap itself');
    await page.keyboard.down('Shift');
    try { await click(append, 'right'); }
    finally { await page.keyboard.up('Shift'); }
    await waitQueue(2);
    const after = await route();
    assert.deepEqual(after.active, before.active);
    assert.deepEqual(after.queued[0], before.queued[0]);
    assert.notDeepEqual(after.queued[1], before.queued[0]);
    await click(replace, 'right');
    await waitQueue(0);
    assert.notDeepEqual((await route()).active, before.active);
    console.log('PASS minimap Shift-right-click appends; unmodified right-click still replaces');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally { await page.close(); }
}

(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader', '--no-proxy-server'] });
  try { await run(browser); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
