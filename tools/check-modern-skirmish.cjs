const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright-core');
const checkout = process.argv.includes('--checkout');
const host = process.env.BASE_URL || (checkout ? 'http://127.0.0.1:8590/' : 'http://127.0.0.1:8641/');
const map = '_Space_Planet_AbregadoRae_01.ted';

async function launch(browser, side, received = null) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', e => {
    errors.push(e.message);
    console.error('Page:', e.message);
  });
  if (checkout) {
    // Use one coherent checkout client over the live stock mount, preserving its server-generated metadata.
    await page.route(
      url =>
        url.hostname === '127.0.0.1' &&
        (/^\/js\/[\w./-]+\.js$/.test(url.pathname) || url.pathname === '/play.html' || /^\/[\w-]+\.css$/.test(url.pathname)),
      async route => {
        const pathname = new URL(route.request().url()).pathname;
        const path = join(__dirname, '..', 'public', pathname);
        if (!existsSync(path)) return route.continue();
        if (pathname === '/play.html') {
          const response = await route.fetch();
          const glue = (await response.text()).match(/<meta name="swr-universal"[\s\S]*?(?=<\/head>)/)?.[0];
          assert(glue, 'Expected mounted play metadata');
          return route.fulfill({ response, body: readFileSync(path, 'utf8').replace('</head>', `${glue}</head>`) });
        }
        return route.fulfill({
          path,
          headers: {
            'cross-origin-opener-policy': 'same-origin',
            'cross-origin-embedder-policy': 'require-corp',
            'cross-origin-resource-policy': 'same-origin'
          }
        });
      }
    );
  }
  if (side === 'Rebel' || side === 'drill' || side === 'shieldbreaker')
    await page.addInitScript(() => {
      if (window !== top && !sessionStorage.getItem('convoy-fixture')) {
        sessionStorage.setItem('convoy-fixture', '1');
        localStorage.setItem('swr-skirmish-setup', JSON.stringify({ teamFactions: ['Rebel', 'Empire'] }));
      }
    });
  await page.goto(host);
  const ui = page.frameLocator('#game');
  if (side === 'portable-settings') {
    await ui.getByRole('button', { name: 'System menu' }).click();
    await ui.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = ui.getByRole('dialog', { name: 'Settings', exact: true });
    await settings.getByRole('tab', { name: 'Controls', exact: true }).click();
    await settings.getByText('Portable controls & accessibility', { exact: true }).click();
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    const prefs = () => frame.evaluate(async () => {
      const { bindings } = await import('/js/game/keybinds.js');
      const { viewOptions } = await import('/js/game/viewpreferences.js');
      return { keys:bindings().ATTACK, radar:viewOptions.radarShapes, caption:viewOptions.captionScale };
    });
    const before = await prefs(), upload = settings.getByLabel('Controls and accessibility profile');
    const receipt = { format:'swr-controls-access', version:1, bindings:{ATTACK:['KeyY']}, access:{radarShapes:!before.radar,captionScale:1.5} };
    const load = data => upload.setInputFiles({name:'preview.swrsettings',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await load(receipt);
    await settings.getByText(/changes to review. Nothing has been applied/).waitFor();
    assert.deepEqual(await prefs(),before);
    await settings.getByRole('button',{name:'Apply previewed settings'}).click();
    assert.deepEqual(await prefs(),{keys:['KeyY'],radar:!before.radar,caption:1.5});
    await settings.getByRole('button',{name:'Undo profile import'}).click();
    assert.deepEqual(await prefs(),before);
    await load({...receipt,access:{radarShapes:'false'}});
    await settings.getByText(/invalid accessibility option/).waitFor();
    assert.deepEqual(await prefs(),before);
    assert.deepEqual(errors,[]);
    console.log('PASS portable settings: preview no-write, binding and captions applied, undo, malformed input refused');
    await page.close();
    return null;
  }
  if (side === 'readable') {
    await ui.getByRole('button', { name: 'System menu' }).click();
    await ui.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = ui.getByRole('dialog', { name: 'Settings', exact: true });
    for (const name of ['Accessibility', 'Colourblindness']) await settings.getByRole('tab', { name, exact: true }).click();
    const preset = settings.getByRole('checkbox', { name: 'Combat readability preset' });
    assert.equal(await preset.isChecked(), false);
    await preset.check();
    await settings.getByRole('button', { name: 'Back', exact: true }).click();
  }
  for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON'])
    await ui.locator(`[data-id="${id}"]:visible`).click();
  const board = ui.locator('.op-setup');
  const scenario = /^war-(.+)$/.exec(side)?.[1];
  const landScenario = ['silent', 'rolling'].includes(scenario);
  await board
    .getByRole('searchbox')
    .fill(landScenario || ['gate', 'engineers', 'extract', 'utilities', 'defender', 'shieldbreaker', 'landdesk', 'groundorders', 'groundorders-off'].includes(side) ? 'Kuat Forces of Corruption land' : side === 'land' ? 'Tatooine' : 'Abregado Rae Forces of Corruption space');
  const field =
    landScenario || ['gate', 'engineers', 'extract', 'utilities', 'defender', 'shieldbreaker', 'landdesk', 'groundorders', 'groundorders-off', 'land'].includes(side)
      ? board.locator(`[data-source="stock"][data-world="${side === 'land' ? 'Tatooine' : 'Kuat'}"][data-domain="land"]`).first()
      : board.locator(`[data-source="stock"][data-file="${map}"]`);
  const file = await field.getAttribute('data-file');
  await field.click();
  if (scenario) {
    await board.getByRole('tab', { name: 'Settings' }).click();
    const picker = board.locator('.war-game-picker');
    await picker.locator('summary').click();
    await picker.getByLabel('Scenario', { exact: true }).selectOption(scenario);
    const launch = picker.getByRole('button', { name: 'Launch scenario' });
    if (scenario === 'draft') {
      const capital = picker.getByLabel('Star Destroyer · 8 pts');
      await capital.fill('2'); assert(await launch.isDisabled());
      await capital.fill('1');
    }
    await launch.click();
  } else if (['land', 'gate', 'engineers', 'extract', 'utilities', 'defender', 'shieldbreaker', 'landdesk', 'groundorders', 'groundorders-off'].includes(side)) {
    await board.getByRole('tab', { name: 'Settings' }).click();
    const shooter = board.getByRole('checkbox', { name: /battlefront/i }).first();
    if ((await shooter.isVisible()) && (await shooter.isChecked())) await shooter.uncheck();
    if (side === 'gate') await board.getByRole('checkbox', { name: /Signal Gate/ }).check();
    if (side === 'engineers') await board.getByRole('checkbox', { name: /Field engineers/ }).check();
    if (side === 'extract') await board.getByRole('checkbox', { name: /Capture & Extract/ }).check();
    if (side === 'defender') await board.getByRole('checkbox', { name: /Defender deployment/ }).check();
    if (side === 'shieldbreaker') await board.getByRole('checkbox', { name: /Shieldbreaker/ }).check();
    if (side === 'groundorders') await board.getByRole('checkbox', { name: /Tactical choices/ }).check();
  } else if (side !== 'standard' && side !== 'readable' && side !== 'spaceorders-off') {
    await board.getByRole('tab', { name: 'Settings' }).click();
    if (side === 'holdout') {
      await board.getByText('Compare mounted units', { exact: true }).click();
      const compare = board.locator('.unit-compare');
      await compare.getByRole('table').waitFor();
      assert.match(await compare.innerText(), /Health \(type data\)/);
      await board.getByText('Mission builder · Holdout', { exact: true }).click();
      if (!received) {
        await board.getByLabel('Survival time').selectOption('45');
        await board.getByLabel('Enemy waves').selectOption('2');
        const download = page.waitForEvent('download');
        await board.getByRole('button', { name: 'Download Holdout mission' }).click();
        const file = await download;
        assert.equal(file.suggestedFilename(), 'holdout.swrmission');
        const data = readFileSync(await file.path());
        await page.close();
        return launch(browser, side, data);
      }
      await board
        .getByLabel('Open Holdout mission')
        .setInputFiles({ name: 'holdout.swrmission', mimeType: 'application/json', buffer: received });
      await board.getByRole('button', { name: 'Play imported mission' }).click();
    } else if (side === 'spaceorders') {
      await board.getByRole('checkbox', { name: /Tactical choices/ }).check();
    } else if (side === 'pointdefense') {
      await board.getByRole('checkbox', { name: /Point-defense escorts/ }).check();
    } else if (side === 'race') {
      await board.getByRole('checkbox', { name: /Shipyard Race/ }).check();
    } else if (side === 'practice') {
      await board.getByRole('checkbox', { name: /Tactical practice range/ }).check();
      await board.getByLabel('Side 1 unit').selectOption('Star_Destroyer');
      await board.getByLabel('Side 2 unit').selectOption('Calamari_Cruiser');
      await board.getByLabel('Starting distance').selectOption('long');
    } else if (side === 'support') {
      await board.getByRole('checkbox', { name: /Carrier recovery/ }).check();
      await board.getByRole('checkbox', { name: /Sensor decoys/ }).check();
    } else if (['fortress', 'raider'].includes(side)) {
      await board.getByLabel('Commander personality').selectOption(side);
    } else {
      const label = side === 'relays' ? /Space Relay Control/ : side === 'drill' ? /Fighter Screen drill/ : side === 'scout' ? /Scouting AI/ : /Convoy Run/;
      await board.getByRole('checkbox', { name: label }).check();
    }
  }
  if (side !== 'holdout' && !scenario) await board.locator('.op-go:enabled').click();
  const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
  await frame.waitForFunction(() => window.game?.world && document.querySelector('#loading.hidden'), null, { timeout: 110000 });
  assert.equal(await frame.evaluate(() => game.setup.mapFile), file);
  return { page, frame, file, errors };
}

async function support(browser, side) {
  const { page, frame, file, errors } = await launch(browser, side);
  try { await require('./check-tactical-support.cjs').check(frame, side); assert.deepEqual(errors, []); console.log('Verified battlefield:', file); }
  finally { await page.close(); }
}

async function relays(browser) {
  const { page, frame, errors } = await launch(browser, 'relays');
  try {
    assert.match(await frame.locator('.convoy-run-readout').innerText(), /Hold two relays/);
    const result = await frame.evaluate(async () => {
      const g = game, w = g.world, rule = g.relays;
      g.paused = true;
      const { db } = await import('/js/gamedata.js');
      const { preloadModels } = await import('/js/model.js');
      const { modelsForType } = await import('/js/game/sim.js');
      const { relayGoal } = await import('/js/game/space-relays.js');
      const type = db.type('Tartan_Patrol_Cruiser');
      await preloadModels([...modelsForType(type)]);
      for (const a of w.selectables()) if (a.isMobile || a.isSquad) a.dead = true;
      const [a,b] = rule.relays;
      w.spawn(type, g.human, a.x, a.y, 0);
      w.spawn(type, g.human, b.x, b.y, 0);
      const foe = w.spawn(type, rule.bot, b.x, b.y, 0);
      rule.scores.set(g.human.team, relayGoal - 0.2);
      const scoreTick = () => { w.time += 0.4; rule.step(); };
      scoreTick();
      const contested = !g.over && rule.held[1] === 'contested' && rule.scores.get(g.human.team) === relayGoal - 0.2;
      w.removeUnit(foe);
      scoreTick();
      return { contested, won: w.winner === g.human.team, stationStanding: !rule.bot.station.dead, noSave: g.noSave };
    });
    assert.deepEqual(result, { contested: true, won: true, stationStanding: true, noSave: true });
    assert.deepEqual(errors, []);
    console.log('PASS Space Relay Control: contested hold does not score, two unopposed relays win with both stations intact');
  } finally { await page.close(); }
}

async function readable(browser) {
  const { page, frame, errors } = await launch(browser, 'readable');
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    const result = await frame.evaluate(async () => {
      const { useContactShapes, viewOptions } = await import('/js/game/viewpreferences.js');
      const fog = game.world.fog;
      game.message('Test warning: incoming reinforcements', 'bad');
      const line = [...document.querySelectorAll('#messages .bad')].find(n => n.textContent.includes('Test warning:'));
      return {
        large: getComputedStyle(line).fontSize === '17px',
        label: getComputedStyle(line, '::before').content,
        fits: line.getBoundingClientRect().right <= innerWidth,
        shaped: useContactShapes() && !viewOptions.radarShapes,
        fogUnchanged: game.world.fog === fog
      };
    });
    assert.deepEqual(result, { large: true, label: '"Warning: "', fits: true, shaped: true, fogUnchanged: true });
    assert.deepEqual(errors, []);
    console.log('PASS combat readability: opt-in settings, large labeled narrow HUD message, shapes enabled and fog unchanged');
  } finally {
    await page.close();
  }
}

