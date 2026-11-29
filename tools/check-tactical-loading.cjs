// Exercise actual Universal solo skirmishes, including a slow full TED read.
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { chromium } = require('playwright-core');
const domains = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    for (const domain of domains.length ? domains : ['space', 'land']) {
      assert(['space', 'land'].includes(domain));
      const narrow = domain === 'land';
      const page = await browser.newPage({
        reducedMotion: narrow ? 'reduce' : 'no-preference',
        viewport: narrow ? { width: 390, height: 844 } : { width: 1280, height: 900 }
      });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
      const f = page.frameLocator('#game'), board = f.locator('.op-setup'), go = board.locator('.op-go');
      await f.locator('[data-id="TITLE_PLAY"]').click({ timeout: 90000 });
      await f.locator('[data-id="IDC_SKIRMISH_GAMES_BUTTON"]').click();
      await board.getByRole('searchbox', { name: 'Search battlefields' }).fill(`Abregado Forces of Corruption ${domain}`);
      const field = board.locator(`[data-world="Abregado_Rae"][data-domain="${domain}"][data-source="stock"]`).first();
      const file = await field.getAttribute('data-file');
      await field.click();
      const frame = await (await page.locator('#game').elementHandle()).contentFrame();
      let reads = 0;
      if (!process.env.NO_HOLD)
        await page.route(u => decodeURIComponent(u.pathname + u.search).toUpperCase().includes(file.toUpperCase()), async route => {
          if (!route.request().headers().range) {
            reads++;
            if (process.env.FAIL_MAP) return route.fulfill({ status: 404 });
            await new Promise(r => setTimeout(r, 350));
          }
          await route.continue();
        });
      if (narrow) await page.route(/\/api\/battle-photo\?/, route => route.fulfill({ status: 404 }));
      await go.focus();
      await go.evaluate(el => {
        el.addEventListener('click', () => {
          const start = performance.now(), phases = [], plates = new Set();
          const probe = (window.loadingProbe = { phases });
          function sample() {
            const splash = document.querySelector('#splash:not(.hidden)');
            const plate = document.querySelector('.battle-plate');
            if (plate) {
              plates.add(plate);
              probe.title = plate.querySelector('h2').textContent;
              probe.kind = plate.dataset.kind;
              probe.meterLabel = plate.querySelector('footer progress').getAttribute('aria-label');
              if (plate.querySelector('.battle-photo-note')) probe.noPhoto = true;
            }
            const phase = splash && plate ? 'overlap' : splash ? 'splash' : plate ? 'briefing' : 'clear';
            if (phases.at(-1)?.phase !== phase) phases.push({ phase, ms: Math.round(performance.now() - start) });
            probe.plates = plates.size;
            if (document.querySelector('#loading[data-failed="true"]:not(.hidden)')) probe.failure = true;
            if (window.game?.world?.time > 0 && phase === 'clear') probe.ready = Math.round(performance.now() - start);
            if (!probe.ready && !probe.failure) requestAnimationFrame(sample);
          }
          requestAnimationFrame(sample);
        }, { capture: true, once: true });
      });
      assert.equal(await go.evaluate(el => document.activeElement === el), true);
      await page.keyboard.press('Enter');
      if (process.env.SCREENSHOT_DIR) {
        await f.locator('.battle-plate').waitFor();
        await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, `loading-${domain}.png`) });
      }
      await frame.waitForFunction(() => window.loadingProbe?.ready || window.loadingProbe?.failure, null, { timeout: 120000 });
      const result = await frame.evaluate(() => window.loadingProbe);
      console.log(domain, file, { reads, ...result });
      if (!process.env.NO_HOLD) assert(reads > 0, 'did not exercise a cold TED read');
      assert.equal(result.plates, 1);
      assert.deepEqual(result.phases.map(p => p.phase).filter(p => p !== 'clear'), ['briefing']);
      assert.equal(result.kind, domain);
      assert(result.title.length > 0 && result.meterLabel);
      if (narrow && !process.env.FAIL_MAP) assert.equal(result.noPhoto, true, 'the dark card must still work without map art');
      assert.equal(result.failure === true, !!process.env.FAIL_MAP);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
