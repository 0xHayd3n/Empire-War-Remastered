// Mounted stock FoC space retreat, including the tactical HUD and galaxy return.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');
const { openCampaign, orderSpace, pressBegin, poll } = require('./check-conquest-tactical-handoff.cjs');

async function run(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await useCheckout(page, { fiber: true });
  const { frame, state } = await openCampaign(page);
  assert.equal(state.campaign, 'Sandbox_Heart_Of_The_Maw_Underworld');
  console.log('Stock campaign', state.campaign, state.me);
  // Assign the game's own record IDs in this disposable campaign so matching
  // ship types in another fleet cannot satisfy the survivor assertions.
  await frame.locator('body').evaluate(async () => {
    const { stampIds } = await import('/js/game/galaxy.js');
    stampIds(game.galaxy);
  });
  const route = await orderSpace(frame);
  assert(route.ok, 'No legal fleet movement into enemy orbit');
  console.log('Ordered fleet', route.from, '→', route.target, route.fleet);
  const { request } = await pressBegin(page, frame, 'space');
  assert.equal(request.p, route.targetIndex);
  assert.equal(request.attacker, state.me);
  const start = await poll(frame, async () => {
    const g = window.game;
    if (!(g?.setup.campaign && g.ui?.bar && !g.warming && !g.controlsLocked &&
          document.querySelector('#loading.hidden') && g.renderer.renderer.fiberFrames > 1 &&
          (g.mirrorCampaign ? g.mirror?.ready && g.mirror.stats.records : g.retreat))) return null;
    const { db } = await import('/js/gamedata.js');
    const { edition } = await import('/js/edition.js');
    const { loadContent } = await import('/js/content.js');
    if (edition() !== 'foc' || (await loadContent()).mods.length) throw Error('Expected stock FoC campaign');
    const active = () => g.mirrorCampaign ? g.retreatingHere : g.retreat.active?.player === g.human;
    window.localRetreatActive = active;
    return { allowed: db.constants.num('Space_Retreat_Allowed_Countdown_Seconds', 30), map: g.setup.mapFile,
      authority: g.mirrorCampaign ? 'worker' : 'page', auto: g.setup.campaign.autoResolve?.allowed };
  }, { label: 'mounted Fiber campaign battle', timeout: 75000 }).catch(async error => {
    console.error(await frame.locator('body').evaluate(() => ({
      mode: window.game?.setup?.mode, time: window.game?.world?.time, paused: window.game?.paused,
      busy: window.game?.warming, locked: window.game?.controlsLocked, renderer: window.game?.renderer?.renderer?.isFiberRenderer,
      mirror: window.game?.mirror?.ready, text: document.body.innerText.slice(-700)
    })).catch(() => null));
    throw error;
  });
  console.log('Battle ready', start);
  const retreat = frame.locator('[data-component="B_RETREAT" i]:visible');
  const confirm = frame.locator('[data-id="IDC_RETREAT"]:visible');
  const clickRetreat = async () => {
    await retreat.click({ timeout: 10000 });
    if (start.auto) await confirm.click({ timeout: 10000 });
  };
  await poll(frame, () => game.world.time >= window.__eawrArg && !game.controlsLocked, { arg: start.allowed + 1, label: 'retreat unlock', timeout: 90000 });
  await clickRetreat();
  await poll(frame, () => window.localRetreatActive() && document.querySelector('#retreatline')?.textContent,
    { label: 'first retreat countdown', timeout: 12000 });
  console.log('Retreat countdown started');
  await retreat.click({ timeout: 6000 });
  await poll(frame, () => !window.localRetreatActive() && !document.querySelector('#retreatline') && !game.over && !game.campaignOutcome,
    { label: 'retreat cancelled without an outcome', timeout: 6000 });
  console.log('Retreat cancelled');
  await clickRetreat();
  await poll(frame, () => window.localRetreatActive(), { label: 'second retreat countdown', timeout: 8000 });
  const result = await poll(frame, () => {
    const g = game, o = g.campaignOutcome;
    if (!o) return null;
    const cs = g.setup.campaign.galaxy;
    const player = g.human.factionName;
    const owned = cs.fleets.flatMap((f, i) => (f.planet === o.planet && !f.leg && f.owner === player)
      ? f.units.map((u, j) => ({ id: `${i}:${j}`, name: u[0], nid: u[3]?.nid ?? null })) : []);
    return { victory: o.victoryType, winner: o.winner, alive: o.alive, owned, owner: cs.planets[o.planet].owner };
  }, { label: 'space retreat result', timeout: 90000 });
  assert.equal(result.victory, 12, 'Expected the player-requested retreat victory type');
  assert.equal(result.winner, 'defender');
  const survivors = result.owned.filter(u => result.alive.includes(u.id));
  assert(survivors.length > 0, 'No campaign fleet ships survived; choose an isolated fixture');
  assert(survivors.every(u => Number.isInteger(u.nid) && u.nid > 0), 'Fleet survivor IDs were not written to the campaign snapshot');
  console.log('Tactical survivors', survivors);
  await frame.locator('.sp-rep-btn.main:visible, [data-id="IDC_CONTINUE_BUTTON"]:visible').click({ timeout: 20000 });
  const resumed = await poll(frame, () => {
    const g = window.game;
    if (!g?.galaxy || !g.lastResult || g.warming || g.battle) return null;
    const galaxy = g.galaxy;
    const world = i => galaxy.planets[i] ? { name: galaxy.planets[i].name, owner: galaxy.planets[i].owner } : null;
    return { campaign: galaxy.campaign.name, winner: g.lastResult.winner, owner: galaxy.planets[g.lastResult.planet].owner,
      fleets: galaxy.fleets.filter(f => f.owner === g.me).map(f => ({ at: f.planet, to: f.dest, from: f.leg?.a,
        destination: world(f.leg ? f.dest : f.planet), ships: f.units.map(u => ({ name: u.type.name, nid: u.nid })) })) };
  }, { label: 'returned campaign after Continue', timeout: 90000 });
  assert.equal(resumed.campaign, state.campaign);
  assert.equal(resumed.winner, result.winner);
  assert.equal(resumed.owner, result.owner, 'Retreat must not change surface ownership');
  const returning = resumed.fleets.find(f => survivors.every(s => f.ships.some(u => u.nid === s.nid && u.name === s.name)));
  assert(returning, `No returning campaign fleet contains the tactical survivor records: ${JSON.stringify(resumed.fleets)}`);
  assert(returning.destination?.owner === state.me &&
    (returning.at < 0 ? returning.from === route.targetIndex && returning.to !== route.targetIndex : returning.at !== route.targetIndex),
    `The survivor fleet did not return to friendly territory: ${JSON.stringify(returning)}`);
  console.log('Retreat destination', returning.destination);
  assert.deepEqual(errors, [], 'Unexpected page errors');
  console.log('PASS: cancelled and reissued retreat; Continue returned surviving ships to the campaign fleet');
}

(async () => {
  for (let i = 0, n = process.argv.includes('--once') ? 1 : 2; i < n; i++) {
    const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
    try { await run(browser); } finally { await browser.close(); }
  }
})().catch(e => { console.error(e); process.exitCode = 1; });