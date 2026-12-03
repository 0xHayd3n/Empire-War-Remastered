// Routes 5 and 6 of the stock space parity audit: Browser Edition (pinned
// reference) against mounted Universal, both on stock FoC Shipyards of Kuat.
//
// Route 5 (--route5): space reinforcements. A real station production order puts
// one ship in reserve; the reserve tray is opened with its real key; a dragged
// drop onto a rejected location must not spend the reserve, a valid drop must
// spend exactly one, the ship must arrive and then be selectable by a real click.
// Route 6 (--route6): a selected Rebel Y-wing squadron is ordered onto one exact
// Star Destroyer shield-generator hardpoint with the right mouse button; the
// command, the persistent marker off-hover and Stop are checked. A separate
// fixed-tick stage then destroys every shield generator through the production
// damage path and checks that the shield cannot recharge.
// Route 6 (--click-to-kill): 24 stock Y-wing squadrons take one right-click
// order in the normal space worker. Their weapons must kill the clicked
// generator. Order them away and check the live hull cannot recharge.
//
// The pointer stages use real mouse and keyboard input on the normal route. The
// destruction stage is page-owned fixed ticks and is labelled as such; it does
// not replace the pointer evidence.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { mkdtempSync, writeFileSync, appendFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { inspect } = require('node:util');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

