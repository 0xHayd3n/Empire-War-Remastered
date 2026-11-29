// Inspect each installed profile through the same mounted library players open. Print
// counts only; no private XML, artwork, or manifest is exported.
const assert = require('node:assert/strict'),
  { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(60000);
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const f = page.frameLocator('#game'),
      system = f.getByRole('button', { name: 'System menu' }),
      s = f.getByRole('dialog', { name: 'Settings', exact: true });
    await system.waitFor();
    const profiles = await system.evaluate(async () => await (await fetch('/api/universal/eras')).json());
    let source = system;
    for (const p of profiles) {
      if (!p.ready) {
        console.log('NOT INSTALLED', p.name);
        continue;
      }
      if (p.id !== 'stock') {
        const prev = await source.evaluate(() => location.origin);
        await source.evaluate(
          (_, id) =>
            parent.postMessage(
              { kind: 'universal-select', id, mode: 'profile-play' },
              document.querySelector('meta[name="swr-universal"]').content
            ),
          p.id
        );
        await page.waitForFunction(prev => new URL(document.querySelector('#game').src).origin !== prev, prev);
        await f.locator(`meta[name="swr-pack-revision"][content^="${p.id}:"]`).waitFor({ state: 'attached' });
        const back = f.locator('.title-menu [data-id="TITLE_BACK"]:visible'),
          native = f.locator('.dlg [data-id="IDC_OPTIONS"]:visible');
        await back.or(native).first().waitFor();
        if (await back.isVisible()) {
          await back.click();
          source = system;
        } else source = native;
      }
      await source.click();
      if (source === system) await f.getByRole('button', { name: 'Settings', exact: true }).click();
      const tab = name => s.getByRole('tab', { name, exact: true }).click();
      await tab('Gameplay');
      await tab('UI Layout');
      for (const mode of ['Space', 'Land', 'Galaxy Map']) {
        await tab(mode);
        await s.getByRole('combobox',{name:'Presentation',exact:true}).focus();
        await s.locator('.us-guide[data-scene="layout"]').waitFor();
        const plate=s.frameLocator('.us-guide iframe').locator('#cmdbar canvas.plate').first();
        assert(await plate.evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v)),`${p.name} ${mode}: no mounted artwork`);
        const lib = s.locator('.us-item-library:visible');
        await lib.locator('summary').click();
        await lib.getByLabel('Matching controls').waitFor();
        const group = lib.getByLabel('Show items');
        await group.selectOption('Dialog windows');
        assert((await lib.locator('select[size] option').count()) > 0, 'No dialogs');
        await group.selectOption('Commands');
        assert((await lib.locator('select[size] option').count()) > 0, 'No commands');
      }
      const counts = await s.evaluate(async () => {
        const { mountedUICatalog, catalogItems } = await import('/js/game/uicatalog.js'),
          c = await mountedUICatalog();
        return {
          definitions: c.definitions.size,
          dialogs: c.dialogs.size,
          space: catalogItems(c, 'space').filter(r => r.pin).length,
          land: catalogItems(c, 'land').filter(r => r.pin).length,
          galaxy: catalogItems(c, 'galaxy').filter(r => r.pin).length
        };
      });
      console.log('PASS', p.name, JSON.stringify(counts));
      await s.getByRole('button', { name: 'Back', exact: true }).click();
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
