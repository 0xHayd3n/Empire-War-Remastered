// Keep the real mounted roster and its definitions. Simulate only missing
// Icon_Name textures in this disposable browser, never edit the donor files.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width:1280, height:800 } });
    await page.goto('http://127.0.0.1:8590/');
    const f = page.frameLocator('#game');
    await f.locator('[data-id="TITLE_PLAY"]:visible').click();
    const frame = page.frames().find(q => q.parentFrame() === page.mainFrame());
    await frame.evaluate(async () => {
      const { skirmishFactions } = await import('/js/gamedata.js');
      const { instantRoster } = await import('/js/game/instantbattle.js');
      for (const faction of skirmishFactions()) for (const row of instantRoster(faction)) row.icon = '';
    });
    await f.locator('[data-id="IDC_INSTANT_BATTLE_BUTTON"]:visible').click();
    const board = f.locator('.op-setup');
    await board.getByRole('searchbox', { name: 'Search battlefields' }).fill('Kuat space');
    await board.locator('[data-source="stock"][data-world="Kuat"][data-domain="space"]').first().click();
    await board.getByRole('tab', { name:'Forces', exact:true }).click();
    await board.getByRole('button', { name:'Edit fleets', exact:true }).click();
    const cards = f.locator('.ib-editor:visible .ib-unit-icon');
    await cards.first().waitFor();
    const rows = await cards.evaluateAll(ns => ns.map(n => [n.style.backgroundImage,n.dataset.portraitClass,n.querySelector('.portrait-insignia')?.getAttribute('aria-label')]));
    assert(rows.length && rows.every(([art,key,label]) => !art && key && label));
    console.log('PASS: all', rows.length, 'iconless fleet-editor rows retained their class badge.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
