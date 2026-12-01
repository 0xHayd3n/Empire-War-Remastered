// Mounted Universal, fresh browser contexts. Exercise setup and Back, never Start.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright-core');

(async () => {
  const base = process.env.SWR_BATTLEFIELD_HOME_URL || 'http://127.0.0.1:8590/',
    shots = process.env.SWR_BATTLEFIELD_HOME_SHOTS,
    browser = await chromium.launch({ channel: 'chrome' });
  const errors = [];
  const capture = (page, name) => shots && page.screenshot({ path: path.join(shots, `battlefield-home-${name}.png`), animations: 'disabled' });
  try {
    async function open(hash, width, height) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < 500 });
      page.setDefaultTimeout(40000);
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(base + hash);
      const frame = page.frameLocator('#game'), menu = frame.locator('.title-menu[data-section="home"]');
      await menu.waitFor();
      await menu.evaluate(() => document.fonts.ready.then(() => true));
      return { page, frame, menu };
    }
    const stock = await open('', 1440, 900);
    assert.equal(await stock.menu.locator('.home-battlefield').count(), 0, 'preview is opt-in');
    await stock.menu.getByRole('button', { name: 'Play', exact: true }).waitFor();
    await capture(stock.page, 'before');
    await stock.page.close();

    const { page, frame, menu } = await open('#battlefield-first', 1440, 900);
    const picker = menu.getByRole('combobox', { name: 'Battlefield', exact: true }),
      field = menu.getByRole('region', { name: 'Choose a battlefield' }),
      setup = menu.getByRole('button', { name: 'Set up skirmish' }),
      labels = field.locator('figcaption'),
      initialUrl = page.frames().find(f => /\/play\.html/.test(f.url())).url(),
      navigation = [], mountRequests = [];
    page.on('framenavigated', f => { if (f.parentFrame()) navigation.push(f.url()); });
    page.on('request', r => { if (/\/api\/mount\//.test(r.url())) mountRequests.push(r.url()); });
    const ready = () => field.getByText('Opens setup with this map. Nothing starts yet.', { exact: true }).waitFor();
    await ready();
    await field.locator('.bf-frame canvas, .bf-frame span:text-is("No preview available for this map")').first().waitFor();
    await capture(page, 'land');
    const initial = await picker.inputValue();
    await field.getByRole('button', { name: 'Next battlefield' }).click();
    assert.notEqual(await picker.inputValue(), initial);
    await field.getByRole('button', { name: 'Previous battlefield' }).click();
    assert.equal(await picker.inputValue(), initial);
    assert.equal(await menu.locator('[data-id="IDC_OPTIONS"]:visible').count(), 0);

    async function setupAndBack(domain, file, label) {
      await ready();
      await setup.focus();
      await page.keyboard.press('Enter');
      const board = frame.locator('.op-setup[data-universal-screen="skirmish"]:visible');
      await board.waitFor();
      const leaf = board.locator('.op-field-leaf[aria-pressed="true"]');
      await leaf.waitFor();
      assert.equal(await leaf.getAttribute('data-domain'), domain);
      assert.equal((await leaf.getAttribute('data-file')).toUpperCase(), file);
      await board.getByRole('region', { name: 'Battle overview' }).getByText(label, { exact: true }).waitFor();
      assert.equal(await board.getAttribute('data-profile'), 'stock');
      if (domain === 'space') await capture(page, 'setup');
      await board.getByRole('button', { name: 'Back', exact: true }).click();
      await board.waitFor({ state: 'detached' });
      await setup.waitFor();
      assert(await setup.evaluate(el => el === document.activeElement), 'restores exact Home opener');
      assert.match(await labels.textContent(), new RegExp(domain, 'i'));
      assert.match(await labels.textContent(), new RegExp(label, 'i'));
    }
    await picker.selectOption({ label: 'Alderaan — Alderaan at War' });
    await setupAndBack('land', '_MP_LAND_ALDERAAN.TED', 'Alderaan at War');
    const retainedLand = await picker.inputValue();
    await field.getByRole('radio', { name: 'Space' }).check();
    await picker.selectOption({ label: 'Alderaan — Alderaan Defense' });
    await ready();
    await field.locator('.bf-frame canvas, .bf-frame span:text-is("No preview available for this map")').first().waitFor();
    await capture(page, 'space');
    await setupAndBack('space', '_MP_SPACE_ALDERAAN.TED', 'Alderaan Defense');
    await picker.selectOption({ label: 'Alderaan · Planet battlefield' });
    await setupAndBack('space', '_SPACE_PLANET_ALDERAAN_01.TED', 'Alderaan 01');
    const retainedSpace = await picker.inputValue();
    await field.getByRole('radio', { name: 'Land' }).check();
    assert.equal(await picker.inputValue(), retainedLand, 'domain selections are independent');
    await field.getByRole('radio', { name: 'Space' }).check();
    assert.equal(await picker.inputValue(), retainedSpace);
    assert.equal(page.frames().find(f => /\/play\.html/.test(f.url())).url(), initialUrl);
    assert.deepEqual(navigation, [], 'selection, setup and Back do not navigate the game frame');
    assert.deepEqual(mountRequests, []);
    assert.equal(await frame.locator('#view canvas:visible').count(), 0, 'browsing did not start a match');
    await page.close();

    const phone = await open('#battlefield-first', 390, 844);
    const phoneField = phone.menu.getByRole('region', { name: 'Choose a battlefield' });
    await phoneField.getByText('Opens setup with this map. Nothing starts yet.', { exact: true }).waitFor();
    await phoneField.locator('.bf-frame canvas, .bf-frame span:text-is("No preview available for this map")').first().waitFor();
    assert(await phone.menu.evaluate(m => m.scrollWidth <= innerWidth));
    for (const name of ['Set up skirmish', 'Next battlefield', 'Previous battlefield']) {
      const button = await phoneField.getByRole('button', { name, exact: true }).boundingBox();
      assert(button.width >= 44 && button.height >= 44, `${name} is a tap target`);
    }
    await capture(phone.page, 'phone');
    await phoneField.getByRole('button', { name: 'Next battlefield' }).tap();
    await phoneField.getByText('Opens setup with this map. Nothing starts yet.', { exact: true }).waitFor();
    assert(await phone.menu.evaluate(m => m.scrollWidth <= innerWidth));
    await phone.menu.getByRole('button', { name: 'Other modes' }).tap();
    assert(await phone.menu.getByRole('button', { name: 'Solo', exact: true }).evaluate(el => el === document.activeElement));
    await phone.page.close();

    // The mounted game can start even without a catalog; Home must not offer a stale map.
    const recovery = await browser.newPage();
    await recovery.route('**/api/universal/atlas/operations?*', route => route.fulfill({ status: 503, body: 'fixture unavailable' }));
    await recovery.goto(base + '#battlefield-first');
    const retry = recovery.frameLocator('#game').locator('.home-battlefield');
    await retry.getByText('Could not read the local battlefield catalog.').waitFor({ timeout: 40000 });
    assert(await retry.getByRole('button', { name: 'Set up skirmish' }).isDisabled());
    await recovery.unroute('**/api/universal/atlas/operations?*');
    await retry.getByRole('button', { name: 'Retry catalog' }).click();
    await retry.getByText('Opens setup with this map. Nothing starts yet.').waitFor({ timeout: 40000 });
    assert.deepEqual(errors, []);
    console.log('PASS: stock Universal Home; exact Land/Space TED handoff; same frame and Home selection/focus on Back; no start/mount; touch and catalog failure recovery; default Home unchanged.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
