// Mounted Universal window, real atlas data, disposable Chromium contexts.
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright-core');

(async () => {
  const port = Number(process.env.SWR_CAMPAIGN_SURVEY_PORT || 8792),
    base = process.env.SWR_CAMPAIGN_SURVEY_URL || `http://127.0.0.1:${port}/`,
    shots = process.env.SWR_CAMPAIGN_SURVEY_SHOTS,
    server = process.env.SWR_CAMPAIGN_SURVEY_URL ? null : spawn(process.execPath, ['server.mjs', '--universal', '--port', String(port)], {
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
    const open = async (hash, width, height) => {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < 500 });
      page.setDefaultTimeout(45000);
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(base + hash);
      const frame = page.frameLocator('#game'), board = frame.locator('.uc-atlas[open]');
      return { page, frame, board };
    };
    const capture = (page, name) => shots && page.screenshot({ path: path.join(shots, `campaign-survey-${name}.png`), animations: 'disabled' });
    const focused = el => el.evaluate(e => e === document.activeElement);
    const old = await open('', 1440, 900);
    await old.frame.getByRole('button', { name: 'Play', exact: true }).click();
    const conquest = old.frame.getByRole('button', { name: 'Galactic Conquest', exact: true });
    await conquest.click();
    const selected = board => board.locator('.uc-map-choice[aria-pressed="true"]:visible');
    await selected(old.board).waitFor();
    const baseline = await old.board.getAttribute('data-campaign');
    assert(baseline);
    assert.equal(await old.board.getAttribute('data-campaign-step'), null);
    assert(await old.board.getByRole('button', { name: 'Start campaign' }).isVisible());
    await old.board.locator('.uc-worlds [data-planet]').first().waitFor({state:'attached'});
    await capture(old.page, 'before');
    await old.page.keyboard.press('Escape');
    assert(await focused(conquest));
    await old.page.close();

    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const { page, frame, board } = await open('#campaign-survey', width, height);
      const requests = [];
      await page.route('**/api/universal/atlas/start', async route => {
        requests.push(route.request().postDataJSON());
        await route.fulfill({ status: 409, body: 'Test-only setup rejection' });
      });
      const home = frame.getByRole('button', { name: 'Survey campaigns', exact: true }),
        configure = board.getByRole('button', { name: 'Configure campaign', exact: true }),
        start = board.getByRole('button', { name: 'Start campaign', exact: true }),
        brief = board.locator('.uc-survey-brief');
      await home.waitFor();
      if (width < 500) await home.tap();
      else { await home.focus(); await page.keyboard.press('Enter'); }
      await selected(board).waitFor();
      assert.equal(await board.getAttribute('data-campaign-step'), 'survey');
      assert.equal(await board.getAttribute('data-campaign'), baseline, 'pilot opens the same authored default');
      assert(await configure.isEnabled());
      assert.equal(await start.count(), 0, 'Survey cannot start a campaign');
      assert.equal(await board.getByRole('region', { name: 'Campaign maps' }).count(), 1);
      assert.match(await brief.textContent(), /\bworlds?\b/);
      assert.equal(requests.length, 0);
      await capture(page, width < 500 ? 'phone' : 'after');
      const before = await brief.textContent();
      const alternatives = board.locator('.uc-map-choice[aria-pressed="false"]:visible');
      assert(await alternatives.count() > 0, 'stock has another visible map');
      if (width < 500) await alternatives.first().tap();
      else { await alternatives.first().focus(); await page.keyboard.press('Enter'); }
      const target = await board.getAttribute('data-campaign');
      assert(target && target !== baseline);
      assert.notEqual(await brief.textContent(), before);
      await board.locator('.uc-map').evaluate(el => { el.dataset.surveyTest = 'same-chart'; });
      if (width < 500) await configure.tap();
      else { await configure.focus(); await page.keyboard.press('Enter'); }
      assert.equal(await board.getAttribute('data-campaign-step'), 'setup');
      assert.equal(await board.getAttribute('data-campaign'), target);
      assert.equal(await board.locator('.uc-map').getAttribute('data-survey-test'), 'same-chart');
      assert.equal(await board.getByRole('region', { name: 'Campaign maps' }).count(), 0);
      assert(await focused(board.getByRole('button', { name: 'Back to survey' })));
      assert(await start.isEnabled());
      assert.equal(requests.length, 0, 'Configure never starts a campaign');
      if (width >= 500) {
        await capture(page, 'setup');
        const settings = board.getByRole('tab', { name: 'Settings', exact: true });
        await settings.click();
        await board.locator('input[name="uc-difficulty"][value="hard"]').check();
        await page.keyboard.press('Escape');
        assert.equal(await board.getAttribute('data-campaign-step'), 'survey');
        assert(await focused(configure));
        await page.keyboard.press('Enter');
        assert(await board.locator('input[name="uc-difficulty"][value="hard"]').isChecked(), 'the setup draft survives a survey round trip');
        await start.click();
        await board.getByText('Test-only setup rejection').waitFor();
        assert.equal(requests.length, 1);
        assert.equal(requests[0].target, target);
        assert.equal(requests[0].difficulty, 'hard');
        assert(await start.isEnabled(), 'a rejected Start allows retry');
        await page.keyboard.press('Escape');
      } else {
        const cta = await start.boundingBox();
        assert(cta && cta.width >= 44 && cta.height >= 44 && cta.y + cta.height <= height);
        await board.getByRole('button', { name: 'Back to survey' }).tap();
      }
      assert.equal(await board.getAttribute('data-campaign-step'), 'survey');
      assert.equal(await board.getAttribute('data-campaign'), target);
      assert(await focused(configure));
      assert.equal(await selected(board).count(), 1);
      assert.equal(await board.locator('.uc-map').getAttribute('data-survey-test'), 'same-chart');
      assert(await board.evaluate(el => el.scrollWidth <= innerWidth && el.scrollHeight <= innerHeight));
      await board.getByRole('button', { name: 'Back to main menu' }).click();
      await board.waitFor({ state: 'detached' });
      assert(await focused(home));
      if (width < 500) assert.equal(requests.length, 0);
      await page.close();
    }
    assert.deepEqual(errors, []);
    console.log('PASS: standard and campaign-first Universal paths, real campaign changes, same chart across Configure/Back, Start-only request with retry recovery, 390px touch and Home focus return.');
  } finally {
    await browser?.close();
    server?.kill();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