async function holdout(browser) {
  const { page, frame, errors } = await launch(browser, 'holdout');
  try {
    assert.match(await frame.locator('.convoy-run-readout').innerText(), /Protect your station.*Wave 0\/2/);
    const scored = await frame.evaluate(() => {
      const g = game,
        h = g.holdout,
        w = g.world;
      g.paused = true;
      const n = w.units.length;
      h.start = w.time - 15;
      h.step();
      const wave = w.units.slice(n).filter(u => u.player === h.enemy && u.order.target === h.station).length;
      h.start = w.time - 45;
      h.step();
      return { plan: h.rules, wave, won: h.outcome, noSave: g.noSave };
    });
    assert.deepEqual(scored, { plan: { duration: 45, waves: 2 }, wave: 2, won: 'won', noSave: true });
    assert.deepEqual(errors, []);
    console.log('PASS mounted unit comparison and Holdout builder: download, fresh profile import, timed wave and victory');
  } finally {
    await page.close();
  }
}

async function personality(browser, style) {
  const { page, frame, errors } = await launch(browser, style);
  try {
    const decision = await frame.evaluate(async mode => {
      const w = game.world,
        ai = game.ai,
        bot = ai.player;
      const { db } = await import('/js/gamedata.js');
      const { preloadModels } = await import('/js/model.js');
      const { modelsForType } = await import('/js/game/sim.js');
      const t = db.type(bot.factionName === 'Empire' ? 'Tartan_Patrol_Cruiser' : 'Corellian_Corvette');
      await preloadModels([...modelsForType(t)]);
      game.paused = true;
      const u = w.spawn(t, bot, bot.station.x + 550, bot.station.y, 0);
      for (const e of w.units) if (e.player === game.human) e.seenBy = 0;
      ai.timer = 0;
      ai.update(1 / 30);
      return { style: w.commanderStyle, behavior: ai.personalityOrder, order: u.order.kind, enabled: game.noSave };
    }, style);
    assert.deepEqual(decision, {
      style,
      behavior: style === 'raider' ? 'Raiding a resource point' : 'Holding ships near the station',
      order: style === 'raider' ? 'attackmove' : 'guard',
      enabled: true
    });
    assert.deepEqual(errors, []);
    console.log('PASS commander behavior', decision);
  } finally {
    await page.close();
  }
}

