// Stock FoC solo land skirmish, using only the actual mounted title and pointer input.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

const reference = '661288c0adc51bf7177c2dd4080421a814b99303';
const browserUrl = 'http://127.0.0.1:9168/';
const mountUrl = 'http://127.0.0.1:8590/';
const file = '_MP_LAND_TATOOINE.TED';
const detour = process.argv.includes('--detour');
const walker = process.argv.includes('--atst');
const lane = walker
  ? {
      type: 'AT_ST_Walker',
      count: 1,
      opening: [980, 1800],
      heading: 0,
      seed: 20261202,
      target: detour ? [1400, 1660] : [1120, 1800],
      blocked: detour ? [1253, 1709] : null,
      timeout: detour ? 30 : 10
    }
  : {
      id: 20,
      type: 'Squad_Stormtrooper',
      count: 9,
      opening: [862, 1801],
      target: detour ? [1400, 1660] : [987, 1801],
      blocked: detour ? [1225, 1706] : null,
      timeout: detour ? 25 : 10
    };

async function launch(page, old) {
  if (old) {
    // This stock check uses only local data. Offsite fonts/widgets can block upstream's launcher script.
    await page.route(
      url => url.origin !== new URL(browserUrl).origin,
      route => route.abort('blockedbyclient')
    );
  } else await useCheckout(page, { fiber: true });
  // Readiness is the actual title and battle controls, not unrelated launcher subresources.
  await page.goto(old ? browserUrl : mountUrl, { waitUntil: 'commit' });
  const ui = old ? page : page.frameLocator('#game');
  const click = id => ui.locator(`[data-id="${id}"]:visible`).click();
  if (old) await page.locator('#play').click();
  else await click('TITLE_PLAY');
  await click('IDC_MAIN_MENU_SINGLE_PLAYER_GAMES');
  await click('IDC_SKIRMISH_GAMES_BUTTON');
  if (old) {
    await ui.locator('[data-id="IDC_GAME_TYPE_LIST"]:visible').getByText('Land', { exact: true }).click();
    await ui
      .locator('[data-id="IDC_STAGING_MAP_LIST"]:visible')
      .getByText(/Clash on Tatooine/i)
      .click();
    await click('IDC_SKIRMISH_START_GAME_BUTTON');
  } else {
    const board = ui.locator('.op-setup');
    await board.getByRole('searchbox', { name: 'Search battlefields' }).fill('Tatooine Forces of Corruption land');
    await board.locator(`[data-file="${file}" i][data-domain="land"][data-source="stock"]`).click();
    await board.locator('.op-go:enabled').click();
  }
  const frame = old
    ? page.mainFrame()
    : await page
        .locator('#game')
        .elementHandle()
        .then(h => h.contentFrame());
  await frame.waitForFunction(() => {
    const g = window.game;
    return (
      g?.world &&
      g.ui?.bar &&
      g.setup.mode === 'land' &&
      !g.setup.attract &&
      !g.warming &&
      document.querySelector('#loading.hidden') &&
      !document.querySelector('.battle-plate')
    );
  });
  if (old) await click('IDC_BEGIN_BUTTON');
  await frame.waitForFunction(() => game.world.time >= 1 && !game.paused, null, { timeout: 12000 });
  if (!old) await frame.waitForFunction(() => game.renderer.isFiberRenderer && game.renderer.fiberFrames > 1);
  return frame;
}

