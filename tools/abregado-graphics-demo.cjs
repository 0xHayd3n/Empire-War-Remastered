// Disposable Playwright launcher for the opt-in Abregado Rae graphics demo.
//
// The game and assets come from the mounted Universal window at
// http://127.0.0.1:8590/. `use-checkout-universal.cjs` supplies one coherent
// client from this checkout, including the new
// /js/game/abregado-graphics-demo.js module (expected at
// public/js/game/abregado-graphics-demo.js).
//
// Interactive (default, headed 1440x900):
//   node tools/abregado-graphics-demo.cjs
//   Adds a small fixed toolbar over the Universal shell: Original / Cinematic
//   and Resume. The battle starts paused on the seeded stock Abregado fleet.
//
// Capture (headless):
//   node tools/abregado-graphics-demo.cjs --capture
//   Writes before.png, after.png, disarmed.png and pin.json to a fresh TEMP
//   folder, then prints the folder, renderer backend and the pinned-state
//   assertion. Nothing is written inside the repository.
//
// Optional environment:
//   BASE_URL   mounted Universal origin (default http://127.0.0.1:8590/)
//   DEMO_BACKEND=webgl forces the fallback for comparison
//   DEMO_CLOSE_MS runs the headed self-check, then closes
//
// No other files are edited, no server is started, no user profile is opened.
const assert = require('node:assert/strict');
const { existsSync, mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { PNG } = require('pngjs');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');
const { fleetSpec, stageFleet } = require('./webgpu-fleet-engagement.cjs');

const MAP = fleetSpec.map;
const MODULE_PATH = '/js/game/abregado-graphics-demo.js';
const MODULE_FILE = join(__dirname, '..', 'public', MODULE_PATH);
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8590/';
const CAPTURE = process.argv.includes('--capture');
const autoCloseMs = Math.max(0, Number(process.env.DEMO_CLOSE_MS || 0));
const CAPITAL_TYPES = new Set(fleetSpec.sides.map(side => side.capital));
const CAMERA = { x: 395, y: 950, z: 0, dist: 3110, pitch: 0.92, yaw: -0.25, free: true, shake: 0 };
const SCENE = { ...fleetSpec, camera: CAMERA, warmTicks: 184 };

// This runs inside the game frame. It intentionally reports, rather than
// repairs, end-of-battle state so a regression is visible.
function demoPin() {
  const g = window.game,
    w = g && g.world;
  if (!g || !w) return { ready: false };
  const r = g.gpuOn ? g.gpu : g.renderer.renderer || g.renderer;
  const backend = r.device ? 'webgpu' : r.isWebGLRenderer ? 'webgl' : 'unknown';
  const rig = g.renderer.rig;
  const rows = items =>
    items
      .filter(u => !u.dead)
      .map(u => [
        u.type && u.type.name ? u.type.name : String(u.type),
        +Number(u.x).toFixed(3),
        +Number(u.y).toFixed(3),
        u.player && u.player.id >= 0 ? u.player.id : -1,
        u.isStation ? 1 : 0,
        u.isPad ? 1 : 0
      ]);
  const demo = window.__abregadoDemo || null;
  return {
    ready: true,
    map: g.setup && g.setup.mapFile,
    mount: document.querySelector('meta[name="swr-still-scope"]')?.content ?? null,
    paused: !!g.paused,
    over: !!g.over,
    winner: w.winner ? (w.winner.id ?? null) : null,
    aiSuspended: !!w.aiSuspended,
    time: +Number(w.time).toFixed(6),
    backend,
    rig: [rig.x, rig.y, rig.z, rig.dist, rig.yaw, rig.pitch, rig.fovH, rig.free, rig.shake],
    units: rows(w.units),
    squads: rows(w.squads),
    demo: { installed: !!demo, enabled: demo ? demo.enabled : null }
  };
}

// World state that must not drift between the before and after captures. The
// demo's own enabled flag is deliberately excluded.
function worldKey(pin) {
  return JSON.stringify({
    map: pin.map,
    mount: pin.mount,
    paused: pin.paused,
    over: pin.over,
    winner: pin.winner,
    aiSuspended: pin.aiSuspended,
    time: pin.time,
    rig: pin.rig,
    units: pin.units,
    squads: pin.squads
  });
}

async function gameFrame(page) {
  for (let i = 0; i < 240; i++) {
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame() && /\/play\.html\b/.test(f.url()));
    if (frame) return frame;
    await page.waitForTimeout(500);
  }
  throw Error('The mounted Universal game frame did not open');
}