async function gate(browser) {
  const { page, frame, file, errors } = await launch(browser, 'gate');
  try {
    const hud = frame.locator('.convoy-run-readout');
    assert.match(await hud.innerText(), /sealed/);
    const checks = await frame.evaluate(async () => {
      const g = game,
        w = g.world,
        gate = w.signalGate,
        pt = gate.point;
      g.paused = true;
      const { db } = await import('/js/gamedata.js');
      const t = db.type('Imperial_Stormtrooper') || db.type('Stormtrooper');
      const u = await w.spawn(t.name, pt.x + 90, pt.y, 0, g.me);
      for (const member of u.members || [u]) Object.assign(member, { x: pt.x + 90, y: pt.y });
      const lane = () => w.clear(gate.x - 140, gate.y, gate.x + 140, gate.y, 2);
      const openAt = () => {
        w.paths.sync();
        return w.paths.zoneAt(gate.x / 20, gate.y / 20, w.maskOf(2)) >= 0;
      };
      const closed = !lane() && !openAt() && g.gateMesh.visible;
      w.updatePoints(pt.seconds + 1);
      const opened = gate.open && lane() && openAt() && !g.gateMesh.visible;
      const { snapshot, putSave } = await import('/js/game/savegame.js');
      sessionStorage.setItem('swr-load', await putSave(snapshot(g, 'Open Kuat gate fixture')));
      setTimeout(() => location.reload(), 0);
      return { closed, opened };
    });
    assert.deepEqual(checks, { closed: true, opened: true });
    await frame.waitForFunction(
      () => window.game?.setup?.restore && game.world?.signalGate?.open && document.querySelector('#loading.hidden'),
      null,
      { timeout: 90000 }
    );
    assert.match(await hud.innerText(), /open/);
    assert(
      await frame.evaluate(() => {
        const w = game.world,
          gate = w.signalGate,
          pt = gate.point;
        game.paused = true;
        const old = pt.side;
        pt.side = -1;
        w.onCapture(pt, old);
        return !gate.open && !w.clear(gate.x - 140, gate.y, gate.x + 140, gate.y, 2);
      })
    );
    assert.deepEqual(errors, []);
    console.log('PASS Kuat Signal Gate: capture, tracked path, open save reload and closure', file);
  } finally {
    await page.close();
  }
}

