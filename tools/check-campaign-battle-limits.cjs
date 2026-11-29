// Mounted Universal smoke check; uses a throwaway browser profile and no shared player saves.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const host = process.env.HOST || 'http://127.0.0.1:8590/';
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(120000);
    await page.goto(host);
    const f = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_CUSTOM_CAMPAIGN_BUTTON']) await f.locator(`[data-id="${id}"]`).click();
    const board = f.locator('.uc-atlas');
    await board.locator('.uc-map-choice[aria-pressed="true"]').waitFor();
    await board.getByRole('tablist', { name: 'Campaign setup' }).getByRole('tab', { name: 'Settings' }).click();
    const land = board.getByRole('slider', { name: 'Land battle limit' }), space = board.getByRole('slider', { name: 'Space battle limit' });
    assert.equal(await land.getAttribute('aria-valuetext'), 'Campaign default');
    await land.focus();
    for (let i = 0; i < 4; i++) await land.press('ArrowRight');
    assert.equal(await land.getAttribute('aria-valuetext'), '20');
    assert.equal(await space.getAttribute('aria-valuetext'), 'Campaign default');
    for (let i = 0; i < 5; i++) await space.press('ArrowRight');
    assert.equal(await space.getAttribute('aria-valuetext'), '250');
    await page.setViewportSize({ width: 390, height: 844 });
    assert(await space.isVisible());
    assert(await board.getByRole('button', { name: 'Start campaign' }).isEnabled());
    await page.setViewportSize({ width: 1366, height: 768 });
    if (process.env.CAPS_FORM_ONLY) { console.log('PASS: mounted setup shows independent 20 / 250 at ' + host); return; }
    await board.getByRole('button', { name: 'Start campaign' }).click();
    const frame = page.frames().find(fr => fr.parentFrame() === page.mainFrame());
    await frame.waitForFunction(() => !!window.game?.story && !!game.ui && !!game.galaxy?.planets.length && !game.warming, null, { timeout: 150000 });
    const actual = await frame.evaluate(async () => {
      const game = window.game, g = game.galaxy;
      const { snapshotGalaxy, startingGalaxy, applyGalaxy } = await import('/js/game/galaxy.js');
      const copy = startingGalaxy(game.data, g.campaign);
      applyGalaxy(copy, JSON.parse(JSON.stringify(snapshotGalaxy(g))));
      // Ask the real planners for both setups without starting a war in the player's running game.
      const probe = Object.create(game);
      probe.story = null;
      const p = g.planets.find(p => p.owner && p.owner !== game.me && !p.background);
      const battle = { p: p.index, attacker: game.me, defender: p.owner };
      const setups = ['land', 'space'].map(mode => { probe.battle = { ...battle, mode }; return probe.battleSetup().popCap; });
      return { galaxy: [g.landPopCap, g.spacePopCap], restored: [copy.landPopCap, copy.spacePopCap], setups };
    });
    for (const [name, pair] of Object.entries(actual)) assert.deepEqual(pair, [20, 250], name);
    const portrait = await frame.evaluate(async () => {
      // Use one mounted, named hero even on a starting map with no heroes fielded yet.
      const b = window.game.ui, { db } = await import('/js/gamedata.js');
      const type = [...db.types.values()].find(t => t.bool('Is_Named_Hero') && t.str('Icon_Name'));
      const entry = { e: { id: -777, player: b.player, healthFrac: 1 }, type };
      try {
        b.heroRow('good', [entry]);
        const slot = b.heroBars.good.el.querySelector('.heroslot');
        slot.dispatchEvent(new MouseEvent('mouseenter'));
        const shown = window.game.heroTip?.type === type;
        b.heroRow('good', []);
        return { shown, cleared: !window.game.heroTip && !slot.isConnected };
      } finally { b.refreshHeroes(); }
    });
    assert.deepEqual(portrait, { shown: true, cleared: true });
    // Open the same pause-menu route the map's Menu button invokes, then use its real controls.
    await frame.evaluate(() => window.game.menus.main());
    await f.locator('[data-id="IDC_INGAME_OPTIONS"]:visible').click();
    const settings = f.locator('[data-universal-screen="settings"]');
    await settings.getByRole('tab', { name: 'Gameplay', exact: true }).click();
    const inGameLand = settings.getByRole('slider', { name: 'Land battle limit' });
    await inGameLand.press('ArrowRight');
    assert.deepEqual(await frame.evaluate(() => [game.galaxy.landPopCap, game.galaxy.spacePopCap]), [25, 250]);
    await inGameLand.press('Home');
    assert.equal(await inGameLand.getAttribute('aria-valuetext'), 'Campaign default');
    assert.deepEqual(await frame.evaluate(() => [game.galaxy.landPopCap ?? 0, game.galaxy.spacePopCap]), [0, 250]);
    console.log('PASS: mounted launch, snapshot restore, both tactical setups, in-game limits and hero portrait cleanup at ' + host, actual);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
