// Run against the mounted Universal host with disposable browser storage.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const id = process.env.UI_TEST_BATTLE || 'stock';
const mode = process.env.UI_TEST_MODE || 'space';
const matrix = process.argv.includes('--matrix-case');
const edition = process.env.UI_TEST_EDITION || 'foc';
const collection = process.env.UI_TEST_COLLECTION;
const names = { stock: 'Forces of Corruption', '1125571106': 'Thrawn’s Revenge', '1976399102': 'Fall of the Republic', '3417277973': 'Revan’s Revenge', '1397421866': 'Awakening of the Rebellion', '3387971722': 'Awakening of the Clone Wars', '1770851727': 'Empire at War: Remake' };
const eras = { '1125571106': 'New Republic', '1976399102': 'Clone Wars', '3417277973': 'Old Republic', '1397421866': 'Galactic Civil War', '3387971722': 'Clone Wars', '1770851727': 'Galactic Civil War' };
const shots = name => join(tmpdir(), `hud-placement-${id}-${edition}-${mode}-${name}.png`);
(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    if (process.argv.includes('--checkout')) await require('./use-checkout-universal.cjs').useCheckout(collection ? page.context() : page);
    if (edition === 'eaw') await page.addInitScript(() => localStorage.setItem('swr.game', 'eaw'));
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(35000);
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/', { waitUntil: 'commit', timeout: 90000 });
    const f = page.frameLocator('#game'), settings = f.getByRole('dialog', { name: 'Settings', exact: true });
    const tab = name => settings.getByRole('tab', { name, exact: true });
    const scopeField = settings.getByRole('combobox', { name: 'Save layout for', exact: true });
    const editor = settings.locator('.us-hud-editor');
    const grip = editor.locator('.us-hud-grip');
    const original = f.locator('#cmdbar');
    const radar = original.locator(mode === 'galaxy' ? '.galactic-radar' : '#minimap');
    const reserve = f.locator('#reinforceWin');
    async function layoutSettings() {
      await tab('Gameplay').click();
      await tab('UI Layout').click();
      await tab({ land: 'Land', space: 'Space', galaxy: 'Galaxy Map' }[mode]).click();
    }
    async function battleSettings() {
      await original.locator('[data-component="B_OPTION_T"]').click();
      await f.locator('[data-id="IDC_INGAME_OPTIONS"]:visible').click();
      await layoutSettings();
    }
    async function edit(scope = 'shared') {
      await scopeField.selectOption(scope);
      await settings.getByRole('button', { name: 'Edit HUD layout' }).click();
      await editor.waitFor();
    }
    async function drag(panel, left, top, surface = editor) {
      await surface.getByLabel('HUD panel').selectOption(panel);
      const handle = surface.locator('.us-hud-grip');
      const r = await handle.boundingBox();
      const point = await handle.evaluate(node => {
        const r = node.getBoundingClientRect();
        for (const fy of [.55, .4, .25, .15, .75, .9]) for (const fx of [.55, .35, .75, .15]) {
          const x = Math.min(innerWidth - 2, Math.max(2, r.left + r.width * fx));
          const y = Math.min(innerHeight - 2, Math.max(2, r.top + r.height * fy));
          if (node.contains(document.elementFromPoint(x, y))) return { dx: x - r.left, dy: y - r.top };
        }
        throw Error('HUD editor toolbar covers the entire drag target');
      });
      const x = r.x + point.dx, y = r.y + point.dy;
      await page.mouse.move(x, y);
      await page.mouse.down();
      const { width, height } = page.viewportSize();
      await page.mouse.move(x + Math.max(0, Math.min(width - r.width, left)) - r.x,
        y + Math.max(0, Math.min(height - r.height, top)) - r.y, { steps: 10 });
      await page.mouse.up();
    }
    if (collection) {
      assert(mode === 'space' && /^\d+$/.test(collection), 'Use an installed collection primary in Space');
      await f.locator('[data-id="TITLE_WORKSHOP"]:visible').click();
      await f.locator(`[data-mod="${collection}"]`).click();
      const notes = f.locator('details.collection-note').first();
      await notes.locator('summary').click();
      await notes.getByRole('button', { name: 'Use collection order' }).click();
      await f.getByRole('button', { name: 'Prepare playset', exact: true }).click();
      const link = f.getByRole('link', { name: /Open playset game/ });
      await link.waitFor({ timeout: 240000 }).catch(async () => {
        throw Error('Playset not prepared: ' + (await f.locator('[role="status"]:visible').allTextContents()).join(' '));
      });
      const opened = page.context().waitForEvent('page');
      await link.click();
      const playset = await opened;
      playset.on('pageerror', e => errors.push(e.message));
      playset.setDefaultTimeout(35000);
      await playset.locator('[data-id="TITLE_PLAY"]:visible').first().click();
      await playset.locator('[data-id="IDC_INSTANT_BATTLE_BUTTON"]:visible').first().click();
      await playset.locator('.ib-go:visible').click();
      const bar = playset.locator('#cmdbar');
      const map = bar.locator('#minimap');
      await map.waitFor({ timeout: 150000 });
      await playset.waitForFunction(() => window.game?.world?.units?.length && !game.cine?.on);
      const loaded = await playset.evaluate(async () => (await import('/js/content.js')).loadContent());
      assert.equal(loaded.mods.at(-1)?.workshop, collection);
      assert(loaded.mods.length > 1, 'Loaded the collection, not only its parent');
      console.log('Mounted playset:', JSON.stringify({ edition: loaded.edition, mods: loaded.mods.map(m => m.workshop) }));
      const before = await map.boundingBox();
      await bar.locator('[data-component="B_OPTION_T"]').click();
      const pause = playset.locator('.dlg[data-layout-dialog="IDD_GAME_OPTIONS_DIALOG"]');
      await pause.waitFor();
      await playset.keyboard.press('Alt+Shift+KeyL');
      const popup = playset.getByRole('dialog', { name: 'HUD window layout' });
      await popup.waitFor();
      await popup.getByLabel('HUD panel').selectOption('radar');
      const grip = popup.locator('.us-hud-grip');
      await grip.press('Shift+ArrowUp');
      await grip.press('Shift+ArrowUp');
      assert((await map.boundingBox()).y < before.y - 30, 'playset radar moves');
      assert.equal(await bar.locator('.hud-faceplate-slice[data-hud-art-for="radar"]').count(), 1, 'one rounded backing');
      assert.equal(await bar.locator('.plate:not(.htop)').first().evaluate(n => getComputedStyle(n).opacity), '0', 'no old frame scraps');
      await popup.getByRole('button', { name: 'Cancel' }).click();
      assert(Math.abs((await map.boundingBox()).y - before.y) < 2, 'playset reset restores map');
      assert.deepEqual(errors, []);
      console.log('PASS: saved Workshop collection Space minimap grouping and Cancel.');
      return;
    }
    if (mode === 'land') {
      await f.getByRole('button', { name: 'System menu' }).click();
      await f.getByRole('button', { name: 'Settings', exact: true }).click();
      await tab('Gameplay').click();
      await require('./gameplay-test-fields.cjs').topic(settings,'battlefront');
      await settings.getByLabel('Battlefront mode (land battles)').uncheck();
      await settings.getByRole('button', { name: 'Back', exact: true }).click();
    }
    const pinnedCampaign = matrix && mode === 'galaxy' && edition === 'foc' && !['stock', '1397421866'].includes(id);
    if (!pinnedCampaign) {
      await f.locator('.title-menu [data-id="TITLE_PLAY"]').waitFor({ timeout: 120000 });
      for (const control of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', mode === 'galaxy' ? 'IDC_CUSTOM_CAMPAIGN_BUTTON' : 'IDC_SKIRMISH_GAMES_BUTTON'])
        await f.locator(`.title-menu [data-id="${control}"]`).click();
    }
    if (mode === 'galaxy') {
      const board = f.locator('.uc-atlas');
      if (pinnedCampaign) {
        // Use a non-scripted opening so story locks don't mask the strategic HUD.
        // The chooser's real atlas ticket and Universal mount are still used.
        const start = await f.locator('[data-id="TITLE_PLAY"]:visible').evaluate(async (_, id) => {
          const {profiles} = await (await fetch('/api/universal/atlas?language=0')).json();
          const profile = profiles.find(p => p.id === id);
          const rows = profile?.rows.filter(r => !r.scripted && r.variants.some(v => profile.maps[v.map].worlds.length > 1)) || [];
          const row = rows.find(r => r.id === 'KnownSmall_Era_1_Rebel') || rows[0];
          if (!row) throw Error('No unscripted multiplayer-world campaign in the mounted atlas');
          const variant = row.variants[row.initial] || row.variants[0];
          const response = await fetch('/api/universal/atlas/start', { method: 'POST', body: JSON.stringify({
            profile: id, row: row.id, target: variant.id, difficulty: 'medium', language: 0, settings: {}
          }) });
          if (!response.ok) throw Error('Campaign ticket unavailable: ' + response.status);
          const { ticket } = await response.json();
          parent.postMessage({kind: 'universal-start', id, ticket}, new URL(document.referrer).origin);
          return variant.id;
        }, id);
        console.log('Campaign:', start);
      } else if (edition === 'eaw') {
        await f.locator('.dlg[data-layout-dialog="IDD_CUSTOM_CAMPAIGN_STAGING_DIALOG"] [data-id="IDC_PLAY_BUTTON"]:not(.off)').click();
      } else if (id === 'stock') await board.getByRole('button', { name: /Equal Footing/ }).click();
      else {
        await board.getByRole('group', { name: 'Era', exact: true }).getByRole('button', { name: eras[id], exact: true }).click();
        const leaf = board.locator(`tr[data-profile="${id}"] [data-family]:visible`).first();
        const disclosure = board.locator(`tr[data-profile="${id}"] .uc-size-group[aria-expanded="false"]:visible`).first();
        const choice = leaf.or(disclosure).first();
        const timeline = board.getByRole('slider', { name: 'Starting year' });
        if (!(await choice.isVisible()) && await timeline.isVisible()) {
          const tickCount = await board.locator('.uc-year-tick').count();
          await timeline.press('Home');
          for (let i = 1; i < tickCount && !(await choice.isVisible()); i++) await timeline.press('ArrowRight');
        }
        if (!(await choice.isVisible())) {
          const scenario = board.getByRole('tab', { name: 'Scenario-based', exact: true });
          if (await scenario.isEnabled()) await scenario.click();
        }
        await choice.waitFor({ timeout: 15000 });
        if (!(await leaf.isVisible())) await disclosure.click();
        await leaf.waitFor();
        const nonTutorial = board.locator(`tr[data-profile="${id}"] [data-family]:visible`).filter({ hasNotText: /tutorial/i }).first();
        const picked = await nonTutorial.isVisible() ? nonTutorial : leaf;
        console.log('Campaign:', await picked.innerText());
        await picked.click();
      }
      if (!pinnedCampaign && edition !== 'eaw') await board.locator('.uc-start:enabled').click();
      const close = f.locator('.galactic-story-summary [data-id="IDC_SUMMARY_DIALOG_CLOSE_BUTTON"]:visible');
      const popup = f.locator('.galactic-story-summary .dlg');
      await radar.waitFor({ timeout: 150000 });
      const loaded = await f.locator('body').evaluate(async () => (await import('/js/content.js')).loadContent());
      assert.deepEqual(loaded.mods.map(m => m.workshop), id === 'stock' ? [] : [id]);
      assert.equal(loaded.edition, edition);
      console.log('Mounted:', JSON.stringify({ edition: loaded.edition, mods: loaded.mods.map(m => m.workshop) }));
      const briefing = await close.waitFor({ timeout: 8000 }).then(() => true, () => false);
      if (briefing) {
        await page.screenshot({ path: shots('briefing-before') });
        const dialogId = (await popup.getAttribute('data-layout-dialog')).toLowerCase();
        await page.waitForFunction(() => !document.getElementById('game')?.inert, null, { timeout: 10000 });
        await close.focus();
        await page.keyboard.press('Alt+Shift+KeyL');
        const popupEditor = f.getByRole('dialog', { name: 'HUD window layout' });
        await popupEditor.waitFor();
        await drag(`window-${dialogId}`, 0, 170, popupEditor);
        const preview = await popup.boundingBox();
        assert(preview.x < 2, `campaign briefing window dragged to left edge: ${JSON.stringify(preview)}`);
        await popupEditor.getByRole('button', { name: 'Save layout' }).click();
        assert((await popup.boundingBox()).x < 2);
        assert(await close.evaluate(n => n === document.activeElement), 'focus returned to the campaign briefing');
        await page.screenshot({ path: shots('briefing-after') });
        await close.click();
      } else console.log('No opening summary window; checking the campaign HUD and pause dialog.');
      const frame = await (await page.locator('#game').elementHandle()).contentFrame();
      await frame.waitForFunction(() => !!window.game?.galaxy, null, { timeout: 120000 });
      const opening = f.locator('.galactic-story-dialog [data-id="IDC_STORY_DIALOG_CLOSE_BUTTON"]:visible');
      if (await opening.isVisible()) await opening.click();
      await page.waitForFunction(() => !document.getElementById('game')?.inert, null, { timeout: 30000 });
      // The pause menu remains reachable during strategy tutorials. Don't wait
      // for a scripted order lock to clear or bypass that lock in the fixture.
      await radar.evaluate(node => { node.ownerDocument.defaultView.focus(); });
      const options = f.locator('[data-id="IDC_INGAME_OPTIONS"]:visible');
      if (pinnedCampaign) {
        // Isolate HUD placement from campaign-specific opening input. Invoke
        // the real menu action once, without changing scripted locks or pause.
        const open = await frame.evaluate(async () => {
          if (!game.menus.open) await game.menus.toggle();
          return game.menus.open;
        });
        assert(open, 'Campaign can open its pause menu');
        console.log('Opened the native pause menu through its game action.');
      } else await page.keyboard.press('Escape');
      await options.click();
      await layoutSettings();
      await edit();
      const pauseWindow = f.locator('.dlg[data-layout-dialog="IDD_GAME_OPTIONS_DIALOG"]');
      await drag('window-idd_game_options_dialog', 0, 170);
      assert((await pauseWindow.boundingBox()).x < 2, 'strategic pause dialog moves');
      await drag('radar', 1400, 250);
      const map = await radar.boundingBox();
      assert(map.x > 850 && Math.abs(map.x + map.width - 1440) < 2, 'strategic radar also moves and snaps');
      await editor.getByRole('button', { name: 'Cancel' }).click();
      assert.deepEqual(errors, []);
      console.log(`PASS: strategic radar and pause placement${briefing ? ' plus opening briefing move/save/focus/dismiss' : ''}.`);
      return;
    }
    const board = f.locator('.op-setup');
    const search = board.getByRole('searchbox');
    if (!matrix) {
      await search.fill(`Kuat ${mode}`);
      await board.locator(`[data-world="Kuat"][data-domain="${mode}"][data-source="${id}"]`).first().click();
    } else {
      const profile = names[id];
      assert(profile, 'Known era profile');
      const leaf = board.locator(`[data-domain="${mode}"][data-source="${id}"][data-file]:visible`).first();
      await search.fill(`Kuat ${mode}`);
      if (!(await leaf.waitFor({ timeout: 4000 }).then(() => true, () => false))) {
        await search.fill(`${profile} ${mode}`);
        await leaf.waitFor({ timeout: 25000 });
      }
      console.log('Battlefield:', await leaf.getAttribute('data-world'), await leaf.getAttribute('data-file'));
      await leaf.click();
    }
    await f.locator(`.op-setup[data-profile="${id}"] .op-go:enabled`).click();
    await radar.waitFor({ timeout: 150000 });
    const frame = page.frames().find(x => x.parentFrame() === page.mainFrame());
    await frame.waitForFunction(() => !!window.game?.world?.units?.length && !game.cine?.on, null, {timeout: 150000});
    const info = await frame.evaluate(async () => {
      const {contentNow} = await import('/js/content.js'), renderer = (game.r || game.renderer);
      const engine = renderer?.renderer;
      return { edition: contentNow()?.edition, mods: contentNow()?.mods.map(m => m.workshop || m.name),
        backend: engine?.isFiberRenderer ? 'fiber' : engine?.isWebGLRenderer ? 'webgl' : engine && engine === renderer.gpu ? 'webgpu' : 'unknown' };
    });
    console.log('Mounted:', info);
    assert.deepEqual(info.mods, id === 'stock' ? [] : [id]);
    assert.equal(info.edition, edition);
    if (!matrix) assert((await radar.boundingBox()).y > 450, 'original minimap at the bottom');
    assert.equal(await original.locator('[data-hud-placed]').count(), 0);
    await frame.evaluate(() => {
      const b = game.ui.bar, p = b.player;
      const unit = b.world.units.find(u => u.player === p && u.isMobile) || b.world.units.find(u => u.player === p);
      if (!p.reinforcements.length) p.reinforcements.push(unit.type);
      if (b.game.land) game.world.popOverride = Math.max(p.popCap, p.pop + Math.max(...p.reinforcements.map(t => game.world.popOf(t))));
      game.ui.select([unit]);
      b.refresh();
    });
    const reserveButton = original.locator('[data-component="B_REINFORCEMENT"]:visible');
    if (await reserveButton.count()) await reserveButton.click();
    else {
      console.log('No visible authored reinforcement button; using the existing Reinforcements hotkey.');
      await page.keyboard.press('KeyN');
    }
    await reserve.waitFor();
    const r0 = await radar.boundingBox();
    await page.screenshot({ path: shots('before') });
    const menuWindow = f.locator('.dlg[data-layout-dialog="IDD_GAME_OPTIONS_DIALOG"]');
    await battleSettings();
    await edit();
    const sideId = mode === 'land' ? 'battle-sidebar' : 'hud-space-showcase';
    const sideItems = mode === 'land' ? '#hud > :is(.land-route-preview,.land-tactical-utility,.tactical-desk):visible' : '#hud > .space-showcase > :is(.space-production,.space-stance-panel,.space-hardpoint-priority,.reserve-budget,.tactical-desk):visible';
    const side = f.locator(sideItems);
    await side.nth(1).waitFor();
    const sidebarBefore = await side.evaluateAll(nodes => nodes.map(n => ({ x: n.getBoundingClientRect().left, y: n.getBoundingClientRect().top })));
    assert(sidebarBefore.length >= 2, 'mounted battle has multiple sidebar controls');
    await drag(sideId, 1140, 480);
    const sidebarAfter = await side.evaluateAll(nodes => nodes.map(n => ({ x: n.getBoundingClientRect().left, y: n.getBoundingClientRect().top, radius: getComputedStyle(n).borderTopLeftRadius })));
    assert.equal(sidebarAfter.length, sidebarBefore.length);
    const delta = { x: sidebarAfter[0].x - sidebarBefore[0].x, y: sidebarAfter[0].y - sidebarBefore[0].y };
    assert(Math.abs(delta.x) > 30, 'sidebar was dragged');
    for (const [i, at] of sidebarAfter.entries()) {
      assert(Math.abs(at.x - sidebarBefore[i].x - delta.x) < 1, 'same horizontal delta for the whole sidebar');
      assert(Math.abs(at.y - sidebarBefore[i].y - delta.y) < 1, 'same vertical delta for the whole sidebar');
      assert.equal(at.radius, '6px', 'moved backing has soft corners');
    }
    await drag('window-idd_game_options_dialog', 0, 250);
    assert((await menuWindow.boundingBox()).x < 2, 'move the pause window without leaving Settings');
    await drag('radar', 1430, 260);
    assert.match(await editor.locator('.us-hud-editor-status').innerText(), /right/);
    assert(Math.abs((await radar.boundingBox()).y - 260) < 2);
    const radarBacking = original.locator('.hud-faceplate-slice[data-hud-art-for="radar"]').first();
    assert.match(await radarBacking.evaluate(n => getComputedStyle(n).clipPath), /round 6px/, 'authored plate pixels travel with the minimap and only the backing is rounded');
    const base = original.locator('.plate:not(.htop)').first();
    assert.equal(await base.evaluate(n => getComputedStyle(n).opacity), '0', 'detaching a module leaves no painted debris from the old connected plate');
    assert.equal(await original.locator('.hud-faceplate-slice[data-hud-art-for="radar"]').count(), 1, 'one complete minimap backing');
    const slots = original.locator('.hslot.on').first();
    const a = await slots.boundingBox();
    await drag('selection', 420, 5);
    assert.match(await editor.locator('.us-hud-editor-status').innerText(), /top/);
    const b = await slots.boundingBox();
    assert(b.y < a.y - 450, 'unit bar top docked');
    assert.equal(await slots.evaluate(n => getComputedStyle(n).scale), 'none');
    const unitBacking = original.locator('.hud-faceplate-slice[data-hud-art-for="selection"]');
    assert.equal(await unitBacking.count(), 1, 'unit bar backing cannot split into scraps');
    const backingRect = await unitBacking.boundingBox();
    assert(b.x >= backingRect.x && b.x + b.width <= backingRect.x + backingRect.width && b.y >= backingRect.y,
      'moved portrait stays within its unit bar backing');
    const resources = original.locator('[data-component="TEXT_CREDITS_TACTICAL"]');
    const creditsBefore = await resources.boundingBox();
    await drag('resources', 550, 710);
    assert((await resources.boundingBox()).x > creditsBefore.x + 350, 'resource readout is independent');
    await drag('reserves', 675, 255);
    assert(Math.abs((await reserve.boundingBox()).x - 675) < 2, 'reinforcements free-placed');
    await page.screenshot({path: shots('editor')});
    await editor.getByRole('button', { name: 'Save layout' }).click();
    await settings.getByRole('button', { name: 'Back', exact: true }).click();
    assert((await menuWindow.boundingBox()).x < 2, 'returning to pause menu keeps its placement');
    await page.keyboard.press('Escape');
    const positioned = await radar.boundingBox();
    assert(Math.abs(positioned.x + positioned.width - 1440) < 2);
    await page.screenshot({path: shots('after')});
    const card = reserve.locator('.rslot[tabindex="0"]').first();
    await card.press('Enter');
    assert(await frame.evaluate(() => !!game.ui.placing), 'same reserve still arms placement');
    await reserve.locator('.rclose').press('Enter');
    await original.locator('[data-component="B_OPTION_T"]').click();
    await frame.waitForFunction(() => document.querySelector('.dlg[data-layout-dialog="IDD_GAME_OPTIONS_DIALOG"]')?.getBoundingClientRect().left < 2);
    await page.keyboard.press('Alt+Shift+KeyL');
    const popupEditor = f.getByRole('dialog', { name: 'HUD window layout' });
    await popupEditor.waitFor();
    await drag('window-idd_game_options_dialog', 150, 250, popupEditor);
    assert((await menuWindow.boundingBox()).x > 100, 'direct popup edit previews the position');
    await popupEditor.getByRole('button', { name: 'Cancel' }).click();
    assert((await menuWindow.boundingBox()).x < 2, 'cancel restores popup placement without closing the menu');
    await f.locator('[data-id="IDC_INGAME_OPTIONS"]:visible').click();
    await layoutSettings();
    await edit('profile');
    await drag('radar', 2, 240);
    assert(Math.abs((await radar.boundingBox()).x) < 2);
    await page.keyboard.press('Escape');
    assert(Math.abs((await radar.boundingBox()).x - positioned.x) < 2, 'cancel restores shared position');
    assert(await settings.getByRole('button', { name: 'Edit HUD layout' }).evaluate(n => n === document.activeElement));
    await edit('profile');
    const menu = original.locator('[data-component="B_OPTION_T"]');
    const menuBefore = await menu.boundingBox();
    await drag('command', 20, 0);
    const menuAtTop = await menu.boundingBox();
    assert(menuAtTop.y < menuBefore.y - 350, 'the authored menu button travels with the top-docked shell');
    assert.equal(await menu.evaluate(n => getComputedStyle(n).scale), 'none', 'the menu button stays upright');
    assert(await original.locator('.plate[data-hud-mirrored]').count(), 'faceplate flows inward from the top');
    await editor.getByRole('button', { name: 'Cancel' }).click();
    await edit('profile');
    await drag('radar', 2, 240);
    await editor.getByRole('button', { name: 'Save layout' }).click();
    const key = `swr-hud-placement-v1-${mode}`;
    assert.equal(await frame.evaluate(key => JSON.parse(localStorage.getItem(key)).radar.split(',')[0], key), 'r');
    assert.equal(await frame.evaluate(key => JSON.parse(localStorage.getItem(key + ':' + game.ui.bar.nativeHudLayout.profile)).radar.split(',')[0], key), 'l');
    await page.waitForFunction(key => JSON.parse(localStorage.getItem('universal-player-preferences-v1') || '{}')[key + '/radar']?.includes('r,'), key);
    await page.setViewportSize({ width: 390, height: 844 });
    await frame.waitForFunction(() => innerWidth === 390);
    assert(await settings.evaluate(e => e.scrollWidth <= e.clientWidth));
    await edit('profile');
    await editor.getByLabel('HUD panel').selectOption('radar');
    await grip.press('ArrowRight');
    assert((await radar.boundingBox()).x > 2, 'keyboard can leave a snapped edge');
    await page.screenshot({path: shots('narrow')});
    await editor.getByRole('button', { name: 'Cancel' }).click();
    await settings.getByRole('button', { name: 'Reset HUD positions' }).click();
    assert((await radar.boundingBox()).x > 260, 'clearing mod overrides restores shared edge');
    await scopeField.selectOption('shared');
    await settings.getByRole('button', { name: 'Reset HUD positions' }).click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await frame.waitForFunction(() => innerWidth === 1440);
    assert.equal(await original.locator('[data-hud-placed]').count(), 0);
    assert(Math.abs((await radar.boundingBox()).y - r0.y) < 2, 'clearing shared restores authored position');
    assert.deepEqual(errors, []);
    assert.equal(await original.locator('.hud-faceplate-slice').count(), 0, 'reset recomposes the intact native art');
    assert.equal(await base.evaluate(n => getComputedStyle(n).opacity), '1', 'reset restores the original uncut plate');
    assert.equal(await f.locator(`[data-hud-placed="${sideId}"]`).count(), 0, 'reset clears the whole sidebar placement');
    console.log('PASS: mounted HUD free placement, artwork, reopened pause window, shortcut, live reserves, scope and reset.');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