async function drill(browser) {
  const { page, frame, errors } = await launch(browser, 'drill');
  try {
    const hud = frame.locator('.fighter-drill-readout');
    await hud.getByRole('button', { name: 'Shields' }).click();
    assert.match(await hud.innerText(), /0.5 \/ 2 \/ 0.5 of 3 power · speed 80%, shield recharge 140%, damage 80%/);
    const win = await frame.evaluate(() => {
      const g = game,
        drill = g.screenDrill,
        w = g.world,
        u = drill.cruiser;
      g.paused = true;
      const rates = [u.mods.speed, u.mods.shieldRegen, u.mods.damageDealt];
      drill.started = w.time - 45; // Keep the real objective, skip the wait in the scoring fixture.
      drill.step();
      return { outcome: drill.outcome, native: w.winner === g.human.team, rates, noSave: g.noSave };
    });
    assert.deepEqual(win, { outcome: 'won', native: true, rates: [0.8, 1.4, 0.8], noSave: true });
    await frame.getByRole('button', { name: 'Retry drill' }).click();
    await frame.waitForFunction(
      () => window.game?.screenDrill && !game.screenDrill.outcome && document.querySelector('#loading.hidden'),
      null,
      { timeout: 85000 }
    );
    assert.equal(await hud.getByRole('button', { name: 'Balanced' }).getAttribute('aria-pressed'), 'true');
    assert.equal(
      await frame.evaluate(() => {
        const g = game;
        g.world.removeUnit(g.screenDrill.cruiser);
        g.screenDrill.step();
        return g.screenDrill.outcome;
      }),
      'lost'
    );
    assert.deepEqual(errors, []);
    console.log('PASS Fighter Screen drill and native power multipliers');
  } finally {
    await page.close();
  }
}