async function openSeededBattle(page) {
  const shell = page.frameLocator('#game');
  for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON'])
    await shell.locator(`[data-id="${id}"]:visible`).click({ timeout: 120000 });
  const board = shell.locator('.op-setup');
  await board.getByRole('searchbox').fill('Abregado Rae Forces of Corruption space');
  await board.locator(`[data-file="${MAP}"][data-source="stock"]`).click({ timeout: 120000 });
  await board.locator('.op-go').click({ timeout: 120000 });
  const frame = await gameFrame(page);
  await frame.waitForFunction(
    () => window.game?.ui && !!document.querySelector('#loading.hidden') && !document.querySelector('.battle-plate'),
    null,
    { timeout: 180000 }
  );
  return frame;
}

async function stage(frame) {
  // Stage a repeatable fleet opening without the station patrols, then give both sides
  // their authored bases back so production and normal skirmish victory are available.
  const bases = await frame.evaluate(() => game.world.teams.filter(t => t.station).map(({ station: s }) => ({
    name: s.type.name, player: s.player.id, x: s.x, y: s.y, heading: s.heading
  })));
  assert.equal(bases.length, 2, 'Expected two original stock bases');
  const scenario = await frame.evaluate(stageFleet, SCENE);
  const state = await frame.evaluate(async bases => {
    const w = game.world, { db } = await import('/js/gamedata.js');
    for (const base of bases) {
      const player = w.players.find(p => p.id === base.player);
      player.team.station = player.team.firstStation = w.spawn(db.type(base.name), player, base.x, base.y, base.heading);
    }
    const v = game.renderer;
    v.cameraOverride = null;
    v.rig.apply(0);
    v.camera.updateMatrixWorld(true);
    await (await import('/js/dds.js')).texturesReady();
    return { over: !!game.over, winner: w.winner?.id ?? null };
  }, bases);
  assert.equal(state.over, false, 'The staged skirmish must not be over');
  assert.equal(state.winner, null, 'The staged skirmish must not have a winner');
  return scenario;
}

async function installDemo(frame, enabled) {
  return frame.evaluate(
    async ({ path, enabled }) => {
      if (!window.__abregadoDemo) {
        const mod = await import(path);
        if (typeof mod.installAbregadoDemo !== 'function')
          throw Error(`${path} does not export installAbregadoDemo(game)`);
        window.__abregadoDemo = mod.installAbregadoDemo(window.game);
      }
      const demo = window.__abregadoDemo;
      if (!demo || typeof demo.setEnabled !== 'function')
        throw Error('installAbregadoDemo did not return { setEnabled(bool), get enabled }');
      demo.setEnabled(enabled);
      if (demo.enabled !== enabled) throw Error(`Demo enabled flag is ${demo.enabled}, expected ${enabled}`);
      return { enabled: demo.enabled };
    },
    { path: MODULE_PATH, enabled }
  );
}

async function warm(frame, frames = 60) {
  await frame.evaluate(async n => {
    game.paused = true;
    const raf = () => new Promise(requestAnimationFrame);
    for (let i = 0; i < n; i++) await raf();
  }, frames);
}

