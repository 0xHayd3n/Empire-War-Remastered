// Real mounted Universal, isolated Chrome storage, installed Thrawn's Revenge.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const host = process.env.SWR_PATROL_URL || 'http://127.0.0.1:8590/';
const mod = '1125571106';
const modCampaign = 'FTGU_Era_1_Empire';
const stockStory = 'Full_Story_Campaign_Underworld';
const when = day => `2025-03-${String(day).padStart(2, '0')}T12:00:00.000Z`;
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const ui = page.frameLocator('#game');
    const runtime = async () => (await page.locator('#game').elementHandle()).contentFrame();
    const resume = ui.getByRole('button', { name: 'Continue Campaign', exact: true });
    const list = ui.getByRole('dialog', { name: 'Recent Saves' });
    const back = () => list.getByRole('button', { name: 'Back', exact: true }).click();
    const names = () => list.locator('.index-row strong').allTextContents();
    await page.goto(host + '#patrol-home');
    await resume.waitFor();
    const stockOrigin = new URL((await runtime()).url()).origin;
    const switchTo = async (id, mode) => (await runtime()).evaluate(({ id, mode }) => {
      parent.postMessage({ kind: 'universal-select', id, mode }, document.querySelector('meta[name=swr-universal]').content);
    }, { id, mode });
    await switchTo(mod, 'profile-play');
    await ui.locator('.title-menu[data-section="play"]').waitFor();
    const modFrame = await runtime(), modOrigin = new URL(modFrame.url()).origin;
    assert.notEqual(modOrigin, stockOrigin);
    const opening = await modFrame.evaluate(async ({ modCampaign, saved }) => {
      const { db } = await import('/js/gamedata.js');
      const { loadCampaignData, startingGalaxy, snapshotGalaxy } = await import('/js/game/galaxy.js');
      const { putSave } = await import('/js/game/savegame.js');
      // The campaign snapshot is built from the actual mounted mod's authored setup.
      const data = await loadCampaignData(), def = data.campaigns.get(modCampaign.toUpperCase());
      const setup = { mode: 'galactic', campaign: def.name, faction: 'Empire', difficulty: 'Normal', menuFamily: 'conquest' };
      const g = startingGalaxy(data, def), player = g.players.find(p => p.faction === setup.faction);
      player.credits = 4321;
      const snap = { format: 'sw-revival-save', version: 2, name: 'Workshop · older exact slot', saved, mode: 'galactic', setup,
        summary: { family: 'conquest', mode: 'galactic', campaign: def.name }, galaxy: snapshotGalaxy(g) };
      await putSave(snap, 'same-name');
      const rival = structuredClone(snap);
      rival.name = 'Workshop · newer conquest'; rival.saved = '2025-03-11T12:00:00.000Z';
      rival.galaxy.players.find(p => p.faction === setup.faction).credits = 9876;
      await putSave(rival, 'another-save');
      return { campaign: def.name, credits: player.credits, faction: setup.faction, planets: g.planets.length,
        factionExists: !!db.faction(setup.faction) };
    }, { modCampaign, saved: when(8) });
    assert(opening.factionExists && opening.planets > 2);
    await switchTo('stock', 'title');
    await resume.waitFor();
    const stock = await runtime();
    await stock.evaluate(async ({ stockStory, storyTime, stockTime, latest }) => {
      const { putSave } = await import('/js/game/savegame.js');
      const save = (id, name, family, campaign, saved) => putSave({ format: 'sw-revival-save', version: 2, name, mode: 'galactic', saved,
        setup: { campaign }, summary: { family, mode: 'galactic', campaign } }, id);
      await save('same-name', 'Stock · same slot id', 'conquest', 'unmapped_campaign', stockTime);
      // No family marker: classify this by the authored native story ID, never the save name.
      await save('legacy-story', 'Stock · native story', undefined, stockStory, storyTime);
      await save('skirmish-out', 'Excluded · skirmish', 'skirmish', '', latest);
      await save('instant-out', 'Excluded · instant', 'instant', '', latest);
      await save('tutorial-out', 'Excluded · tutorial', 'tutorial', '', latest);
      await save('resume', 'Excluded · browser recovery', 'story', stockStory, latest);
    }, { stockStory, storyTime: when(10), stockTime: when(9), latest: when(20) });
    const art = resume.locator('[data-kind="campaign-chart"] img');
    await art.waitFor();
    const modArt = await art.getAttribute('src');
    assert.match(modArt, /^data:image\/jpeg;base64,/);
    await resume.click();
    await list.getByText('Workshop · older exact slot').waitFor();
    assert.deepEqual(await names(), ['Workshop · newer conquest', 'Stock · native story', 'Stock · same slot id', 'Workshop · older exact slot']);
    assert.equal(new URL((await runtime()).url()).origin, stockOrigin);
    assert(await list.evaluate(d => d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().width <= innerWidth));
    const filter = list.getByRole('combobox', { name: 'Filter by campaign' });
    const filters = await filter.locator('option').allTextContents();
    assert.equal(filters.length, 4);
    await filter.selectOption({ label: filters.find(s => s.includes('Thrawn')) });
    assert.deepEqual(await names(), ['Workshop · newer conquest', 'Workshop · older exact slot']);
    await filter.selectOption('');
    await stock.evaluate(async saved => {
      const { putSave } = await import('/js/game/savegame.js');
      await putSave({ name: 'Stock · changed after listing', mode: 'galactic', saved, setup: { campaign: 'unmapped_campaign' }, summary: { family: 'conquest', campaign: 'unmapped_campaign' } }, 'same-name');
    }, when(12));
    await list.getByRole('button', { name: /Stock · same slot id/ }).click();
    await list.getByRole('status').getByText(/changed or was removed/).waitFor();
    await back();
    assert(await resume.evaluate(b => b === document.activeElement));
    // A newer save with no matching art clears the cover rather than borrowing an older picture.
    await art.waitFor({ state: 'hidden' });
    await stock.evaluate(async ({ stockStory, saved }) => {
      const { putSave } = await import('/js/game/savegame.js');
      await putSave({ name: 'Stock · native story newest', mode: 'galactic', saved, setup: { campaign: stockStory },
        summary: { family: 'story', mode: 'galactic', campaign: stockStory } }, 'legacy-story');
    }, { stockStory, saved: when(13) });
    await art.waitFor();
    assert.notEqual(await art.getAttribute('src'), modArt, 'the native story gets its own authored chart');
    await resume.click();
    const exact = list.getByRole('button', { name: /Workshop · older exact slot/ });
    await exact.waitFor();
    const failedMount = `**/api/mount/${mod}`;
    await page.route(failedMount, route => route.fulfill({ status: 409, body: 'Could not open this era.' }));
    await exact.click();
    await list.getByRole('status').getByText('Could not open this era.').waitFor();
    assert(await exact.evaluate(b => b === document.activeElement));
    assert.equal(new URL((await runtime()).url()).origin, stockOrigin);
    await page.unroute(failedMount);
    await exact.click();
    await page.waitForFunction(origin => document.querySelector('#game').src.startsWith(origin), modOrigin);
    const restored = await runtime();
    await restored.waitForFunction(() => window.game?.setup?.restore && game.galaxy?.planets?.length && game.ui, null, { timeout: 100000 });
    const state = await restored.evaluate(() => ({ campaign: game.galaxy.campaign.name, faction: game.me, planets: game.galaxy.planets.length,
      credits: game.galaxy.players.find(p => p.faction === game.me).credits }));
    const { factionExists, ...expected } = opening;
    assert.deepEqual(state, expected, 'the exact older Workshop checkpoint restores, not the newest slot or the same-named stock slot');
    await switchTo(mod, 'title');
    await resume.waitFor();
    assert.equal(new URL((await runtime()).url()).origin, modOrigin);
    await art.waitFor();
    await resume.click();
    await list.getByText('Stock · native story newest').waitFor();
    assert.equal(new URL((await runtime()).url()).origin, modOrigin, 'browsing from the mod stays on it');
    await back();
    const profiles = await (await page.request.get(host + 'api/campaign-save-profiles')).json();
    for (const { id } of profiles.filter(r => ['1397421866', '3387971722'].includes(r.id))) {
      await switchTo(id, 'title');
      await ui.locator(`meta[name=swr-pack-revision][content^="${id}:"]`).waitFor({ state: 'attached' });
      await ui.locator('.dlg-veil.front .dlg-btn').first().waitFor({ state: 'attached' });
      assert(await resume.evaluate(b => b.matches('.ph-native-continue')));
      await art.waitFor();
      await resume.click();
      await list.getByText('Stock · native story newest').waitFor();
      await list.press('Escape');
      assert(await resume.evaluate(b => b === document.activeElement));
    }
    assert.deepEqual(errors, []);
    console.log('PASS: stock and Workshop homes, newest-first campaign list, exact matching art and no-art fallback, scope exclusions, filter, mobile focus/recovery, Workshop restore of selected older slot.');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
