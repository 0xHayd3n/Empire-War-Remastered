// Stock FoC Tatooine: click a squad, click Attack Move, and right-click open
// ground. Score real combat and arrival separately at fixed simulation ticks.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { launch } = require('./check-tatooine-land-parity.cjs');

const fixture = { seed: 20261207, start: [862, 1801], enemy: [1230, 1862], goal: [1650, 1801] };
const old = process.argv.includes('--browser');

async function run() {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(60000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const frame = await launch(page, old);
    await frame.waitForFunction(() => game.world.time >= 3 && !game.controlsLocked && !game.cine?.on, null, { timeout: 15000 });
    const opening = await frame.evaluate(async ({ seed, start, enemy, goal, old }) => {
      const g = game, w = g.world;
      g.paused = true;
      const { edition } = await import('/js/edition.js');
      const { loadContent } = await import('/js/content.js');
      const { seedSim } = await import('/js/game/simrandom.js');
      if (edition() !== 'foc' || (await loadContent()).mods.length || g.setup.mapFile.toUpperCase() !== '_MP_LAND_TATOOINE.TED' ||
          g.me !== 0 || g.setup.teamFactions.join('/') !== 'Empire/Rebel' || g.setup.instant || g.setup.net || w.shooter ||
          (!old && !g.renderer.isFiberRenderer) || !w.fowOn || w.aiSuspended) throw Error('Expected a solo stock Empire/Rebel Tatooine skirmish with Fiber and fog');
      const q = g.ownSquads().find(s => s.id === 20 && s.type.name === 'Imperial_Stormtrooper_Squad' &&
        s.members.length === 9 && s.members.every(u => u.type.name === 'Squad_Stormtrooper' && u.foot && !u.dead && !u.path.length));
      if (!q || q.foe || q.march || !w.teamOf(q) || g.ui.selection.length) throw Error('Pinned opening company is not idle');
      const { x, y, need } = w.ground(q);
      if (Math.hypot(x - start[0], y - start[1]) > 15 || !w.clear(x, y, ...goal, need) || !w.isOpen(...enemy, 1) ||
          ![-20, 0, 20].every(dx => [-20, 0, 20].every(dy => w.isOpen(goal[0] + dx, goal[1] + dy, need))))
        throw Error('Pinned Tatooine lane changed');
      // Stage the stock picket and hold other companies. Normal target
      // acquisition, combat, routing and formation movement remain enabled.
      for (const s of w.squads) if (s !== q && s.members.length && !s.structure) {
        w.stop(s);
        s.noAI = true;
      }
      seedSim(seed);
      const foe = await w.spawn('Squad_Rebel_Trooper', ...enemy, Math.PI, 1);
      if (foe?.members.length !== 1 || foe.members[0].health !== 48 || Math.hypot(foe.x - enemy[0], foe.y - enemy[1]) > 8)
        throw Error('Pinned Rebel picket did not spawn');
      foe.noAI = true;
      seedSim(seed);
      return { squad: q.id, foe: foe.id, mean: [x, y], time: w.time, rule: w.battlePhysicsRule,
        renderer: g.renderer.isFiberRenderer ? 'Fiber' : g.gpuOn ? 'WebGPU' : 'WebGL' };
    }, { ...fixture, old });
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
    }, opening.squad, { timeout: 10000 });
    await click(await pick.jsonValue());
    assert.deepEqual(await frame.evaluate(() => game.ui.selection.map(q => q.id)), [opening.squad]);
    const camera = await frame.evaluate(([x, y]) => {
      const rect = document.querySelector('#minimap').getBoundingClientRect(), { playMin: lo, playMax: hi } = game.map;
      return { x: rect.left + (x - lo[0]) / (hi[0] - lo[0]) * rect.width, y: rect.top + (hi[1] - y) / (hi[1] - lo[1]) * rect.height };
    }, fixture.goal);
    await click(camera);
    const attack = frame.locator('.hb[data-component="C_BUTTON01" i]:visible:not(.dis)');
    await attack.click({ timeout: 10000 });
    assert.equal(await frame.evaluate(() => game.ui.armed), 'attackmove', 'Attack Move HUD button did not arm');
    const aim = await frame.waitForFunction(([tx, ty]) => {
      const g = game, p = g.ui.screenOf({ x: tx, y: ty, z: g.world.groundZ(tx, ty) });
      const x = Math.round(p.x), y = Math.round(p.y), at = g.groundAt(x, y);
      return !p.behind && document.elementFromPoint(x, y) === g.renderer.domElement && !g.unitAt(x, y) &&
        !g.ui.padAt(tx, ty) && at && Math.hypot(at.x - tx, at.y - ty) < 8 && { x, y };
    }, fixture.goal, { timeout: 10000 });
    await click(await aim.jsonValue(), 'right');

    const result = await frame.evaluate(({ squad, foe, mean, time, goal }) => {
      const g = game, w = g.world, q = w.squads.find(s => s.id === squad), enemy = w.squads.find(s => s.id === foe);
      const route = q.march, ground = () => w.ground(q);
      const require = (ok, message) => { if (!ok) throw Error(message); };
      require(g.paused && time === w.time && g.ui.selection[0] === q && route && !q.foe && q.box.path.length &&
        Math.hypot(route.x - goal[0], route.y - goal[1]) <= 12, 'Right-click did not issue an attack-move to the pinned goal');
      const away = () => Math.hypot(ground().x - route.x, ground().y - route.y);
      let acquired, destroyed, resumed, settled;
      for (let tick = 1; tick <= 1800; tick++) {
        w.update(1 / 30);
        require(q.members.length > 0, 'The Stormtrooper squad was wiped out');
        if (!acquired && q.foe === enemy) {
          const progress = Math.hypot(ground().x - mean[0], ground().y - mean[1]);
          require(progress > 20 && enemy.members.some(u => !u.dead) && q.march === route,
            'The squad did not first march, then acquire the live picket while retaining its destination');
          acquired = tick;
        }
        if (acquired && !destroyed && !enemy.members.some(u => !u.dead)) destroyed = tick;
        if (destroyed && !resumed && !q.foe && q.march === route && (q.box.path.length || q.members.some(u => u.path.length))) resumed = tick;
        if (!q.march && !q.foe && !q.box.path.length && !q.members.some(u => u.path.length || u.walking)) {
          require(away() <= 12, `Attack-move stopped ${away().toFixed(1)} units short after ${tick} ticks (destroyed: ${destroyed}, resumed: ${resumed})`);
          settled = tick;
          break;
        }
      }
      return { acquired, destroyed, resumed, settled, error: away(), survivors: q.members.filter(u => !u.dead).length };
    }, { ...opening, goal: fixture.goal });
    assert(result.acquired && result.destroyed > result.acquired && result.resumed >= result.destroyed && result.settled > result.resumed,
      `Expected march → engagement → defeat → resume → arrival: ${JSON.stringify(result)}`);
    assert.equal(result.survivors, 9);
    assert.deepEqual(errors, [], 'Unexpected page errors');
    console.log('PASS: Attack Move beat the picket and settled at the original click', result);
  } finally { await browser.close(); }
}

(async () => {
  await run();
  if (!process.argv.includes('--once')) await run();
})().catch(error => { console.error(error); process.exitCode = 1; });