function assertStaged(pin, label) {
  const tally = items => items.reduce((all, row) => ((all[row[0]] = (all[row[0]] || 0) + 1), all), {});
  const fleet = `${label}: ${pin.units.length} units ${JSON.stringify(tally(pin.units))} + ${pin.squads.length} squads ${JSON.stringify(tally(pin.squads))}`;
  assert.equal(pin.ready, true, `${label}: the game frame is ready`);
  assert.equal(pin.map, MAP, `${label}: stock Abregado map`);
  assert.equal(pin.mount, 'stock:stock', `${label}: actual stock mount`);
  assert(['webgpu', 'webgl'].includes(pin.backend), `${label}: renderer is known`);
  assert.equal(pin.units.filter(row => row[4]).length, 2, `${label}: original bases present`);
  assert.equal(pin.paused, true, `${label}: simulation stays paused`);
  assert.equal(pin.over, false, `${label}: the battle is not over`);
  assert.equal(pin.winner, null, `${label}: the battle has no winner`);
  assert.equal(pin.aiSuspended, true, `${label}: seeded AI stays suspended`);
  const capitals = pin.units.filter(row => CAPITAL_TYPES.has(row[0])).length;
  assert.equal(capitals, 6, `${fleet}; expected three capital ships per side`);
  assert(pin.squads.length >= 8, `${fleet}; expected the seeded squadrons to remain`);
  assert(pin.time >= fleetSpec.startTime, `${label}: simulation time is pinned`);
}

function imageDiff(a, b) {
  const x = PNG.sync.read(readFileSync(a)), y = PNG.sync.read(readFileSync(b));
  if (x.width !== y.width || x.height !== y.height) return null;
  let changed = 0, sum = 0;
  for (let i = 0; i < x.data.length; i += 4) {
    const d = Math.max(
      Math.abs(x.data[i] - y.data[i]),
      Math.abs(x.data[i + 1] - y.data[i + 1]),
      Math.abs(x.data[i + 2] - y.data[i + 2])
    );
    sum += d;
    if (d > 2) changed++;
  }
  const total = x.width * x.height;
  return { width: x.width, height: x.height, changedPixels: changed, changedFraction: +(changed / total).toFixed(4), meanAbs: +(sum / total / 255).toFixed(4) };
}

function addToolbar(page) {
  return page.evaluate(() => {
    const old = document.getElementById('abregado-demo-strip');
    old?.remove();
    const strip = document.createElement('div');
    strip.id = 'abregado-demo-strip';
    strip.setAttribute('role', 'toolbar');
    strip.setAttribute('aria-label', 'Abregado graphics demo');
    strip.style.cssText =
      'position:fixed;right:16px;top:16px;z-index:2147483647;display:flex;gap:6px;align-items:center;' +
      'padding:8px 10px;border-radius:10px;background:#10141cee;color:#e8eef8;font:13px/1.2 system-ui,sans-serif;' +
      'border:1px solid #465268;box-shadow:0 6px 24px #0009';

    const status = document.createElement('span');
    status.id = 'abregado-demo-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.style.cssText = 'min-width:5.5em;opacity:.85';

    const paint = (enabled, paused) => {
      const orig = strip.querySelector('[data-demo="original"]');
      const cine = strip.querySelector('[data-demo="cinematic"]');
      orig.setAttribute('aria-pressed', String(!enabled));
      cine.setAttribute('aria-pressed', String(!!enabled));
      status.textContent = `${enabled ? 'Cinematic' : 'Original'}${paused ? ' · paused' : ''}`;
      strip.dataset.paused = paused ? '1' : '0';
    };

    const button = (name, label, press) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.setAttribute('data-demo', name);
      b.setAttribute('aria-pressed', 'false');
      b.style.cssText =
        'appearance:none;border:1px solid #5a6a86;border-radius:7px;background:#1b2331;color:inherit;' +
        'font:inherit;padding:5px 9px;cursor:pointer';
      b.addEventListener('click', async () => {
        try {
          const state = await press();
          paint(state.enabled, state.paused);
        } catch (error) {
          status.textContent = 'Demo error';
          console.error('Abregado demo:', error);
        }
      });
      strip.append(b);
      return b;
    };

    button('original', 'Original', async () => {
      const r = await window.__abregadoDemoSet(false);
      return r;
    });
    button('cinematic', 'Cinematic', async () => {
      const r = await window.__abregadoDemoSet(true);
      return r;
    });
    strip.append(status);
    button('resume', 'Resume', async () => window.__abregadoDemoResume());
    document.body.append(strip);
    paint(false, true);
  });
}