async function scout(browser) {
  const { page, frame, errors } = await launch(browser, 'scout');
  try {
    const outcome = await frame.evaluate(async () => {
      const g = game,
        w = g.world,
        bot = w.players.find(p => p.id >= 0 && !p.human);
      const { db } = await import('/js/gamedata.js');
      const { scoutCounter } = await import('/js/game/scout-response.js');
      g.paused = true;
      w.fog = true;
      const t = db.type('TIE_Bomber_Squadron');
      const squads = [w.spawn(t, g.human, -900, 800, 0), w.spawn(t, g.human, -900, 1200, 0)];
      const station = bot.station,
        options = w.buildOptions(station, bot).filter(t => !w.cantBuild(station, t, bot));
      const before = bot.credits,
        memo = {};
      for (const q of squads) for (const u of q.fighters) u.seenBy = 0;
      const hidden = scoutCounter(w, bot, station, options, memo);
      for (const q of squads) q.fighters[0].seenBy = bot.bit;
      const seen = scoutCounter(w, bot, station, options, memo);
      const after = bot.credits;
      const repeat = scoutCounter(w, bot, station, options, memo);
      return { hidden, seen, repeat, paid: after < before, enabled: w.scoutCounters, types: squads.map(q => q.sizeClass) };
    });
    assert.deepEqual(outcome, { hidden: false, seen: true, repeat: false, paid: true, enabled: true, types: ['BOMBER', 'BOMBER'] });
    assert.deepEqual(errors, []);
    console.log('PASS Scouting AI: same force hidden and visible, paid response once');
  } finally {
    await page.close();
  }
}

