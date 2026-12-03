// Stock FoC paired route: take a neutral landing zone, lose it, then try a
// real reserve drag onto the same ground. The capturers and reserve are staged.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { launch } = require('./check-tatooine-land-parity.cjs');

const old = process.argv.includes('--browser');
const fixture = { point: [1734.7, 806.25], drop: [1649.7, 781.25], seed: 20261209, company: 'Imperial_Stormtrooper_Squad' };

async function run() {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(60000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const frame = await launch(page, old);
    const start = await frame.evaluate(async ({ point, drop, company, seed, old }) => {
      const g = game, w = g.world, side = g.me, foe = 1;
      g.paused = true;
      w.aiSuspended = true;
      const { edition } = await import('/js/edition.js');
      const { loadContent } = await import('/js/content.js');
      const { db } = await import('/js/gamedata.js');
      const { seedSim } = await import('/js/game/simrandom.js');
      if (edition() !== 'foc' || (await loadContent()).mods.length || g.setup.mapFile.toUpperCase() !== '_MP_LAND_TATOOINE.TED' ||
          side !== 0 || g.setup.teamFactions.join('/') !== 'Empire/Rebel' || g.setup.net || g.setup.instant || w.shooter ||
          (!old && !g.renderer.isFiberRenderer)) throw Error('Unexpected stock skirmish setup');
      const p = w.points.find(p => p.reinforce && Math.hypot(p.x - point[0], p.y - point[1]) < 1);
      if (p?.side !== -1 || w.ready[side].length || !w.isOpen(...drop, 1)) throw Error('Pinned point, drop or empty reserve changed');
      // Keep identical spare population throughout: score loss of location
      // access, not the independent capacity consequence of losing a post.
      w.popOverride = 6;
      seedSim(seed);
      const q = await w.spawn('Squad_Stormtrooper', p.x, p.y - 42, 0, side);
      if (q?.members.length !== 1 || !q.members[0].captures) throw Error('Missing stock capturer');
      const until = (seconds, done) => {
        for (let i = 0; i < seconds * 30 && !done(); i++) w.update(1 / 30);
        return done();
      };
      if (!until(p.seconds + 5, () => p.side === side)) throw Error('Empire could not capture the neutral point');
      const before = w.cantReinforce(side, company, ...drop);
      if (before) throw Error(`Captured point did not admit the control drop: ${before}`);
      const safe = ([x, y]) => Math.hypot(x - p.x, y - p.y) > p.radius + 40 && w.clear(q.x, q.y, x, y, 1);
      const away = [[p.x - 260, p.y - 42], [p.x + 260, p.y - 42], [p.x, p.y - 280]].find(safe);
      if (!away) throw Error('No open withdrawal leg from the captured point');
      g.command({ c: 'move', u: [q.id], x: away[0], y: away[1] });
      if (!until(35, () => q.members.every(u => Math.hypot(u.x - p.x, u.y - p.y) > p.radius + 12)))
        throw Error('Empire did not withdraw from the captured point');
      const rival = await w.spawn('Rebel_Infantry_Squad', p.x, p.y - 42, 0, foe);
      if (!rival?.members.length) throw Error('Missing stock takeover squad');
      // Begin the takeover after the stock restriction on recapturing owned points.
      w.time = Math.max(w.time, (w.captureWait || 0) + 1 / 30);
      const owners = [p.side];
      if (!until(2 * p.seconds + 10, () => {
        if (p.side !== owners.at(-1)) owners.push(p.side);
        return p.side === foe;
      })) {
        const nearby = w.units.filter(u => !u.dead && Math.hypot(u.x - p.x, u.y - p.y) < p.radius)
          .map(u => [u.type.name, u.side, !!u.captures]);
        throw Error(`Rebel takeover did not finish: ${JSON.stringify({ owners, seconds: p.seconds, taker: p.taker, progress: p.progress, nearby })}`);
      }
      const after = w.cantReinforce(side, company, ...drop);
      const home = w.points.some(site => site.reinforce && site.side === side && !w.cantReinforce(side, company, site.x, site.y));
      if (!home) throw Error(`No legal home drop; cannot isolate location (used ${w.popUsed(side)}, cap ${w.popCap(side)}, reason ${after})`);
      if (!/Not near a reinforcement point you hold/.test(after || '')) throw Error(`Old owner drop validation after takeover: ${after}`);
      // Model a purchased, ready company; production is not under test here.
      w.ready[side].push(db.type(company));
      g.ui.refresh();
      return { owners, before, after, home, transports: w.transports.length, renderer: g.renderer.isFiberRenderer ? 'Fiber' : g.gpuOn ? 'WebGPU' : 'WebGL' };
    }, { ...fixture, old });
    assert.deepEqual(start.owners, [0, -1, 1], 'The point should go neutral on the way to the Rebel owner');
    const host = old ? { x: 0, y: 0 } : await page.locator('#game').boundingBox();
    assert(host, 'Game frame must be visible');
    const click = p => page.mouse.click(host.x + p.x, host.y + p.y);
    const wait = (fn, arg) => frame.waitForFunction(fn, arg, { timeout: 10000 }).then(h => h.jsonValue());
    await click(await frame.evaluate(([x, y]) => {
      const r = document.querySelector('#minimap').getBoundingClientRect(), { playMin: lo, playMax: hi } = game.map;
      return { x: r.left + (x - lo[0]) / (hi[0] - lo[0]) * r.width, y: r.top + (hi[1] - y) / (hi[1] - lo[1]) * r.height };
    }, fixture.point));
    await frame.locator('[data-component="B_REINFORCEMENT" i]:visible').click();
    const card = frame.locator('#reinforceWin .rslot:visible').first();
    await card.waitFor();
    const landing = await wait(([x, y]) => {
      const g = game, p = g.ui.screenOf({ x, y, z: g.world.groundZ(x, y) });
      const sx = Math.round(p.x), sy = Math.round(p.y), hit = g.groundAt(sx, sy);
      return !p.behind && document.elementFromPoint(sx, sy) === g.renderer.domElement && hit &&
        Math.hypot(x - hit.x, y - hit.y) < 10 && { x: sx, y: sy };
    }, fixture.drop);
    const box = await card.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    // Browser Edition arms when the held pointer leaves the reserve tile.
    await page.mouse.move(host.x + landing.x, host.y + landing.y, { steps: 12 });
    await wait(company => game.ui.placing?.name === company && game.ui.dragPlace, fixture.company);
    await page.mouse.up();
    const end = await frame.evaluate(() => ({ ready: game.world.ready[game.me].map(t => t.name), transports: game.world.transports.length,
      placing: !!game.ui.placing }));
    assert.deepEqual(end, { ready: [fixture.company], transports: start.transports, placing: false }, 'The former owner spent a reserve or started a transport');
    assert.deepEqual(errors, [], 'Unexpected page errors');
    console.log(old ? 'Browser PASS: lost landing zone' : 'Universal PASS: lost landing zone', start, end);
  } finally { await browser.close(); }
}

(async () => {
  await run();
  if (!process.argv.includes('--once')) await run();
})().catch(error => { console.error(error); process.exitCode = 1; });
