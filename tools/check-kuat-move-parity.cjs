// Mounted Kuat arrival probe. Use the normal setup in each edition, then pin a
// page-owned open-lane fixture to isolate the move-to-idle transition. --live
// keeps the simulation worker, controls, and stock opening forces intact.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

const reference = '661288c0adc51bf7177c2dd4080421a814b99303';
const browserUrl = 'http://127.0.0.1:9168/';
const mountUrl = 'http://127.0.0.1:8590/';
const live = process.argv.includes('--live');
// Fixture-specific envelope measured on the reference, not a global flight rule.
const limits = { idleByTick: 90, distanceAtIdle: 60, approachTicks: 30, closestAfterIdle: 30 };
const preset = {
  file: '_MP_SPACE_KUAT.TED',
  type: 'TIE_Interceptor_Squadron',
  origin: [-4170, -3590],
  heading: Math.PI / 2,
  target: [-3750, -3590],
  seed: 20261202,
  ticks: 240
};

async function verifyReference() {
  const files = ['main.js', 'game/sim.js', 'game/simrandom.js', 'game/commands.js', 'game/fightermoves.js'];
  if (live) files.push('game/spacebattleworker.js', 'game/spacemirror.js');
  for (const file of files) {
    const expected = execFileSync('git', ['show', `${reference}:public/js/${file}`], { cwd: join(__dirname, '..'), encoding: 'utf8' });
    const response = await fetch(new URL(`js/${file}`, browserUrl));
    assert(response.ok, `Reference did not serve ${file}`);
    const hash = text => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');
    assert.equal(hash(await response.text()), hash(expected), `Wrong Browser Edition ${file} (expected ${reference})`);
  }
}

async function launch(page, old) {
  if (!live)
    await page.addInitScript(() => {
      // Fixed ticks require the page-owned authority. Keep the mounted URL intact.
      const has = URLSearchParams.prototype.has;
      URLSearchParams.prototype.has = function (name, ...args) {
        return name === 'nospaceworker' || has.call(this, name, ...args);
      };
    });
  if (!old) await useCheckout(page, { fiber: true });
  await page.goto(old ? browserUrl : mountUrl, { waitUntil: 'domcontentloaded' });
  const ui = old ? page : page.frameLocator('#game');
  const click = id => ui.locator(`[data-id="${id}"]:visible`).click();
  if (old) await page.locator('#play').click();
  else await click('TITLE_PLAY');
  await click('IDC_MAIN_MENU_SINGLE_PLAYER_GAMES');
  await click('IDC_SKIRMISH_GAMES_BUTTON');
  if (old) {
    await ui
      .locator('[data-id="IDC_STAGING_MAP_LIST"]:visible')
      .getByText(/Shipyards of Kuat/i)
      .click();
    await click('IDC_SKIRMISH_START_GAME_BUTTON');
  } else {
    const board = ui.locator('.op-setup');
    await board.getByRole('searchbox', { name: 'Search battlefields' }).fill('Kuat Forces of Corruption space');
    await board.locator(`[data-file="${preset.file}" i][data-domain="space"][data-source="stock"]`).click();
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
      g.setup.mode === 'space' &&
      !g.setup.attract &&
      !g.warming &&
      document.querySelector('#loading.hidden') &&
      !document.querySelector('.battle-plate')
    );
  });
  if (old && (await frame.evaluate(() => game.paused))) await page.keyboard.press('Enter');
  if (!old) await frame.waitForFunction(() => game.renderer.renderer.fiberFrames > 1);
  return frame;
}

