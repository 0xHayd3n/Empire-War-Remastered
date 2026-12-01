// Launch through the mounted window with the authored HUD and fresh player preferences.
const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict'),
  { join } = require('node:path'),
  { existsSync, readFileSync } = require('node:fs'),
  { tmpdir } = require('node:os');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const mode = process.argv[2] || 'galaxy',
      galaxy = mode === 'galaxy',
      profile = process.env.UI_TEST_BATTLE || 'stock';
    const p = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    p.setDefaultTimeout(45000);
    const errors = [];
    p.on('pageerror', e => {
      errors.push(e.message);
      console.error(e.message);
    });
    if (process.argv.includes('--checkout')) {
      await p.route(
        url =>
          url.hostname === '127.0.0.1' &&
          (/^\/js\/[\w./-]+\.js$/.test(url.pathname) || url.pathname === '/play.html' || /^\/[\w-]+\.css$/.test(url.pathname)),
        async route => {
          const pathname = new URL(route.request().url()).pathname;
          const file = join(__dirname, '../public', pathname);
          if (!existsSync(file)) return route.continue();
          if (pathname === '/play.html') {
            const response = await route.fetch();
            const glue = (await response.text()).match(/<meta name="swr-universal"[\s\S]*?(?=<\/head>)/)?.[0];
            assert(glue, 'Expected mounted play metadata');
            return route.fulfill({ response, body: readFileSync(file, 'utf8').replace('</head>', `${glue}</head>`) });
          }
          await route.fulfill({
            path: file,
            headers: {
              'cross-origin-resource-policy': 'same-origin',
              'cross-origin-opener-policy': 'same-origin',
              'cross-origin-embedder-policy': 'require-corp'
            }
          });
        }
      );
    }
    await p.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const f = p.frameLocator('#game');
    for (const id of [
      'TITLE_PLAY',
      'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES',
      galaxy ? 'IDC_CUSTOM_CAMPAIGN_BUTTON' : 'IDC_SKIRMISH_GAMES_BUTTON'
    ])
      await f.locator(`.title-menu [data-id="${id}"]`).click();
    if (galaxy) {
      const b = f.locator('.uc-atlas');
      if (profile === '1125571106') {
        await b.getByRole('button', { name: 'New Republic', exact: true }).click();
        const row = b.locator('[data-family="KnownSmall_Era_1_Rebel"]');
        if (!(await row.isVisible()))
          await b.locator(`[aria-controls~="${await row.locator('xpath=ancestor::tr').getAttribute('id')}"]`).click();
        await row.click();
      } else {
        assert.equal(profile, 'stock');
        await b.getByRole('button', { name: /Equal Footing/ }).click();
      }
      await b.locator('.uc-start').click();
    } else {
      const b = f.locator('.op-setup');
      await b.getByRole('searchbox').fill('Kuat ' + mode);
      await b.locator(`[data-world="Kuat"][data-domain="${mode}"][data-source="${profile}"]`).first().click();
      await f.locator(`.op-setup[data-profile="${profile}"] .op-go:enabled`).click();
    }
    const pause = f.locator(`#cmdbar [data-component="${galaxy ? 'B_PLAY_PAUSE' : 'B_PLAY_PAUSE_T'}"]`),
      play = f.getByRole('button', { name: /resume game/i, exact: true }),
      edge = f.locator('.game-pause-edge');
    await pause.waitFor({ timeout: 150000 });
    const frame = p.frames().find(fr => fr.parentFrame() === p.mainFrame());
    await frame.waitForFunction(
      gal => (gal ? !!window.game?.story : !!window.game?.world?.units?.length && !game.cine?.on && !game.warming),
      galaxy,
      { timeout: 150000 }
    );
    if (galaxy) {
      // The opening story owns its pause. Finish the briefing before trying the player's pause.
      const close = f.locator('.galactic-story-summary [data-id="IDC_SUMMARY_DIALOG_CLOSE_BUTTON"]:visible');
      await close.waitFor();
      assert.equal(await edge.count(), 0);
      await close.click();
      await frame.waitForFunction(() => !game.paused && !game.controlsLocked && !game.galacticPauseCount);
    }
    if (galaxy && process.argv.includes('--smart')) {
      const fixture = async () =>
        frame.evaluate(async () => {
          const g = game.galaxy;
          const { db } = await import('/js/gamedata.js');
          const ship = db.type(game.me === 'Rebel' ? 'Corellian_Corvette' : 'Tartan_Patrol_Cruiser');
          const a = g.planets.find(
            p =>
              p.selectable &&
              !p.restricted &&
              p.owner === game.me &&
              g.links[p.index].some(({ to }) => g.planets[to].selectable && !g.planets[to].restricted && g.planets[to].owner === game.me)
          );
          if (!ship || !a) throw Error('Expected two linked friendly planets for the fixture');
          const b = g.links[a.index].find(
            ({ to }) => g.planets[to].selectable && !g.planets[to].restricted && g.planets[to].owner === game.me
          ).to;
          const fleet = { planet: a.index, owner: game.me, units: [{ type: ship }], path: [], dest: -1, leg: null, pos: null, slot: 0 };
          g.fleets.push(fleet);
          if (!game.moveFleet(fleet, b)) throw Error('Fleet order refused');
          fleet.leg.t = 1e7; // Use the native arrival callback without waiting for the whole trip.
          game.simulate(1 / 30);
          return { paused: game.userPaused, selected: game.selected, target: b, pending: game.busy, name: g.planets[b].name };
        });
      const settings = async () => {
        await p.keyboard.press('Escape');
        await f.locator('[data-id="IDC_INGAME_OPTIONS"]:visible').click();
        const s = f.getByRole('dialog', { name: 'Settings', exact: true });
        await s.getByRole('tab', { name: 'Gameplay', exact: true }).click();
        await require('./gameplay-test-fields.cjs').topic(s, 'pace');
        const control = s.getByRole('checkbox', { name: 'Pause when my fleet reaches its destination' });
        assert.equal(await control.isChecked(), false);
        await control.check();
        const approach = s.getByRole('checkbox', { name: 'Pause when an enemy approaches a defended system' });
        assert.equal(await approach.isChecked(), false);
        await approach.check();
        await s.getByRole('button', { name: 'Back', exact: true }).click();
        await f.locator('[data-id="IDC_GAME_OPTIONS_RESUME"]:visible').click();
        await frame.waitForFunction(() => !game.paused && !game.menus.open);
      };
      assert.notEqual((await fixture()).paused, true, 'A fresh profile does not pause on arrival');
      await settings();
      const hit = await fixture();
      assert(hit.paused && !hit.pending && hit.selected === hit.target, JSON.stringify(hit));
      await play.waitFor();
      await p.setViewportSize({ width: 390, height: 844 });
      const note = f.locator('.game-pause-event .game-pause-status');
      assert.match(await note.innerText(), /^Fleet arrived · /);
      const bounds = await note.boundingBox();
      assert(bounds.width > 50 && bounds.width <= 390 - 24);
      await play.press('Enter');
      await frame.waitForFunction(() => !game.paused && !game.smartPauseReason);
      const approach = await frame.evaluate(async target => {
        const { db } = await import('/js/gamedata.js');
        const { orderMove } = await import('/js/game/fleets.js');
        const g = game.galaxy;
        const enemy = game.me === 'Rebel' ? 'Empire' : 'Rebel';
        const a = g.links[target].find(({ to }) => !g.planets[to].restricted).to;
        const ship = db.type(enemy === 'Rebel' ? 'Corellian_Corvette' : 'Tartan_Patrol_Cruiser');
        const fleet = { planet: a, owner: enemy, units: [{ type: ship }], path: [], dest: -1, leg: null, pos: null, slot: 0 };
        g.fleets.push(fleet);
        if (!orderMove(g, fleet, target, null, null, { free: true, path: [target] })) throw Error('Could not order the hostile test fleet');
        game.simulate(1 / 30);
        return { paused: game.userPaused, selected: game.selected, stillApproaching: !!fleet.leg };
      }, hit.target);
      assert.deepEqual(approach, { paused: true, selected: hit.target, stillApproaching: true });
      assert.match(await note.innerText(), /^Enemy fleet approaching · /);
      await play.press('Enter');
      await frame.waitForFunction(() => !game.paused && !game.smartPauseReason);
      assert.deepEqual(errors, []);
      console.log('PASS Smart Pause: both options off by default, native arrival and hostile approach, camera focus and keyboard resume.');
      return;
    }
    const modern = f.locator('body > .game-pause-ui > button');
    await modern.waitFor();
    assert.notEqual(await modern.getAttribute('aria-label'), 'Resume game');
    await modern.click();
    await play.waitFor();
    assert(await frame.evaluate(() => game.paused));
    assert.equal(await f.locator('.script-shell[data-control="PAUSE_SHELL"]:visible').count(), 0);
    const time = () => frame.evaluate(() => (game.galactic ? game.galaxy.time : game.world.time));
    const stopped = await time();
    for (const [width, height] of [
      [1280, 800],
      [390, 844]
    ]) {
      await p.setViewportSize({ width, height });
      await frame.waitForFunction(w => innerWidth === w, width);
      const r = await play.boundingBox();
      assert(
        Math.abs(r.x + r.width / 2 - width / 2) < 2 && r.y >= 0 && r.y < height * 0.2 && r.width >= 44 && r.height >= 44,
        JSON.stringify(r)
      );
      assert(
        await edge.evaluate(
          el => getComputedStyle(el).pointerEvents === 'none' && !el.contains(document.elementFromPoint(innerWidth / 2, innerHeight / 2))
        )
      );
      await p.screenshot({ path: join(tmpdir(), `swr-freeze-${profile}-${mode}-${width}.png`) });
    }
    assert.equal(await time(), stopped);
    await play.click();
    await edge.waitFor({ state: 'detached' });
    await frame.waitForFunction(t => (game.galactic ? game.galaxy.time : game.world.time) > t, stopped);
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.keyboard.press('p');
    await play.waitFor();
    await play.focus();
    await play.press('Space');
    await edge.waitFor({ state: 'detached' });
    // The shell is a zero-sized coordinate origin; its authored children are the visible UI.
    const shell = f.locator('.script-shell[data-control="PAUSE_SHELL"]:not([hidden])');
    const setStyle = async (from, to) => {
      if (galaxy) await p.keyboard.press('Escape');
      else await f.locator('#cmdbar [data-component="B_OPTION_T"]').click();
      await f.locator('[data-id="IDC_INGAME_OPTIONS"]:visible').click();
      const s = f.getByRole('dialog', { name: 'Settings', exact: true });
      for (const n of ['Gameplay', 'UI Layout']) await s.getByRole('tab', { name: n, exact: true }).click();
      const choice = s.getByRole('combobox', { name: 'Pause presentation', exact: true });
      assert.equal(await choice.inputValue(), from);
      await choice.selectOption(to);
      assert.equal(await s.evaluate(() => JSON.parse(localStorage.getItem('swr-player-view-v1')).pausePresentation), to);
      await s.getByRole('button', { name: 'Back', exact: true }).click();
      await f.locator('[data-id="IDC_GAME_OPTIONS_RESUME"]:visible').click();
      assert.equal(await frame.evaluate(() => game.paused), true);
    };
    await pause.click();
    await play.waitFor();
    await setStyle('frozen', 'traditional');
    await modern.waitFor({ state: 'hidden' });
    assert.equal(await edge.count(), 0);
    if (galaxy) {
      await shell.locator('[data-control="ATTACK_BUTTON" i]').waitFor();
      await p.screenshot({ path: join(tmpdir(), `swr-traditional-${profile}-galaxy.png`) });
      await shell.locator('[data-control="ATTACK_BUTTON" i]').click();
    } else await pause.click();
    await frame.waitForFunction(() => !game.paused);
    assert(!(await modern.isVisible()));
    await pause.click();
    await setStyle('traditional', 'frozen');
    await play.waitFor();
    assert.equal(await shell.count(), 0);
    await p.keyboard.press('p');
    await edge.waitFor({ state: 'detached' });
    assert.equal(await frame.evaluate(() => game.paused), false);
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${profile} ${mode}: centered Pause/Play, frozen clock, keyboard resume, real traditional presentation, switching both ways while paused and two viewport sizes`
    );
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