async function convoy(browser, side) {
  const { page, frame, file, errors } = await launch(browser, side);
  try {
    const pin = await frame.evaluate(() => {
      game.paused = true;
      return {
        faction: game.human.factionName,
        noSave: game.noSave,
        ships: game.convoy.ships.map(s => s.unit.type.name),
        objective: game.convoy.node.textContent
      };
    });
    assert.equal(pin.faction, side);
    assert.equal(pin.noSave, true);
    assert.deepEqual(pin.ships, Array(3).fill('Gallofree_Transport'));
    assert.match(pin.objective, side === 'Rebel' ? /Escort/ : /Intercept/);
    const result = await frame.evaluate(async side => {
      const g = game,
        c = g.convoy,
        w = g.world;
      const { seedSim } = await import('/js/game/simrandom.js');
      seedSim(58721);
      // Short outcome fixture: preserve the real transports and objective, pin
      // their starting positions closer to the gate for the scored run.
      for (const u of w.units) if (!c.ships.some(s => s.unit === u) && !u.isPad && !u.isStation) w.removeUnit(u);
      for (const q of w.squads) q.dead = true;
      if (side === 'Rebel') {
        for (const [i, s] of c.ships.entries()) {
          Object.assign(s.unit, { x: 1480, y: 890 + i * 140, heading: 0 });
          s.unit.syncObj();
          g.command({ c: 'move', u: [s.unit.id], ...s.goal });
        }
        for (let i = 0; i < 1000 && !c.winner; i++) {
          w.update(1 / 30);
          c.step();
        }
      } else {
        // Simulate two losses through the native kill path, not by changing
        // the objective counters. This is not a balance/playthrough test.
        w.kill(c.ships[0].unit, c.intercept);
        w.kill(c.ships[1].unit, c.intercept);
        w.update(1 / 30);
        c.step();
      }
      return {
        winner: c.winner?.factionName,
        humanWon: c.winner === g.human.team,
        escaped: c.ships.filter(s => s.escaped).length,
        over: g.over
      };
    }, side);
    assert(result.humanWon && result.over, JSON.stringify(result));
    assert(side === 'Rebel' ? result.escaped >= 2 : result.escaped === 0);
    assert.deepEqual(errors, []);
    console.log('PASS', side, file, pin, result);
  } finally {
    await page.close();
  }
}