// Evidence is written before every checkpoint and flushed again before each
// browser teardown, so a hung Brave close still leaves the whole run on disk.
const evidenceDir = mkdtempSync(join(tmpdir(), 'ewr-space-parity-'));
const reportFile = join(evidenceDir, 'report.json');
const logFile = join(evidenceDir, 'progress.log');
const evidence = { reference: null, chrome: null, report: reportFile, runs: { 5: [], 6: [] } };
const log = (...args) => {
  const line = args
    .map(a => {
      if (typeof a === 'string') return a;
      try {
        return JSON.stringify(a);
      } catch {
        return inspect(a, { depth: 2, breakLength: 160 });
      }
    })
    .join(' ');
  appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`);
  console.log(...args);
};
const flush = () => {
  writeFileSync(reportFile, JSON.stringify({ ...evidence, log: logFile }, null, 2));
  return reportFile;
};

// Teardown has hung before; ask the browser to exit over CDP and never wait on
// close() longer than this.
async function closeBrowser(browser) {
  try {
    const session = await browser.newBrowserCDPSession();
    await Promise.race([session.send('Browser.close'), new Promise(r => setTimeout(r, 5000))]);
  } catch {}
  await Promise.race([browser.close().catch(() => {}), new Promise(r => setTimeout(r, 15000))]);
}

const reference = '661288c0adc51bf7177c2dd4080421a814b99303';
const browserUrl = 'http://127.0.0.1:9168/';
const mountUrl = 'http://127.0.0.1:8590/';
const map = '_MP_SPACE_KUAT.TED';
const bomber = 'Y-Wing_Squadron';
const capital = 'Star_Destroyer';
const clickToKill = process.argv.includes('--click-to-kill');
const killWings = 24;
const routes = { 5: process.argv.includes('--route5'), 6: clickToKill || process.argv.includes('--route6') };
if (!routes[5] && !routes[6]) routes[5] = routes[6] = true;
// PARITY_SIDE=old|new narrows a debugging run to one build.
const onlySide = process.env.PARITY_SIDE;
const sides = onlySide === 'old' ? [true] : onlySide === 'new' ? [false] : [true, false];

async function verifyReference() {
  const files = ['game/sim.js', 'game/ui.js', 'game/hud.js', 'game/instantbattle.js', 'game/instantmenu.js', 'game/spacebattleworker.js'];
  for (const file of files) {
    const expected = execFileSync('git', ['show', `${reference}:public/js/${file}`], { cwd: join(__dirname, '..'), encoding: 'utf8' });
    const response = await fetch(new URL(`js/${file}`, browserUrl));
    assert(response.ok, `Reference did not serve ${file}`);
    const hash = text => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');
    assert.equal(hash(await response.text()), hash(expected), `Wrong Browser Edition ${file} (expected ${reference})`);
  }
  console.log(`Reference: Browser Edition ${reference.slice(0, 8)} on ${browserUrl} matches the pinned commit`);
}

// Open a build to its title screen and return the game frame.
async function title(page, old, { worker = true } = {}) {
  if (!worker)
    await page.addInitScript(() => {
      const has = URLSearchParams.prototype.has;
      URLSearchParams.prototype.has = function (name, ...args) {
        return name === 'nospaceworker' || has.call(this, name, ...args);
      };
    });
  if (old) await page.route(url => url.origin !== new URL(browserUrl).origin, route => route.abort('blockedbyclient'));
  else await useCheckout(page, { fiber: true });
  await page.goto(old ? browserUrl : mountUrl, { waitUntil: 'commit' });
  const ui = old ? page : page.frameLocator('#game');
  if (old) await page.locator('#play').click();
  else await ui.locator('[data-id="TITLE_PLAY"]:visible').click();
  const frame = old ? page.mainFrame() : await page.locator('#game').elementHandle().then(h => h.contentFrame());
  return { ui, frame };
}

const clickable = id => `[data-id="${id}"]:visible`;

async function waitBattle(frame) {
  await frame.waitForFunction(
    () => {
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
    },
    null,
    { timeout: 120000 }
  );
}

// Route 5 launcher: the normal solo stock skirmish, default Empire seat.
async function launchSkirmish(page, old) {
  const { ui, frame } = await title(page, old, { worker: false });
  const click = id => ui.locator(clickable(id)).click();
  await click('IDC_MAIN_MENU_SINGLE_PLAYER_GAMES');
  await click('IDC_SKIRMISH_GAMES_BUTTON');
  if (old) {
    await ui.locator('[data-id="IDC_STAGING_MAP_LIST"]:visible').getByText(/Shipyards of Kuat/i).click();
    await click('IDC_SKIRMISH_START_GAME_BUTTON');
  } else {
    const board = ui.locator('.op-setup');
    await board.getByRole('searchbox', { name: 'Search battlefields' }).fill('Kuat Forces of Corruption space');
    await board.locator(`[data-file="${map}" i][data-domain="space"][data-source="stock"]`).click();
    await board.locator('.op-go:enabled').click();
  }
  await waitBattle(frame);
  if (old && (await frame.evaluate(() => game.paused))) await page.keyboard.press('Enter');
  return frame;
}

// Route 6 launcher: stock Instant Battle, Rebel Y-wing player against one Empire
// Star Destroyer, same saved setup for both builds.
async function launchInstant(page, old, worker, wings = 1) {
  const { ui, frame } = await title(page, old, { worker });
  log(`instant: titled ${old ? 'browser' : 'universal'} (worker=${worker})`);
  // The stock roster follows the edition and content; open the single player
  // menu first so both builds are past the launcher's default edition.
  await ui.locator(clickable('IDC_MAIN_MENU_SINGLE_PLAYER_GAMES')).click();
  log('instant: single player menu open');
  const rosterCount = await frame.evaluate(async () => {
    const { instantRoster } = await import('/js/game/instantbattle.js');
    for (let i = 0; i < 600 && !instantRoster('Rebel').length; i++) await new Promise(r => setTimeout(r, 100));
    return instantRoster('Rebel').length;
  });
  log('instant: Rebel roster rows', rosterCount);
  const setup = await frame.evaluate(
    async ({ bomber, capital, wings }) => {
      const { instantRoster, shipsOf, INSTANT_BUDGET_MAX: budget } = await import('/js/game/instantbattle.js');
      const players = ['Rebel', 'Empire'].map((faction, team) => {
        const name = team ? capital : bomber;
        const row = instantRoster(faction).find(r => shipsOf(r.type).some(t => t.name === name));
        if (!row) throw Error(`Missing stock roster entry ${name}`);
        return { faction, team, budget, army: Array(team ? 1 : wings).fill(row.name), kind: team ? 'medium' : 'you', color: team ? '#ff4444' : '#4488ff' };
      });
      if (!players[0].army.length || !players[1].army.length) throw Error('Empty instant army');
      const value = { mapFile: '_MP_SPACE_KUAT.TED', fog: false, budget, turn: Math.PI, players };
      localStorage.setItem('swr-instant-setup', JSON.stringify(value));
      return value;
    },
    { bomber, capital, wings }
  );
  log('instant: saved setup', { bomber: setup.players[0].army, capital: setup.players[1].army, mapFile: setup.mapFile });
  // The legacy HUD names the extra control differently from Universal's.
  const instantButton = ui
    .locator('[data-id="IDC_INSTANT_BATTLE_BUTTON"]:visible, [data-id="IDC_SKIRMISH_GAMES_BUTTON_EXTRA_INSTANT_BATTLE"]:visible')
    .first();
  await instantButton.waitFor({ state: 'visible', timeout: 30000 });
  await instantButton.click();
  log('instant: instant battle control clicked');
  if (old) {
    await ui.locator('.ib-go:visible').click();
  } else {
    // Universal's setup board still needs the battle map chosen before Go.
    const board = ui.locator('.op-setup');
    await board.getByRole('searchbox', { name: 'Search battlefields' }).fill('Kuat Forces of Corruption space');
    await board.locator(`[data-file="${map}" i][data-domain="space"][data-source="stock"]`).click();
    await board.locator('.op-go:enabled').click();
  }
  log('instant: start clicked');
  await waitBattle(frame);
  log('instant: battle frame ready');
  // Browser Edition's instant battle opens paused; while paused the warp-in never
  // finishes, so the fixture ships stay in hyper and can never be clicked.
  if (await frame.evaluate(() => game.paused)) {
    await page.keyboard.press('Enter');
    log('instant: unpaused with Enter');
  }
  try {
    await frame.waitForFunction(
      ({ bomber, capital, wings }) =>
        game.world.squads.filter(q => !q.dead && !q.hyper && q.player === game.human && q.type.name === bomber).length === wings &&
        game.world.units.some(u => !u.dead && !u.hyper && u.player.team !== game.human.team && u.type.name === capital),
      { bomber, capital, wings },
      { timeout: 60000 }
    );
  } catch (error) {
    const diag = await frame.evaluate(() => ({
      setup: {
        map: game.setup.mapFile,
        instant: !!game.setup.instant,
        attract: !!game.setup.attract,
        human: game.human?.factionName,
        teams: (game.setup.teamFactions || []).map(f => String(f?.factionName ?? f?.name ?? f))
      },
      squads: (game.world.squads || []).slice(0, 30).map(q => ({
        type: q.type.name,
        dead: !!q.dead,
        hyper: !!q.hyper,
        human: q.player === game.human,
        team: q.player.team
      })),
      units: game.world.units.slice(0, 30).map(u => ({
        type: u.type.name,
        dead: !!u.dead,
        hyper: !!u.hyper,
        human: u.player === game.human,
        team: u.player.team
      })),
      stored: localStorage.getItem('swr-instant-setup')
    }));
    log('instant: fixture ships missing', diag);
    throw error;
  }
  log('instant: fixture ships present');
  return { frame, setup };
}

const step = (frame, ticks, done, arg) =>
  frame.evaluate(
    ({ ticks, done, arg }) => {
      const fn = done ? new Function('arg', `return (${done})(arg)`).bind(null, arg) : null;
      for (let i = 0; i < ticks; i++) {
        if (fn && fn()) return i;
        game.settle?.();
        game.world.update(1 / 30);
        game.remember?.();
      }
      return fn ? -1 : ticks;
    },
    { ticks, done: done ? done.toString() : null, arg }
  );

const describeFrame = frame =>
  frame.evaluate(() => ({
    map: game.setup.mapFile.toUpperCase(),
    instant: !!game.setup.instant,
    worker: game.setup.spaceWorker !== false && !!game.mirror,
    factions: game.setup.teamFactions,
    human: game.human?.factionName,
    fog: game.setup.fog,
    credits: game.setup.credits,
    renderer: (game.renderer.renderer || game.renderer).isFiberRenderer ? 'Fiber' : game.gpuOn ? 'WebGPU' : 'WebGL',
    rule: game.mirror?.battlePhysicsRule ?? game.world?.battlePhysicsRule ?? null,
    spaceWorker: game.setup.spaceWorker ?? null,
    paused: game.paused
  }));

// ---------------------------------------------------------------- route 5
async function route5(page, old) {
  const side = old ? 'browser' : 'universal';
  const frame = await launchSkirmish(page, old);
  const report = { side, checkpoints: {} };
  const host = await page.locator(old ? 'body' : '#game').boundingBox();
  const mouse = async point => {
    await page.mouse.move(host.x + point.x, host.y + point.y);
  };
  report.frame = await describeFrame(frame);
  assert.equal(report.frame.map, map, `${side}: wrong map`);
  assert.equal(report.frame.instant, false, `${side}: expected the solo skirmish, not instant battle`);
  assert.equal(report.frame.worker, false, `${side}: the fixed-tick stage expects the page-owned simulation`);
  console.log(`${side} route 5 frame`, report.frame);

  const start = await frame.evaluate(
    async ({ map }) => {
      const { edition } = await import('/js/edition.js');
      const { loadContent } = await import('/js/content.js');
      const g = game, w = g.world, p = g.human;
      if (edition() !== 'foc' || (await loadContent()).mods.length || g.setup.mapFile.toUpperCase() !== map || g.setup.mode !== 'space')
        throw Error('Expected the stock FoC Kuat space skirmish');
      if (!w.time) throw Error('Battle clock never advanced');
      const station = p.station;
      if (!station || station.dead) throw Error('No live station for the human seat');
      const options = w.buildOptions(station, p);
      const ships = options.filter(t => !t.bool?.('Is_Upgrade') && !w.cantBuild(station, t, p));
      const prefer = ships.filter(t => /FIGHTER|INTERCEPTOR|BOMBER|SCOUT/i.test(t.name));
      const type = (prefer.length ? prefer : ships)[0];
      if (!type) throw Error('The station offers no buildable ship');
      g.paused = true;
      g.cine?.stop();
      g.noSave = true;
      const why = w.startBuild(station, type, p);
      if (why) throw Error(`The station refused a real build order: ${why}`);
      return {
        type: type.name,
        options: options.map(t => t.name).slice(0, 12),
        credits: p.credits,
        reserve: p.reinforcements.length,
        station: station.type.name,
        time: w.time,
        pop: [p.pop, p.popCap]
      };
    },
    { map }
  );
  console.log(`${side} route 5 production`, start);
  const produced = await step(
    frame,
    1800,
    function () {
      return game.human.reinforcements.length > 0;
    },
    null
  );
  const reserved = await frame.evaluate(() => ({
    reserve: game.human.reinforcements.map(t => t.name),
    queued: game.human.station?.buildQueues ? [...game.world.withQueues()].length : 0
  }));
  console.log(`${side} route 5 reserve`, reserved, 'ticks', produced);
  assert(produced >= 0, `${side}: station production never reached the reserve`);
  assert.deepEqual(reserved.reserve, [start.type], `${side}: reserve did not hold exactly the produced ship`);
  report.checkpoints.production = { ticks: produced, type: start.type, reserve: reserved.reserve };
  flush();

  // Open the real reserve tray with its real key; if the key press does not
  // reach the HUD, the same tray button is clicked instead.
  await frame.evaluate(() => {
    game.paused = false;
  });
  await page.keyboard.press('n');
  const tray = frame.locator('#reinforceWin .rslot').first();
  let openedBy = 'KeyN';
  const opened = await tray
    .waitFor({ state: 'visible', timeout: 6000 })
    .then(() => true)
    .catch(() => false);
  if (!opened) {
    await frame.locator('[data-component*="REINFORCE"]:visible').first().click();
    await tray.waitFor({ state: 'visible', timeout: 20000 });
    openedBy = 'HUD reinforcement button';
  }
  await frame.evaluate(() => {
    game.paused = true;
  });
  report.checkpoints.tray = { openedBy, cards: await frame.locator('#reinforceWin .rslot').count() };
  log(`${side} route 5 tray`, report.checkpoints.tray);
  flush();

  // Arm a real drag from the reserve card, then let the game's own placement
  // verdict (ui.placing.why) choose a rejected and an accepted drop point. The
  // search itself only moves the pointer; the release performs the drop.
  const view = await frame.evaluate(() => ({ width: game.renderer.width, height: game.renderer.height }));
  const beginDrag = async () => {
    const box = await tray.boundingBox();
    assert(box, `${side}: reserve card is not visible`);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    // The legacy tray arms placement when the held pointer leaves the slot.
    await page.mouse.move(host.x + view.width / 2, host.y + view.height / 2, { steps: 6 });
    const armed = await frame.waitForFunction(() => !!game.ui.placing, null, { timeout: 15000 }).then(() => true).catch(() => false);
    assert(armed, `${side}: dragging from the reserve card did not arm placement`);
  };
  const findPoint = async blocked => {
    for (let y = 80; y < view.height - 80; y += 48)
      for (let x = 80; x < view.width - 80; x += 48) {
        const onCanvas = await frame.evaluate(([x, y]) => document.elementFromPoint(x, y) === game.renderer.dom, [x, y]);
        if (!onCanvas) continue;
        await page.mouse.move(host.x + x, host.y + y);
        const state = await frame.evaluate(() => {
          const pl = game.ui.placing;
          return pl ? { why: pl.why || '', ok: !!pl.ok, at: pl.at?.[0] || null } : null;
        });
        if (!state) throw Error('placement was cancelled during the drag');
        if (blocked ? !!state.why : state.ok) return { sx: x, sy: y, ...state };
      }
    return null;
  };
  const counts = () =>
    frame.evaluate(type => {
      const g = game, w = g.world, p = g.human;
      const field = [...w.units, ...(w.squads || [])].filter(u => !u.dead && u.type.name === type && u.player === p);
      return {
        reserve: p.reinforcements.filter(t => t.name === type).length,
        ships: field.length,
        hyper: field.filter(u => u.hyper).length,
        armed: !!g.ui.placing
      };
    }, start.type);

  const before = await counts();
  await beginDrag();
  const rejection = await findPoint(true);
  assert(rejection, `${side}: no rejected drop location was found on the battlefield`);
  await page.mouse.up();
  const rejected = { point: rejection, after: await counts() };
  await step(frame, 10, null, null);
  console.log(`${side} route 5 rejected drop`, rejected);
  assert.equal(rejected.after.reserve, before.reserve, `${side}: a rejected drop spent the reserve`);
  assert.equal(rejected.after.ships, before.ships, `${side}: a rejected drop still spawned a ship`);
  report.checkpoints.rejectedDrop = rejected;
  flush();

  await beginDrag();
  const acceptance = await findPoint(false);
  assert(acceptance, `${side}: no valid drop location was found on the battlefield`);
  await page.mouse.up();
  await step(frame, 30, null, null);
  const accepted = { point: acceptance, after: await counts() };
  console.log(`${side} route 5 accepted drop`, accepted);
  assert.equal(accepted.after.reserve, before.reserve - 1, `${side}: a valid drop did not spend exactly one reserve entry`);
  assert.equal(accepted.after.ships, before.ships + 1, `${side}: a valid drop did not add exactly one ship`);
  report.checkpoints.acceptedDrop = accepted;
  flush();

  const arriving = await frame.evaluate(type => {
    const w = game.world;
    const list = [...w.units, ...(w.squads || [])].filter(u => !u.dead && u.type.name === type && u.player === game.human);
    const u = list.sort((a, b) => a.id - b.id).at(-1);
    return { id: u.id, hyper: !!u.hyper, order: u.order?.kind ?? null, x: u.x, y: u.y };
  }, start.type);
  report.checkpoints.arrivalStart = arriving;
  const findLanding = id => {
    const w = game.world;
    return [...w.units, ...(w.squads || [])].find(u => u.id === id);
  };
  const landed = await step(frame, 900, function (id) {
    const u = [...game.world.units, ...(game.world.squads || [])].find(u => u.id === id);
    return !!u && !u.dead && !u.hyper;
  }, arriving.id).catch(() => -1);
  const arrived = await frame.evaluate(id => {
    const w = game.world;
    const u = [...w.units, ...(w.squads || [])].find(u => u.id === id);
    return u ? { id: u.id, hyper: !!u.hyper, dead: !!u.dead, x: u.x, y: u.y } : null;
  }, arriving.id);
  console.log(`${side} route 5 arrival`, { ticks: landed, arrived });
  assert(arrived && !arrived.hyper, `${side}: the dropped ship never finished its arrival`);
  report.checkpoints.arrival = { ticks: landed, ...arrived };
  flush();

  const wait = (fn, arg, timeout = 30000) => frame.waitForFunction(fn, arg, { timeout }).then(h => h.jsonValue());
  await frame.evaluate(id => {
    const g = game, w = g.world;
    const u = [...w.units, ...(w.squads || [])].find(u => u.id === id);
    // Camera only: the arrived ship is centred so its own field marker is clickable.
    // The arrival cinematic owns the camera until it is stopped; a cinematic
    // override would make every projection ignore the rig below.
    g.cine?.stop();
    g.renderer.cameraOverride = null;
    g.ui.following = null;
    // Let the Browser Edition's squadron marker catch up after the fixed-tick
    // arrival. It cannot advance while the battle clock is paused.
    g.paused = false;
    g.setSpeed(4);
    const rig = g.renderer.rig;
    rig.x = u.x;
    rig.y = u.y;
    rig.dist = 1800;
    rig.apply(0);
    g.renderer.camera.updateMatrixWorld(true);
  }, arriving.id);
  // A ship's own hit target is its projected position and a squadron's is its
  // marker anchor (ui.screenOf lifts the badge above the fighters). The game's
  // own pick() resolves that point; the click below uses the real input path.
  const aim = await frame
    .waitForFunction(
      id => {
        const g = game, w = g.world, ui = g.ui;
        const u = [...w.units, ...(w.squads || [])].find(u => u.id === id);
        if (!u || u.dead) return false;
        const p = ui.screenOf(u, {});
        const { width, height } = ui.r;
        if (!p.behind && p.x > 2 && p.y > 2 && p.x < width - 2 && p.y < height - 2 &&
          document.elementFromPoint(p.x, p.y) === ui.r.dom && ui.pick(p.x, p.y) === u)
          return { x: p.x, y: p.y, picked: u.isSquad ? 'squad' : 'unit', via: 'screenOf' };
        // Fallback: any canvas point the game's own click pick resolves to the ship.
        for (let y = 8; y < height - 8; y += 8)
          for (let x = 8; x < width - 8; x += 8)
            if (document.elementFromPoint(x, y) === ui.r.dom && ui.pick(x, y) === u)
              return { x, y, picked: u.isSquad ? 'squad' : 'unit', via: 'pick-scan' };
        return false;
      },
      arriving.id,
      { timeout: 30000, polling: 250 }
    )
    .then(h => h.jsonValue())
    .catch(() => null);
  if (!aim) {
    const diag = await frame.evaluate(id => {
      const g = game, w = g.world, ui = g.ui;
      const u = [...w.units, ...(w.squads || [])].find(u => u.id === id);
      const p = ui.screenOf(u, {});
      const hit = ui.pick(p.x, p.y);
      return {
        dead: !!u.dead,
        behind: !!p.behind,
        screen: [Math.round(p.x), Math.round(p.y)],
        canvas: [ui.r.width, ui.r.height],
        element: document.elementFromPoint(p.x, p.y)?.id || document.elementFromPoint(p.x, p.y)?.tagName || null,
        canvasAtPoint: document.elementFromPoint(p.x, p.y) === ui.r.dom,
        seen: ui.sees(u),
        picked: hit ? hit.type?.name ?? null : null,
        picking: g.paused
      };
    }, arriving.id);
    assert.fail(`${side}: the arrived ship had no pickable field point: ${JSON.stringify(diag)}`);
  }
  await mouse(aim);
  await page.mouse.click(host.x + aim.x, host.y + aim.y);
  const selected = await frame
    .waitForFunction(id => game.ui.selection.some(u => u.id === id), arriving.id, { timeout: 15000 })
    .then(() => true)
    .catch(() => false);
  assert(selected, `${side}: a real click did not select the arrived ship`);
  report.checkpoints.selectable = { click: aim, selected: true };
  flush();
  return report;
}

// ---------------------------------------------------------------- route 6

// Shared fixture for both route 6 stages: the stock instant battle is already
// open; find the player's Y-wing squadron and the enemy Star Destroyer, choose a
// live shield-generator hardpoint and arm the command recorder.
async function generatorFixture(frame, { bomber, capital, suspend = false }) {
  const fixture = await frame.evaluate(
    async ({ bomber, capital, suspend }) => {
      const { edition } = await import('/js/edition.js');
      const { loadContent } = await import('/js/content.js');
      const g = game, w = g.world, ui = g.ui;
      const wing = w.squads.find(q => !q.dead && q.player === g.human && q.type.name === bomber);
      const hull = w.units.find(u => !u.dead && u.player.team !== g.human.team && u.type.name === capital);
      if (edition() !== 'foc' || (await loadContent()).mods.length || !g.setup.instant || !wing || !hull)
        throw Error(`Stock fixture changed (wing=${!!wing}, hull=${!!hull})`);
      const generators = hull.hardpoints
        .map((h, i) => ({ h, i }))
        .filter(({ h }) => h.kind === 'HARD_POINT_SHIELD_GENERATOR' && h.alive && h.destroyable);
      if (!generators.length) throw Error('No destroyable stock shield-generator hardpoint');
      const index = generators[0].i;
      ui.following = null;
      g.cine?.stop();
      g.paused = true;
      if (suspend) w.aiSuspended = true;
      g.noSave = true;
      const sent = [],
        command = g.command;
      g.command = function (op) {
        sent.push(op);
        return command.call(this, op);
      };
      window.parityFixture = { wing, hull, index, generators: generators.map(x => x.i), sent };
      return {
        index,
        part: hull.hardpoints[index].def.name,
        mesh: hull.hardpoints[index].mesh || null,
        routeSelf: hull.hardpoints[index].route === hull.hardpoints[index],
        shield: hull.shield,
        maxShield: hull.maxShield,
        shieldRate: hull.shieldRate,
        generatorsUp: hull.shieldGenerators(),
        generatorParts: generators.map(({ i, h }) => ({ index: i, name: h.def.name, health: h.health, maxHealth: h.maxHealth })),
        wing: wing.id,
        hull: hull.id,
        worker: g.setup.spaceWorker !== false && !!g.mirror
      };
    },
    { bomber, capital, suspend }
  );
  log('route 6 fixture', fixture);
  return fixture;
}

// Real pointer work: centre the camera, select the squadron with a left click,
// hover the hull, then right-click the exact generator's own projected position.
async function targetGenerator(frame, page, host, fixture, wings = 1) {
  const wait = (fn, arg, timeout = 30000) => frame.waitForFunction(fn, arg, { timeout }).then(h => h.jsonValue());
  const centre = name =>
    frame.evaluate(name => {
      const u = parityFixture[name], rig = game.renderer.rig;
      rig.x = u.x;
      rig.y = u.y;
      rig.dist = name === 'hull' ? 1550 : 1800;
      rig.apply(0);
      game.renderer.camera.updateMatrixWorld(true);
    }, name);

  await centre('wing');
  const pick = await wait(() => {
    const { wing } = parityFixture, ui = game.ui;
    const p = ui.screenOf(wing);
    return !p.behind && ui.pick(p.x, p.y) === wing && document.elementFromPoint(p.x, p.y) === ui.r.dom && p;
  });
  await page.mouse.click(host.x + pick.x, host.y + pick.y);
  const selectedWing = await frame
    .waitForFunction(() => game.ui.selection.length === 1 && game.ui.selection[0] === parityFixture.wing, null, { timeout: 20000 })
    .then(() => true)
    .catch(() => false);
  assert(selectedWing, `${fixture.side}: a real field click did not select the Y-wing squadron`);
  if (wings > 1) {
    await page.keyboard.press('Control+a');
    await wait(({ bomber, wings }) => game.ui.selection.length === wings &&
      game.ui.selection.every(q => q.isSquad && q.type.name === bomber && q.player === game.human), { bomber, wings }, 10000);
  }

  await centre('hull');
  const hullCentre = await wait(() => {
    const { hull } = parityFixture, ui = game.ui;
    const p = ui.screenOf(hull);
    return !p.behind && ui.pick(p.x, p.y) === hull && document.elementFromPoint(p.x, p.y) === ui.r.dom && p;
  });
  await page.mouse.move(host.x + hullCentre.x, host.y + hullCentre.y);
  await wait(() => game.ui.hover === parityFixture.hull);
  const aim = await wait(() => {
    const { hull, index } = parityFixture, ui = game.ui;
    const h = hull.hardpoints[index], at = h.worldPos({});
    const p = ui.r.project(at.x, at.y, at.z, {});
    return h.alive && !p.behind && document.elementFromPoint(p.x, p.y) === ui.r.dom && p;
  });
  await page.mouse.click(host.x + aim.x, host.y + aim.y, { button: 'right' });
  const command = await frame.evaluate(() => {
    const { hull, sent } = parityFixture;
    return { sent: sent.at(-1), target: hull.id };
  });
  log(`${fixture.side} route 6 command`, { hp: command.sent?.hp, c: command.sent?.c, t: command.sent?.t, target: command.target });
  assert.equal(command.sent?.c, 'attack', `${fixture.side}: the right-click did not send an attack`);
  assert.equal(command.sent.t, command.target, `${fixture.side}: the click did not target the Star Destroyer`);
  assert.equal(command.sent.hp, fixture.index, `${fixture.side}: the click targeted the hull or another hardpoint`);
  return { command, aim, pick };
}

async function route6Pointer(page, old) {
  const side = old ? 'browser' : 'universal';
  const { frame } = await launchInstant(page, old, true);
  const report = { side, stage: 'pointer', checkpoints: {} };
  report.frame = await describeFrame(frame);
  assert.equal(report.frame.map, map, `${side}: wrong map`);
  assert.equal(report.frame.instant, true, `${side}: expected stock instant battle`);
  assert.equal(report.frame.worker, true, `${side}: the pointer stage expects the normal worker route`);
  log(`${side} route 6 pointer frame`, report.frame);
  const host = await page.locator(old ? 'body' : '#game').boundingBox();
  const wait = (fn, arg, timeout = 30000) => frame.waitForFunction(fn, arg, { timeout }).then(h => h.jsonValue());

  const fixture = await generatorFixture(frame, { bomber, capital });
  fixture.side = side;
  report.checkpoints.fixture = fixture;
  assert(fixture.shield > 0, `${side}: the Star Destroyer opened without shields`);
  flush();

  await targetGenerator(frame, page, host, fixture);
  report.checkpoints.command = { hp: fixture.index, c: 'attack', t: fixture.hull };
  flush();

  await frame.evaluate(() => {
    if (game.paused) game.togglePause(false);
  });
  const order = await wait(() => {
    const { wing, hull } = parityFixture;
    return wing.order.kind === 'attack' && wing.order.target === hull;
  }).catch(() => null);
  const orderRaw = await frame.evaluate(() => {
    const { wing, hull } = parityFixture,
      o = wing.order || {},
      hp = o.hp || null;
    return {
      kind: o.kind,
      targetId: o.target?.id ?? null,
      hpName: hp?.def?.name ?? null,
      hpIndex: hp && Array.isArray(hull.hardpoints) ? hull.hardpoints.indexOf(hp) : -1,
      mirror: !!game.mirror
    };
  });
  report.checkpoints.order = {
    ...orderRaw,
    carriesClickedPart: orderRaw.hpIndex === fixture.index && orderRaw.hpName === fixture.part
  };
  log(`${side} route 6 order`, report.checkpoints.order);
  flush();
  assert(order, `${side}: the bomber attack order never reached the ship`);
  assert.equal(orderRaw.targetId, fixture.hull, `${side}: the bomber's order targets another unit`);
  // The pinned Browser Edition (661288c0) predates squadron hardpoint serialization
  // in spacerecord.js, so its display mirror cannot report which part the order
  // carries. The destruction stage runs the page-owned simulation and asserts the
  // part on the real order for both builds.
  if (!report.checkpoints.order.carriesClickedPart)
    log(`${side}: the display mirror does not expose the order's hardpoint (build capability, not the click)`);

  const aimAway = await frame.evaluate(() => {
    const { hull } = parityFixture,
      ui = game.ui;
    const p = ui.screenOf(hull);
    return [p.x - 360, p.x + 360]
      .map(x => ({ x, y: p.y }))
      .find(o => document.elementFromPoint(o.x, o.y) === ui.r.dom && !ui.pick(o.x, o.y) && !ui.amongHardpoints(hull, o.x, o.y));
  });
  assert(aimAway, `${side}: no empty canvas point away from the hull`);
  await page.mouse.move(host.x + aimAway.x, host.y + aimAway.y);
  await wait(() => !game.ui.hover);
  await frame.evaluate(() => {
    const fixture = window.parityFixture,
      ui = game.ui;
    const hp = fixture.hull.hardpoints[fixture.index],
      worldPos = hp.worldPos,
      draw = ui.drawOverlay;
    hp.worldPos = function (out) {
      if (fixture.overlay && !ui.hover) fixture.drawn = true;
      return worldPos.call(this, out);
    };
    ui.drawOverlay = function (...args) {
      fixture.overlay = true;
      fixture.drawn = false;
      try {
        return draw.apply(this, args);
      } finally {
        fixture.overlay = false;
      }
    };
  });
  const persisted = await wait(() => parityFixture.drawn && !game.ui.hover)
    .then(() => true)
    .catch(() => false);
  report.checkpoints.marker = { persistedOffHover: persisted };
  flush();
  if (!persisted)
    log(`${side}: the clicked part is not marked once the pointer leaves the ship (recorded, compared across builds)`);

  await page.keyboard.press('x');
  const cleared = await wait(() => parityFixture.wing.order.kind !== 'attack' && !parityFixture.drawn)
    .then(() => true)
    .catch(() => false);
  assert(cleared, `${side}: Stop did not clear the attack order and its marker`);
  report.checkpoints.stop = { cleared: true };
  await frame.evaluate(() => {
    const fixture = window.parityFixture;
    delete fixture.hull.hardpoints[fixture.index].worldPos;
  });
  report.pointerPass = true;
  flush();
  return report;
}