async function run(browser, old, repeat) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  page.setDefaultTimeout(90000);
  const side = old ? 'browser' : 'universal';
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  console.log(`Running ${side} ${repeat}`);
  try {
    const frame = await launch(page, old);
    if (live) {
      const { checkLiveMove } = require('./check-kuat-live-move.cjs');
      await frame.waitForFunction(() => game.mirror?.ready && game.mirror.stats.records > 0 && game.world.time >= 1);
      const mount = await frame.evaluate(async () => {
        const { edition } = await import('/js/edition.js');
        const { loadContent } = await import('/js/content.js');
        const g = game,
          raw = g.renderer.renderer;
        return {
          edition: edition(),
          modCount: (await loadContent()).mods.length,
          file: g.setup.mapFile.toUpperCase(),
          instant: !!g.setup.instant,
          net: !!g.setup.net,
          factions: g.setup.teamFactions,
          fog: g.setup.fog,
          credits: g.setup.credits,
          seats: g.setup.players.map(({ human, team, difficulty }) => ({ human: !!human, team, difficulty: human ? null : difficulty })),
          seed: g.setup.seed,
          renderer: raw.isFiberRenderer ? 'Fiber' : g.gpuOn ? 'WebGPU' : 'WebGL',
          frames: raw.fiberFrames ?? null,
          workerRule: g.mirror.battlePhysicsRule ?? null,
          workerRamRule: g.mirror.ramRule ?? null,
          configuredPhysics: g.setup.battlePhysicsRule ?? null
        };
      });
      assert.equal(mount.edition, 'foc');
      assert.equal(mount.file, preset.file);
      assert.equal(mount.modCount, 0);
      assert(!mount.instant && !mount.net, 'Expected stock solo Skirmish');
      assert.deepEqual(mount.factions, ['Empire', 'Rebel']);
      assert.deepEqual(mount.seats, [
        { human: true, team: 0, difficulty: null },
        { human: false, team: 1, difficulty: 'medium' }
      ]);
      assert(mount.fog && mount.credits === 6000, 'Kuat settings did not match');
      if (!old) {
        assert(mount.renderer === 'Fiber' && mount.frames > 1, 'Expected the Fiber client to draw the battle');
        assert(
          mount.workerRamRule === 1 && mount.workerRule > 0 && mount.workerRule === mount.configuredPhysics,
          'Worker did not acknowledge the configured tactical physics rule'
        );
      }
      const move = await checkLiveMove(page, frame, old, preset);
      assert.deepEqual(errors, [], `${side} page errors`);
      console.log(JSON.stringify({ side, repeat, mount, move }));
      return { mount, move };
    }
    const result = await frame.evaluate(
      async ({ p, old }) => {
        const { edition } = await import('/js/edition.js');
        const { loadContent } = await import('/js/content.js');
        const { db } = await import('/js/gamedata.js');
        const { resetEntityIds } = await import('/js/game/sim.js');
        const { seedSim, simRandomState } = await import('/js/game/simrandom.js');
        const g = game,
          w = g.world;
        g.paused = true;
        g.noSave = true;
        g.cine?.stop();
        const source = await loadContent();
        if (
          edition() !== 'foc' ||
          source.mods.length ||
          g.setup.mapFile.toUpperCase() !== p.file ||
          g.setup.instant ||
          g.setup.net ||
          g.mirror ||
          g.setup.teamFactions.join() !== 'Empire,Rebel' ||
          g.setup.credits !== 6000 ||
          !g.setup.fog ||
          g.setup.players.length !== 2 ||
          !g.setup.players[0].human ||
          g.setup.players[1].difficulty !== 'medium' ||
          (!old && !(g.renderer.renderer.isFiberRenderer && w.ramImpacts && w.battlePhysicsRule))
        )
          throw Error(`Wrong Kuat mount: ${g.setup.mapFile}, mirror=${!!g.mirror}, physics=${w.battlePhysicsRule}`);
        const opening = w.squads.find(s => s.player === g.human && s.type.name === p.type);
        if (!opening || p.origin[0] <= w.min.x || p.origin[1] <= w.min.y || p.target[0] >= w.max.x)
          throw Error('Pinned squadron or lane unavailable');
        // Construct a fresh squad through the normal spawn path. No unit, AI or
        // station influences the lane. Starting setup only; physics is untouched.
        for (const u of w.units) {
          u.dead = true;
          u.obj.visible = false;
        }
        for (const s of w.squads) s.dead = true;
        w.units.length = w.squads.length = 0;
        w.bonusHolders.length = 0;
        w.bonusGroups?.clear();
        w.aiSuspended = true;
        w.time = 0;
        resetEntityIds();
        seedSim(p.seed);
        const wing = w.spawn(db.type(p.type), g.human, ...p.origin, p.heading);
        if (!wing.isSquad || wing.fighters.length < 2 || wing.hyper) throw Error('Could not pin the starting squadron');
        const round = n => +n.toFixed(6);
        const xy = e => (e ? [round(e.x), round(e.y)] : null);
        const start = {
          squad: xy(wing),
          scanTimer: wing.scanTimer,
          random: simRandomState(),
          fighters: wing.fighters.map(f => ({
            type: f.type.name,
            pos: [...xy(f), round(f.z)],
            heading: round(f.heading),
            speed: round(f.speed),
            slot: f.slot
          }))
        };
        const [x, y] = p.target;
        g.command({ c: 'move', u: [wing.id], x, y });
        if (wing.order.kind !== 'move' || wing.order.x !== x || wing.order.y !== y) throw Error('Game rejected the pinned move');
        const range = e => (e ? round(Math.hypot(e.x - x, e.y - y)) : null);
        const trace = [];
        for (let tick = 1; tick <= p.ticks; tick++) {
          w.update(1 / 30);
          const lead = wing.fighters[0];
          if (wing.dead || !lead || wing.fighters.length !== start.fighters.length) throw Error('The pinned squadron changed roster');
          trace.push({
            tick,
            order: wing.order.kind,
            mode: wing.mode,
            squad: xy(wing),
            lead: xy(lead),
            dist: range(wing),
            leadDist: range(lead),
            idleFrom: xy(wing.idleFrom),
            about: xy(wing.about)
          });
        }
        return {
          start,
          trace,
          renderer: g.renderer.renderer.isFiberRenderer ? 'Fiber' : g.gpuOn ? 'WebGPU' : 'WebGL',
          physics: w.battlePhysicsRule ?? 0,
          frames: g.renderer.renderer.fiberFrames ?? null
        };
      },
      { p: preset, old }
    );
    assert.deepEqual(errors, [], `${side} page errors`);
    const at = result.trace.findIndex(t => t.order !== 'move');
    assert(at >= 1 && result.trace.slice(at).every(t => t.order === 'idle'), `${side} did not complete one move and remain on idle orders`);
    const idle = result.trace[at];
    const closest = result.trace
      .slice(at + 1, at + 1 + limits.approachTicks)
      .reduce((best, sample) => (sample.dist < best.dist ? sample : best));
    result.arrival = {
      tick: idle.tick,
      idleFrom: idle.idleFrom,
      mode: idle.mode,
      dist: idle.dist,
      closest: { tick: closest.tick, dist: closest.dist }
    };
    console.log(
      JSON.stringify({
        side,
        repeat,
        renderer: result.renderer,
        physics: result.physics,
        beforeIdle: result.trace[at - 1],
        idle,
        afterIdle: result.trace[at + 1],
        closestNextSecond: result.arrival.closest
      })
    );
    return result;
  } finally {
    await page.close();
  }
}

