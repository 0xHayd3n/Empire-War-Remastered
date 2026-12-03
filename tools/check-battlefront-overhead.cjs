// Open a normal, freshly mounted Battlefront match. No dev launch or renderer flags.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const profile = process.env.UI_TEST_BATTLE || 'stock';
const world = process.env.UI_TEST_WORLD || 'Kuat';
const fallback = process.argv.includes('--fallback');
const balance = process.argv.includes('--balance');
const rig = process.argv.includes('--rig');

(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(45000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const ui = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON'])
      await ui.locator(`.title-menu [data-id="${id}"]`).click();
    const board = ui.locator('.op-setup');
    await board.getByRole('searchbox').fill(`${world} land`);
    await board.locator(`[data-world=${JSON.stringify(world)}][data-domain="land"][data-source="${profile}"]`).first().click();
    const mounted = ui.locator(`.op-setup[data-profile="${profile}"]`);
    await mounted.getByRole('tab', { name: 'Settings', exact: true }).click();
    await mounted.getByLabel('Play this match in Battlefront mode').check();
    await mounted.locator('.op-go:enabled').click();
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    if (fallback) {
      await frame.waitForFunction(() => !!window.game?.shooter?.sky && game.world.time > 3,
        undefined, { timeout: 105000, polling: 300 });
      const state = await frame.evaluate(() => ({
        factions: game.factions,
        fleet: !!game.shooter.sky.space,
        deployment: game.shooter.panel?.isConnected
      }));
      assert(!state.fleet && state.deployment, JSON.stringify(state));
      assert.deepEqual(errors, []);
      console.log(`PASS ${profile}: land-only detachments keep their deployment and sky without a substitute fleet.`, state);
      return;
    }
    try {
      await frame.waitForFunction(() => !!window.game?.shooter?.sky?.space?.ready, undefined, { timeout: 105000, polling: 300 });
      await frame.waitForFunction(() => game.shooter.sky.space.tick > 15 && game.shooter.sky.space.outer.visible,
        undefined, { timeout: 30000, polling: 300 });
    } catch (e) {
      console.error('Mounted sky state:', errors, await frame.evaluate(() => {
        const g = window.game, sky = g?.shooter?.sky;
        return { mode: g?.setup?.mode, tick: sky?.space?.tick, time: g?.world?.time, failed: sky?.space?.failed,
          paused: g?.paused, factions: g?.factions, deploy: document.querySelector('.battlefront-deploy')?.checkVisibility() };
      }));
      throw e;
    }
    const state = await frame.evaluate(() => {
      const g = game, sky = g.shooter.sky, space = sky.space;
      return { map: g.setup.mapFile, tick: space.tick, ships: space.w.units.filter(u => !u.dead && u.model).length,
        inScene: space.outer.parent === g.scene, fiber: g.renderer.isFiberRenderer === true, deployment: g.shooter.panel?.isConnected };
    });
    assert(state.inScene && state.ships >= 2 && state.deployment, JSON.stringify(state));
    const impact = await frame.evaluate(async () => {
      const g = game, { CELL, heightAt } = await import('/js/game/terrain.js');
      const { terrain, viewFogged } = g.world;
      if (!g.scars?.pits.ready) return { ready: false, reason: g.scars?.pits.reason };
      const stride = (terrain.width || terrain.size) - 1;
      for (let j = 4; j < (terrain.height || terrain.size) - 4; j++) for (let i = 4; i < stride - 4; i++) {
        const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
        if (viewFogged.call(g.world, x, y) || terrain.paint.triAt[2 * (j * stride + i)] < 0) continue;
        const before = heightAt(terrain, x, y);
        g.shooter.digCrater(x, y, 18, 4);
        g.scars.pits.sync();
        const offset = g.scars.pits.drawnOffsetAt(x, y);
        if (offset < 0) return { offset, delta: heightAt(terrain, x, y) - before };
      }
      return { ready: true, applied: false };
    });
    assert(impact.offset < 0, `An overhead impact reaches Universal’s drawn terrain: ${JSON.stringify(impact)}`);
    if (balance) {
      const hits = await frame.evaluate(async () => {
        const { regularSoldier } = await import('/js/game/battlefront-balance.js');
        const w = game.world;
        const available = u => u.side >= 0 && u.side < w.playerSides && !u.dead && !u.inside && !u.limbo && regularSoldier(u);
        const target = w.units.find(available);
        if (!target) return null;
        const from = w.units.find(u => available(u) && u.weapon?.proj && w.enemy(u, target));
        if (!from) return null;
        // A controlled body hit through LandWorld, not a simulated player input.
        target.health = target.maxHealth;
        target.shield = 0;
        w.shotEnds({ from, w: from.weapon, z: target.z, x: target.x, y: target.y, damage: 1 }, target);
        return { from: from.type.name, target: target.type.name, fraction: target.health / target.maxHealth };
      });
      assert(hits && Math.abs(hits.fraction - 0.9) < 0.001, `Mounted soldier loses exactly a tenth from a regular body hit: ${JSON.stringify(hits)}`);
      console.log('Mounted Battlefront body-hit balance:', hits);
      const stand = await frame.evaluate(async () => {
        const { LAST_STAND_SECONDS } = await import('/js/game/battlefront-balance.js');
        const sh = game.shooter, w = game.world;
        const foe = w.team.findIndex((team, side) => side < w.playerSides && team !== w.team[sh.me]);
        if (foe < 0 || !sh.tickets?.[foe] || !w.units.some(u => u.side === foe && u.speed > 0 && !u.dead)) return null;
        const team = w.team[foe];
        sh.tickets[foe] = 0;
        sh.lastStand();
        const starts = sh.standSince.get(team);
        const survives = !w.beaten.has(team);
        // Age just this stand, not the game clock or the other systems' timers.
        sh.standSince.set(team, starts - LAST_STAND_SECONDS - 0.01);
        sh.lastStand();
        return { survivedOpening: survives, started: starts === w.time, expired: w.beaten.has(team), winnerStillIn: !w.beaten.has(w.team[sh.me]) };
      });
      assert.deepEqual(stand, { survivedOpening: true, started: true, expired: true, winnerStillIn: true });
      console.log('Mounted Battlefront last stand:', stand);
    }
    if (rig) {
      assert(!balance, 'Use separate matches for --balance and --rig');
      await ui.locator('.sh-deploy:visible .sh-go:enabled').click();
      await frame.waitForFunction(() => game.shooter.state === 'alive' && game.shooter.rigLive,
        undefined, { timeout: 55000, polling: 100 });
      const gait = await frame.evaluate(() => {
        const sh = game.shooter;
        return { third: sh.third, fitted: sh.rigFor === sh.body, weight: sh.rig.w,
          x: sh.body.x, y: sh.body.y, phase: sh.rig.phase };
      });
      assert(gait.third && gait.fitted && gait.weight > 0.5, JSON.stringify(gait));
      await page.keyboard.down('w');
      try {
        await frame.waitForFunction(({ x, y, phase }) => {
          const sh = game.shooter;
          return sh.rigLive && sh.rig.phase !== phase && Math.hypot(sh.body.x - x, sh.body.y - y) > 3;
        }, gait, { timeout: 12000 });
      } finally { await page.keyboard.up('w'); }
      await page.keyboard.press('AltLeft');
      await frame.waitForFunction(() => {
        const sh = game.shooter;
        return sh.rigLive && sh.P.roll && !sh.P.dash && sh.rig.rollW > 0;
      }, undefined, { timeout: 8000 });
      await frame.waitForFunction(() => !game.shooter.P.roll);
      await page.keyboard.press('b');
      await frame.waitForFunction(() => game.shooter.firstPerson && !!game.shooter.viewKit && !game.shooter.rigLive,
        undefined, { timeout: 15000, polling: 100 });
      console.log('Mounted Battlefront rig: stock gait advanced with movement, skeleton alone handled the dive roll, and first-person kit took over.');
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${profile}: overhead fleet advances in the live land scene; staged impact deforms terrain and deployment stays mounted.`, state, impact);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