async function stances(browser) {
  const { page, frame, errors } = await launch(browser, 'standard');
  try {
    const pins = await frame.evaluate(async () => {
      const g = game,
        w = g.world,
        p = g.human;
      if (g.convoy || g.mirror) throw Error('Use the standard page-owned Abregado-rae battle for this fixture');
      g.paused = true;
      const { db } = await import('/js/gamedata.js');
      const { modelsForType } = await import('/js/game/sim.js');
      const { preloadModels } = await import('/js/model.js');
      const types = ['Star_Destroyer', 'Tartan_Patrol_Cruiser', 'TIE_Fighter_Squadron'].map(t => db.type(t));
      await preloadModels(types.flatMap(t => [...modelsForType(t)]));
      window.stanceUnits = types.map((t, i) => w.spawn(t, p, -850, 700 + i * 380, 0));
      g.ui.select([stanceUnits[1]]);
      return stanceUnits.map(u => u.type.name);
    });
    const panel = frame.getByRole('region', { name: 'Fleet stances' });
    await panel.getByRole('button', { name: 'Stay with flagship' }).press('Enter');
    await panel.getByText('Active: Stay with flagship', { exact: true }).waitFor();
    assert(await frame.evaluate(() => stanceUnits[1].order.target === stanceUnits[0]));
    await frame.evaluate(() => game.command({ c: 'move', u: [stanceUnits[1].id], x: -400, y: 1700 }));
    await panel.getByText(/Active: Direct order/).waitFor();
    assert.equal(await frame.evaluate(() => stanceUnits[1].order.kind), 'move');
    await frame.evaluate(() => game.ui.select([stanceUnits[2]]));
    await panel.getByRole('button', { name: 'Screen fleet' }).click();
    await panel.getByText('Active: Screen fleet', { exact: true }).waitFor();
    await panel.getByRole('button', { name: 'Hold position' }).click();
    await panel.getByText('Active: Hold position', { exact: true }).waitFor();
    assert(await frame.evaluate(() => !stanceUnits[2].order.target && stanceUnits[2].order.kind === 'guard'));
    assert.deepEqual(errors, []);
    console.log('PASS native stances, direct override and standard mode', pins);
  } finally {
    await page.close();
  }
}

