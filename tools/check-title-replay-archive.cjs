// Mounted Universal, using only a fresh browser context. Pass --built to skip checkout substitution.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

// Short stock Abregado Rae recording with two actual checkpoints from the audit.
const recording = {
  format: 'sw-revival-replay', version: 3, build: '479ed2ee-dirty', saved: '2026-12-02T00:34:40.623Z',
  content: { edition: 'foc', mods: [] }, timeline: [],
  setup: {
    benchmark: 0, mode: 'space', type: 'instant', mapFile: '_Space_Planet_AbregadoRae_01.ted',
    planetBattle: { id: 'Abregado_Rae', authored: true }, credits: 0, popCap: 0, fog: true,
    teamFactions: ['Empire', 'Rebel'],
    players: [{ human: true, team: 0, color: '#4bb765', auto: false, livery: null },
      { human: false, team: 1, difficulty: 'medium', color: '#ee5056', auto: false, livery: null }],
    instant: { turn: 0, armies: [
      ['Star_Destroyer', 'Z95_Headhunter_Empire_Squadron', 'Interdictor_Cruiser', 'Broadside_Class_Cruiser', 'Empire_Pirate_Frigate', 'Acclamator_Assault_Ship'],
      ['Rebel_Pirate_IPV', 'Z95_Headhunter_Rebel_Squadron', 'Corellian_Gunboat', 'Marauder_Missile_Cruiser', 'Rebel_Pirate_Frigate', 'Nebulon_B_Frigate']
    ] },
    seed: 2244651131, ramRule: 1, battlePhysicsRule: 9
  },
  until: 365, inputs: [], checks: [[0, 3424415975], [300, 2631069823]], bookmarks: [{ tick: 365, label: 'QA mark' }]
};
const payload = (name, replay) => ({ name: name + '.swrreplay', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(replay)) });

(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader', '--no-proxy-server'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', acceptDownloads: true });
    page.setDefaultTimeout(25000);
    if (!process.argv.includes('--built')) await useCheckout(page, { fiber: true });
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/', { waitUntil: 'commit' });
    const ui = page.frameLocator('#game');
    await ui.locator('.title-menu [data-id="TITLE_PLAY"]').click();
    await ui.locator('.title-menu [data-id="IDC_LOAD_GAME_MAIN"]').click();
    const era = ui.locator('[data-universal-screen="eras"]');
    await era.getByRole('button', { name: 'Continue', exact: true }).click();
    console.log('Opened title Load Game → Forces of Corruption');
    const archive = ui.locator('.era-panel[open]').filter({ hasText: 'SAVE ARCHIVE' });
    await archive.getByText('No matching single-player saves in this era.').waitFor();
    const compare = archive.getByRole('button', { name: 'Compare replays' });
    await compare.click();
    const branches = archive.getByRole('dialog', { name: 'Compare replay branches' });
    await branches.getByLabel('Branch A').setInputFiles(payload('a', { ...recording, forkStep: 215 }));
    await branches.getByLabel('Branch B').setInputFiles(payload('b', { ...recording, forkStep: 215, until: 360 }));
    await branches.getByRole('status').filter({ hasText: 'Same takeover at tick 215' }).waitFor();
    console.log('Compared two branches');
    await page.keyboard.press('Escape');
    await branches.waitFor({ state: 'hidden' });
    assert(await compare.evaluate(el => el === document.activeElement));

    const importAction = archive.getByRole('button', { name: 'Import replay' });
    const chooser = async file => {
      const [pick] = await Promise.all([page.waitForEvent('filechooser'), importAction.click()]);
      await pick.setFiles(file);
    };
    await chooser({ name: 'broken.swrreplay', mimeType: 'application/json', buffer: Buffer.from('{') });
    await archive.getByText('That replay could not be read.').waitFor();
    await chooser(payload('newer', { ...recording, version: 99 }));
    await archive.getByText('That replay was made by a newer version of the game.').waitFor();
    await chooser(payload('mismatch', { ...recording, content: { edition: 'eaw', mods: [] } }));
    const mismatch = archive.getByRole('dialog', { name: /recorded with a different setup/i });
    await mismatch.getByRole('button', { name: 'Cancel' }).click();
    await mismatch.waitFor({ state: 'hidden' });
    assert(await importAction.isVisible());
    console.log('Rejected invalid and newer files; cancelled content mismatch');

    const branch = { ...recording, forkStep: 215 };
    await chooser(payload('abregado-branch', branch));
    const desk = ui.locator('.replay-desk');
    const replayStatus = desk.getByRole('status').filter({ hasText: /Tick 365\/365/ });
    await replayStatus.waitFor({ timeout: 120000 });
    assert.match(await replayStatus.textContent(), /2 checkpoints matched/);
    await desk.getByRole('button', { name: 'QA mark · 365' }).waitFor();
    assert(await desk.evaluate(() => game.paused && game.setup.replay.until === 365 && !game.cine.on));
    assert(!(await archive.isVisible()));
    console.log('Imported branch with two matching checkpoints and a visible desk');

    const label = desk.getByRole('textbox', { name: 'Bookmark name' });
    const add = desk.getByRole('button', { name: 'Add bookmark' });
    const remove = desk.getByRole('button', { name: 'Remove', exact: true });
    await label.fill('Remaining bookmark');
    await add.click();
    await remove.first().press('Enter');
    assert.equal(await remove.count(), 1);
    assert(await remove.evaluate(el => el === document.activeElement), 'Surviving Remove receives focus');
    assert(await desk.getByRole('button', { name: 'Remaining bookmark · 365' }).isVisible());
    await page.keyboard.press('Enter');
    assert.equal(await remove.count(), 0);
    assert(await add.evaluate(el => el === document.activeElement), 'Add bookmark receives focus when the list empties');
    await label.fill('Exported bookmark');
    await add.click();
    console.log('Bookmark removal retained keyboard focus, including the final row');

    await desk.getByRole('slider').press('Home');
    await desk.getByRole('button', { name: 'Seek to tick' }).click();
    const earlier = desk.getByRole('status').filter({ hasText: /Tick 1\/365/ });
    await earlier.waitFor({ timeout: 120000 });
    assert.match(await earlier.textContent(), /checkpoints matched/);
    assert(await desk.evaluate(() => game.paused && game.setup.replay.until === 1 && !game.cine.on));

    const [download] = await Promise.all([
      page.waitForEvent('download'), desk.getByRole('button', { name: 'Download with bookmarks' }).click()
    ]);
    const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
    const { compareBranches } = await import('../public/js/game/replay-compare.js');
    assert.deepEqual(exported, { ...branch, bookmarks: [{ tick: 365, label: 'Exported bookmark' }] });
    const { fork, until } = compareBranches(branch, exported);
    assert.deepEqual({ fork, until }, { fork: 215, until: 365 });
    console.log('PASS title replay archive and desk: visible on import and seek, bookmark focus, and comparable downloaded branch');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
