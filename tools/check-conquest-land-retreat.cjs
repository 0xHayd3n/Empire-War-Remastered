// Stock FoC Heart of the Maw: mounted land HUD, opening lockout and modal pause.
// Run against 8590 with checkout modules, or HOST=<built launcher> --built.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');
const { openCampaign, pressBegin, poll } = require('./check-conquest-tactical-handoff.cjs');

async function run(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  try {
    page.setDefaultTimeout(25000);
    if (!process.argv.includes('--built')) await useCheckout(page, { fiber: true });
    const { frame, state } = await openCampaign(page);
    assert.equal(state.campaign, 'Sandbox_Heart_Of_The_Maw_Underworld');
    const start = await frame.locator('body').evaluate(async () => {
      const { db } = await import('/js/gamedata.js');
      const { companyTransport } = await import('/js/game/invasion.js');
      const { edition } = await import('/js/edition.js');
      const { loadContent } = await import('/js/content.js');
      if (edition() !== 'foc' || (await loadContent()).mods.length) throw Error('Expected stock FoC');
      const g = game, gal = g.galaxy, planet = gal.planets.find(p => p.name === 'Tatooine');
      planet.owner = 'Rebel';
      planet.garrison = [{ owner: 'Rebel', type: db.type('Rebel_Infantry_Squad') }];
      planet.groundStructures = [];
      planet.station = planet.stationOwner = null;
      planet.spaceLevel = 0;
      planet.invasionEnabled = true;
      gal.fleets = gal.fleets.filter(f => f.planet !== planet.index);
      const own = db.type('Underworld_Merc_Squad');
      const fleet = { owner: g.me, planet: planet.index, units: [{ type: companyTransport(own), carries: own }], path: [], dest: -1, leg: null, pos: null };
      gal.fleets.push(fleet);
      return { planet: planet.index, accepted: g.land(fleet, planet.index) };
    });
    assert(start.accepted);
    const { request } = await pressBegin(page, frame, 'land');
    assert.equal(request.p, start.planet);
    const pin = await poll(frame, () => {
      const g = window.game;
      if (!(g?.landBattle && g.setup.campaign && g.landRetreat && !g.warming && !g.controlsLocked && !g.cine?.on &&
          g.renderer.isFiberRenderer && g.renderer.fiberFrames > 1 && document.querySelector('#loading.hidden'))) return null;
      return { map: g.setup.mapFile.toUpperCase(), auto: g.setup.campaign.autoResolve?.allowed, time: g.world.time, allowed: g.landRetreat.allowedAfter() };
    }, { label: 'Fiber land invasion', timeout: 80000 });
    assert.equal(pin.map, '_LAND_PLANET_TATOOINE_02.TED');
    assert(pin.auto && pin.time < pin.allowed);
    const retreat = frame.locator('[data-component="B_RETREAT" i]:visible');
    const dialog = frame.locator('[data-layout-dialog="IDD_RETREAT_DIALOG"]');
    const read = () => frame.locator('body').evaluate(() => ({ paused: game.paused, time: game.world.time, active: !!game.landRetreat.active }));
    await retreat.click();
    await frame.locator('#messages').getByText(/Retreat is available in \d+ seconds? of battle time/).waitFor({ timeout: 6000 });
    assert.equal(await dialog.count(), 0, 'locked retreat reports why before asking for confirmation');
    assert.equal((await read()).active, false);
    // Stage the same opening just past its authored delay, without changing battle rules.
    await frame.locator('body').evaluate(() => {
      const r = game.landRetreat;
      r.start = game.world.time - r.allowedAfter() - 1;
    });
    await retreat.click();
    await dialog.waitFor();
    const frozen = await read();
    assert(frozen.paused, 'resolution dialog holds the solo battle');
    await page.waitForTimeout(750);
    assert.deepEqual(await read(), frozen, 'the simulation cannot advance behind the modal');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await poll(frame, () => !game.paused && !game.landRetreat.active, { label: 'Escape restores the running state', timeout: 4000 });
    // A player who was already paused remains paused when cancelling the prompt.
    await frame.locator('body').evaluate(() => game.togglePause());
    await retreat.click();
    await dialog.locator('[data-id="IDC_RETRY_CANCEL"]').click();
    assert.equal((await read()).paused, true);
    await frame.locator('body').evaluate(() => game.togglePause());
    await retreat.click();
    await dialog.locator('[data-id="IDC_RETREAT"]').click();
    await poll(frame, () => !game.paused && game.landRetreat.active && document.querySelector('#retreatline')?.textContent,
      { label: 'confirmed real retreat countdown', timeout: 6000 });
    await retreat.click();
    await poll(frame, () => !game.landRetreat.active && !game.over, { label: 'cancel active retreat', timeout: 6000 });
    console.log(`PASS ${pin.map}: ${pin.allowed}s lockout feedback, frozen modal clock, Escape/Cancel restore prior pause, real retreat countdown and cancellation`);
  } finally { await page.close(); }
}

(async () => {
  for (let i = 0; i < (process.argv.includes('--once') ? 1 : 2); i++) {
    const b = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
    try { await run(b); } finally { await b.close(); }
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
