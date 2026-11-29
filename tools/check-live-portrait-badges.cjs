// Actual running game and read-only settings changes in a disposable session.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const mode = process.argv[2] || 'space',
  profile = process.env.UI_TEST_BATTLE || 'stock',
  galaxy = mode === 'galaxy';
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.setDefaultTimeout(45000);
    await p.goto('http://127.0.0.1:8590/');
    const f = p.frameLocator('#game');
    if (mode === 'land') {
      await f.getByRole('button', { name: 'System menu' }).click();
      await f.getByRole('button', { name: 'Settings', exact: true }).click();
      const s = f.getByRole('dialog', { name: 'Settings', exact: true });
      await s.getByRole('tab', { name: 'Gameplay', exact: true }).click();
      await require('./gameplay-test-fields.cjs').topic(s, 'battlefront');
      await s.getByLabel('Battlefront mode (land battles)').uncheck();
      await s.getByRole('button', { name: 'Back', exact: true }).click();
    }
    for (const id of [
      'TITLE_PLAY',
      'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES',
      galaxy ? 'IDC_CUSTOM_CAMPAIGN_BUTTON' : 'IDC_SKIRMISH_GAMES_BUTTON'
    ])
      await f.locator(`.title-menu [data-id="${id}"]`).click();
    if (galaxy) {
      const board = f.locator('.uc-atlas');
      await board.getByRole('button', { name: /Equal Footing/ }).click();
      await board.locator('.uc-start').click();
    } else {
      const board = f.locator('.op-setup');
      await board.getByRole('searchbox').fill('Kuat ' + mode);
      await board.locator(`[data-world="Kuat"][data-domain="${mode}"][data-source="${profile}"]`).first().click();
      await f.locator(`.op-setup[data-profile="${profile}"] .op-go:enabled`).click();
    }
    await f.locator('#cmdbar canvas.plate').first().waitFor({ timeout: 150000 });
    const frame = p.frames().find(fr => fr.parentFrame() === p.mainFrame());
    await frame.waitForFunction(
      g => (g ? !!window.game?.story : !!window.game?.world?.units?.length && !game.cine?.on && !game.warming),
      galaxy,
      { timeout: 150000 }
    );
    if (galaxy) {
      await f.locator('.galactic-story-summary [data-id="IDC_SUMMARY_DIALOG_CLOSE_BUTTON"]:visible').click();
      await frame.evaluate(() => {
        for (const p of game.galaxy.planets) {
          if (p.owner !== game.me) continue;
          game.select(p.index);
          game.ui.tab = 'ground';
          game.ui.refresh();
          if (document.querySelector('.galactic-build:not([style*="display: none"]) .portrait-insignia')) return;
        }
      });
    } else {
      await frame.evaluate(() => {
        const b = game.ui.bar;
        const unit = b.world.units.find(u => !u.dead && u.player === b.player && u.selectable !== false);
        if (!unit) throw Error('No selectable mounted player unit');
        game.ui.select([unit], false);
        b.refresh();
      });
    }
    const glyph = f.locator(galaxy ? '.galactic-build:visible .portrait-insignia' : '.hslot.on:visible .portrait-insignia').first();
    await glyph.waitFor();
    const host = await glyph.evaluate(n => {
      const b = n.getBoundingClientRect(),
        p = n.parentElement.getBoundingClientRect();
      return [
        n.getAttribute('aria-label'),
        Math.abs(b.right - p.right),
        Math.abs(b.bottom - p.bottom),
        getComputedStyle(n).pointerEvents,
        b.width
      ];
    });
    assert(host[0] && host[1] < 2 && host[2] < 2 && host[3] === 'none' && host[4] >= 7, JSON.stringify(host));
    await f.locator('.battle-plate').waitFor({ state: 'hidden', timeout: 120000 });
    if (galaxy) {
      const overlap = await glyph.evaluate(n => {
        const a = n.getBoundingClientRect(),
          b = n.parentElement._cost.getBoundingClientRect();
        return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      });
      assert(!overlap, 'Mounted price should not overlap the symbol');
    }
    await p.screenshot({ path: join(tmpdir(), `swr-badges-live-${mode}-${profile}.png`) });
    if (galaxy) await p.keyboard.press('Escape');
    else await f.locator('#cmdbar [data-component="B_OPTION_T"]').click();
    await f.locator('[data-id="IDC_INGAME_OPTIONS"]:visible').click();
    const s = f.getByRole('dialog', { name: 'Settings', exact: true });
    for (const n of ['Gameplay', 'UI Layout']) await s.getByRole('tab', { name: n, exact: true }).click();
    const opt = s.getByRole('checkbox', { name: 'Portrait class symbols' });
    const style = s.getByRole('combobox', {name:'Class symbol artwork'});
    const pixels = () => glyph.evaluate(n => getComputedStyle(n,n.ownerDocument.documentElement.classList.contains('word-portrait-badges') ? '::after' : null).backgroundImage);
    const modern = await pixels();
    await style.selectOption('roleDotsSolid');
    assert.notEqual(await pixels(), modern, 'The previous solid blue plate must stay selectable beside the clear default');
    await style.selectOption('legacyPolish');
    assert.notEqual(await pixels(), modern, 'Precision geometry must differ from original polished stamps');
    await style.selectOption('flatDots');
    assert.notEqual(await pixels(), modern, 'Polished finish and approved flat finish must differ');
    await style.selectOption('classic');
    assert.notEqual(await pixels(), modern, 'Mounted HUD must immediately show the old die');
    await style.selectOption('remastered');
    assert.notEqual(await pixels(), modern);
    await style.selectOption('tactical');
    assert.notEqual(await pixels(), modern);
    await style.selectOption('databank');
    assert.notEqual(await pixels(), modern);
    await style.selectOption('words');
    assert.notEqual(await pixels(), modern);
    await style.selectOption('roleDots');
    assert.equal(await pixels(), modern);
    await opt.uncheck();
    assert(await style.isDisabled());
    assert(!(await glyph.isVisible()));
    await opt.check();
    await glyph.waitFor();
    await s.getByRole('tab', { name: galaxy ? 'Galaxy Map' : mode === 'land' ? 'Land' : 'Space', exact: true }).click();
    await s.getByRole('combobox', { name: 'Presentation', exact: true }).selectOption('shared');
    await f.locator('#cmdbar .shared-command-context .portrait-insignia:visible').first().waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS', mode, profile, host[0], 'live native portrait, corner geometry, no hit target, settings switched off and on');
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