async function run(browser, old, repeat) {
  const side = old ? 'browser' : 'universal';
  console.log(`Running ${side} ${repeat}`);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    const frame = await launch(page, old);
    const setup = await frame.evaluate(async () => {
      const { edition } = await import('/js/edition.js');
      const { loadContent } = await import('/js/content.js');
      const g = game,
        w = g.world;
      return {
        file: g.setup.mapFile.toUpperCase(),
        edition: edition(),
        mods: (await loadContent()).mods.length,
        factions: g.setup.teamFactions,
        seats: g.setup.players?.map(({ human, team, difficulty }) => ({ human: !!human, team, difficulty: human ? null : difficulty })),
        credits: g.setup.credits,
        fog: g.setup.fog,
        instant: !!g.setup.instant,
        net: !!g.setup.net,
        shooter: !!w.shooter,
        renderer: g.renderer.isFiberRenderer ? 'Fiber' : g.gpuOn ? 'WebGPU' : 'WebGL',
        physics: w.battlePhysicsRule || 0,
        seed: g.setup.seed ?? null,
        frames: g.renderer.fiberFrames ?? null
      };
    });
    assert.equal(setup.file, file);
    assert.equal(setup.edition, 'foc');
    assert.equal(setup.mods, 0);
    assert(!setup.instant && !setup.net && !setup.shooter, 'Expected normal solo land skirmish');
    assert.deepEqual(setup.factions, ['Empire', 'Rebel']);
    assert.deepEqual(setup.seats, [
      { human: true, team: 0, difficulty: null },
      { human: false, team: 1, difficulty: 'medium' }
    ]);
    if (!old) assert(setup.renderer === 'Fiber' && setup.physics && setup.frames > 1, 'Fiber and land physics must be active');
    assert(setup.fog && setup.credits === 6000, 'Stock match settings differ');
    console.log(`${side}: mounted ${setup.file}, ${setup.renderer}, rule ${setup.physics}`);
    const opening = await frame.evaluate(async lane => {
      const g = game,
        w = g.world;
      let q;
      const walker = lane.seed !== undefined;
      if (walker) {
        // Test-only starting setup. Use the stock spawn path and leave the mover and obstacle untouched.
        const { seedSim } = await import('/js/game/simrandom.js');
        w.aiSuspended = true;
        seedSim(lane.seed);
        q = await w.spawn(lane.type, ...lane.opening, lane.heading, g.me);
        if (
          !q ||
          q.members.length !== 1 ||
          q.members[0].kind !== 'VEHICLE' ||
          q.members[0].type.name !== lane.type ||
          q.members[0].foot ||
          q.members[0].flies ||
          q.members[0].need !== 2 ||
          w.teamOf(q)
        )
          throw Error('Stock AT-ST or its ground movement class changed');
      } else
        q = g
          .ownSquads()
          .find(q => q.id === lane.id && q.members.length === lane.count && q.members.every(u => u.foot && u.type.name === lane.type));
      if (!q)
        throw Error(
          'Pinned opening company missing: ' + JSON.stringify(g.ownSquads().map(q => [q.id, q.members.length, q.members[0]?.type.name]))
        );
      const { x, y, need } = w.ground(q),
        [tx, ty] = lane.target;
      const box = w.teamOf(q);
      if (
        Math.hypot(x - lane.opening[0], y - lane.opening[1]) > (walker ? 0.01 : 12) ||
        (!walker && !box) ||
        box?.path?.length ||
        q.members.some(u => u.path?.length) ||
        g.ui.selection.length ||
        !w.isOpen(x, y, need)
      )
        throw Error(`Pinned unit is not idle in its opening position: ${x},${y}`);
      const direct = w.clear(x, y, tx, ty, need);
      if (direct === !!lane.blocked || (lane.blocked && w.isOpen(...lane.blocked, need)))
        throw Error('Pinned straight-line obstacle or clear control changed');
      // The single walker uses its own width class; the infantry check needs room for all nine slots.
      const footprint = walker ? [0] : [-20, 0, 20];
      if (!footprint.every(a => footprint.every(b => w.isOpen(tx + a, ty + b, need))))
        throw Error('Pinned destination footprint is not open');
      if (walker) await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const surface = p => !p.behind && document.elementFromPoint(p.x, p.y) === g.renderer.domElement;
      const pick = q.members
        .flatMap(u => (walker ? [12, 24, 4] : [4]).map(dz => g.ui.screenOf({ x: u.x, y: u.y, z: u.z + dz })))
        .find(p => surface(p) && g.unitAt(p.x, p.y)?.squad === q);
      if (!pick) throw Error('Opening company is not pickable through the battlefield');
      const rect = document.querySelector('#minimap').getBoundingClientRect(),
        { playMin: lo, playMax: hi } = g.map;
      const camera = lane.blocked && {
        x: rect.left + ((tx - lo[0]) / (hi[0] - lo[0])) * rect.width,
        y: rect.top + ((hi[1] - ty) / (hi[1] - lo[1])) * rect.height
      };
      return {
        id: q.id,
        center: [x, y],
        need,
        pick,
        camera,
        direct,
        health: q.members.map(u => u.health),
        ids: q.members.map(u => u.id),
        time: w.time
      };
    }, lane);
    const offset = old ? { x: 0, y: 0 } : await page.locator('#game').boundingBox();
    assert(offset, 'The game iframe is not visible');
    await frame.locator('#cmdbar:visible').waitFor();
    let pick = opening.pick;
    if (walker) {
      // Wait for the in-battle briefing to clear, then pick the middle of the walker, not a hitbox edge.
      pick = await frame
        .waitForFunction(
          id => {
            const g = game,
              u = g.ownSquads().find(q => q.id === id)?.members[0];
            if (!u || g.world.time < 3 || g.controlsLocked || g.cine?.on) return false;
            for (const dz of [20, 12, 28, 4]) {
              const at = g.ui.screenOf({ x: u.x, y: u.y, z: u.z + dz });
              const x = Math.round(at.x),
                y = Math.round(at.y);
              if (
                !at.behind &&
                [
                  [0, 0],
                  [-2, 0],
                  [2, 0],
                  [0, -2],
                  [0, 2]
                ].every(([dx, dy]) => document.elementFromPoint(x + dx, y + dy) === g.renderer.domElement && g.unitAt(x + dx, y + dy) === u)
              )
                return { x, y };
            }
            return false;
          },
          opening.id,
          { timeout: 10000 }
        )
        .then(h => h.jsonValue());
    }
    await page.mouse.move(offset.x + pick.x, offset.y + pick.y);
    await page.mouse.click(offset.x + pick.x, offset.y + pick.y);
    await frame.waitForFunction(id => game.ui.selection.length === 1 && game.ui.selection[0].id === id, opening.id, { timeout: 5000 });
    // The minimap only pans an unarmed camera; the actual order is a right-click on terrain.
    if (opening.camera) {
      assert(await frame.evaluate(() => !game.ui.armed), 'Unexpected armed minimap command');
      await page.mouse.click(offset.x + opening.camera.x, offset.y + opening.camera.y);
    }
    const aim = await frame.evaluate(async ([tx, ty]) => {
      const g = game,
        { heightAt } = await import('/js/game/terrain.js');
      const z = heightAt(g.terrain, tx, ty),
        end = performance.now() + 2500;
      let diagnostic;
      do {
        await new Promise(requestAnimationFrame);
        const goal = g.ui.screenOf({ x: tx, y: ty, z });
        const element = document.elementFromPoint(goal.x, goal.y),
          hit = g.unitAt(goal.x, goal.y),
          pad = g.ui.padAt(tx, ty);
        const requested = g.groundAt(goal.x, goal.y);
        if (
          !goal.behind &&
          element === g.renderer.domElement &&
          !hit &&
          !pad &&
          requested &&
          Math.hypot(requested.x - tx, requested.y - ty) <= 8
        )
          return { goal, requested };
        diagnostic = {
          view: [g.view.x, g.view.y],
          goal,
          element: element?.id || element?.tagName,
          hit: hit?.type?.name,
          pad: !!pad,
          requested
        };
      } while (performance.now() < end);
      throw Error('Destination is not pickable as empty terrain: ' + JSON.stringify(diagnostic));
    }, lane.target);
    if (detour || walker)
      await frame.evaluate(id => {
        const w = game.world,
          q = game.ui.selection[0],
          box = w.teamOf(q) || q.members[0];
        if (q.id !== id || box.path?.length) throw Error('Camera movement changed the selected unit or its order');
        const trace = { points: [[box.x, box.y]], samples: 0, blocked: null, narrow: null };
        const update = w.update;
        w.update = function (...args) {
          const before = w.time,
            value = update.apply(this, args);
          if (w.time === before) return value;
          trace.samples++;
          const last = trace.points.at(-1);
          if (box.x !== last[0] || box.y !== last[1]) trace.points.push([box.x, box.y]);
          for (const u of q.members) {
            const need = u.need || 1,
              sample = { x: u.x, y: u.y, time: w.time };
            // A fully blocked cell is distinct from one below the route planner's preferred width.
            if (!trace.blocked && !w.isOpen(u.x, u.y, (need & ~3) | 1)) trace.blocked = sample;
            if (!trace.narrow && !w.isOpen(u.x, u.y, need)) trace.narrow = sample;
          }
          return value;
        };
        window.__tatooineDetour = () => {
          w.update = update;
          return trace;
        };
      }, opening.id);
    await page.mouse.click(offset.x + aim.goal.x, offset.y + aim.goal.y, { button: 'right' });
    const plan = await frame
      .waitForFunction(
        id => {
          const g = game,
            q = g.ui.selection[0];
          if (q?.id !== id) return false;
          const w = g.world,
            path = (w.teamOf(q) || q.members[0]).path;
          const p = path?.at(-1);
          return p && { target: [p.x, p.y], time: w.time, points: path.map(p => [p.x, p.y]) };
        },
        opening.id,
        { timeout: 6000 }
      )
      .then(h => h.jsonValue());
    const pickError = Math.hypot(plan.target[0] - lane.target[0], plan.target[1] - lane.target[1]);
    assert(pickError <= 24, `${side} accepted a route ${pickError} units away from the click`);
    const arrival = await frame
      .waitForFunction(
        ({ lane, plan, id }) => {
          const g = game,
            w = g.world,
            q = g.ui.selection[0];
          if (q?.id !== id || g.ui.selection.length !== 1 || q.members.length !== lane.count || q.members.some(u => u.dead))
            throw Error('The selected unit or a member was lost');
          if (w.time > plan.time + lane.timeout) throw Error(`The selected company did not settle in ${lane.timeout} simulation seconds`);
          const { x, y } = w.ground(q);
          if (w.teamOf(q)?.path?.length || q.members.some(u => u.path?.length || u.walking || Math.abs(u.mv || 0) > 0.01)) return false;
          const members = q.members.map(u => ({ id: u.id, health: u.health, pos: [u.x, u.y], clearance: w.isOpen(u.x, u.y, u.need || 1) }));
          return {
            center: [x, y],
            time: w.time,
            centerDistance: Math.hypot(x - plan.target[0], y - plan.target[1]),
            members,
            frames: g.renderer.fiberFrames ?? null
          };
        },
        { lane, plan, id: opening.id },
        { timeout: detour ? 80000 : 25000 }
      )
      .then(h => h.jsonValue());
    const displacement = Math.hypot(arrival.center[0] - opening.center[0], arrival.center[1] - opening.center[1]);
    assert(
      displacement >= 95 && arrival.centerDistance <= 12,
      `${side} settled ${arrival.centerDistance} units away after only ${displacement} units advanced`
    );
    assert.deepEqual(
      arrival.members.map(u => u.id),
      opening.ids
    );
    assert.deepEqual(
      arrival.members.map(u => u.health),
      opening.health
    );
    assert(
      arrival.members.every(u => u.clearance && Math.hypot(u.pos[0] - plan.target[0], u.pos[1] - plan.target[1]) <= 45),
      'A member did not settle in the destination footprint'
    );
    let trace = null,
      detourScore = null;
    if (detour || walker) {
      trace = await frame.evaluate(() => window.__tatooineDetour());
      console.log(JSON.stringify({ side, repeat, narrow: trace.narrow, blocked: trace.blocked }));
      assert(!trace.blocked, `A ${walker ? 'walker' : 'soldier'} entered a blocked navigation cell: ${JSON.stringify(trace.blocked)}`);
      if (!walker || !detour) assert(!trace.narrow, 'A unit missed its planned navigation clearance');
    }
    if (detour) {
      const [x, y] = opening.center,
        dx = plan.target[0] - x,
        dy = plan.target[1] - y,
        directDistance = Math.hypot(dx, dy);
      const travel = trace.points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - trace.points[i][0], p[1] - trace.points[i][1]), 0);
      const lateral = Math.max(...trace.points.map(([px, py]) => Math.abs(dx * (py - y) - dy * (px - x)) / directDistance));
      detourScore = { lateral, travel, directDistance, samples: trace.samples, waypoints: plan.points };
      console.log(JSON.stringify({ side, detourScore, blockedMember: trace.blocked }));
      assert(
        plan.points.length >= 2 && trace.samples >= 60 && lateral >= 30 && travel >= directDistance + 10,
        'The company did not follow a measurable detour'
      );
    }
    if (!old) assert(arrival.frames > setup.frames, 'Fiber did not draw through the move');
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        side,
        repeat,
        pickError,
        displacement,
        centerDistance: arrival.centerDistance,
        seconds: arrival.time - plan.time,
        settled: arrival.members.length
      })
    );
    return { side, repeat, setup, opening, aim, plan, arrival, trace, detourScore };
  } catch (e) {
    const active = old ? page.mainFrame() : page.frames().find(fr => fr !== page.mainFrame() && fr.url().includes('play.html'));
    console.error(
      side,
      e.message,
      errors,
      await active
        ?.evaluate(() => ({
          text: document.body.innerText.slice(0, 1400),
          mode: window.game?.setup?.mode,
          time: window.game?.world?.time,
          paused: window.game?.paused,
          fiber: window.game?.renderer?.isFiberRenderer
        }))
        .catch(() => null)
    );
    throw e;
  } finally {
    await page.close();
  }
}

