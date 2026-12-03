// Stock FoC campaign handoff, then real land HUD clicks. The orbit roster and
// tactical clock are controlled; the support rules and effects are not stubbed.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');
const { openCampaign, pressBegin, poll } = require('./check-conquest-tactical-handoff.cjs');

const campaign = 'Sandbox_Heart_Of_The_Maw_Underworld';
const map = '_LAND_PLANET_TATOOINE_02.TED';

async function run(supported) {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await useCheckout(page, { fiber: true });
    const { frame, state } = await openCampaign(page);
    assert.equal(state.campaign, campaign);
    assert.equal(state.me, 'Underworld');
    const opening = await frame.locator('body').evaluate(async (_, supported) => {
      const g = game, gal = g.galaxy, attacker = g.me, defender = 'Rebel';
      const { db } = await import('/js/gamedata.js');
      const { companyTransport } = await import('/js/game/invasion.js');
      const p = gal.planets.find(p => p.name === 'Tatooine');
      if (!p) throw Error('Missing stock Tatooine');
      // Isolate a normal invasion from random strategic history; g.land still
      // prepares the actual campaign handoff, including its orbital eligibility.
      p.owner = defender;
      p.garrison = [{ owner: defender, type: db.type('Rebel_Infantry_Squad') }];
      p.groundStructures = [];
      p.station = p.stationOwner = null;
      p.spaceLevel = 0;
      p.invasionEnabled = true;
      gal.fleets = gal.fleets.filter(f => f.planet !== p.index);
      const own = db.type('Underworld_Merc_Squad');
      const names = supported ? ['Krayt_Class_Destroyer', 'Skipray_Squadron'] : ['Crusader_Gunship'];
      const ships = names.map(name => {
        const type = db.type(name);
        if (!type) throw Error(`Missing ${name}`);
        return { type };
      });
      const fleet = { owner: attacker, planet: p.index, units: [{ type: companyTransport(own), carries: own }, ...ships], path: [], dest: -1, leg: null, pos: null };
      gal.fleets.push(fleet);
      return { accepted: g.land(fleet, p.index), planet: p.index, names };
    }, supported);
    assert(opening.accepted, 'Stock land invasion was rejected');
    console.log('Ordered invasion', opening.names);
    const { request } = await pressBegin(page, frame, 'land');
    console.log('Accepted battle', request);
    assert.equal(request.p, opening.planet);
    const mounted = await poll(frame, async () => {
      const g = window.game;
      if (!(g?.landBattle && g.setup.campaign && g.ui?.bar && !g.warming && !g.controlsLocked && !g.cine?.on &&
          g.renderer.isFiberRenderer && g.renderer.fiberFrames > 1 && document.querySelector('#loading.hidden'))) return null;
      const { edition } = await import('/js/edition.js');
      const { db } = await import('/js/gamedata.js');
      const { loadContent } = await import('/js/content.js');
      const w = g.world;
      g.paused = true;
      g.noSave = true;
      w.aiSuspended = true;
      const { bombardEnabled, canBomb, canBombard, bombardTargetWhy } = await import('/js/game/landbase.js');
      const { seedSim } = await import('/js/game/simrandom.js');
      seedSim(20261202);
      const b = w.bombRuns?.[g.me], o = w.orbitals?.[g.me];
      window.orbitCheck = { canBomb, canBombard, bombardTargetWhy,
        ready: Math.max(b?.readyAt ?? 0, o?.readyAt ?? 0, db.constants.num('Min_Bombard_Interval_Seconds', 260)) };
      return { edition: edition(), mods: (await loadContent()).mods.length, file: g.setup.mapFile.toUpperCase(),
        bomber: b?.type?.name ?? null, carrier: o?.ship?.name ?? null, orbital: bombardEnabled(w, g.me),
        initial: [canBomb(w, g.me), canBombard(w, g.me)], ready: orbitCheck.ready };
    }, { label: 'mounted Fiber campaign land battle', timeout: 65000 }).catch(async error => {
      console.error(await frame.locator('body').evaluate(() => ({ mode: window.game?.setup?.mode, time: window.game?.world?.time,
        landBattle: window.game?.landBattle, warming: window.game?.warming, locked: window.game?.controlsLocked,
        fiber: window.game?.renderer?.isFiberRenderer, text: document.body.innerText.slice(-500) })).catch(() => null));
      throw error;
    });
    assert.equal(mounted.edition, 'foc');
    assert.equal(mounted.mods, 0);
    assert.equal(mounted.file, map);
    console.log('Mounted Tatooine', opening.names, mounted);
    const bomb = frame.locator('[data-component="B_SPECIAL_WEAPON" i]');
    const orbit = frame.locator('[data-component="PB_SWITCH" i]');
    assert.deepEqual(mounted.initial, [false, false]);
    assert.equal(mounted.orbital, supported);
    assert.equal(mounted.bomber, supported ? 'Skipray_Bombing_Run' : null);
    assert.equal(mounted.carrier, supported ? 'Krayt_Class_Destroyer' : null);
    const charged = await frame.locator('body').evaluate(() => {
      // Put both fixtures past the normal initial charge without changing the
      // cooldowns or unlocks. Fixed ticks below advance the actual strikes.
      const g = game, w = g.world;
      w.time = Math.max(w.time, orbitCheck.ready + 0.1);
      g.ui.refresh();
      return [orbitCheck.canBomb(w, g.me), orbitCheck.canBombard(w, g.me)];
    });
    assert.deepEqual(charged, [supported, supported]);
    if (!supported) {
      assert(!(await orbit.isVisible()), 'Unsupported fleet exposes orbital bombardment');
      assert(await bomb.evaluate(el => el.hidden || el.classList.contains('dis')), 'Unsupported fleet exposes an actionable bombing run');
      assert.deepEqual(errors, [], 'Unexpected page errors');
      console.log('PASS: ineligible fleet has neither support command after the initial charge window');
      return;
    }
    const host = await page.locator('#game').boundingBox();
    assert(host, 'The mounted game frame is not visible');
    const target = await poll(frame, () => {
      const g = game, w = g.world, { playMin: lo, playMax: hi } = g.map;
      for (const [dx, dy] of [[0, 0], [35, 0], [-35, 0], [0, 35], [0, -35], [70, 0], [0, 70]]) {
        const x = g.view.x + dx, y = g.view.y + dy;
        if (x < lo[0] + 100 || x > hi[0] - 100 || y < lo[1] + 100 || y > hi[1] - 100 || !w.isOpen(x, y) ||
            orbitCheck.bombardTargetWhy(w, g.me, x, y)) continue;
        const p = g.ui.screenOf({ x, y, z: w.groundZ(x, y) });
        if (p.behind || document.elementFromPoint(p.x, p.y) !== g.renderer.domElement) continue;
        const picked = g.groundAt(p.x, p.y);
        if (picked && Math.hypot(x - picked.x, y - picked.y) < 8) return { screen: { x: p.x, y: p.y }, target: [x, y] };
      }
      return null;
    }, { label: 'revealed, clickable ground', timeout: 12000 });
    const clickGround = () => page.mouse.click(host.x + target.screen.x, host.y + target.screen.y);

    await bomb.click({ timeout: 8000 });
    assert.equal(await frame.locator('body').evaluate(() => game.ui.armed), 'bombing', 'Ready bombing control did not arm');
    await clickGround();
    await poll(frame, () => game.world.bombing.find(r => r.side === game.me)?.craft.some(c => c.unit?.inst),
      { label: 'stock Skipray model in the bombing run', timeout: 12000 });
    const bombing = await frame.locator('body').evaluate((_, [x, y]) => {
      const g = game, w = g.world, run = w.bombing.find(r => r.side === g.me);
      if (!run || Math.hypot(run.x - x, run.y - y) > 10) return null;
      const effect = run.bomb.str('Projectile_Ground_Detonation_Particle');
      let bombs = 0, impacts = 0;
      const onFx = w.onFx;
      w.onFx = function (name, ...args) {
        if (name === effect) impacts++;
        return onFx.call(this, name, ...args);
      };
      try {
        for (let i = 0; i < 600 && w.bombing.includes(run); i++) {
          w.update(1 / 30);
          bombs = Math.max(bombs, run.bombs.length);
        }
      } finally { w.onFx = onFx; }
      return { bombs, impacts, cooldown: !orbitCheck.canBomb(w, g.me), left: w.bombing.includes(run) };
    }, target.target);
    assert(bombing?.bombs > 0 && bombing.impacts > 0 && bombing.cooldown && !bombing.left, `Bombing run did not complete: ${JSON.stringify(bombing)}`);
    console.log('Bombing run', bombing);

    await orbit.click({ timeout: 8000 });
    assert.equal(await frame.locator('body').evaluate(() => game.ui.armed), 'orbital', 'Ready orbital control did not arm');
    // A live rendered frame may have moved the camera during the fixed steps.
    const spot = await frame.locator('body').evaluate((_, [x, y]) => {
      const p = game.ui.screenOf({ x, y, z: game.world.groundZ(x, y) });
      return !p.behind && document.elementFromPoint(p.x, p.y) === game.renderer.domElement ? { x: p.x, y: p.y } : null;
    }, target.target);
    assert(spot, 'Target went off the battlefield');
    await page.mouse.click(host.x + spot.x, host.y + spot.y);
    const orbital = await frame.locator('body').evaluate((_, [x, y]) => {
      const g = game, w = g.world, site = w.orbitals[g.me], run = site.run;
      if (!run || Math.hypot(run.x - x, run.y - y) > 10) return null;
      let impacts = 0;
      const onBlast = w.onBlastGround;
      w.onBlastGround = function (type, ...args) {
        if (run.projs.includes(type)) impacts++;
        return onBlast?.call(this, type, ...args);
      };
      try {
        for (let i = 0; i < 900 && (!impacts || site.run); i++) w.update(1 / 30);
      } finally { w.onBlastGround = onBlast; }
      return { impacts, cooldown: !orbitCheck.canBombard(w, g.me), left: !!site.run };
    }, target.target);
    assert(orbital?.impacts > 0 && orbital.cooldown && !orbital.left, `Orbital bombardment did not complete: ${JSON.stringify(orbital)}`);
    assert.deepEqual(errors, [], 'Unexpected page errors');
    console.log('PASS: HUD bombing run and orbital bombardment reached the ground', orbital);
  } finally { await browser.close(); }
}

(async () => {
  if (!process.argv.includes('--positive-only')) await run(false);
  await run(true);
  if (!process.argv.includes('--once')) await run(true);
})().catch(error => { console.error(error); process.exitCode = 1; });
