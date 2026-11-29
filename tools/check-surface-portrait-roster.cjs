// Check the actual roster and construction picture in a mounted stock campaign.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped', '1'));
    await page.goto('http://127.0.0.1:8590/');
    const f = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_CUSTOM_CAMPAIGN_BUTTON'])
      await f.locator(`[data-id="${id}"]:visible`).click();
    const board = f.locator('.uc-atlas');
    await board.getByRole('button', { name: /Equal Footing/ }).click();
    await board.locator('.uc-start').click();
    const frame = page.frames().find(x => x.parentFrame() === page.mainFrame());
    await frame.waitForFunction(() => window.game?.story && game.view, null, { timeout: 120000 });
    const planet = await frame.evaluate(async () => {
      const { surfaceSubject } = await import('/js/game/surface-models.js');
      game.storyDialog?.close();
      game.userPaused = game.paused = true;
      const p = game.galaxy.planets.find(
        p =>
          p.owner === game.me &&
          p.groundStructures.length &&
          p.garrison.some(r => surfaceSubject(r.type, 'unit').kind === 'infantry') &&
          p.type.str('Land_Tactical_Map')
      );
      game.zoomIn(p.index);
      return p.type.name;
    });
    const tiles = f.locator('.sc-roster button[data-empty="false"]');
    await frame.waitForFunction(
      () =>
        ['data-unit-slot', 'data-site-key'].every(attr =>
          [...document.querySelectorAll(`.sc-roster button[${attr}][data-empty="false"] .surface-portrait`)].some(
            img => img.naturalWidth === 192
          )
        ),
      null,
      { timeout: 90000 }
    );
    const stats = await tiles.evaluateAll(bs =>
      bs.map(b => ({
        title: b.title,
        w: b.offsetWidth,
        pixels: b.querySelector('.surface-portrait')?.naturalWidth,
        building: b.hasAttribute('data-site-key')
      }))
    );
    console.log(planet, stats);
    assert(stats.some(b => b.building && b.pixels === 192) && stats.some(b => !b.building && b.pixels === 192));
    const photo = process.env.PORTRAIT_SHOT;
    if (photo) await f.locator('.sc-roster').screenshot({ path: photo, timeout: 15000 });
    const vacant = f.locator('.sc-roster [data-unit-slot][data-empty="true"]').first();
    await vacant.click();
    await f.locator('.sc-item-picture .surface-portrait').waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    const picture = await f.locator('.sc-item-picture').boundingBox();
    assert(picture.width >= 76 && picture.height >= 76);
    assert.deepEqual(errors, []);
    console.log('PASS mounted roster and mobile production picture');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