(async () => {
  await verifyReference();
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const runs = { browser: [], universal: [] };
    for (let i = 1; i <= 2; i++) {
      runs.browser.push(await run(browser, true, i));
      runs.universal.push(await run(browser, false, i));
    }
    const file = join(mkdtempSync(join(tmpdir(), 'ewr-kuat-move-')), 'trace.json');
    writeFileSync(
      file,
      JSON.stringify(
        { reference, mode: live ? 'live' : 'fixed', preset, ...(live ? {} : { limits }), chrome: browser.version(), runs },
        null,
        2
      )
    );
    console.log(`Trace: ${file}`);
    if (live) {
      console.log('PASS: both builds completed two live Kuat moves using real pointer input and the space worker.');
      return;
    }
    assert.deepEqual(runs.browser[0].start, runs.universal[0].start, 'Starting squadron or seed does not match');
    for (const [side, [a, b]] of Object.entries(runs)) {
      assert.deepEqual(a.start, b.start, `${side} starting state changed`);
      assert.deepEqual(a.trace, b.trace, `${side} trace did not repeat`);
    }
    for (const [side, [run]] of Object.entries(runs)) {
      const a = run.arrival;
      assert.deepEqual(a.idleFrom, preset.target, `${side}: idle must start from the commanded destination`);
      assert.equal(a.mode, 'idle', `${side}: the squadron must have entered idle flight`);
      assert(a.tick <= limits.idleByTick, `${side}: move did not clear within ${limits.idleByTick} ticks`);
      assert(a.dist <= limits.distanceAtIdle, `${side}: first idle pose was ${a.dist} units away`);
      assert(a.closest.dist <= limits.closestAfterIdle, `${side}: no close approach in the first idle second`);
    }
    console.log('PASS: matched starting state, repeatable traces, and both arrivals within the Kuat envelope.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
