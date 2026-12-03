// Real Universal skirmish and deployment controls, with disposable preferences.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');
const HOST = process.env.BASE_URL || 'http://127.0.0.1:8590/';
const maps = { Kuat: '_Land_Planet_Kuat_02.ted', Tatooine: '_MP_LAND_TATOOINE.TED' };

async function run(browser, mode, world) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  try {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(30000);
    if (!process.env.BASE_URL) await useCheckout(page, { fiber: true });
    await page.goto(HOST);
    const ui = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON'])
      await ui.locator(`[data-id="${id}"]:visible`).click();
    const board = ui.locator('.op-setup');
    await board.getByRole('searchbox').fill(`${world} Forces of Corruption land`);
    await board.locator(`[data-source="stock"][data-file="${maps[world]}" i]`).first().click();
    if (mode === 'original') await board.evaluate(() => localStorage.setItem('swr-shooter-settings', JSON.stringify({ deployUI: 'original' })));
    await board.getByRole('tab', { name: 'Settings', exact: true }).click();
    await board.getByLabel('Play this match in Battlefront mode').check();
    await board.locator('.op-go:enabled').click();
    const deploy = ui.locator('.sh-deploy:visible');
    const error = ui.getByText(/Failed to start:/);
    await deploy.or(error).first().waitFor({ timeout: 85000 });
    assert.equal(await error.count(), 0, await error.first().textContent({ timeout: 1000 }).catch(() => 'Battlefront deployment did not open'));
    const pin = await deploy.evaluate(async () => ({
      edition: (await import('/js/edition.js')).edition(), source: document.querySelector('meta[name="swr-still-scope"]')?.content,
      map: game.setup.mapFile, fiber: game.renderer.isFiberRenderer, mode: game.shooter.deployUI
    }));
    assert.deepEqual(pin, { edition: 'foc', source: 'stock:stock', map: maps[world], fiber: true, mode });
    const spawn = deploy.locator('.sh-go');
    assert(await spawn.isEnabled(), 'stock opening permits ordinary deployment');
    assert.equal(await deploy.locator('.sh-ai').count(), 1, 'hero AI action exists in both layouts');
    assert(!(await deploy.locator('.sh-ai').isVisible()), 'troopers do not offer the hero AI action');
    if (world === 'Kuat') {
      const hero = deploy.getByRole('button', { name: /Boba Fett/ });
      await hero.focus();
      await page.keyboard.press('Enter');
      assert.equal(await hero.getAttribute('aria-pressed'), 'true');
      assert(await hero.evaluate(el => el === document.activeElement), 'replacement card retains focus');
      assert(await spawn.isDisabled(), 'locked hero remains unavailable');
      const trooper = deploy.getByRole('button', { name: /Stormtrooper/ }).first();
      await trooper.focus();
      await page.keyboard.press('Space');
      assert.equal(await trooper.getAttribute('aria-pressed'), 'true');
      assert(await trooper.evaluate(el => el === document.activeElement));
      if (mode === 'original') await deploy.getByRole('button', { name: 'Settings', exact: true }).click();
      else await page.keyboard.press('o');
      const settings = ui.getByRole('dialog', { name: 'Battlefront Settings' });
      await settings.waitFor();
      const inside = () => settings.evaluate(el => el.contains(document.activeElement));
      assert(await inside(), 'settings take focus on open');
      await page.keyboard.press('Tab');
      assert(await inside(), 'Tab cannot reach the underlying deployment');
      const range = settings.getByRole('slider').first();
      await range.focus();
      const old = await range.inputValue();
      await page.keyboard.press('ArrowRight');
      assert.notEqual(await range.inputValue(), old, 'form keys still edit real settings');
      await page.keyboard.press('Escape');
      await settings.waitFor({ state: 'hidden' });
      assert.equal(await ui.locator('[data-id="IDC_GAME_OPTIONS_RESUME"]:visible').count(), 0, 'Escape must not open the main pause menu');
      const opener = mode === 'original' ? deploy.getByRole('button', { name: 'Settings', exact: true }) : trooper;
      assert(await opener.evaluate(el => el === document.activeElement));
      assert.equal(await deploy.evaluate(() => game.shooter.state), 'deploy');
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${world} (${mode}): real deployment${world === 'Kuat' ? ', class focus and Settings keyboard isolation' : ''}`);
  } finally { await page.close(); }
}

(async () => {
  const browser = await launchBrave();
  try {
    const cases = process.argv.length > 2 ? process.argv.slice(2) : ['2005:Kuat', 'original:Kuat', '2005:Tatooine'];
    for (const pin of cases) {
      const [mode, world = 'Kuat'] = pin.split(':');
      assert(['2005', 'original'].includes(mode) && maps[world], `Unknown test case ${pin}`);
      await run(browser, mode, world);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