// The destruction stage runs the same stock instant battle with the page-owned
// simulation so that fixed ticks and the real order object are both available.
// It repeats the HUD right-click, proves the resulting order carries the exact
// generator, then applies a controlled damage input to that hardpoint through
// world.damage (the production hit/destruction path, with its explosion, armor
// sparks, decal and smoke). This controlled input is NOT the bomber following
// its order through the kill; it is labelled as such in the report. The fixed
// ticks afterwards prove the shield cannot recharge once the generators are gone.
async function route6Destruction(page, old) {
  const side = old ? 'browser' : 'universal';
  const { frame } = await launchInstant(page, old, false);
  const report = { side, stage: 'destruction', checkpoints: {} };
  report.frame = await describeFrame(frame);
  assert.equal(report.frame.map, map, `${side}: wrong map`);
  assert.equal(report.frame.instant, true, `${side}: expected stock instant battle`);
  assert.equal(report.frame.worker, false, `${side}: the fixed-tick stage expects the page-owned simulation`);
  log(`${side} route 6 destruction frame`, report.frame);
  const host = await page.locator(old ? 'body' : '#game').boundingBox();

  const fixture = await generatorFixture(frame, { bomber, capital, suspend: true });
  fixture.side = side;
  report.checkpoints.fixture = fixture;
  assert(fixture.shield > 0, `${side}: the shield is already down before the generators are hit`);
  flush();

  await targetGenerator(frame, page, host, fixture);
  // No worker here: game.command mutated the real order synchronously.
  const realOrder = await frame.evaluate(() => {
    const { wing, hull, index } = parityFixture,
      o = wing.order || {},
      hp = o.hp || null;
    return {
      kind: o.kind,
      target: o.target === hull,
      hpName: hp?.def?.name ?? null,
      hpIndex: hp && Array.isArray(hull.hardpoints) ? hull.hardpoints.indexOf(hp) : -1,
      clicked: index
    };
  });
  log(`${side} route 6 order (page simulation)`, realOrder);
  report.checkpoints.order = realOrder;
  flush();
  assert.equal(realOrder.kind, 'attack', `${side}: the real order is not an attack`);
  assert(realOrder.target, `${side}: the real order targets another unit`);
  assert.equal(realOrder.hpName, fixture.part, `${side}: the real order lost the clicked generator`);
  assert.equal(realOrder.hpIndex, fixture.index, `${side}: the real order carries the wrong hardpoint index`);

  const destroyed = await frame.evaluate(({ indexes, label }) => {
    const w = game.world,
      { hull, wing } = parityFixture,
      fx = w.fx,
      explosions = [],
      hitParts = [],
      originalExplosion = fx.explosion.bind(fx),
      originalHit = fx.hit.bind(fx);
    fx.explosion = (...args) => {
      explosions.push({ size: args[3] ?? null, particle: args[4] ?? null });
      return originalExplosion(...args);
    };
    fx.hit = (...args) => {
      hitParts.push(args[6] ?? -1);
      return originalHit(...args);
    };
    const parts = [];
    try {
      for (const i of indexes) {
        const hp = hull.hardpoints[i],
          at = hp.worldPos({}),
          before = { name: hp.def.name, alive: hp.alive, health: hp.health };
        // world.damage reads hp.unit and hp.route; the adapter keeps this a normal
        // production hit on the clicked hardpoint instead of a hull strike.
        w.damage(hull, 1e5, {
          hp: { unit: hull, route: hp.route || hp },
          attacker: wing,
          from: wing,
          x: at.x,
          y: at.y,
          z: at.z,
          damageType: 'Damage_Normal'
        });
        parts.push({
          ...before,
          alive: hp.alive,
          health: hp.health,
          meshPartHidden: !!hp.part && hp.part.visible === false,
          decalVisible: !!hp.decal && hp.decal.visible === true,
          smoke: !!hp.smoke,
          shield: hull.shield
        });
      }
    } finally {
      fx.explosion = originalExplosion;
      fx.hit = originalHit;
    }
    return {
      controlledInput: label,
      parts,
      explosions,
      hitParts,
      shield: hull.shield,
      generatorsUp: hull.shieldGenerators(),
      shieldDownTimer: hull.shieldDownTimer ?? null,
      hullAlive: !hull.dead
    };
  }, { indexes: fixture.generatorParts.map(g => g.index), label: 'world.damage through the production hardpoint path, not the bomber firing' });
  log(`${side} route 6 generators destroyed`, {
    parts: destroyed.parts,
    explosions: destroyed.explosions.length,
    hitParts: destroyed.hitParts,
    shield: destroyed.shield,
    generatorsUp: destroyed.generatorsUp
  });
  assert(
    destroyed.parts.every(p => !p.alive),
    `${side}: not every destroyable shield generator died`
  );
  assert.equal(destroyed.generatorsUp, 0, `${side}: shield generators still stand after every one was hit`);
  assert.equal(destroyed.shield, 0, `${side}: the shield did not drop with the last generator`);
  assert(
    destroyed.parts.every(p => p.meshPartHidden && p.decalVisible),
    `${side}: the destroyed generator did not switch to its decal/death effect`
  );
  assert(destroyed.explosions.length >= fixture.generatorParts.length, `${side}: no destruction explosion for every generator`);
  report.checkpoints.destroyed = destroyed;
  flush();

  const ticks = await step(frame, 600, null, null);
  const after = await frame.evaluate(id => {
    const hull = game.world.units.find(u => u.id === id);
    return { shield: hull.shield, generatorsUp: hull.shieldGenerators(), alive: !hull.dead, time: game.world.time };
  }, fixture.hull);
  log(`${side} route 6 after ${ticks} fixed ticks`, after);
  assert.equal(after.generatorsUp, 0, `${side}: generators came back`);
  assert.equal(after.shield, 0, `${side}: the shield recharged after the last generator died`);
  report.checkpoints.afterRechargeWindow = { ticks, ...after };
  report.pass = true;
  flush();
  return report;
}

