// Mounted stock FoC: real squad selection, Take Cover clicks and move orders.
// Freeze the battle while issuing orders. Compare fixed ticks and equal hits.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { launch } = require('./check-tatooine-land-parity.cjs');

const seed = 20261208;
const old = process.argv.includes('--browser');
const west = [862, 1801], east = [987, 1801];

async function run() {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(60000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const frame = await launch(page, old);
    await frame.waitForFunction(() => game.world.time >= 3 && !game.controlsLocked && !game.cine?.on, null, { timeout: 15000 });
    const opening = await frame.evaluate(async ({ west, east, seed, old }) => {
      const g = game, w = g.world;
      g.paused = true;
      w.aiSuspended = true;
      const { edition } = await import('/js/edition.js');
      const { loadContent } = await import('/js/content.js');
      const { seedSim } = await import('/js/game/simrandom.js');
      if (edition() !== 'foc' || (await loadContent()).mods.length || g.setup.mapFile.toUpperCase() !== '_MP_LAND_TATOOINE.TED' ||
        g.setup.teamFactions.join('/') !== 'Empire/Rebel' || g.me !== 0 || g.setup.instant || g.setup.net || w.shooter || (!old && !g.renderer.isFiberRenderer))
        throw Error('Expected stock FoC Empire/Rebel Tatooine skirmish with Fiber');
      const q = g.ownSquads().find(s => s.id === 20 && s.type.name === 'Imperial_Stormtrooper_Squad');
      if (!q || q.members.length !== 9 || q.members.some(u => u.dead || u.path.length || u.type.name !== 'Squad_Stormtrooper') ||
        !w.teamOf(q) || q.box.path.length || g.ui.selection.length || q.abilityState('SPREAD_OUT')?.active !== false)
        throw Error('Expected the idle nine-trooper opening company with Take Cover off');
      if (Math.hypot(q.box.x - west[0], q.box.y - west[1]) > 15 || !w.clear(...west, ...east, 1) ||
        ![west, east].every(([x, y]) => [-35, 0, 35].every(dx => [-35, 0, 35].every(dy => w.isOpen(x + dx, y + dy, 1)))))
        throw Error('Pinned open test lane changed');
      seedSim(seed);
      return { id: q.id, rule: w.battlePhysicsRule, renderer: g.renderer.isFiberRenderer ? 'Fiber' : g.gpuOn ? 'WebGPU' : 'WebGL' };
    }, { west, east, seed, old });
    console.log(old ? 'Browser Tatooine' : 'Mounted Tatooine', opening);

    const offset = old ? { x: 0, y: 0 } : await page.locator('#game').boundingBox();
    assert(offset, 'Game frame is not visible');
    const click = (p, button = 'left') => page.mouse.click(offset.x + p.x, offset.y + p.y, { button });
    const pick = await frame.waitForFunction(id => {
      const g = game, q = g.ownSquads().find(s => s.id === id);
      for (const u of q.members) for (const dz of [4, 8, 12]) {
        const p = g.ui.screenOf({ x: u.x, y: u.y, z: u.z + dz }), x = Math.round(p.x), y = Math.round(p.y);
        if (!p.behind && document.elementFromPoint(x, y) === g.renderer.domElement && g.unitAt(x, y)?.squad === q) return { x, y };
      }
      return null;
    }, opening.id, { timeout: 10000 });
    await click(await pick.jsonValue());
    assert.deepEqual(await frame.evaluate(() => game.ui.selection.map(q => q.id)), [opening.id]);
    const button = frame.locator('.hab[aria-label^="Take Cover" i]:visible:not(.off)');
    await button.waitFor({ timeout: 8000 });
    const stateIs = active => frame.waitForFunction(active => {
      const g = game, rec = g.ui.bar.abilityButtons?.find(r => r.def.kind === 'SPREAD_OUT');
      return rec && rec.b.classList.contains('sel') === active && g.ui.selection[0]?.abilityState('SPREAD_OUT')?.active === active;
    }, active, { timeout: 5000 });

    async function leg(active, goal) {
      await stateIs(active);
      const aim = await frame.waitForFunction(([tx, ty]) => {
        const g = game, p = g.ui.screenOf({ x: tx, y: ty, z: g.world.groundZ(tx, ty) });
        const x = Math.round(p.x), y = Math.round(p.y), at = g.groundAt(x, y);
        return !p.behind && document.elementFromPoint(x, y) === g.renderer.domElement && !g.unitAt(x, y) &&
          at && Math.hypot(at.x - tx, at.y - ty) < 8 && { x, y };
      }, goal, { timeout: 8000 });
      await click(await aim.jsonValue(), 'right');
      return frame.evaluate(({ goal, id, active }) => {
        const g = game, w = g.world, q = g.ui.selection[0], end = q?.box?.path.at(-1);
        if (!g.paused || q?.id !== id || q.abilityState('SPREAD_OUT').active !== active || !end || Math.hypot(end.x - goal[0], end.y - goal[1]) > 12)
          throw Error('Right-click did not issue the pinned move leg');
        const dir = Math.sign(goal[0] - q.box.x), samples = [];
        const mean = () => q.members.reduce((a, u) => a + u.x, 0) / q.members.length;
        for (let tick = 1; tick <= 900; tick++) {
          const x = mean();
          w.update(1 / 30);
          const next = mean(), remaining = (end.x - next) * dir;
          if (remaining > 30 && remaining < 85) samples.push((next - x) * dir * 30);
          if (!q.box.path.length && !q.members.some(u => u.path.length || u.walking)) {
            if (q.members.length !== 9 || Math.hypot(q.box.x - end.x, q.box.y - end.y) > 12 || !samples.length)
              throw Error('Company did not reach its move order');
            const u = q.members[0], before = u.health;
            // Identical nonfatal input to the normal damage path, independent of aim and weapon RNG.
            w.hurt(u, 8, null);
            return { active, tick, speed: samples.reduce((a, v) => a + v, 0) / samples.length, pace: w.paceOf(u), loss: before - u.health };
          }
        }
        throw Error('Company never settled after the move');
      }, { goal, active, id: opening.id });
    }

    const normal = await leg(false, east);
    await button.click();
    const covered = await leg(true, west);
    await button.click();
    const restored = await leg(false, east);
    console.log('Take Cover', { normal, covered, restored });
    assert.deepEqual([normal.loss, covered.loss, restored.loss], [8, 4, 8], 'Equal hits must lose half as much health only while covered');
    assert.equal(covered.pace, normal.pace * 0.5, 'Take Cover must halve the individual movement multiplier');
    assert.equal(restored.pace, normal.pace, 'Toggling off must restore the individual movement multiplier');
    // The uncovered formation's pace can already be below a trooper's top
    // speed, so its on-map travel ratio need not equal the authored multiplier.
    const ratio = covered.speed / normal.speed;
    assert(ratio >= 0.35 && ratio <= 0.65, `Covered squad did not slow by the expected amount (ratio ${ratio})`);
    assert(Math.abs(restored.speed / normal.speed - 1) < 0.1, 'Squad did not regain normal travel speed after toggling off');
    assert.deepEqual(errors, [], 'Unexpected page errors');
    console.log('PASS: Take Cover HUD, squad travel and damage on/off');
  } finally { await browser.close(); }
}

(async () => {
  await run();
  if (!process.argv.includes('--once')) await run();
})().catch(error => { console.error(error); process.exitCode = 1; });