async function land(browser) {
  const { page, frame, file, errors } = await launch(browser, 'land');
  try {
    await frame.waitForFunction(() => !!game.landCommandCues);
    const result = await frame.evaluate(async () => {
      const g = game,
        w = g.world;
      const { contestedPoints, tightSlot } = await import('/js/game/land-command-cues.js');
      const mine = w.units.find(u => u.captures && u.side === g.me && !u.dead);
      const foe = w.units.find(u => u.captures && u.side >= 0 && !w.ally(u.side, g.me) && !u.dead);
      const pt = w.points.find(pt => !pt.locked);
      if (!mine || !foe || !pt) throw Error('Expected opposing native capturers and an unlocked point');
      g.paused = true;
      w.fog = false;
      for (const u of w.units) if (u !== foe && u !== mine && u.captures) u.captures = false;
      for (const u of [mine, foe]) {
        u.x = pt.x;
        u.y = pt.y;
        u.seen = true;
      }
      const contested = contestedPoints(w, g.me).includes(pt);
      g.landCommandCues.update(g);
      const reported = g.landCommandCues.points.includes(pt);
      foe.seen = false;
      const concealed = !contestedPoints(w, g.me).includes(pt);
      const tight = tightSlot(w, mine.squad, { x: -999999, y: -999999 }, 50);
      const squads = w.squads.filter(q => q.side === g.me && !q.dead && q.type === mine.squad.type && q.members.length).slice(0, 2);
      if (squads.length !== 2) throw Error('Expected two native infantry squads for the straggler fixture');
      const anchor = w.nearestOpen(3209, 938, 1);
      if (!anchor) throw Error('No open fixture destination');
      for (const [i, q] of squads.entries()) {
        q.box = undefined;
        for (const [j, u] of q.members.entries()) {
          const at = w.nearestOpen(3370 + 12 * i, 550 + 2 * j, 1);
          if (at) {
            u.x = at.x;
            u.y = at.y;
          }
        }
      }
      const issued = g.command({ c: 'move', u: squads.map(q => q.id), x: anchor.x, y: anchor.y });
      const formation = squads[0].formMove;
      if (issued?.at?.size !== 2) throw Error('Move must accept both squads');
      // Readout fixture: some stock starts split infantry into formations of
      // one. Pin the input to the display to cover a lagging shared route.
      const member = (q, s) => ({ q, s, dest: issued.at.get(q), off: { x: 0 } });
      const route = formation && squads[1].formMove === formation ? formation : { members: squads.map((q, i) => member(q, 190 * i)) };
      if (route !== formation) {
        w.groups.push(route);
        for (const q of squads) q.formMove = route;
      }
      squads[0].selected = true;
      route.members.find(m => m.q === squads[1]).s = 190;
      g.landCommandCues.update(g);
      const straggler = g.landCommandCues.lag.some(u => u.squad === squads[0]);
      return { contested, reported, concealed, tight, straggler };
    });
    assert.deepEqual(result, { contested: true, reported: true, concealed: true, tight: true, straggler: true });
    assert.deepEqual(errors, []);
    console.log('PASS land obstacle and contested/hidden capture cues', file, result);
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const cases = process.argv.slice(2).filter(arg => arg !== '--checkout');
    for (const c of cases.length ? cases : ['Rebel', 'Empire', 'stances', 'land']) {
      if (c === 'portable-settings') await launch(browser,c);
      else if (c === 'stances') await stances(browser);
      else if (c === 'gate') await gate(browser);
      else if (c === 'drill') await drill(browser);
      else if (c === 'holdout') await holdout(browser);
      else if (c === 'readable') await readable(browser);
      else if (c === 'relays') await relays(browser);
      else if (['engineers', 'support'].includes(c)) await support(browser, c);
      else if (['defender', 'shieldbreaker', 'pointdefense'].includes(c)) {
        const { page, frame, errors } = await launch(browser, c);
        try { await require('./check-tactical-seven.cjs').check(frame, c); assert.deepEqual(errors, []); }
        finally { await page.close(); }
      }
      else if (c.startsWith('war-')) {
        const { page, frame, errors } = await launch(browser, c);
        try { await require('./check-war-games.cjs').check(frame, c.slice(4)); assert.deepEqual(errors, []); }
        finally { await page.close(); }
      }
      else if (/^(space|ground)orders(-off)?$/.test(c)) {
        const { page, frame, errors } = await launch(browser, c);
        try { await require('./check-tactical-doctrine.cjs').check(frame, c); assert.deepEqual(errors, []); }
        finally { await page.close(); }
      }
      else if (c === 'landdesk') {
        const { page, frame, errors } = await launch(browser, c);
        try { await require('./check-tactical-desk.cjs').checkLand(frame); assert.deepEqual(errors, []); }
        finally { await page.close(); }
      }
      else if (['race', 'utilities'].includes(c)) {
        const { page, frame, errors } = await launch(browser, c);
        try { await require('./check-tactical-six.cjs').check(frame, c); assert.deepEqual(errors, []); }
        finally { await page.close(); }
      }
      else if (['extract', 'practice'].includes(c)) {
        const { page, frame, errors } = await launch(browser, c);
        try { await require('./check-new-scenarios.cjs').check(frame, c); assert.deepEqual(errors, []); }
        finally { await page.close(); }
      }
      else if (['fortress', 'raider'].includes(c)) await personality(browser, c);
      else if (c === 'scout') await scout(browser);
      else if (c === 'land') await land(browser);
      else await convoy(browser, c);
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