async function route6ClickToKill(page, old) {
  const side = old ? 'browser' : 'universal';
  const { frame } = await launchInstant(page, old, true, killWings);
  const setup = await describeFrame(frame);
  assert.equal(setup.map, map);
  assert(setup.instant && setup.worker && (old || (setup.renderer === 'Fiber' && setup.rule > 0)), 'Expected the normal worker and mounted Fiber/physics');
  const fixture = { ...await generatorFixture(frame, { bomber, capital }), side };
  const opening = await frame.evaluate(wings => {
    const { hull, index } = parityFixture, w = game.world;
    const bombers = w.squads.filter(q => !q.dead && q.player === game.human);
    if (bombers.length !== wings || bombers.some(q => q.type.name !== 'Y-Wing_Squadron') || w.units.some(u => !u.dead && !u.isFighter && u.player === game.human))
      throw Error('Expected only the stock Y-wing force on the attacking side');
    return { seed: game.setup.seed ?? null, time: w.time, generator: hull.hardpoints[index].health,
      shield: hull.shield, hull: [hull.x, hull.y], bombers: bombers.map(q => ({ id: q.id, start: [q.x, q.y] })) };
  }, killWings);
  assert(opening.generator > 0 && opening.shield > 0 && fixture.generatorsUp === 1, 'Expected one live generator and a raised shield');
  const host = await page.locator(old ? 'body' : '#game').boundingBox();
  const { command } = await targetGenerator(frame, page, host, fixture, killWings);
  assert.equal(command.sent.u?.length, killWings, 'The attack must be sent for the whole selected bomber force');
  const snapshot = await frame.evaluateHandle(() => () => {
    const { hull, index } = parityFixture, w = game.world;
    return { time: w.time, hp: hull.hardpoints[index].health, alive: hull.hardpoints[index].alive, shield: hull.shield,
      hullAlive: !hull.dead, lastHit: hull.lastHitTime ?? null,
      attacking: w.squads.filter(q => !q.dead && q.player === game.human && q.order?.kind === 'attack').length,
      left: w.squads.filter(q => !q.dead && q.player === game.human).length };
  });
  const readShot = () => snapshot.evaluate(read => read());
  await frame.evaluate(() => {
    if (game.paused) game.togglePause(false);
    game.setSpeed(4);
  });
  const wait = async (fn, arg, timeout) => frame.waitForFunction(fn, { ...arg, snapshot }, { timeout, polling: 100 })
    .then(h => h.jsonValue());
  log(`${side}: clicked the live generator and started normal bomber combat`, { setup, opening });
  const killed = await wait(({ snapshot, deadline }) => {
    const s = snapshot();
    return !s.alive || !s.hullAlive || !s.left || s.time >= deadline ? s : false;
  }, { deadline: opening.time + 180 }, 110000).catch(async error => {
    throw Error(`${error.message}; ${JSON.stringify(await readShot())}`);
  });
  log(`${side}: combat checkpoint`, killed);
  assert(!killed.alive && killed.hp <= 0 && killed.hullAlive && killed.shield === 0 && killed.lastHit > opening.time,
    'Bombers did not destroy the clicked generator while leaving the hull alive');
  // Stop alone lets idle fighters auto-engage. Order the bombers away so a
  // stream of fresh hits cannot hide a shield that should have recharged.
  const rally = await frame.evaluate(() => {
    const g = game, rig = g.renderer.rig, ui = g.ui, { hull } = parityFixture;
    g.setSpeed(1);
    const { min, max } = g.world;
    const x = hull.x - min.x > max.x - hull.x ? min.x + 350 : max.x - 350;
    const y = (min.y + max.y) / 2;
    rig.x = x;
    rig.y = y;
    rig.apply(0);
    g.renderer.camera.updateMatrixWorld(true);
    const p = ui.r.project(x, y, 0, {});
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || p.behind || ui.pick(p.x, p.y) ||
      document.elementFromPoint(p.x, p.y) !== ui.r.dom) throw Error('The withdrawal point is not empty canvas');
    return p;
  });
  await page.mouse.click(host.x + rally.x, host.y + rally.y, { button: 'right' });
  const stopped = await wait(({ snapshot }) => {
    const s = snapshot();
    return s.attacking === 0 && s;
  }, {}, 8000);
  await frame.evaluate(() => game.setSpeed(4));
  const final = await wait(({ snapshot, after }) => {
    const s = snapshot();
    return !s.hullAlive || (s.time >= after && s.time - s.lastHit >= 8) ? s : false;
  }, { after: stopped.time + 12 }, 35000).catch(async error => {
    throw Error(`${error.message}; ${JSON.stringify(await readShot())}`);
  });
  log(`${side}: after withdrawal`, { stopped, final });
  assert(final.hullAlive && !final.alive && final.shield === 0, 'The surviving hull must stay unshielded after the recharge window');
  return { side, mode: 'click-to-kill', setup, opening, order: { type: command.sent.c, index: command.sent.hp, wings: command.sent.u.length }, killed, stopped, final };
}

