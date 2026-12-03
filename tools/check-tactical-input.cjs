// Mounted keyboard acceptance for real skirmishes. No saves or unit positions are changed.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

const cases = {
  land: { search: 'Tatooine Forces of Corruption land', map: '_MP_LAND_TATOOINE.TED', source: 'stock', mode: 'land' },
  space: { search: 'Kuat Forces of Corruption space', map: '_MP_SPACE_KUAT.TED', source: 'stock', mode: 'space' },
  fall: { search: 'Kuat Fall of the Republic space', map: '_MOD_SPACE_KUAT_OCEANFOREST_01_LOW_SHIPYARD_RING_AN.ted', source: '1976399102', mode: 'space' }
};
const requested = process.argv.slice(2);
const keys = requested.length ? requested : ['land', 'space'];
const base = process.env.BASE_URL || 'http://127.0.0.1:8590/';

async function run(browser, { mode, search, map, source }) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors = [];
  try {
    if (!process.env.BASE_URL) await useCheckout(page, { fiber: true });
    page.setDefaultTimeout(45000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    const ui = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON'])
      await ui.locator(`[data-id="${id}"]:visible`).click();
    const setup = ui.locator('.op-setup');
    await setup.getByRole('searchbox', { name: 'Search battlefields' }).fill(search);
    await setup.locator(`[data-source="${source}"][data-domain="${mode}"][data-file="${map}" i]`).first().click();
    await ui.locator(`.op-setup[data-profile="${source}"] .op-go:enabled`).click();
    const frame = await page.locator('#game').elementHandle().then(el => el.contentFrame());
    await frame.waitForFunction(() => window.game?.world?.time > 0.5 && !game.controlsLocked && !game.cine.on && !document.querySelector('.battle-plate'), null, { timeout: 90000 });
    const pin = await frame.evaluate(async () => ({
      map: game.setup.mapFile, mode: game.setup.mode, content: document.querySelector('meta[name="swr-still-scope"]')?.content,
      edition: (await import('/js/edition.js')).edition(),
      renderer: game.setup.mode === 'land' ? game.renderer.isFiberRenderer : game.renderer.renderer.isFiberRenderer
    }));
    assert.equal(pin.map.toUpperCase(), map.toUpperCase());
    assert.equal(pin.mode, mode);
    assert.match(pin.content, new RegExp(`^${source}:`));
    assert.equal(pin.edition, 'foc');
    assert(pin.renderer, 'expected mounted Fiber');
    const key = k => page.keyboard.press(k);
    if (mode === 'land') {
      const selection = () => frame.evaluate(() => game.ui.selection.map(q => q.id));
      await key('Control+a');
      const before = await selection();
      assert.deepEqual(before, [18, 19, 20, 21], 'the pinned Tatooine opening is four Stormtrooper squads');
      await key('Control+1');
      const point = await frame.evaluate(() => {
        for (let y = 100; y < 500; y += 12) for (let x = 360; x < 940; x += 12) {
          if (document.elementFromPoint(x, y) !== game.renderer.domElement || game.unitAt(x, y)) continue;
          const ground = game.groundAt(x, y);
          if (ground && !game.ui.padAt(ground.x, ground.y)) return { x, y };
        }
      });
      assert(point, 'the camera must show some empty field');
      const box = await page.locator('#game').boundingBox();
      await page.mouse.click(box.x + point.x, box.y + point.y);
      assert.deepEqual(await selection(), []);
      await key('1');
      assert.deepEqual(await selection(), before, 'recall the same four squads after deselecting');
      const rate = () => frame.evaluate(() => game.speed);
      assert.equal(await rate(), 1);
      await key('NumpadAdd');
      assert.equal(await rate(), 2);
      await key('Minus');
      assert.equal(await rate(), 1);
    } else {
      const state = () => frame.evaluate(() => ({ menu: game.menus.open, hid: document.body.classList.contains('hud-hidden'), cine: game.cine.on }));
      await key('Escape');
      await ui.locator('[data-id="IDC_INGAME_OPTIONS"]:visible').waitFor();
      // Test a press outside any specific menu action; an active button may use Space normally.
      await frame.evaluate(() => document.activeElement.blur());
      await key('h');
      assert.deepEqual(await state(), { menu: true, hid: false, cine: false });
      await key('Space');
      assert.deepEqual(await state(), { menu: true, hid: false, cine: false });
      await key('Escape');
      assert.deepEqual(await state(), { menu: false, hid: false, cine: false });
      await key('h');
      assert.equal((await state()).hid, true, 'shortcut still works with the menu closed');
      await key('h');
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${source} / ${map}: ${mode === 'land' ? 'control-group recall and speed keys' : 'menu blocks battle keys; one Escape resumes'}`);
  } finally {
    await page.close();
  }
}

(async () => {
  for (const which of keys) {
    assert(cases[which], `Unknown case ${which} (use land, space or fall)`);
    for (let repeat = 0; repeat < 2; repeat++) {
      const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
      try { await run(browser, cases[which]); }
      finally { await browser.close(); }
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
