// Run against the mounted Universal launcher, not a standalone play page.
// BASE_URL is normally http://127.0.0.1:8590/; use a disposable mount when testing edits.
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

(async () => {
  const brave =
    process.env.BRAVE_EXECUTABLE_PATH ||
    [process.env.ProgramW6432, process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]
      .filter(Boolean)
      .map(root => path.join(root, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'))
      .find(file => existsSync(file));
  assert(
    brave && path.isAbsolute(brave) && /^brave(?:-browser)?(?:\.exe)?$/i.test(path.basename(brave)),
    'Set BRAVE_EXECUTABLE_PATH to the absolute Brave executable path'
  );
  const browser = await chromium.launch({
    executablePath: brave,
    args: ['--disable-extensions', '--disable-component-extensions-with-background-pages', '--enable-unsafe-swiftshader']
  });
  try {
    const base = process.env.BASE_URL || 'http://127.0.0.1:8590/';
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(90_000);
    const frame = page.frameLocator('#game');
    const menu = frame.locator('.title-menu');
    const cog = menu.getByRole('button', { name: 'System menu' });
    const entry = menu.getByRole('button', { name: 'Achievements', exact: true });
    const status = frame.locator('.achievement-state');
    const go = async expected => {
      await cog.focus();
      await cog.press('Enter');
      await entry.focus();
      await entry.press('Enter');
      await frame.getByRole('heading', { name: 'Achievements', exact: true }).waitFor();
      await status.filter({ hasText: expected }).waitFor();
      assert(await frame.getByRole('button', { name: 'Back', exact: true }).evaluate(el => document.activeElement === el));
    };
    await page.goto(base);
    await go('Locked');
    await page.keyboard.press('Escape');
    assert(await cog.evaluate(el => document.activeElement === el));
    console.log('Fresh stock profile: locked; Escape restores focus to System menu.');

    await menu.locator('[data-id="TITLE_PLAY"]').click();
    await menu.locator('[data-id="IDC_SKIRMISH_GAMES_BUTTON"]').click();
    const board = frame.locator('.op-setup');
    await board.getByRole('searchbox').fill('Kuat Forces of Corruption');
    await board.locator('[data-world="Kuat"][data-domain="space"][data-source="stock"]').first().click();
    await board.locator('.op-go').click();
    const live = async () => await frame.locator('body').evaluate(() => !!window.game?.human && !!window.game?.world && !window.game.over);
    await page.waitForFunction(() => !!document.querySelector('#game')?.getAttribute('src'));
    for (let i = 0; ; i++) {
      if (await live().catch(() => false)) break;
      if (i >= 90) throw Error('Kuat space skirmish did not start');
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    await frame.locator('body').evaluate(() => {
      const g = window.game;
      if (g.setup.mode !== 'space' || g.setup.instant || g.setup.net || g.setup.campaign) throw Error('Expected a local space skirmish');
      // Inject the terminal winner at the existing battle-end hook. Do not seed the achievement store.
      g.gameOver(g.human.team, true);
    });
    await page.waitForFunction(() => localStorage.getItem('universal-first-victory-v1') === '1');
    console.log('Mounted Kuat skirmish: victory result reached the launcher store.');
    await page.reload();
    await go('Unlocked');
    await page.setViewportSize({ width: 390, height: 844 });
    const panel = await frame.locator('.achievement-log').boundingBox();
    assert(panel.x >= 0 && panel.x + panel.width <= 391, 'achievement log fits narrow profile');
    const bounds = await frame.getByRole('heading', { name: 'Achievements', exact: true }).boundingBox();
    assert(bounds.x >= 0 && bounds.x + bounds.width <= 391, 'heading fits narrow profile');
    console.log('Reloaded title: First Victory remains unlocked at desktop and 390px.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