async function verifyReference(files = ['main.js', 'game/landgame.js', 'game/land.js', 'game/landcommands.js']) {
  for (const f of files) {
    const expected = execFileSync('git', ['show', `${reference}:public/js/${f}`], { encoding: 'utf8', cwd: join(__dirname, '..') });
    const res = await fetch(new URL(`js/${f}`, browserUrl));
    assert(res.ok, `Missing reference module ${f}`);
    assert((await res.text()).replace(/\r\n/g, '\n') === expected.replace(/\r\n/g, '\n'), `Wrong reference module ${f}`);
  }
}

module.exports = { launch, verifyReference, reference };

async function main() {
  await verifyReference();
  const runs = [],
    builds = process.argv.includes('--universal-only') ? [false] : process.argv.includes('--browser-only') ? [true] : [true, false];
  let chrome;
  for (let i = 1; i <= 2; i++) {
    for (const old of builds) {
      // Start a new Brave process so upstream storage discovery cannot hang after a previous mount is closed.
      const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
      try {
        chrome = browser.version();
        runs.push(await run(browser, old, i));
      } finally {
        await browser.close();
      }
    }
  }
  const path = join(mkdtempSync(join(tmpdir(), 'ewr-tatooine-parity-')), 'report.json');
  writeFileSync(path, JSON.stringify({ reference, lane, chrome, runs }, null, 2));
  console.log(`Report: ${path}`);
  console.log(
    `PASS: each tested build completed the stock Tatooine ${walker ? 'AT-ST' : 'infantry'} ${detour ? 'obstacle detour' : 'open-ground move'} twice.`
  );
}

if (require.main === module)
  main().catch(e => {
    console.error(e);
    process.exitCode = 1;
  });
