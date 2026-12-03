// Mounted Nightly UI check. BASE_URL can point to the built Universal window.
const assert = require('node:assert/strict');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { launchBrave } = require('./brave-browser.cjs');
const mode = process.argv[2] || 'space', profile = process.env.UI_TEST_BATTLE || 'stock', worldName = process.env.UI_TEST_WORLD || 'Kuat';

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
      await ui.getByRole('button', { name: 'System menu' }).click({ timeout: 90000 });
      await ui.getByRole('button', { name: 'Settings', exact: true }).click();
      const settings = ui.getByRole('dialog', { name: 'Settings', exact: true });
      await settings.getByRole('tab', { name: 'Gameplay', exact: true }).click();
      await require('./gameplay-test-fields.cjs').topic(settings, 'battlefront');
      await settings.getByLabel('Battlefront mode (land battles)').uncheck();
      await settings.getByRole('button', { name: 'Back', exact: true }).click();
    }
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON'])
      await ui.locator(`.title-menu [data-id="${id}"]`).click({ timeout: 90000 });
    await ui.locator('.op-setup').getByRole('searchbox').fill(`${worldName} ${mode}`);
    await ui.locator(`[data-world=${JSON.stringify(worldName)}][data-domain="${mode}"][data-source="${profile}"]`).first().click();
    await ui.locator(`.op-setup[data-profile="${profile}"] .op-go:enabled`).click({ timeout: 60000 });
    const deck = ui.locator('#cmdbar[data-battle-line]');
    await deck.waitFor({ timeout: 130000 });
    await Promise.all([page, ui].map(scope => scope.locator('.battle-plate').waitFor({ state: 'hidden', timeout: 130000 })));
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    // Settle the opening battle communication, without advancing either case past the same battle state.
    await frame.evaluate(() => document.getElementById('messages')?.replaceChildren());
    const playback = deck.locator('[data-component="B_PLAY_PAUSE_T"]');
    await playback.click();
    // Move onto an actual HUD control, not a guessed empty spot that a different
    // opening camera may now place over a building.
    await deck.locator('[data-component="B_OPTION_T"]').hover();
    await page.mouse.move(1, 1);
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
        fieldCards: root.querySelectorAll('.deck-roster-field').length,
        emitter: getComputedStyle(root.querySelector('.deck-projector-roster'), '::after').content,
        banks: [...root.querySelectorAll('.deck-bank-label')].filter(n => n.checkVisibility()).map(n => n.textContent),
        commandMode: root.dataset.deckCommandMode,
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
          : u.isStation && u.player.id >= 0 && u.player.team !== me.team && u.obj));
        if (!target) throw Error('No enemy structure in this battle');
        // Reproduce a previously seen structure now inside the fog without
        // issuing player orders or editing normal game data.
        const original = w.viewFogged.bind(w), model = target.holder || target.obj;
        let hidden = false;
        game.setup.fog = w.fog = true;
        w.viewFogged = (x, y) => x === target.x && y === target.y ? hidden : original(x, y);
        if (land) target.everSeen = target.seen = true;
        else {
          target.seenBy |= me.bit;
          target.visMask = w.viewCells ? 0 : undefined; // exercise remembered sight without live detection
        }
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
        let freshModel, chart;
        if (!land) {
          const { radar } = ui;
          const colors = [];
          const ctx = document.createElement('canvas').getContext('2d');
          const rect = ctx.rect.bind(ctx);
          ctx.rect = (x, y, width, height) => {
            colors.push([Math.round(x), Math.round(y)]);
            rect(x, y, width, height);
          };
          const draw = () => {
            colors.length = 0;
            radar.drawIcons(ctx, { ...w, units: [target], squads: [], viewFogged: w.viewFogged }, me, () => 50, () => 50, 100, 100, 1, false, null, me.bit, true);
            return colors.length;
          };
          const hiddenContact = draw();
          target.visMask = me.bit;
          freshModel = await wait(() => model.visible && ui.sees(target));
          const exposedContact = draw();
          chart = { hiddenContact, exposedContact };
          target.visMask = undefined;
        }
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
        return { target: target.type.name, inView, inFog, pickable, returns, freshModel, chart };
      });
      assert(result.inView && result.inFog && !result.pickable && result.returns, JSON.stringify(result));
      if (mode === 'space') {
        assert(result.freshModel, 'Live hull sight reveals a station even if its centre fog cell is dark');
        assert.deepEqual(result.chart, { hiddenContact: 0, exposedContact: 1 }, 'The same sight state controls the station on radar');
      }
      assert.deepEqual(errors, []);
      console.log(`PASS: ${profile} ${mode} remembered structure model and hit target hide in fog and return on reveal.`, result);
      return;
    }
    const wide = await geometry();
    console.log('Evidence:', out, JSON.stringify(wide));
    assert(wide.panel[2] >= 340 && wide.radar[2] >= 345, 'The command bank and map are larger at desktop size');
    assert.equal(wide.rosterScroll, 'none', 'Hide the roster scrollbar without clipping its scrollable cards');
    assert(wide.panelScroll === 'none' || await deck.locator('.deck-groups').evaluate(n => getComputedStyle(n).overflow === 'visible'), 'No command bank scrollbar');
    assert(wide.fieldCards > 0, 'Deployed units appear before selection');
    assert.notEqual(wide.emitter, 'none', 'The physical emitter remains mounted at rest');
    const orders = deck.locator('.deck-command-pair .deck-order-grid');
    const utils = deck.locator('.deck-command-pair .deck-utility-grid');
    const assertIdleBanks = async () => {
      const idle = await geometry();
      assert.equal(idle.commandMode, 'idle');
      assert.deepEqual(idle.banks, ['Orders', 'Utilities']);
      const grids = await Promise.all([orders, utils].map(async bank => {
        assert(await bank.isVisible(), 'The empty grid stays visible');
        return bank.evaluate(grid => {
          const { gridTemplateColumns, gridTemplateRows } = getComputedStyle(grid);
          if ([...grid.children].some(child => getComputedStyle(child).display !== 'none')) return null;
          return [gridTemplateColumns.split(' ').length, gridTemplateRows.split(' ').length];
        });
      }));
      assert.deepEqual(grids, [[2, 4], [4, 3]], 'All empty slots stay visible without command buttons');
    };
    await assertIdleBanks();
    assert.equal(wide.idle, 'idle');
    assert.equal(wide.legend, false);
    assert.equal(wide.idleGlow, false);
    assert.equal(wide.nativeLeaks, 0);
    assert(wide.pause.height >= 40 && wide.pause.y >= 70, 'The new pause badge is prominent and below the clock');
    assert(wide.population[3] >= 25 && wide.population[1] + wide.population[3] <= 900, 'The population badge fits above the bottom edge');

    // Locate two actual on-screen contacts through the same pick API as the mouse.
    if (process.argv.includes('--opening')) {
      const opening = await frame.evaluate(async () => {
        const { tacticalViewYaw } = await import('/js/game/battleline-map.js');
        const { world, view } = game, land = game.setup.mode === 'land';
        const home = land ? game.viewHome : game.renderer.rig.home;
        const enemy = land ? world.points.find(p => p.reinforce && p.side >= 0 && !world.ally(p.side, game.me)) :
          world.units.find(u => u.isStation && u.player.id >= 0 && u.player.team !== game.ui.player.team);
        if (!home || !enemy) return null;
        const yaw = tacticalViewYaw(home.yaw, true), dx = enemy.x - home.x, dy = enemy.y - home.y;
        const cos = -(Math.cos(yaw) * dx + Math.sin(yaw) * dy) / Math.hypot(dx, dy);
        const audio = game.audio;
        const native = audio.playVoice;
        window.selectionVoices = [];
        audio.playVoice = function (who, name, ...args) {
          if (name) window.selectionVoices.push(name);
          return native.call(this, who, name, ...args);
        };
        return { cos };
      });
      assert(opening?.cos > 0.5, `Home camera faces the opposition: ${JSON.stringify(opening)}`);
      const ids = await deck.locator('.deck-roster-field').evaluateAll(nodes => nodes.map(n => n.dataset.rosterId));
      for (const id of ids) {
        if (await frame.evaluate(() => selectionVoices.length)) break;
        const card = deck.locator(`.deck-roster-field[data-roster-id=${JSON.stringify(id)}]`);
        if (await card.isVisible()) await card.click();
      }
      const audio = await frame.evaluate(() => ({ events: selectionVoices.slice(), faction: game.ui.player.faction?.detachment?.profile || '',
        host: document.querySelector('meta[name="swr-pack-revision"]')?.content.split(':')[0] || 'stock',
        bodies: game.setup.mode === 'land' ? game.world.units.filter(u => u.side === game.me && !u.dead).slice(0, 20).map(u => [u.type.name, u.type.str('SFXEvent_Select'), u.type.str('SFXEvent_Fleet_Select')]) : [] }));
      const voices = audio.events;
      if (!audio.faction || audio.faction === audio.host) assert(voices.length, `A roster click routes a mounted selection voice: ${JSON.stringify(audio)}`);
      await frame.evaluate(() => game.ui.select([]));
      await page.mouse.move(1, 1);
      await deck.locator('.deck-projector-subject[data-signal="idle"]').waitFor({ state: 'attached' });
      console.log('Opening camera and routed selection voice:', opening.cos, voices[0] || 'foreign detachment (no mounted voice bank)');
    }
    const points = await frame.evaluate(() => {
      const units = new Map(), land = game.setup.mode === 'land';
      for (let y = 155; y < innerHeight - 38; y += 12) for (let x = 38; x < innerWidth - 38; x += 12) {
        const u = land ? game.unitAt(x, y)?.squad : game.ui.pick(x, y);
        const own = land ? u?.side === game.me : u?.player === game.ui.player;
        if (own && u?.type && !u.dead && !u.isPad && !u.craft && !units.has(u.type.name) && !document.elementFromPoint(x, y)?.closest('#cmdbar, .game-pause-status'))
          units.set(u.type.name, [x, y]);
      }
      return [...units.values()];
    });
    console.log('Battlefield pick coordinates:', points.slice(0, 2));
    const subject = deck.locator('.deck-projector-subject');
    const heading = subject.locator('.deck-selection-name');
    if (points.length) {
      await page.mouse.move(...points[0]);
      await deck.locator('.deck-projector-subject[data-signal="preview"] .deck-selection-portrait').waitFor();
      assert(await heading.textContent());
      await page.mouse.click(...points[0]);
    } else {
      assert(process.argv.includes('--opening'), 'The mounted opening has a pickable unit or building');
      // The opening test has already verified the roster click and heading.
      // A large station can frame above the pixel probe on narrower starts.
      await deck.locator('.deck-roster-field').first().click();
    }
    await deck.locator('.deck-projector-subject[data-signal="selection"]').waitFor();
    const chosen = await heading.textContent();
    if (points[1]) await page.mouse.move(...points[1]);
    else await page.mouse.move(700, 155);
    await frame.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    assert.equal(await heading.textContent(), chosen, 'Battlefield hover does not replace the selected subject');
    assert.equal(await subject.getAttribute('data-signal'), 'selection');
    await deck.locator('xpath=self::*[@data-deck-command-mode="command"]').waitFor();
    const selected = await geometry();
    assert.deepEqual(selected.banks, ['Orders', 'Utilities']);
    assert(await deck.locator('.deck-command-pair [data-deck-action]:visible').count() > 0, 'Selection activates command tiles');
    assert(selected.panel.every((value, i) => Math.abs(value - wide.panel[i]) < 1), 'Selection does not move or resize the desktop panel');
    assert.equal(await deck.locator('.deck-projector-details').getAttribute('data-signal'), 'idle', 'Unit hover never fills the command preview');
    await page.screenshot({ path: join(out, 'selection.png') });

    const support = deck.locator('.deck-support .hb:visible').first();
    if (!process.argv.includes('--skip-support') && await support.count()) {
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
      await frame.evaluate(() => game.ui.bar.commandDeck.hologram.advice('Test transmission', 30, true));
      const transmission = deck.locator('.deck-projector-details[data-signal="transmission"] .deck-projector-notices');
      await transmission.waitFor();
      assert.equal(await transmission.textContent().then(t => t.includes('Test transmission')), true);
      assert(!await art.isVisible(), 'An incoming transmission takes precedence over the hovered command');
      await frame.evaluate(() => game.ui.bar.commandDeck.hologram.update(performance.now() + 40000));
      await art.waitFor();
    }
    const build = deck.getByRole('region', { name: 'Build', exact: true });
    const opener = deck.getByRole('button', { name: 'Build', exact: true });
    const rosterOrder = async () => {
      const items = await deck.locator('.deck-cards').evaluate(n => [...n.querySelectorAll(
        '.deck-roster-field, .deck-roster-ready, .deck-roster-build, .deck-card-slot:has(> .hslot.on:not(.build))'
      )].filter(x => x.checkVisibility()).sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x)
        .map(x => x.matches('.deck-roster-ready') ? 'reserve' : x.matches('.deck-roster-build') ? 'build' : 'field'));
      assert(items.includes('field'), 'The roster contains a live unit');
      assert.deepEqual(items, [...items.filter(x => x === 'field'), ...items.filter(x => x === 'reserve'), 'build']);
    };
    const slots = async (...banks) => {
      const data = await Promise.all(banks.map(bank => bank.evaluate(grid => {
        const frame = grid.closest('.deck-bank'), label = frame.querySelector('.deck-bank-label'), css = getComputedStyle(grid);
        const g = grid.getBoundingClientRect(), f = frame.getBoundingClientRect(), h = label.getBoundingClientRect();
        const panel = grid.closest('.shared-command-deck').getBoundingClientRect();
        return {
          tracks: [css.gridTemplateColumns, css.gridTemplateRows], x: f.x, right: f.right, y: f.y, inset: g.y - f.y,
          fits: f.left >= panel.left && f.right <= panel.right && h.left >= f.left && h.right <= f.right && h.bottom <= g.top,
          border: getComputedStyle(frame, '::before').clipPath !== 'none' && parseFloat(getComputedStyle(label).borderBottomWidth) > 0,
          children: [...grid.querySelectorAll('*')].filter(n => n.checkVisibility() && n.getBoundingClientRect().bottom > g.top + g.height * 0.9).slice(0, 20)
            .map(n => [n.tagName, n.className.baseVal || n.className, n.dataset.deckAction, getComputedStyle(n).gridArea, n.offsetHeight])
        };
      })));
      const shapes = data.map(bank => bank.tracks.map(track => track.split(' ').length));
      assert.deepEqual(shapes, [[2, 4], [4, 3]], `Both banks keep every slot, including vacancies: ${JSON.stringify(data)}`);
      assert(data.every(bank => bank.fits && bank.border) && data[0].right < data[1].x && data[0].y === data[1].y && data[0].inset === data[1].inset,
        `The divider separates the heading and the tiles into aligned frames: ${JSON.stringify(data)}`);
      return data.map(bank => bank.tracks);
    };
    const buildBanks = ['Upgrades', 'Units'].map(name => build.getByRole('group', { name }));
    await rosterOrder();
    assert(!await build.isVisible());
    const commandSlots = await slots(orders, utils);
    assert.equal(await deck.locator('.deck-bank-grid .deck-action-caption:visible').count(), 0, 'Order and utility tiles omit captions');
    console.log('Both command frames verified; opening Build.');
    await opener.click();
    assert(await build.isVisible() && !await orders.isVisible() && !await utils.isVisible(), 'Build replaces the inactive command banks');
    assert.deepEqual((await geometry()).banks, ['Upgrades', 'Units']);
    assert.deepEqual(await slots(...buildBanks), commandSlots, 'Build and command modes share tile dimensions');
    assert.equal(await build.locator('.deck-build-tile :is(.deck-deployment-name, .deck-deployment-count):visible').count(), 0);
    const tile = build.locator('.deck-build-tile:not([data-research])').first();
    if (mode === 'space') {
      assert(await tile.isVisible(), 'The Build card exposes the native production choices');
      await tile.hover();
      const preview = deck.locator('.deck-projector-details #encyc:has(.deck-build-preview)');
      await preview.waitFor();
      assert(await preview.locator('.etop b').textContent(), 'Build preview names the unit');
      assert.equal(await preview.evaluate(n => getComputedStyle(n).overflow), 'hidden');
      const portraits = build.locator('.deck-build-tile:not([data-research]) .deck-deployment-art');
      if (profile === 'stock') {
        for (const pattern of [/Build TIE Interceptor/i, /Build TIE Bomber/i]) {
          const art = build.getByRole('button', { name: pattern }).locator('.deck-deployment-art');
          await art.and(deck.locator('[data-art-source="prepared"], [data-art-source="model"]')).waitFor({ timeout: 75000 });
        }
        assert(await build.locator('.deck-build-tile[data-research]').count() > 0, 'Research lives in Build');
      } else assert(await portraits.count() > 0);
      if (process.argv.includes('--build-flow')) {
        const readyCards = deck.locator('.deck-roster-ready');
        const readyBefore = await readyCards.count();
        const buildable = build.locator('.deck-build-tile:not([data-research])[aria-disabled="false"]').first();
        assert(await buildable.isVisible(), 'The opening has an affordable unit');
        const type = await buildable.getAttribute('data-build-type');
        await buildable.click();
        await playback.click();
        await deck.locator('[data-component="B_FAST_FORWARD_T"]').click();
        await frame.waitForFunction(type => game.ui.player.reinforcements.some(t => t.name === type), type, { timeout: 90000 });
        const ready = deck.locator(`.deck-roster-ready[data-reserve-type=${JSON.stringify(type)}]`);
        await ready.waitFor();
        assert(await readyCards.count() > readyBefore, 'Finished production becomes a roster deploy card');
        await rosterOrder();
        await ready.click();
        assert(await frame.evaluate(type => game.ui.placing?.list.includes(game.ui.player.reinforcements.find(t => t.name === type)), type), 'The card arms the original deployment route');
        await page.keyboard.press('Escape');
        assert(await frame.evaluate(() => !game.ui.placing), 'Esc cancels deployment');
      }
    }
    await page.screenshot({ path: join(out, 'build.png') });
    console.log('Both Build frames verified; checking the narrow layout.');
    await page.keyboard.press('Escape');
    assert(!await build.isVisible() && await orders.isVisible(), 'Escape restores Orders for the existing selection');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.mouse.move(195, 145);
    await frame.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const narrow = await geometry();
    for (const box of [narrow.panel, narrow.radar, narrow.population])
      assert(box[0] >= -0.5 && box[0] + box[2] <= 390.5 && box[1] >= -0.5 && box[1] + box[3] <= 844.5, `Narrow HUD fits: ${JSON.stringify(box)}`);
    await page.screenshot({ path: join(out, 'narrow.png') });
    const narrowSlots = await slots(orders, utils);
    await opener.click();
    assert.deepEqual(await slots(...buildBanks), narrowSlots, 'Bank geometry matches on narrow screens too');
    await page.screenshot({ path: join(out, 'narrow-build.png') });
    await page.keyboard.press('Escape');
    await frame.evaluate(() => game.ui.select([]));
    await deck.locator('xpath=self::*[@data-deck-command-mode="idle"]').waitFor();
    await assertIdleBanks();
    await page.screenshot({ path: join(out, 'narrow-idle.png') });
    assert.deepEqual(errors, []);
    console.log(`PASS: ${profile} ${mode} Battle Line layout, ${points.length ? 'battlefield hover' : 'roster selection'}, stable selection, and narrow screen.`, { build: mode === 'space', support: !!(await support.count()) });
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
