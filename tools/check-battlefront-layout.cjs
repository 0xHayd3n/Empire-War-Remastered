// No direct play.html or preseeded preference: configure the land HUD in the
// mounted window, launch a stock Battlefront match and measure its real elements.
const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(60000);
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const f = page.frameLocator('#game'),
      s = f.getByRole('dialog', { name: 'Settings', exact: true });
    await f.getByRole('button', { name: 'System menu' }).click();
    await f.getByRole('button', { name: 'Settings', exact: true }).click();
    for (const name of ['Gameplay', 'UI Layout', 'Land']) await s.getByRole('tab', { name, exact: true }).click();
    const lib = s.locator('.us-item-library:visible');
    await lib.locator('summary').click();
    await lib.getByLabel('Show items').selectOption('Battlefront');
    for (const [id, label, x] of [
      ['local-radar', 'Local radar', 32],
      ['deployment', 'Deployment', 5]
    ]) {
      await lib.getByLabel('Find a control').fill(label);
      await lib.getByLabel('Matching controls').selectOption(JSON.stringify(['surface', id]));
      const input = lib.getByLabel('Horizontal offset', { exact: true });
      await input.fill(String(x));
      await input.press('Tab');
    }
    await s.getByRole('button', { name: 'Back', exact: true }).click();
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON'])
      await f.locator(`.title-menu [data-id="${id}"]`).click();
    const board = f.locator('.op-setup');
    await board.getByRole('searchbox').fill('Kuat land');
    await board.locator('[data-world="Kuat"][data-domain="land"][data-source="stock"]').first().click();
    await board.getByRole('tab', { name: 'Settings', exact: true }).click();
    await board.getByLabel('Play this match in Battlefront mode').check();
    await board.locator('.op-go:enabled').click();
    const deploy = f.locator('.sh-deploy:visible');
    await deploy.waitFor({ timeout: 180000 });
    assert.equal(await deploy.evaluate(n => getComputedStyle(n).translate), '5px');
    const cardMarks = deploy.locator('.bf-card strong > .portrait-insignia:visible');
    await cardMarks.first().waitFor();
    assert.equal(await cardMarks.count(), await deploy.locator('.bf-card').count());
    assert.equal(await cardMarks.first().evaluate(n => getComputedStyle(n).pointerEvents), 'none');
    const radar = f.locator('.bf-combat .sh-radar');
    await radar.waitFor({ state: 'attached' });
    assert.equal(await radar.evaluate(n => getComputedStyle(n).translate), '32px');
    // The HUD renderer still owns the same radar and parent; editing didn't clone
    // the canvas or install anything that can swallow pointer-lock/aim input.
    assert(
      await radar.evaluate(
        n => n === game.shooter.radar && !n.closest('.shared-command-deck') && getComputedStyle(n).pointerEvents === 'none'
      )
    );
    console.log('PASS: land-only Battlefront deployment and local radar used Settings geometry in the mounted game.');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
