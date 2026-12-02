// Fresh browser storage; uses the mounted game window, not a synthetic HUD.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const mode = process.argv[2] || 'space',
  name = { space: 'Space', land: 'Land', galaxy: 'Galaxy Map' }[mode];
(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    if (process.argv.includes('--checkout')) await require('./use-checkout-universal.cjs').useCheckout(page);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(45000);
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const f = page.frameLocator('#game'),
      settings = f.getByRole('dialog', { name: 'Settings', exact: true });
    const tab = name => settings.getByRole('tab', { name, exact: true });
    async function open() {
      await f.getByRole('button', { name: 'System menu' }).click();
      await f.getByRole('button', { name: 'Settings', exact: true }).click();
      await tab('Gameplay').click();
      if (mode === 'land') {await require('./gameplay-test-fields.cjs').topic(settings,'battlefront');await settings.getByLabel('Battlefront mode (land battles)').uncheck();}
      await tab('UI Layout').click();
      await tab(name).click();
    }
    const bound = label => settings.getByRole('combobox', { name: label, exact: true });
    const back = () => settings.getByRole('button', { name: 'Back', exact: true }).click();
    await open();
    assert(await bound('Command dock').isDisabled());
    await bound('Presentation').selectOption('shared');
    await bound('Command dock').selectOption('right');
    await bound('Minimap position').selectOption('opposite');
    await bound('Button spacing').selectOption('compact');
    await bound('Selection and production').selectOption('left');
    await bound('Hero portraits').selectOption('strip');
    await bound('Command artwork').selectOption('icons');
    await bound('Card size').selectOption('large');
    if (mode === 'galaxy') {
      assert.equal(await bound('Reinforcement tray').count(), 0);
      await bound('Command priority').selectOption('mod');
    } else {
      assert.equal(await bound('Command priority').count(), 0);
      await bound('Reinforcement tray').selectOption('dock');
      await bound(mode === 'space' ? 'Research sidebar' : 'Research and weather').selectOption('strip');
    }
    const pauseId = mode === 'galaxy' ? 'B_PLAY_PAUSE' : 'B_PLAY_PAUSE_T';
    const lib = settings.locator('.us-item-library:visible');
    const item = async (group, id) => {
      if (!(await lib.evaluate(e => e.open))) await lib.locator('summary').click();
      await lib.getByLabel('Show items').selectOption(group);
      await lib.getByLabel('Find a control').fill(id);
      const match = lib.getByLabel('Matching controls');
      const value = await match
        .locator('option')
        .evaluateAll((opts, id) => opts.map(o => o.value).find(v => JSON.parse(v).at(-1) === id), id);
      assert(value, `${group}: ${id}`);
      await match.selectOption(value);
      return lib.getByLabel('Item presentation');
    };
    async function field(label, value) {
      const n = lib.getByLabel(label, { exact: true });
      await n.fill(String(value));
      await n.press('Tab');
    }
    await (await item('Commands', pauseId)).selectOption('pin');
    await field('Horizontal offset', 4);
    await field('Size (%)', 93);
    await (await item('Dialog windows', 'IDD_GAME_OPTIONS_DIALOG')).selectOption('small');
    await page.screenshot({ path: join(tmpdir(), 'ui-layout-desktop.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await tab(name).focus();
    await tab(name).press('ArrowDown');
    assert.equal(await bound('Presentation').inputValue(), 'original');
    await tab(name).click();
    assert.equal(await bound('Command dock').inputValue(), 'right');
    assert(await settings.evaluate(e => e.scrollWidth <= e.clientWidth));
    await page.screenshot({ path: join(tmpdir(), 'ui-layout-phone.png') });
    await back();
    await page.setViewportSize({ width: 1280, height: 800 });
    if (process.env.UI_TEST_PROFILE) {
      const previous = await f.locator('body').evaluate(() => location.origin);
      await f
        .locator('body')
        .evaluate(
          (_, id) =>
            parent.postMessage(
              { kind: 'universal-select', id, mode: 'profile-play' },
              document.querySelector('meta[name="swr-universal"]').content
            ),
          process.env.UI_TEST_PROFILE
        );
      await page.waitForFunction(previous => new URL(document.querySelector('#game').src).origin !== previous, previous);
      await f.locator(`meta[name="swr-pack-revision"][content^="${process.env.UI_TEST_PROFILE}:"]`).waitFor({ state: 'attached' });
      await f.locator('.title-menu [data-id="TITLE_BACK"]').click();
      await open();
      assert.equal(await bound('Presentation').inputValue(), 'shared');
      assert.equal(await bound('Minimap position').inputValue(), 'opposite');
      assert.equal(await bound('Selection and production').inputValue(), 'left');
      assert.equal(await bound('Hero portraits').inputValue(), 'strip');
      assert.equal(await bound('Command artwork').inputValue(), 'icons');
      assert.equal(await (await item('Commands', pauseId)).inputValue(), 'pin');
      assert.equal(await lib.getByLabel('Horizontal offset', { exact: true }).inputValue(), '4');
      assert.equal(await (await item('Dialog windows', 'IDD_GAME_OPTIONS_DIALOG')).inputValue(), 'default');
      assert.deepEqual(errors, []);
      await back();
      console.log('PASS: layout imported into another mounted profile.');
      return;
    }
    for (const id of [
      'TITLE_PLAY',
      'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES',
      mode === 'galaxy' ? 'IDC_CUSTOM_CAMPAIGN_BUTTON' : 'IDC_SKIRMISH_GAMES_BUTTON'
    ])
      await f.locator(`.title-menu [data-id="${id}"]`).click();
    if (mode === 'galaxy') {
      const board = f.locator('.uc-atlas');
      await board.getByRole('button', { name: /Equal Footing/ }).click();
      await board.locator('.uc-start').click();
    } else {
      const board = f.locator('.op-setup');
      const id = process.env.UI_TEST_BATTLE || (process.env.UI_TEST_FALL ? '1976399102' : 'stock');
      await board.getByRole('searchbox').fill(`Kuat ${mode}`);
      await board.locator(`[data-world="Kuat"][data-domain="${mode}"][data-source="${id}"]`).first().click();
      await f.locator(`.op-setup[data-profile="${id}"] .op-go:enabled`).click();
    }
    const deck = f.locator('.shared-command-deck');
    await deck.waitFor({ state: 'visible', timeout: 150000 });
    const frame = page.frames().find(x => x.parentFrame() === page.mainFrame());
    await frame.waitForFunction(
      mode => (mode === 'galaxy' ? !!window.game?.story : !!window.game?.world?.units?.length && !game.cine?.on),
      mode,
      { timeout: 150000 }
    );
    if (mode === 'galaxy') {
      // Story UI is asynchronous: the goal summary can finish opening after the
      // story runner is ready. Dismiss its actual close control, not a timing sleep.
      const close = f.locator('.galactic-story-summary [data-id="IDC_SUMMARY_DIALOG_CLOSE_BUTTON"]:visible');
      await page.addLocatorHandler(close, () => close.click());
    }
    await page.screenshot({ path: join(tmpdir(), `ui-layout-${mode}.png`) });
    const pause = deck.locator(`[data-component="${mode === 'galaxy' ? 'B_PLAY_PAUSE' : 'B_PLAY_PAUSE_T'}"]`);
    const paused = () => frame.evaluate(() => (game.galactic ? game.userPaused : game.paused));
    const icon = pause.locator('.hb-art-icon');
    if (!(await icon.evaluate(node => node.hidden))) assert(await icon.isVisible(), 'Mapped native artwork visible');
    assert(await pause.evaluate(n => n.parentElement.className === 'deck-pinned'));
    const before = await paused();
    await pause.click();
    assert.notEqual(await paused(), before);
    const radar = f.locator(mode === 'galaxy' ? '#cmdbar > .galactic-radar' : '#cmdbar > #minimap');
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      // The mounted game is an iframe. Wait for its resize handler, not only the host viewport.
      await frame.waitForFunction(w => innerWidth === w && document.querySelector('.shared-command-deck')?.getBoundingClientRect().right <= w, width);
      const [a, b] = await Promise.all([deck.boundingBox(), radar.boundingBox()]);
      assert(b.x + b.width <= a.x + 1 && a.x + a.width <= width && Math.abs(b.y - a.y) < 2, JSON.stringify({ a, b }));
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    const context = f.locator('.shared-command-context');
    assert((await context.boundingBox()).x < 10);
    const heroFrame = await context.locator('[data-widget="heroes"] #hero_good').elementHandle();
    if (mode !== 'galaxy') {
      assert.equal(await context.locator('[data-widget="activity"] #sidebar').count(), 1);
      assert.equal(await deck.locator('#reinforceWin').count(), 1);
      // A disposable reserve makes the real game's tray and placement handler testable
      // without waiting for AI battles or changing any saved campaign.
      await frame.evaluate(mode => {
        const b = game.ui.bar,
          p = b.player;
        if (!p.reinforcements.length) {
          const type = b.world.units.find(u => u.player === p && u.isMobile)?.type || b.world.units.find(u => u.player === p)?.type;
          if (!type) throw Error('Missing mounted player unit for reserve');
          p.reinforcements.push(type);
        }
        // A full-cap army legitimately makes every card non-interactive.
        // Provide room in the disposable fixture; do not bypass the card handler.
        if (mode === 'land') {
          const world = game.world;
          world.popOverride = Math.max(p.popCap, p.pop + Math.max(...p.reinforcements.map(t => world.popOf(t))));
        }
        b.refresh();
      }, mode);
      await deck.locator('[data-component="B_REINFORCEMENT"]').click();
      const card = deck.locator('#reinforceWin .rslot[tabindex="0"]').first();
      assert.equal(Math.round((await card.boundingBox()).width), 56);
      await card.press('Enter');
      assert(await frame.evaluate(() => !!game.ui.placing), 'Docked reserve still arms placement');
      await deck.locator('.rclose').press('Enter');
      assert.equal(await deck.locator('[data-widget="reserves"]').isVisible(), false);
    } else {
      assert.equal(await deck.locator('.deck-groups > div:not(.deck-pinned)').first().getAttribute('aria-label'), 'Mod commands');
      await context.locator('[data-control="b_planet_tab"]').click();
      assert.equal(await frame.evaluate(() => game.ui.tab), 'ground');
      await context.locator('[data-control="b_space_tab"]').click();
      assert.equal(await frame.evaluate(() => game.ui.tab), 'space');
    }
    // Change/reset in the real pause-menu Settings, not by calling the layout API.
    const original = await pause.elementHandle();
    await deck.locator('[data-deck-label="Menu"]').click();
    const dialog = f.locator('.dlg[data-layout-dialog="IDD_GAME_OPTIONS_DIALOG"]');
    const dialogTransform = () =>
      dialog.evaluate(d => ({ scale: Number(d.style.transform.match(/scale\(([^,)]+)/)?.[1]), css: d.style.transform }));
    const initialDialog = await dialogTransform();
    await f.locator('[data-id="IDC_INGAME_OPTIONS"]:visible').click();
    await tab('Gameplay').click();
    await tab('UI Layout').click();
    await tab(name).click();
    await bound('Presentation').focus();
    const mirror=settings.locator('.us-guide[data-scene="layout"]');await mirror.waitFor();
    assert.equal(await mirror.locator('small').textContent(),'Current command bar');
    const mirrored=mirror.frameLocator('iframe').locator('#cmdbar .shared-command-deck');await mirrored.waitFor();
    assert.equal(await mirrored.locator('[data-deck-action]').count(),await deck.locator('[data-deck-action]').count());
    await item('Commands', pauseId);
    const originalRect = await pause.boundingBox();
    await lib.getByRole('button', { name: 'Position on screen', exact: true }).click();
    const layer = settings.locator('.us-place-layer');
    await layer.press('Shift+ArrowRight');
    await layer.getByRole('button', { name: 'Apply position' }).click();
    assert.equal(await lib.getByLabel('Horizontal offset', { exact: true }).inputValue(), '14');
    const movedRect = await pause.boundingBox();
    assert(movedRect.x > originalRect.x + 5, 'Original node actually moved');
    await (await item('Commands', pauseId)).selectOption('strip');
    assert(await original.evaluate(n => n.closest('.shared-command-context') !== null));
    await (await item('Commands', pauseId)).selectOption('mark');
    assert(await original.evaluate(n => getComputedStyle(n).outlineStyle === 'solid' && !n.closest('.deck-pinned, .deck-shortcuts')));
    if (!process.env.UI_TEST_BATTLE && !process.env.UI_TEST_FALL) {
      await (await item('Dialog windows', 'IDD_GAME_OPTIONS_DIALOG')).selectOption('default');
      const currentDialog = await dialogTransform();
      assert(Math.abs(currentDialog.scale / initialDialog.scale - 1.25) < 0.01, JSON.stringify({ initialDialog, currentDialog }));
    }
    await (await item('Dialog controls', 'IDC_INGAME_OPTIONS')).selectOption('mark');
    await field('Vertical offset', 9);
    await field('Size (%)', 90);
    await (await item('Dialog windows', 'IDD_GAME_OPTIONS_DIALOG')).selectOption('right');
    await back();
    assert(await dialog.evaluate(d => Math.abs(d.getBoundingClientRect().right - (innerWidth - 8)) < 1));
    const options = dialog.locator('[data-id="IDC_INGAME_OPTIONS"]');
    assert(await options.evaluate(n => getComputedStyle(n).outlineStyle === 'solid'));
    await options.click();
    await tab('Gameplay').click();
    await tab('UI Layout').click();
    await tab(name).click();
    // Artwork is editable even in the authored presentation, without cloning commands.
    await bound('Presentation').selectOption('original');
    if (!(await lib.evaluate(e => e.open))) await lib.locator('summary').click();
    await lib.getByLabel('Show items').selectOption('Artwork');
    const art = JSON.parse(await lib.getByLabel('Matching controls').inputValue())[1];
    await lib.getByRole('button', { name: 'Position on screen', exact: true }).click();
    const artLayer = settings.locator('.us-place-layer');
    await artLayer.press('ArrowLeft');
    await artLayer.getByRole('button', { name: 'Cancel' }).click();
    assert.equal(await f.locator('[data-layout-art]').count(), 0, 'Cancel puts the original art back');
    await field('Horizontal offset', 18);
    await field('Opacity (%)', 72);
    await f.locator(`[data-layout-art="${art}"][data-geometry-edited]`).waitFor({ state: 'attached' });
    await lib.getByRole('button', { name: 'Reset element geometry' }).click();
    assert.equal(await f.locator('[data-layout-art]').count(), 0);
    await bound('Presentation').selectOption('shared');
    await bound('Command dock').selectOption('left');
    assert((await deck.boundingBox()).x < 10);
    await bound('Hero portraits').selectOption('dock');
    assert(await heroFrame.evaluate(node => node.closest('.shared-command-deck') !== null));
    await bound('Command artwork').selectOption('text');
    assert(!(await icon.isVisible()));
    await settings.getByRole('button', { name: `Restore ${name} layout` }).click();
    assert(await bound('Command dock').isDisabled());
    assert(
      await original.evaluate(
        node =>
          node.parentNode.id === 'cmdbar' && !node.hasAttribute('data-deck-action') && !node.parentNode.hasAttribute('data-deck-radar')
      )
    );
    assert.equal(await context.count(), 0);
    assert(await heroFrame.evaluate(node => node.parentNode.id === 'hud'));
    if (mode !== 'galaxy')
      assert(await frame.evaluate(() => ['sidebar', 'reinforceWin'].every(id => document.getElementById(id).parentNode.id === 'hud')));
    assert.equal(await frame.evaluate(mode => localStorage.getItem('swr-ui-layout-v1-' + mode), mode), null);
    await back();
    assert.deepEqual(errors, []);
    console.log(
      `PASS: mounted ${name} deck, panel placement and artwork, live commands, minimap geometry at two widths, original controls restored.`
    );
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
