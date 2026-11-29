// Fresh Universal campaign. Exercise disk hits (new launcher), a missing
// extension (older launcher), and eight real, distinct cards in one fleet.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/', { waitUntil: 'domcontentloaded' });
    const ui = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_CUSTOM_CAMPAIGN_BUTTON'])
      await ui.locator(`[data-id="${id}"]:visible`).click({ timeout: 120000 });
    const board = ui.locator('.uc-atlas');
    await board.getByRole('button', { name: /Equal Footing/ }).click();
    await board.locator('.uc-start').click();
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    await frame.waitForFunction(() => window.game?.story && !game.warming && game.view, null, { timeout: 120000 });
    const arrival = await frame.evaluate(async () => {
      game.storyDialog?.close();
      game.setUserPaused(true);
      const s = game.surfaceCommand, a = s.build.portraits;
      window.portraitJobs = 0;
      const still = a.still.bind(a);
      a.still = j => { window.portraitJobs++; return still(j); };
      const p = game.galaxy.planets.find(p => p.owner === game.me && p.garrison.length && p.groundStructures.length && p.type.str('Land_Tactical_Map'));
      const start = performance.now();
      game.zoomIn(p.index);
      while (game.view.zoom !== 1 && performance.now() - start < 15000) await new Promise(requestAnimationFrame);
      const tiles = [...s.build.roster.querySelectorAll('button[data-empty="false"]')];
      return { name: p.name, tiles: tiles.length, prepared: tiles.filter(b => b.querySelector('.surface-portrait')?.naturalWidth).length,
        art: tiles.filter(b => [...b.querySelectorAll('img')].some(i => i.naturalWidth && getComputedStyle(i).visibility === 'visible')).length,
        ms: Math.round(performance.now() - start), library: a.stillLibrary?.size || 0 };
    });
    console.log('First arrival:', arrival);
    assert(arrival.tiles && arrival.art === arrival.tiles, 'every occupied stock tile has visible art at arrival');
    if (process.env.EXPECT_EXTENSION) assert.equal(arrival.prepared, arrival.tiles, 'all stock subjects painted from their extension');
    await frame.waitForFunction(() => game.surfaceCommand.field?.detailReady, null, { timeout: 120000 });
    await frame.evaluate(async () => {
      const { db } = await import('/js/gamedata.js'), { forceKind } = await import('/js/game/galaxy.js');
      const s = game.surfaceCommand, p = s.planet, owner = game.me;
      const types = [...db.types.values()].filter(t => forceKind(t) === 'starship' && t.str('Space_Model_Name')).slice(0, 7);
      const wing = [...db.types.values()].find(t => forceKind(t) === 'squadron' && /x.wing|xwing/i.test(t.name));
      if (!wing || types.length !== 7) throw Error('Expected stock hulls and X-wing squadron');
      const fleet = game.galaxy.fleets.find(f => f.owner === owner && f.planet === p.index && !f.leg);
      if (fleet) { fleet.slot = 0; fleet.units = [wing, ...types].map(type => ({ type, owner })); }
      else game.galaxy.fleets.push({ planet:p.index, owner, slot:0, units:[wing,...types].map(type => ({ type, owner })) });
      p.structureSlots = 8;
      s.refresh(true);
    });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const geometry = await frame.evaluate(async () => {
        await new Promise(requestAnimationFrame);
        const s = game.surfaceCommand;
        return [s.fleets.panes.get(0).cards, s.build.sites, s.build.unitTiles].map(el => {
          const buttons = [...el.querySelectorAll('button')], box = el.getBoundingClientRect();
          const clip = (el.closest('.sc-roster') || el).getBoundingClientRect();
          return { slots: buttons.length, overflow: el.scrollWidth - el.clientWidth, vertical: el.scrollHeight - el.clientHeight,
            outsideY: buttons.filter(b => { const r = b.getBoundingClientRect(); return r.top < clip.top - 1 || r.bottom > clip.bottom + 1; }).length,
            outsideX: buttons.filter(b => { const r = b.getBoundingClientRect(); return r.left < box.left - 1 || r.right > box.right + 1; }).length };
        });
      });
      console.log(`${width}px:`, geometry);
      assert.deepEqual(geometry.slice(0, 2).map(g => g.slots), [8, 8]);
      assert.equal(geometry[0].vertical, 0, 'ordinary eight-card fleet needs no scrollbar in either direction');
      assert(geometry.every(g => !g.overflow && !g.outsideX && !g.outsideY), 'all fleet, building and garrison cards fit horizontally');
      const cards = ui.locator('.sc-fleet[data-slot="0"] > .sc-cards button');
      // Tab is also a configurable campaign command. Check that focusing the
      // final real button never needs to move the manifest sideways.
      await cards.nth(7).focus();
      assert(await cards.nth(7).evaluate(b => b === document.activeElement && b.parentNode.scrollLeft === 0));
      if (process.env.PORTRAIT_SHOT_DIR) await page.screenshot({ path: require('node:path').join(process.env.PORTRAIT_SHOT_DIR, `orbit-${width}.jpg`) });
    }
    if (process.env.EXPECT_SHIP) await ui.locator('.sc-fleet [data-type*="x-wing" i] img.surface-portrait,.sc-fleet [data-type*="xwing" i] img.surface-portrait').first().waitFor();
    assert.equal(await frame.evaluate(() => window.portraitJobs), 0, 'no portrait bake during play, even for a missing hull');
    assert.deepEqual(errors, []);
    console.log('PASS: mounted roster artwork, eight-slot layout, zero live portrait bakes.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
