// Mounted title preview, with isolated Chrome storage and no gameplay launch.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { chromium } = require('playwright-core');

(async () => {
  const port = Number(process.env.SWR_FLIGHT_HOME_PORT || 8810),
    url = process.env.SWR_FLIGHT_HOME_URL || `http://127.0.0.1:${port}/`,
    shots = process.env.SWR_FLIGHT_HOME_SHOTS,
    server = process.env.SWR_FLIGHT_HOME_URL ? null : spawn(process.execPath, ['server.mjs', '--universal', '--port', String(port)], {
      cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'inherit']
    });
  let browser;
  try {
    if (server) await new Promise((resolve, reject) => {
      server.stdout.on('data', chunk => { if (chunk.includes('Universal game:')) resolve(); });
      server.once('error', reject);
      server.once('exit', code => reject(Error(`Universal exited: ${code}`)));
    });
    browser = await chromium.launch({ channel: 'chrome' });
    const errors = [];
    const capture = (page, name) => shots && page.screenshot({ path: path.join(shots, `flight-home-${name}.png`), animations: 'disabled' });
    async function open(width, height, preview = true, reducedMotion = 'no-preference') {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 500, reducedMotion });
      page.setDefaultTimeout(45000);
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(url + (preview ? '#flight-deck' : ''));
      const frame = page.frameLocator('#game'), menu = frame.locator('.title-menu');
      await menu.getByText('No Galactic Conquest checkpoint yet.', { exact: true }).waitFor();
      await menu.evaluate(async () => {
        await document.fonts.ready;
        const photo = getComputedStyle(document.body).getPropertyValue('--title-photo').match(/url\("?([^\)"]+)/);
        if (photo) { const img = new Image(); img.src = photo[1]; await img.decode().catch(() => {}); }
      });
      return { page, frame, menu, ctl: id => menu.locator(`[data-id="${id}"]:visible`).first() };
    }
    const isFocused = locator => locator.evaluate(el => el === document.activeElement);
    const base = await open(1440, 900, false);
    assert.equal(await base.menu.getAttribute('data-home-flight-deck'), null);
    assert(await base.ctl('TITLE_PLAY').isVisible());
    await capture(base.page, 'before');
    await base.page.close();

    const { page, frame, menu, ctl } = await open(1440, 900);
    const section = () => menu.getAttribute('data-section'), solo = ctl('TITLE_PLAY'), online = ctl('TITLE_ONLINE'),
      skirmish = ctl('IDC_SKIRMISH_GAMES_BUTTON'), cog = ctl('cog');
    assert.equal(await menu.getAttribute('data-home-flight-deck'), '');
    assert(await ctl('CONTINUE').isDisabled());
    assert.equal(await solo.getAttribute('aria-expanded'), 'false');
    await capture(page, 'closed');
    const mounts = [], startRequests = [];
    page.on('request', req => {
      if (req.url().includes('/api/mount/')) mounts.push(req.url());
      if (req.url().includes('/api/universal/atlas/start')) startRequests.push(req.url());
    });
    await solo.focus();
    assert.equal(await skirmish.count(), 0, 'focus alone is not activation');
    await page.keyboard.press('Enter');
    assert.equal(await section(), 'home');
    assert.equal(await solo.getAttribute('aria-expanded'), 'true');
    assert.equal(await online.getAttribute('aria-expanded'), 'false');
    for (const id of ['IDC_CUSTOM_CAMPAIGN_BUTTON', 'IDC_NEW_CAMPAIGN_BUTTON', 'IDC_SKIRMISH_GAMES_BUTTON', 'IDC_INSTANT_BATTLE_BUTTON', 'IDC_MAIN_MENU_TUTORIAL', 'IDC_LOAD_GAME_MAIN'])
      assert(await ctl(id).isVisible(), `${id} is a real option on Home`);
    await skirmish.focus();
    assert(await skirmish.evaluate(el => el.matches(':focus-visible')));
    await capture(page, 'solo');
    await page.keyboard.press('Escape');
    assert(await isFocused(solo));
    assert.equal(await skirmish.count(), 0);
    await page.keyboard.press('Space');
    await skirmish.click();
    const board = frame.locator('.op-setup:visible');
    await board.waitFor();
    await board.getByRole('button', { name: 'Back', exact: true }).click();
    await skirmish.waitFor();
    assert(await isFocused(skirmish), 'Back from setup restores the mode, not just the Solo disclosure');
    assert.equal(await section(), 'home');
    assert.equal(await ctl('IDC_OPTIONS').count(), 0, 'no duplicate Settings shortcut on Home');
    assert.equal(await menu.locator('.fh-gate svg').count(), 0, 'destination labels do not use invented symbols');
    await cog.click();
    const settings = menu.locator('.title-drawer').getByRole('button', { name: 'Settings', exact: true });
    assert.equal(await ctl('IDC_OPTIONS').count(), 1, 'Settings is only in the existing System menu');
    await settings.click();
    const settingsDialog = frame.getByRole('dialog', { name: 'Settings', exact: true });
    await settingsDialog.getByRole('slider', { name: 'Gamma' }).waitFor();
    await page.keyboard.press('Escape');
    await settingsDialog.waitFor({ state: 'detached' });
    assert(await isFocused(cog));
    assert.equal(await solo.getAttribute('aria-expanded'), 'true');
    await online.click();
    assert.equal(await solo.getAttribute('aria-expanded'), 'false');
    assert.equal(await online.getAttribute('aria-expanded'), 'true');
    await capture(page, 'online');
    const matchmaking = ctl('PLAY_MATCHMAKING'), custom = ctl('PLAY_CUSTOM');
    await matchmaking.click();
    await ctl('FLIGHT_BACK').click();
    assert.equal(await section(), 'home');
    assert(await isFocused(matchmaking));
    await custom.click();
    await ctl('IDC_OK_MAIN').click();
    assert.equal(await section(), 'home');
    assert(await isFocused(custom));
    await page.keyboard.press('Escape');
    assert(await isFocused(online));
    assert.equal(await online.getAttribute('aria-expanded'), 'false');
    await ctl('TITLE_WORKSHOP').click();
    assert.equal(await section(), 'workshop');
    await ctl('TITLE_BACK').click();
    assert(await isFocused(ctl('TITLE_WORKSHOP')));
    assert.deepEqual(mounts, []);
    assert.deepEqual(startRequests, []);
    await page.close();

    const phone = await open(390, 844, true, 'reduce');
    const mobileSolo = phone.ctl('TITLE_PLAY');
    await capture(phone.page, 'phone');
    await mobileSolo.tap();
    assert.equal(await phone.menu.getAttribute('data-section'), 'home');
    assert(await phone.ctl('IDC_SKIRMISH_GAMES_BUTTON').isVisible());
    assert.equal(await phone.menu.locator('.fh-panel:visible').evaluate(el => el.getAnimations().length), 0);
    assert(await phone.menu.evaluate(el => el.scrollWidth <= innerWidth));
    for (const id of ['TITLE_PLAY', 'TITLE_ONLINE', 'TITLE_WORKSHOP', 'bell', 'cog', 'IDC_SKIRMISH_GAMES_BUTTON']) {
      const rect = await phone.ctl(id).boundingBox();
      assert(rect && rect.width >= 44 && rect.height >= 44, `${id} has a touch target`);
    }
    await capture(phone.page, 'phone-solo');
    await phone.page.keyboard.press('Escape');
    assert.equal(await mobileSolo.getAttribute('aria-expanded'), 'false');
    assert(await isFocused(mobileSolo));
    const runtime = phone.page.frames().find(f => f.url().includes('/play.html'));
    await runtime.addStyleTag({ content: ".title-menu[data-home-flight-deck]::before { background-image: none !important; }" });
    await phone.page.setViewportSize({ width: 320, height: 568 });
    await mobileSolo.tap();
    assert(await phone.menu.evaluate(el => el.scrollWidth <= innerWidth));
    assert(await phone.ctl('IDC_SKIRMISH_GAMES_BUTTON').isVisible());
    assert.deepEqual(errors, []);
    console.log('PASS: Flight Deck Home disclosure, Esc and route returns; Skirmish, one Settings route, Matchmaking, Custom Games and Workshop; touch sizes, 320/390px, no art and reduced motion; default Home unchanged.');
  } finally {
    await browser?.close();
    server?.kill();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
