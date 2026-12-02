// Stock Equal Footing: queue and cancel through real controls in disposable browser storage.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader', '--no-proxy-server'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(25000);
    if (!process.argv.includes('--built')) await useCheckout(page, { fiber: true });
    await page.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped', '1'));
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/', { waitUntil: 'commit' });
    const ui = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_CUSTOM_CAMPAIGN_BUTTON'])
      await ui.locator(`.title-menu [data-id="${id}"]`).click();
    const atlas = ui.locator('.uc-atlas');
    await atlas.getByRole('button', { name: /Equal Footing/ }).click();
    await atlas.locator('.uc-start').click();
    console.log('Starting stock Equal Footing');
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    await frame.waitForFunction(() => window.game?.view && game.galaxy, null, { timeout: 120000 });
    // Pin the real owned world and hold the clock so the test never races production completion.
    await frame.evaluate(() => {
      game.storyDialog?.close();
      game.userPaused = game.paused = true;
      const planet = game.galaxy.planets.find(p => p.type.name === 'AlzocIII' && p.owner === game.me);
      if (!planet) throw Error('Expected owned Alzoc III in the stock Equal Footing opening.');
      game.zoomIn(planet.index);
    });
    const productionSlot = ui.getByRole('button', { name: /Garrison slot 5 · Empty · Build units|Empty garrison slot · slot 5 · Build units/ });
    await productionSlot.click();
    const build = ui.getByRole('button', { name: 'Build Grenadier', exact: true });
    const cancel = ui.getByRole('button', { name: 'Cancel Grenadier', exact: true });
    for (let i = 0; i < 3; i++) await build.click();
    await page.keyboard.press('Escape');
    assert.equal(await cancel.count(), 3);
    const ids = await cancel.evaluateAll(buttons => buttons.map(b => b.dataset.job));
    await cancel.nth(1).focus();
    await page.keyboard.press('Enter');
    await cancel.nth(1).evaluate(el => { if (el !== document.activeElement) throw Error('Next surviving order did not receive focus'); });
    assert.equal(await cancel.nth(1).getAttribute('data-job'), ids[2]);
    await page.keyboard.press('Enter');
    assert.equal(await cancel.count(), 1);
    assert(await cancel.first().evaluate(el => el === document.activeElement), 'last row uses the previous surviving action');
    await page.keyboard.press('Enter');
    assert.equal(await cancel.count(), 0);
    const focus = await frame.evaluate(() => ({
      label: document.activeElement?.getAttribute('aria-label'), slot: document.activeElement?.dataset.unitSlot,
      notice: game.surfaceCommand.build.notice.textContent
    }));
    assert.match(focus.label, /Build units/);
    assert.equal(focus.slot, '4');
    assert.equal(focus.notice, 'Grenadier cancelled.');
    await page.keyboard.press('Enter');
    assert(await build.isVisible(), 'the last cancellation returns to a working production control');
    console.log('PASS Surface Command: middle, last and final keyboard cancellations retain usable focus');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
