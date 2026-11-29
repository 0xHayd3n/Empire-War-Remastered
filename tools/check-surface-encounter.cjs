// Real pending-battle request in a disposable mounted Universal campaign. Place
// an existing enemy fleet at a defended world, then use the normal encounter path.
const assert = require('node:assert/strict'),
  { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }),
      errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const f = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_CUSTOM_CAMPAIGN_BUTTON'])
      await f.locator(`.title-menu [data-id="${id}"]`).click();
    const board = f.locator('.uc-atlas');
    await board.getByRole('button', { name: /Equal Footing/ }).click();
    await board.locator('.uc-start').click();
    const frame = page.frames().find(x => x.parentFrame() === page.mainFrame());
    await frame.waitForFunction(() => window.game?.story && game.view, null, { timeout: 150000 });
    const root = f.getByRole('region', { name: 'Surface command', exact: true });
    const go = root.getByRole('button', { name: 'Start Battle', exact: true });
    const index = await frame.evaluate(() => {
      game.storyDialog?.close();
      game.setUserPaused(true);
      const p = game.galaxy.planets.find(
        p => p.owner === game.me && p.garrison.length && p.groundStructures.length && p.type.str('Land_Tactical_Map')
      );
      game.zoomIn(p.index);
      return p.index;
    });
    await root.waitFor();
    await frame.waitForFunction(() => game.view.zoom === 1 && !game.view.dir, null, { polling: 50 });
    assert(await go.isHidden(), 'peaceful planet has no battle action');
    const defend = process.env.SURFACE_INVASION === 'defend',
      land = defend || process.env.SURFACE_INVASION === '1',
      arrow = root.locator('.sc-invasion-manifest');
    const berth = await frame.evaluate(() => game.surfaceCommand.fleets.panes.get(1).group.getBoundingClientRect().toJSON());
    assert(await arrow.isHidden());
    const conflict = await frame.evaluate(
      async ({ i, land, defend }) => {
        const g = game.galaxy,
          p = g.planets[i];
        if (land) {
          const { raiseGround, canLand } = await import('/js/game/invasion.js');
          if (defend) game.pendingBattle.disable(p.index, true); // exercise a native single-choice story restriction
          const source = defend
            ? g.planets.find(q => q.owner !== game.me && !q.background && q.garrison.some(u => u.type.str('Company_Transport_Unit')))
            : p;
          const f = source && raiseGround(g, source, source.owner);
          if (!f) return null;
          for (const q of defend ? [p] : g.planets) {
            if (q.owner === source.owner || q.background || q.destroyed || !q.garrison.length || !q.type.str('Land_Tactical_Map')) continue;
            // Stage the end of the orbital fight in this disposable galaxy; the
            // landing and pending decision still go through the campaign's checks.
            q.station = null;
            for (const other of g.fleets)
              if (other !== f && other.planet === q.index && other.owner !== f.owner) other.planet = source.index;
            f.planet = q.index;
            if (
              !canLand(g, f, q.index) ||
              (!defend &&
                game.battles.overrun({
                  p: q.index,
                  attacker: source.owner,
                  defender: q.owner,
                  mode: 'land',
                  options: { records: f.units }
                }))
            )
              continue;
            game.zoomIn(q.index);
            const ordered = defend
              ? await game.battles.engage(q.index, source.owner, q.owner, 'land', { records: f.units })
              : game.land(f, q.index);
            if (ordered && game.pendingBattle.request?.mode === 'land') return [source.owner, q.owner, q.index];
          }
          return null;
        }
        for (const f of g.fleets.filter(f => !f.leg && f.units.length && f.owner !== p.owner && f.owner !== 'Neutral')) {
          const prev = f.planet;
          f.planet = i;
          const r = { p: i, attacker: f.owner, defender: p.owner, mode: 'space', options: {} };
          if (!game.battles.overrun(r)) {
            await game.battles.engage(i, r.attacker, r.defender);
            return [r.attacker, r.defender, i];
          }
          f.planet = prev;
        }
        return null;
      },
      { i: index, land, defend }
    );
    assert(conflict, 'a real non-overrun encounter');
    const target = conflict[2];
    await frame.waitForFunction(
      single => {
        const s = game.surfaceCommand;
        return s.active && !s.encounter.root.hidden && !s.encounter.buttons[0].hidden && s.encounter.buttons[1].hidden === single;
      },
      defend,
      { polling: 40 }
    );
    assert(await frame.evaluate(() => !game.surfaceCommand.canOrder() && !!game.pendingBattle.request));
    if (!land) {
      await frame.evaluate(() => game.scriptUI.enable('choice_button_right', false));
      await frame.waitForFunction(() => game.surfaceCommand.encounter.buttons[1].disabled);
      await frame.evaluate(() => {
        game.scriptUI.enable('choice_button_right', true);
        game.zoomOut();
      });
      await frame.waitForFunction(
        () => !game.surfaceCommand.active && !game.scriptUI.shells.get(game.pendingBattle.name).root.hidden && !!game.pendingBattle.request
      );
      await frame.evaluate(i => game.zoomIn(i), target);
    }
    await frame.waitForFunction(
      () => {
        const s = game.surfaceCommand;
        return s.encounter.request && s.canPresent(s.encounter.request) && !s.encounter.root.hidden;
      },
      null,
      { polling: 50 }
    );
    const box = await frame.evaluate(() => game.surfaceCommand.encounter.buttons[0].getBoundingClientRect().toJSON());
    assert(Math.abs(box.x + box.width / 2 - 640) < 55 && box.y > 620, 'battle action is bottom-center');
    const a = await frame.evaluate(() => game.surfaceCommand.encounter.invasion.getBoundingClientRect().toJSON());
    assert.equal(a.width > 0, land, 'only a pending land battle replaces track two');
    if (land) {
      assert(
        await frame.evaluate(before => {
          const s = game.surfaceCommand,
            p = s.fleets.panes.get(1).group,
            b = p.getBoundingClientRect(),
            cy = b.y + b.height / 2;
          return (
            s.encounter.invasion.parentNode === p &&
            getComputedStyle(p).clipPath.startsWith('polygon(') &&
            b.width > before.width + 10 &&
            p.contains(document.elementFromPoint(b.right - 2, cy)) &&
            !p.contains(document.elementFromPoint(b.right - 2, b.top + 2)) &&
            !!s.frameUI.leaders.root.querySelector('[data-source="fleet-1"]')
          );
        }, berth),
        'the floating middle pane becomes the inward arrow and keeps its connector and card bay'
      );
    }
    if (process.env.SURFACE_SHOTS) {
      const cdp = await page.context().newCDPSession(page);
      const picture = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      await cdp.detach();
      require('node:fs').writeFileSync(
        require('node:path').join(require('node:os').tmpdir(), land ? 'surface-command-invasion.png' : 'surface-command-encounter.png'),
        Buffer.from(picture.data, 'base64')
      );
    }
    if (land) {
      assert(
        await frame.evaluate(() => {
          const e = game.surfaceCommand.encounter,
            n = e.arrowUnits.querySelector('.sc-card');
          const normal = [...document.querySelectorAll('.sc-fleet > .sc-cards .sc-card')].find(b => b.getClientRects().length);
          return (
            n &&
            (!normal || Math.abs(n.getBoundingClientRect().width - normal.getBoundingClientRect().width) < 1) &&
            !/start invasion/i.test(e.invasion.textContent) &&
            e.invasion.getAttribute('role') === 'group'
          );
        }),
        'the arrow pane contains a standard fleet card row, not another command'
      );
      assert(
        await frame.evaluate(() => {
          const e = game.surfaceCommand.encounter;
          return (
            [...e.arrowUnits.querySelectorAll('.sc-card b')].every(n => Number(n.textContent.slice(1)) > 0) &&
            e.housing.contains(e.buttons[0]) &&
            e.housing.contains(e.buttons[1])
          );
        })
      );
    }
    const hit = box;
    await frame.waitForFunction(
      () => {
        const s = game.surfaceCommand,
          b = s.encounter.buttons[0],
          r = b.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b;
      },
      land,
      { polling: 50 }
    );
    await page.mouse.click(hit.x + hit.width / 2, hit.y + hit.height / 2);
    await frame.waitForFunction(i => game.battle?.p === i && !game.pendingBattle.request, target, { polling: 40, timeout: 7000 });
    assert(await go.isHidden());
    assert.deepEqual(errors, []);
    console.log('PASS: peaceful view, pending decision, order locks and actual tactical handoff for', conflict.slice(0, 2).join(' vs '));
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