async function main() {
  console.log(`Report: ${reportFile}`);
  await verifyReference();
  evidence.reference = reference;
  const repeats = process.argv.includes('--twice') ? 2 : 1;
  evidence.runs = { 5: [], 6: [] };
  evidence.failures = [];
  evidence.differences = [];
  flush();
  for (let repeat = 1; repeat <= repeats; repeat++) {
    for (const old of sides)
      if (routes[5]) {
        const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
        evidence.chrome = browser.version();
        const side = old ? 'browser' : 'universal';
        try {
          const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
          page.setDefaultTimeout(120000);
          const errors = [];
          page.on('pageerror', e => {
            errors.push(e.message);
            log('pageerror', e.message);
          });
          const result = await route5(page, old);
          result.errors = errors;
          assert.deepEqual(errors, [], `${side}: page errors during route 5`);
          evidence.runs[5].push({ repeat, ...result });
          log(`PASS route 5 ${side} repeat ${repeat}`);
        } catch (error) {
          log(`FAIL route 5 ${side} repeat ${repeat}: ${error.message}`);
          evidence.runs[5].push({ repeat, side, failed: error.message });
          evidence.failures.push({ route: 5, side, repeat, message: error.message });
        } finally {
          flush();
          await closeBrowser(browser);
        }
      }
    for (const old of sides)
      if (routes[6]) {
        const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
        evidence.chrome = browser.version();
        const side = old ? 'browser' : 'universal';
        try {
          if (clickToKill) {
            const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
            page.setDefaultTimeout(60000);
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            const result = await route6ClickToKill(page, old);
            assert.deepEqual(errors, [], `${side}: page errors during gameplay`);
            evidence.runs[6].push({ repeat, ...result });
            log(`PASS click-to-kill ${side} repeat ${repeat}`, { killed: result.killed, final: result.final });
            continue;
          }
          const pointer = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
          pointer.setDefaultTimeout(120000);
          const pointerErrors = [];
          pointer.on('pageerror', e => {
            pointerErrors.push(e.message);
            log('pointer pageerror', e.message);
          });
          const pointerReport = await route6Pointer(pointer, old);
          pointerReport.errors = pointerErrors;
          await pointer.close();
          assert.deepEqual(pointerErrors, [], `${side}: page errors during the pointer stage`);
          const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
          page.setDefaultTimeout(120000);
          const errors = [];
          page.on('pageerror', e => {
            errors.push(e.message);
            log('pageerror', e.message);
          });
          const destruction = await route6Destruction(page, old);
          destruction.errors = errors;
          assert.deepEqual(errors, [], `${side}: page errors during the destruction stage`);
          evidence.runs[6].push({ repeat, ...pointerReport, destruction });
          log(`PASS route 6 ${side} repeat ${repeat}`);
        } catch (error) {
          log(`FAIL route 6 ${side} repeat ${repeat}: ${error.message}`);
          evidence.runs[6].push({ repeat, side, failed: error.message });
          evidence.failures.push({ route: 6, side, repeat, message: error.message });
        } finally {
          flush();
          await closeBrowser(browser);
        }
      }
  }

  // A parity audit must report the first checkpoint where the two builds differ,
  // without aborting the other build's run. Only observable game outcomes are
  // compared here; ids, coordinates and camera values legitimately differ.
  const pick = (route, side) => evidence.runs[route].find(r => r.side === side) || null;
  const path = (object, dotted) => dotted.split('.').reduce((v, k) => (v == null ? undefined : v[k]), object);
  evidence.differences = [];
  const checks = [
    { route: 6, checkpoint: 'pointer.order.carriesClickedPart', read: r => path(r, 'checkpoints.order.carriesClickedPart') },
    { route: 6, checkpoint: 'pointer.marker.persistedOffHover', read: r => path(r, 'checkpoints.marker.persistedOffHover') },
    { route: 6, checkpoint: 'destruction.order.hpIndex', read: r => path(r, 'destruction.checkpoints.order.hpIndex') },
    { route: 6, checkpoint: 'destruction.generatorsUp', read: r => path(r, 'destruction.checkpoints.destroyed.generatorsUp') },
    { route: 6, checkpoint: 'destruction.shield', read: r => path(r, 'destruction.checkpoints.destroyed.shield') },
    { route: 6, checkpoint: 'afterRechargeWindow.generatorsUp', read: r => path(r, 'destruction.checkpoints.afterRechargeWindow.generatorsUp') },
    { route: 6, checkpoint: 'afterRechargeWindow.shield', read: r => path(r, 'destruction.checkpoints.afterRechargeWindow.shield') }
  ];
  for (const { route, checkpoint, read } of checks) {
    const browser = pick(route, 'browser'),
      universal = pick(route, 'universal');
    if (!browser || !universal) continue;
    const b = read(browser),
      u = read(universal);
    if (b === undefined || u === undefined || b === u) continue;
    evidence.differences.push({ route, checkpoint, browser: b, universal: u });
  }
  evidence.result = evidence.failures.length ? 'FAILED' : evidence.differences.length ? 'DIFFERENT' : 'PARITY';
  flush();
  console.log(`
Report: ${reportFile}`);
  for (const f of evidence.failures) console.log(`FAILED route ${f.route} ${f.side}: ${f.message}`);
  for (const d of evidence.differences)
    console.log(`DIFF route ${d.route} ${d.checkpoint}: browser=${JSON.stringify(d.browser)} universal=${JSON.stringify(d.universal)}`);
  if (evidence.failures.length || evidence.differences.length) {
    if (evidence.differences[0]) {
      const d = evidence.differences[0];
      console.log(`First differing checkpoint: route ${d.route} ${d.checkpoint} (browser=${JSON.stringify(d.browser)}, universal=${JSON.stringify(d.universal)})`);
    }
    process.exit(1);
  }
  console.log(`PASS: scored stock Kuat ${Object.keys(routes).filter(r => routes[r]).map(r => `route ${r}`).join(', ')} (${sides.length === 2 ? 'paired builds' : 'one build only'}).`);
  process.exit(0);
}

main().catch(error => {
  console.error('FAIL', error?.message || error);
  try {
    flush();
    console.error(`Partial report: ${reportFile}`);
  } catch (writeError) {
    console.error('Could not flush the partial report:', writeError?.message || writeError);
  }
  process.exit(1);
});
