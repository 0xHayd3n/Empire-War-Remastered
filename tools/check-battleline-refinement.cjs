// Mounted Nightly UI check. BASE_URL can point to the built Universal window.
const assert = require('node:assert/strict');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { launchBrave } = require('./brave-browser.cjs');
const mode = process.argv[2] || 'space', profile = process.env.UI_TEST_BATTLE || 'stock';

(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const out = mkdtempSync(join(tmpdir(), `battleline-${mode}-${profile}-`));
    if (process.argv.includes('--checkout')) await require('./use-checkout-universal.cjs').useCheckout(page, { fiber: true });
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const ui = page.frameLocator('#game');
    if (mode === 'land') {
      await ui.getByRole('button', { name: 'System menu' }).click();
      await ui.getByRole('button', { name: 'Settings', exact: true }).click();
      const settings = ui.getByRole('dialog', { name: 'Settings', exact: true });
      await settings.getByRole('tab', { name: 'Gameplay', exact: true }).click();
      await require('./gameplay-test-fields.cjs').topic(settings, 'battlefront');
      await settings.getByLabel('Battlefront mode (land battles)').uncheck();
      await settings.getByRole('button', { name: 'Back', exact: true }).click();
    }
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON'])
      await ui.locator(`.title-menu [data-id="${id}"]`).click({ timeout: 90000 });
    await ui.locator('.op-setup').getByRole('searchbox').fill(`Kuat ${mode}`);
    await ui.locator(`[data-world="Kuat"][data-domain="${mode}"][data-source="${profile}"]`).first().click();
    await ui.locator(`.op-setup[data-profile="${profile}"] .op-go:enabled`).click();
    const deck = ui.locator('#cmdbar[data-battle-line]');
    await deck.waitFor({ timeout: 130000 });
    await Promise.all([page, ui].map(scope => scope.locator('.battle-plate').waitFor({ state: 'hidden', timeout: 130000 })));
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    // Settle the opening battle communication, without advancing either case past the same battle state.
    await frame.evaluate(() => document.getElementById('messages')?.replaceChildren());
    const playback = deck.locator('[data-component="B_PLAY_PAUSE_T"]');
    await playback.click();
    await page.mouse.move(700, 155);
    if (!process.argv.includes('--baseline')) await deck.locator('.deck-projector-subject[data-signal="idle"]').waitFor({ state: 'attached' });
    await page.screenshot({ path: join(out, 'idle.png') });
    const geometry = () => deck.evaluate(root => {
      const rect = sel => {
        const box = root.querySelector(sel)?.getBoundingClientRect();
        return box && [box.x, box.y, box.width, box.height];
      };
      const css = sel => {
        const node = root.querySelector(sel);
        return node && getComputedStyle(node).scrollbarWidth;
      };
      return { panel: rect('.shared-command-deck'), radar: rect('.deck-radar-frame'),
        rosterScroll: css('.deck-cards'), panelScroll: css('.deck-groups'),
        idle: root.querySelector('.deck-projector-subject')?.dataset.signal,
        comms: root.querySelector('.deck-projector-notices')?.dataset.signal,
        idleGlow: [...root.querySelectorAll('.deck-projector[data-signal="idle"] .deck-projector-stage')].some(n => n.checkVisibility()),
        nativeLeaks: [...root.querySelectorAll('.deck-cards .hslot.build, .deck-cells .hscroll')].filter(n => n.checkVisibility()).length,
        population: rect('.deck-resource-readout[data-resource="population"]'),
        pause: document.querySelector('.game-pause-status')?.getBoundingClientRect().toJSON(),
        legend: !!document.querySelector('.space-overview-key')?.checkVisibility() };
    });
    if (process.argv.includes('--fog')) {
      const result = await frame.evaluate(async () => {
        const { world: w, ui } = game, land = game.setup.mode === 'land';
        const me = land ? game.me : ui.player;
        const target = w.units.find(u => !u.dead && (land
          ? u.structure && u.side >= 0 && !w.ally(u.side, me) && u.holder
          : u.isStructure && u.player.id >= 0 && u.player.team !== me.team && u.obj));
        if (!target) throw Error('No enemy structure in this battle');
        // Reproduce a previously seen structure now inside the fog without
        // issuing player orders or editing normal game data.
        const original = w.viewFogged.bind(w), model = target.holder || target.obj;
        let hidden = false;
        game.setup.fog = w.fog = true;
        w.viewFogged = (x, y) => x === target.x && y === target.y ? hidden : original(x, y);
        if (land) target.everSeen = target.seen = true;
        else target.seenBy |= me.bit;
        const wait = async predicate => {
          const limit = performance.now() + 6000;
          while (!predicate() && performance.now() < limit) await new Promise(requestAnimationFrame);
          return predicate();
        };
        game.hudTimer = 0;
        const inView = await wait(() => model.visible && (land || ui.sees(target)));
        hidden = true;
        game.hudTimer = 0;
        const inFog = await wait(() => !model.visible);
        let pickable;
        if (land) {
          const hits = game.iconHits;
          game.iconHits = [{ u: target, x: 100, y: 100, r: 15 }];
          try { pickable = game.markerAt(100, 100) === target; }
          finally { game.iconHits = hits; }
        } else pickable = ui.sees(target);
        hidden = false;
        game.hudTimer = 0;
        const returns = await wait(() => model.visible && (land || ui.sees(target)));
        return { target: target.type.name, inView, inFog, pickable, returns };
      });
      assert(result.inView && result.inFog && !result.pickable && result.returns, JSON.stringify(result));
      assert.deepEqual(errors, []);
      console.log(`PASS: ${profile} ${mode} remembered structure model and hit target hide in fog and return on reveal.`, result);
      return;
    }
    const wide = await geometry();
    console.log('Evidence:', out, JSON.stringify(wide));
    assert(wide.panel[2] >= 340 && wide.radar[2] >= 345, 'The command bank and map are larger at desktop size');
    assert.equal(wide.rosterScroll, 'none', 'Hide the roster scrollbar without clipping its scrollable cards');
    assert.equal(wide.panelScroll, 'none', 'No command bank scrollbar');
    assert.equal(wide.idle, 'idle');
    assert.equal(wide.legend, false);
    assert.equal(wide.idleGlow, false);
    assert.equal(wide.nativeLeaks, 0);
    assert(wide.pause.height >= 40 && wide.pause.y >= 70, 'The new pause badge is prominent and below the clock');
    assert(wide.population[3] >= 25 && wide.population[1] + wide.population[3] <= 900, 'The population badge fits above the bottom edge');

    // Locate two actual on-screen contacts through the same pick API as the mouse.
    const points = await frame.evaluate(() => {
      const units = new Map(), land = game.setup.mode === 'land';
      for (let y = 175; y < innerHeight - 275; y += 12) for (let x = 72; x < innerWidth - 75; x += 12) {
        const u = land ? game.unitAt(x, y)?.squad : game.ui.pick(x, y);
        const own = land ? u?.side === game.me : u?.player === game.ui.player;
        if (own && u?.type && !u.dead && !u.isPad && !u.craft && !units.has(u.type.name) && !document.elementFromPoint(x,y)?.closest('#cmdbar'))
          units.set(u.type.name, [x, y]);
      }
      return [...units.values()];
    });
    assert(points.length, 'The mounted opening has a pickable unit or building');
    console.log('Battlefield pick coordinates:', points.slice(0, 2));
    const subject = deck.locator('.deck-projector-subject');
    await page.mouse.move(...points[0]);
    await deck.locator('.deck-projector-subject[data-signal="preview"] .deck-selection-portrait').waitFor();
    const heading = subject.locator('.deck-selection-name');
    const hovered = await heading.textContent();
    assert(hovered);
    await page.mouse.click(...points[0]);
    await deck.locator('.deck-projector-subject[data-signal="selection"]').waitFor();
    const chosen = await heading.textContent();
    if (points[1]) await page.mouse.move(...points[1]);
    else await page.mouse.move(700, 155);
    await frame.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    assert.equal(await heading.textContent(), chosen, 'Battlefield hover does not replace the selected subject');
    assert.equal(await subject.getAttribute('data-signal'), 'selection');
    assert.equal(await deck.locator('.deck-projector-details').getAttribute('data-signal'), 'idle', 'Unit hover never fills the command preview');
    await page.screenshot({ path: join(out, 'selection.png') });

    const support = deck.locator('.deck-support .hb:visible').first();
    if (await support.count()) {
      const box = await support.boundingBox();
      const [x, y, width, height] = (await geometry()).panel;
      const rail = await deck.locator('.deck-support').boundingBox();
      assert(box.width >= 55 && box.x + box.width <= x && Math.abs(rail.y - y) < 3 && box.y < y + height,
        `Support aligns to the live command bank: ${JSON.stringify({ box, rail })}`);
      assert.equal(await support.locator('.deck-action-caption').count(), 0);
      await support.hover();
      const art = deck.locator('.deck-projector-details[data-signal="preview"] .deck-projector-support-art');
      await art.waitFor();
      const preview = await art.boundingBox();
      assert(preview.x >= x && preview.x + preview.width <= x + width && preview.y >= y - 200 && preview.y + preview.height <= y,
        `Special preview is directly above the command bank: ${JSON.stringify(preview)}`);
      assert.equal(await heading.textContent(), chosen, 'Ability preview leaves the selected subject alone');
      await page.screenshot({ path: join(out, 'support.png') });
    }
    const openBuild = deck.getByRole('button', { name: 'Build units', exact: true });
    if (await openBuild.isVisible()) await openBuild.click();
    const build = deck.locator('.deck-deployment:visible');
    if (mode === 'space') {
      await build.waitFor();
      assert(await build.locator('.deck-utility-grid').isVisible() && await build.locator('.deck-order-grid .deck-deployment-tile').first().isVisible());
      await page.screenshot({ path: join(out, 'build.png') });
      await build.getByRole('button', { name: 'Orders', exact: true }).click();
      await build.waitFor({ state: 'hidden' });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.mouse.move(195, 145);
    await frame.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const narrow = await geometry();
    for (const box of [narrow.panel, narrow.radar, narrow.population])
      assert(box[0] >= -0.5 && box[0] + box[2] <= 390.5 && box[1] >= -0.5 && box[1] + box[3] <= 844.5, `Narrow HUD fits: ${JSON.stringify(box)}`);
    await page.screenshot({ path: join(out, 'narrow.png') });
    assert.deepEqual(errors, []);
    console.log(`PASS: ${profile} ${mode} Battle Line layout, battlefield hover, stable selection, and narrow screen.`, { build: mode === 'space', support: !!(await support.count()) });
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