async function run() {
  assert(existsSync(MODULE_FILE), 'Run from a checkout containing the Abregado demo module');
  const out = CAPTURE ? mkdtempSync(join(tmpdir(), 'ew-abregado-demo-')) : null;
  if (out) console.log('Evidence:', out);

  const browser = await chromium.launch({ channel: 'chrome', headless: CAPTURE, args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference', serviceWorkers: 'block' });
  page.setDefaultTimeout(180000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (/GPUValidationError|Error while (?:validating|parsing WGSL)|Shader Error/i.test(message.text()))
      errors.push(message.text().slice(0, 240));
    if (process.env.EW_DEMO_DEBUG && ['warning', 'error'].includes(message.type())) console.warn(message.text());
  });

  try {
    // Serve this checkout's client, so the new module is used through the same
    // route as the rest of the mounted game graph.
    await useCheckout(page);
    if (process.env.DEMO_BACKEND === 'webgl') await page.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped', '1'));
    await page.goto(BASE);
    const frame = await openSeededBattle(page);
    assert.equal(await frame.evaluate(async () => (await import('/js/edition.js')).edition()), 'foc');
    const scenario = await stage(frame);
    console.log('Staged:', { roster: scenario.roster, fromSimTime: scenario.fromSimTime });

    if (!CAPTURE) {
      await installDemo(frame, false);
      await warm(frame, 30);
      const pin = await frame.evaluate(demoPin);
      assertStaged(pin, 'interactive');
      await page.exposeFunction('__abregadoDemoSet', async enabled => {
        const result = await installDemo(frame, !!enabled);
        return { ...result, paused: await frame.evaluate(() => !!game.paused) };
      });
      await page.exposeFunction('__abregadoDemoResume', async () => {
        const state = await frame.evaluate(() => {
          game.world.aiSuspended = false;
          if (game.paused) game.togglePause();
          return { paused: !!game.paused, enabled: window.__abregadoDemo?.enabled ?? null };
        });
        return state;
      });
      await addToolbar(page);
      console.log('Abregado graphics demo ready (headed, 1440x900).');
      console.log(`Battle paused at time ${pin.time.toFixed(2)} on ${pin.map}; backend ${pin.backend}.`);
      console.log('Toolbar: Original / Cinematic / Resume. Close the browser window to stop.');
      if (autoCloseMs) {
        // Short self-check of the real toolbar handlers, then close.
        await page.waitForTimeout(1200);
        for (const [name, check] of [
          ['cinematic', () => window.__abregadoDemo?.enabled === true && game.paused],
          ['original', () => window.__abregadoDemo?.enabled === false && game.paused],
          ['resume', () => game.paused === false]
        ]) {
          await page.click(`#abregado-demo-strip [data-demo="${name}"]`);
          await frame.waitForFunction(check, null, { timeout: 15000 });
          console.log('Toolbar', name, '→', await page.textContent('#abregado-demo-status'));
        }
        await frame.waitForFunction(t => game.world.time > t + 0.3, pin.time);
        const order = await frame.evaluate(() => {
          const ship = game.world.units.find(u => !u.dead && u.player === game.human && u.type.name === 'Star_Destroyer');
          game.ui.select([ship]);
          game.command({ c: 'move', u: [ship.id], x: -1100, y: 1100 });
          return ship.order?.kind;
        });
        assert.equal(order, 'move', 'A real move order must reach the selected Star Destroyer');
        await page.waitForTimeout(autoCloseMs);
        assert.deepEqual(errors, [], 'Page or renderer errors during play check');
        console.log('PASS real move order after resume');
        return;
      }
      await Promise.race([
        new Promise(ok => page.once('close', ok)),
        new Promise(ok => browser.once('disconnected', ok))
      ]);
      return;
    }

    // Capture: no toolbar is injected. Pin the camera, pause the world, and let
    // the draw path upload textures and compile pipelines before each still.
    await page.evaluate(() => document.getElementById('abregado-demo-strip')?.remove());
    await page.bringToFront();
    const shot = async name => {
      await page.screenshot({ path: join(out, name) });
      return join(out, name);
    };

    await installDemo(frame, false);
    await warm(frame, 60);
    const before = await frame.evaluate(demoPin);
    assertStaged(before, 'before');
    assert.equal(before.demo.enabled, false, 'Before capture is Original');
    const beforeShot = await shot('before.png');

    await installDemo(frame, true);
    await warm(frame, 60);
    const after = await frame.evaluate(demoPin);
    assertStaged(after, 'after');
    assert.equal(after.demo.enabled, true, 'After capture is Cinematic');
    const afterShot = await shot('after.png');

    // Return to the same seeded scene and disarm again. This checks that the
    // demo does not leave the battle or camera changed behind it.
    await installDemo(frame, false);
    await warm(frame, 30);
    const disarmed = await frame.evaluate(demoPin);
    assertStaged(disarmed, 'disarmed');
    assert.equal(disarmed.demo.enabled, false, 'Disarmed capture is Original');
    const disarmedShot = await shot('disarmed.png');

    assert.equal(worldKey(before), worldKey(after), 'World/camera state changed while switching the demo on');
    assert.equal(worldKey(before), worldKey(disarmed), 'World/camera state changed after switching the demo off');
    assert.deepEqual(errors, [], 'Page or renderer errors during capture');

    // Repeated stills of an animated scene are not required to be byte-equal;
    // report whether the disarmed frame matched the original frame.
    const same = readFileSync(beforeShot).equals(readFileSync(disarmedShot));
    const changedOn = imageDiff(beforeShot, afterShot), changedOff = imageDiff(beforeShot, disarmedShot);
    assert(changedOn && changedOn.changedFraction > 0.01, 'Cinematic capture must visibly change the same frame');
    assert(changedOff && changedOff.changedFraction < 0.005, 'Disarmed capture must return to the original frame');
    const capitalCount = pin => pin.units.filter(row => CAPITAL_TYPES.has(row[0])).length;
    const report = {
      module: MODULE_PATH,
      capturedAt: new Date().toISOString(),
      backend: before.backend,
      scenario: { roster: scenario.roster, fromSimTime: scenario.fromSimTime, camera: CAMERA, seed: SCENE.seed },
      pinned: {
        map: before.map,
        mount: before.mount,
        paused: before.paused,
        over: before.over,
        winner: before.winner,
        aiSuspended: before.aiSuspended,
        time: before.time,
        rig: before.rig,
        capitals: capitalCount(before),
        units: before.units.length,
        squadrons: before.squads.length
      },
      demo: { before: before.demo.enabled, after: after.demo.enabled, disarmed: disarmed.demo.enabled },
      stateAssertion: 'world, camera and simulation time identical across Original, Cinematic and disarmed',
      disarmedMatchesOriginalBytes: same,
      imageDiff: { originalVsCinematic: changedOn, originalVsDisarmed: changedOff },
      screenshots: { before: beforeShot, after: afterShot, disarmed: disarmedShot }
    };
    writeFileSync(join(out, 'pin.json'), JSON.stringify(report, null, 2) + '\n');
    console.log('PASS pinned capture');
    console.log('Backend:', before.backend);
    console.log('Pinned:', report.pinned);
    console.log('State assertion: Original = Cinematic = disarmed (paused, same seed, same camera).');
    console.log('Image change (Original → Cinematic):', changedOn);
    console.log('Image change (Original → disarmed):', changedOff);
    console.log('Disarmed still matches original bytes:', same);
    console.log('Screenshots:', beforeShot, '|', afterShot, '|', disarmedShot);
    console.log('Evidence:', out);
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
