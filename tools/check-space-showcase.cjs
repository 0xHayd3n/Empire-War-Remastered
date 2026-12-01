// Controlled presentation comparison in mounted Universal. The fixture seeds one
// reserve and an already battered target; all subsequent actions use real orders.
const assert = require('node:assert/strict');
const { existsSync, mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { chromium } = require('playwright-core');

const baseline = process.argv.includes('--before');
const checkout = process.argv.includes('--checkout');
const orders = process.argv.includes('--orders');
const commands = process.argv.includes('--commands');
const modern = process.argv.includes('--modern');
const abilities = process.argv.includes('--abilities');
const planning = process.argv.includes('--tactical-plan');
const six = process.argv.includes('--six');
const tacticalDesk = process.argv.includes('--wave-one');
const hardpoints = process.argv.includes('--hardpoint-priority');
const breakdown = process.argv.includes('--loss-breakdown');
const budget = process.argv.includes('--render-budget');
const reducedMotion = process.argv.includes('--reduced') ? 'reduce' : 'no-preference';
const map = '_Space_Planet_AbregadoRae_01.ted';
const sourcePath = pathname => join(__dirname, '..', 'public', pathname);
const assetHeaders = {
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-embedder-policy': 'require-corp',
  'cross-origin-resource-policy': 'same-origin'
};

async function run() {
  const out = mkdtempSync(join(tmpdir(), 'ew-abregado-'));
  console.log('Evidence:', out);
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion, serviceWorkers: 'block' });
    page.setDefaultTimeout(75000);
    const errors = [];
    page.on('pageerror', e => {
      errors.push(e.message);
      console.error('Page:', e.message);
    });
    if (process.env.EW_SHOWCASE_DEBUG) {
      page.setDefaultTimeout(15000);
      page.on('console', m => {
        if (m.type() === 'warning' || m.type() === 'error') console.warn(m.text());
      });
      page.on('response', r => {
        if (r.status() >= 400) console.warn(r.status(), r.url());
      });
    }
    // The installed window may serve an older build. Keep the mount/data and use a
    // consistent checkout module graph, not a mix of JS revisions in one page.
    if (checkout)
      await page.route(
        url =>
          url.hostname === '127.0.0.1' &&
          (['/style.css', '/play.html'].includes(url.pathname) || /^\/js\/[\w./-]+\.js$/.test(url.pathname)),
        async route => {
          const pathname = new URL(route.request().url()).pathname;
          const path = sourcePath(pathname);
          if (!existsSync(path)) return route.continue();
          if (pathname === '/play.html') {
            const response = await route.fetch();
            // Preserve the server's mount stamp and launcher glue with checkout markup.
            const glue = (await response.text()).match(/<meta name="swr-universal"[\s\S]*?(?=<\/head>)/)?.[0];
            if (!glue) throw Error('Expected a mounted play document');
            return route.fulfill({ response, body: readFileSync(path, 'utf8').replace('</head>', `${glue}</head>`) });
          }
          if (baseline && orders && pathname === '/js/game/space-orders.js') {
            return route.fulfill({
              contentType: 'text/javascript',
              body: 'export class SpaceOrders { update() {} draw() {} }'
            });
          }
          if (baseline && commands && pathname === '/js/game/ui.js') {
            const source = readFileSync(path, 'utf8');
            const pilot = /^ +this\.(commandFeedback|fleetPanel) = new Space\w+\(.+\);\r?\n/gm;
            assert.equal([...source.matchAll(pilot)].length, 2, 'Baseline must bypass both new panels');
            return route.fulfill({ contentType: 'text/javascript', body: source.replace(pilot, '') });
          }
          if (baseline && modern && pathname === '/js/game/ui.js') {
            const source = readFileSync(path, 'utf8');
            const additions = /^ +this\.space(Overview|Formation|Production) = new Space\w+\(.+\);\r?\n/gm;
            assert.equal([...source.matchAll(additions)].length, 3);
            return route.fulfill({
              contentType: 'text/javascript',
              body: source
                .replace(additions, '')
                .replace('if (this.showcase && this.moveDrag?.on && this.moveDrag.at', 'if (false && this.moveDrag?.on && this.moveDrag.at')
            });
          }
          if (baseline && !orders && !commands && !modern && pathname === '/js/game/space-showcase.js') {
            const signature = 'export function spaceShowcaseEnabled(setup, { skirmish, universal }) {';
            const source = readFileSync(path, 'utf8');
            assert(source.includes(signature), 'Baseline switch needs the real showcase predicate');
            return route.fulfill({ contentType: 'text/javascript', body: source.replace(signature, `${signature}\n  return false;`) });
          }
          return route.fulfill({ path, headers: assetHeaders });
        }
      );
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const shell = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON'])
      await shell.locator(`[data-id="${id}"]:visible`).click();
    const board = shell.locator('.op-setup');
    await board.getByRole('searchbox').fill('Abregado Rae Forces of Corruption space');
    await board.locator(`[data-file="${map}"][data-source="stock"]`).click();
    await board.locator('.op-go').click();
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    await frame.waitForFunction(() => window.game?.ui && document.querySelector('#loading.hidden'), null, { timeout: 150000 });
    const pin = await frame.evaluate(async () => {
      const g = game,
        w = g.world,
        me = g.human;
      const { edition } = await import('/js/edition.js');
      const { db } = await import('/js/gamedata.js');
      const { seedSim } = await import('/js/game/simrandom.js');
      const { modelsForType } = await import('/js/game/sim.js');
      const { preloadModels } = await import('/js/model.js');
      if (g.mirror || !w.skirmish) throw Error('Expected the live, page-owned stock skirmish');
      g.paused = true;
      w.aiSuspended = true;
      seedSim(20261129);
      const type = db.type('Star_Destroyer');
      const rebel = w.players.find(p => p.team !== me.team && p.id >= 0);
      const targetType = db.type('Calamari_Cruiser');
      await preloadModels([...modelsForType(type), ...modelsForType(targetType)]);
      // Establish the same isolated engagement zone, leaving the map and native HUD in place.
      for (const u of w.units) if (!u.isStation && !u.isPad) w.removeUnit(u);
      for (const q of w.squads) q.dead = true;
      const at = { x: -750, y: 950, h: 0 };
      const target = w.spawn(targetType, rebel, 450, 950, Math.PI);
      const hp = target.hardpoints.find(h => h.targetable && h.destroyable && h.alive && h.kind.includes('ENGINE'));
      if (!hp) throw Error('The pinned Rebel cruiser engine is unavailable');
      hp.health = 1;
      target.shield = 0;
      target.shieldRate = 0;
      const { directState } = await import('/js/game/sim.js');
      target.direct = directState();
      target.seenBy |= me.bit;
      w.fog = false; // Isolate combat feedback from the fog simulation.
      g.renderer.rig.x = -450;
      g.renderer.rig.y = 980;
      g.renderer.rig.dist = 2350;
      me.reinforcements.push(type);
      window.showcaseFixture = {
        at,
        type,
        hp,
        target,
        step: n => {
          for (let i = 0; i < n; i++) w.update(1 / 30);
        }
      };
      return {
        map: g.setup.mapFile,
        edition: edition(),
        profile: document.querySelector('meta[name="swr-still-scope"]').content,
        sides: w.players.filter(p => p.id >= 0).map(p => p.factionName),
        seed: 20261129,
        at,
        target: [target.type.name, target.x, target.y, hp.kind],
        renderer: g.renderer.renderer.backend?.constructor.name || 'WebGLRenderer',
        enabled: !!g.ui.showcase,
        arrival: type.name
      };
    });
    console.log('Pin:', JSON.stringify(pin));
    assert.equal(pin.map, map);
    assert.equal(pin.edition, 'foc');
    assert.equal(pin.profile, 'stock:stock');
    assert.deepEqual(pin.sides, ['Empire', 'Rebel']);
    if (!orders && !commands && !modern) assert.equal(pin.enabled, !baseline, 'Candidate not mounted? Try --checkout.');
    if (tacticalDesk) {
      await require('./check-tactical-desk.cjs').checkDesk(frame);
      assert.deepEqual(errors, []);
      return;
    }
    if (six) {
      await frame.evaluate(() => {
        const { type } = showcaseFixture, w = game.world;
        const ship = w.spawn(type, game.human, -760, 950, 0);
        window.sixShip = ship;
        game.ui.select([ship]);
        game.command({ c: 'move', u: [ship.id], x: -1200, y: 1950 });
      });
      const planner = frame.locator('.reserve-budget');
      await planner.locator('summary').click();
      const input = planner.getByRole('spinbutton').first();
      const before = await frame.evaluate(() => game.human.reinforcements.length);
      await input.fill('1');
      await planner.getByRole('status').getByText(/^[1-9].*preview only/).waitFor();
      assert.equal(await frame.evaluate(() => game.human.reinforcements.length), before);
      await frame.getByRole('button', { name: 'Hold fire', exact: true }).click();
      assert.deepEqual(await frame.evaluate(() => [sixShip.playerHoldFire, sixShip.order.kind]), [true, 'move']);
      await frame.getByRole('button', { name: 'Resume fire', exact: true }).click();
      assert.equal(await frame.evaluate(() => sixShip.playerHoldFire), false);
      await frame.getByRole('button', { name: 'Hold fire', exact: true }).click();
      await frame.evaluate(() => game.command({ c: 'attack', u: [sixShip.id], t: showcaseFixture.target.id }));
      assert.deepEqual(await frame.evaluate(() => [sixShip.playerHoldFire, sixShip.order.kind]), [false, 'attack']);
      const heard = await frame.evaluate(async () => {
        const { setCombatCaptions, combatCaption } = await import('/js/game/combat-captions.js');
        const { db } = await import('/js/gamedata.js');
        setCombatCaptions(true);
        const audio = game.audio;
        audio.unlock();
        const sfx = [...db.sfx.values()].find(e => combatCaption(e.name, .7) && e.list('Samples').length && e.bool('Is_3D', !e.bool('Is_2D')) && !e.bool('Localize') && !e.bool('Is_HUD_VO') && !e.bool('Is_Unit_Response_VO') && !e.bool('Is_Ambient_VO') && e.num('Probability',100) >= 100);
        if (!sfx) throw Error('Expected a native positional combat event');
        const reach = audio.reach;
        audio.reach = () => ({ gain: 0, pan: -.7 });
        audio.play(sfx.name, 0, 0);
        const silent = !document.querySelector('.combat-caption');
        audio.reach = () => ({ gain: 1, pan: .7 });
        audio.play(sfx.name, 0, 0);
        const text = document.querySelector('.combat-caption')?.textContent;
        audio.reach = reach;
        return { silent, text };
      });
      assert(heard.silent && heard.text?.endsWith(' · right'), JSON.stringify(heard));
      console.log('PASS Reserve Capacity, Hold Fire, and Combat Captions: read-only budget; normal move/attack preserved; inaudible event suppressed');
      return;
    }
    if (breakdown) {
      const receipt = await frame.evaluate(async () => {
        const { target, type } = showcaseFixture, w = game.world;
        const { lossRecorder } = await import('/js/game/loss-breakdown.js');
        const ship = w.spawn(type, game.human, -760, 950, 0), events = [];
        let step = 10, seen = false;
        w.onLossDamage = lossRecorder(events, game.human, () => seen, () => step);
        ship.shield = 1;
        w.damage(ship, 2, { damageType: 'Damage_Default', from: target });
        seen = true;
        step = 20;
        w.damage(ship, 1e12, { damageType: 'Damage_Default', from: target, shields: false });
        return events[0];
      });
      assert.equal(receipt?.kind, 'loss-detail');
      assert.equal(receipt.shieldsAt, 10);
      assert.equal(receipt.hits[0].source, '');
      assert(receipt.source && receipt.hits[1].hull > 0);
      console.log('PASS loss breakdown: real native damage, shield collapse and final blow; unseen source withheld');
      return;
    }
    if (hardpoints) {
      await frame.locator('select[aria-label="Hardpoint priority"]').selectOption('engines');
      const receipt = await frame.evaluate(() => {
        const { target, type } = showcaseFixture, w = game.world;
        const friends = [-900, -780].map((x, i) => w.spawn(type, game.human, x, 700 + i * 400, 0));
        game.ui.select(friends);
        // Feed the real right-click order path its pinned, visible hull pick.
        game.ui.pick = () => target;
        game.ui.hardpointAt = () => null;
        game.ui.commandAt(680, 460, false);
        return friends.map(u => [u.order.kind, u.targetHp?.kind]);
      });
      assert.deepEqual(receipt, [['attack', 'HARD_POINT_ENGINE'], ['attack', 'HARD_POINT_ENGINE']]);
      console.log('PASS hardpoint priority: group hull attack selects live native engines per attacker');
      return;
    }
    if (planning) {
      await frame.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))));
      const at = await frame.evaluate(() => {
        const g = game, w = g.world, { type } = showcaseFixture;
        const ship = w.spawn(type, g.human, -800, 970, 0);
        window.planShip = ship;
        g.ui.select([ship]);
        return [[-900, 1300], [-680, 1530], [-240, 875]].map(([x, y]) => g.renderer.project(x, y, 0, {}));
      });
      const panel = frame.locator('.tactical-plan');
      await panel.locator('summary').click();
      const bounds = await page.locator('#game').boundingBox();
      for (const p of at) {
        await page.mouse.move(bounds.x + p.x, bounds.y + p.y);
        await page.mouse.click(bounds.x + p.x, bounds.y + p.y, { button: 'right' });
      }
      const picked = await frame.evaluate(points => ({ size: game.ui.tacticalPlan.orders.length, screen: points.map(p => [p.x, p.y, document.elementFromPoint(p.x, p.y)?.id]), order: planShip.order.kind, armed: game.ui.armed }), at);
      assert.equal(picked.size, 3, JSON.stringify(picked));
      await panel.locator('li').nth(2).waitFor();
      const drafts = await frame.evaluate(() => ({ order: planShip.order.kind, x: game.ui.tacticalPlan.orders.map(o => o.x) }));
      assert.equal(drafts.order, 'idle');
      await panel.getByRole('button', { name: 'Earlier', exact: true }).nth(1).click();
      await panel.getByRole('button', { name: 'Remove', exact: true }).nth(2).click();
      await frame.evaluate(() => game.togglePause());
      const receipt = await frame.evaluate(() => ({ order: planShip.order.kind, x: planShip.order.x, next: planShip.queue?.[0]?.x, left: game.ui.tacticalPlan.orders.length }));
      assert.equal(receipt.order, 'move');
      assert(Math.abs(receipt.x - drafts.x[1]) < 1 && Math.abs(receipt.next - drafts.x[0]) < 1, JSON.stringify(receipt));
      assert.equal(receipt.left, 0);
      assert.deepEqual(errors, []);
      console.log('PASS tactical planning: native moves drafted while paused, reordered, removed, then queued on resume');
      return;
    }
    if (budget) {
      const outcome = await frame.evaluate(async () => {
        const { gfx } = await import('/js/gfx.js');
        const g = game, r = g.renderer, w = g.world;
        const { type, target } = showcaseFixture;
        for (let i = 0; i < 44; i++) w.spawn(type, g.human, -2000 + (i % 8) * 450, -1500 + Math.floor(i / 8) * 500, 0);
        const health = target.health, length = w.units.length;
        gfx.battleRenderTarget = 60;
        for (let i = 0; i < 150; i++) r.sampleBattleBudget(1 / 30, w, true);
        const underLoad = r.shadowBudgetScale;
        gfx.battleRenderTarget = 0;
        r.sampleBattleBudget(1 / 60, w, true);
        return { underLoad, restored: r.shadowBudgetScale, unchanged: target.health === health && w.units.length === length, hud: !!g.ui.bar };
      });
      assert.deepEqual(outcome, { underLoad: 0.45, restored: 1, unchanged: true, hud: true });
      assert.deepEqual(errors, []);
      console.log('PASS large battle target: mounted 44-ship fixture reduced shadow reach under pinned frame pressure and restored it when switched off');
      return;
    }
    if (abilities) {
      const kind = await frame.evaluate(() => {
        const w = game.world, type = showcaseFixture.target.type;
        const units = [-1050, -420, 130].map(y => w.spawn(type, game.human, -790, 1320 + y / 2, 0));
        const def = units[0].abilities.find(s => s.def.target === 'none')?.def;
        if (!def) throw Error('Fixture Calamari Cruiser needs one non-targeted ability');
        for (const u of units) Object.assign(u.abilityState(def.kind), { cooldown: 0, active: false });
        units[1].abilityState(def.kind).cooldown = 15;
        window.groupUsers = units;
        game.ui.select(units);
        return def.kind;
      });
      const panel = frame.locator('.group-ability-panel');
      await panel.locator('summary').press('Enter');
      const row = panel.locator('div').filter({ hasText: /2 ready · 1 recharging/ }).last();
      const fire = row.getByRole('button', { name: /^Fire next/ }).first();
      await fire.press('Enter');
      const receipt = await frame.evaluate(kind => groupUsers.map(u => {
        const s = u.abilityState(kind);
        return [s.active, s.cooldown];
      }), kind);
      assert(receipt[0][0] || receipt[0][1] > 0, JSON.stringify(receipt));
      assert.deepEqual(receipt.slice(1), [[false, 15], [false, 0]]);
      await page.setViewportSize({ width: 390, height: 844 });
      const bounds = await panel.boundingBox();
      assert(bounds.x >= 0 && bounds.x + bounds.width <= 391);
      assert.deepEqual(errors, []);
      console.log(`PASS Group abilities: ${kind}, exactly one activation among three users; narrow and keyboard checks`);
      return;
    }
    if (modern) {
      const receipt = await checkModern(page, frame, out);
      assert.deepEqual(errors, []);
      writeFileSync(join(out, 'run.json'), JSON.stringify({ pin, baseline, ...receipt }, null, 2));
      console.log(`PASS ${baseline ? 'before' : 'candidate'}: overview orders, formation drag and production readback`);
      return;
    }
    if (commands) {
      const report = await checkCommands(page, frame, out);
      assert.deepEqual(errors, []);
      writeFileSync(join(out, 'run.json'), JSON.stringify({ pin, baseline, ...report }, null, 2));
      console.log(`PASS ${baseline ? 'before' : 'candidate'}: mixed fleet, group recall, blocked drop and attack retry`);
      return;
    }
    const status = frame.locator('.space-showcase-readout');
    if (!baseline) assert.equal(await status.isVisible(), false, 'No empty alert over the field');
    const jump = await frame.evaluate(() => {
      const g = game,
        w = g.world,
        { type, at, step } = showcaseFixture;
      const why = g.command({ c: 'reinforce', type: type.name, ...at }).why;
      if (why) throw Error(why);
      const ship = w.units.find(u => u.type === type && u.player === g.human && u.hyper && !u.dead);
      if (!ship) throw Error('No real unit entered hyperspace');
      showcaseFixture.ship = ship;
      step(45);
      return { shown: ship.hyper?.shown, locked: !!g.controlsLocked, cinematic: !!g.cine.on };
    });
    assert.deepEqual(jump, { shown: true, locked: false, cinematic: false });
    if (!baseline && !orders) {
      await status.locator('strong').getByText('Hyperspace arrival', { exact: true }).waitFor();
      assert.match(await status.innerText(), /Star Destroyer/i);
      assert.equal(await status.evaluate(n => getComputedStyle(n).pointerEvents), 'none');
    }
    if (orders) {
      const report = await checkOrders(page, frame, out);
      assert.deepEqual(errors, []);
      writeFileSync(join(out, 'run.json'), JSON.stringify({ pin, baseline, ...report }, null, 2));
      console.log(`PASS ${baseline ? 'before' : 'candidate'}: two real waypoints and a clean replacement move`);
      return;
    }
    await page.screenshot({ path: join(out, 'arrival.png') });

    const hit = await frame.evaluate(() => {
      const g = game,
        { ship, target, hp, step } = showcaseFixture;
      step(110);
      if (ship.hyper) throw Error('Arrival did not complete');
      g.renderer.rig.x = 230;
      g.renderer.rig.y = 950;
      g.ui.select([ship]);
      g.command({ c: 'attack', u: [ship.id], t: target.id, hp: target.hardpoints.indexOf(hp) });
      const tracked = ship.targetHp === hp || ship.order?.hp === hp;
      let ticks = 0;
      for (; ticks < 420 && hp.alive; ticks++) step(1);
      return { tracked, ticks, destroyed: !hp.alive, targetAlive: !target.dead };
    });
    console.log('Hit:', JSON.stringify(hit));
    assert(
      hit.tracked && hit.destroyed && hit.targetAlive,
      'Player attack must target and disable a subsystem, not kill the whole cruiser'
    );
    if (!baseline) {
      await status.locator('strong').getByText('Enemy hardpoint down', { exact: true }).waitFor();
      assert.match(await status.innerText(), /Mon Calamari.*Engin/i);
      assert.equal(await frame.evaluate(() => game.ui.showcase.motion.matches), reducedMotion === 'reduce');
    }
    await page.screenshot({ path: join(out, 'hardpoint.png') });

    // Real pointer input accepts the next order while the callout is still on screen.
    if (!baseline) assert(await status.isVisible(), 'The hardpoint callout is still visible for the next order');
    const ground = await frame.evaluate(() => {
      const r = game.renderer;
      const p = r.project(-180, 450, 0, {});
      const box = r.dom.getBoundingClientRect();
      return { x: p.x + box.left, y: p.y + box.top };
    });
    const offset = await page.locator('#game').boundingBox();
    await page.mouse.click(ground.x + offset.x, ground.y + offset.y, { button: 'right' });
    const next = await frame.evaluate(() => ({ order: showcaseFixture.ship.order.kind, active: !game.controlsLocked }));
    assert.deepEqual(next, { order: 'move', active: true });
    if (!baseline) {
      await page.setViewportSize({ width: 390, height: 844 });
      await frame.waitForFunction(() => innerWidth === 390);
      const bounds = await status.evaluate(n => {
        const b = n.getBoundingClientRect();
        return b.width > 0 && b.left >= 0 && b.right <= innerWidth && n.scrollWidth <= n.clientWidth;
      });
      assert(bounds, 'Readout fits the narrow viewport');
      await page.screenshot({ path: join(out, 'narrow.png') });
      await status.waitFor({ state: 'hidden', timeout: 15000 });
    }
    assert.deepEqual(errors, []);
    writeFileSync(join(out, 'run.json'), JSON.stringify({ pin, hit, jump, next, baseline, checkout, reducedMotion }, null, 2));
    console.log(`PASS ${baseline ? 'before' : 'candidate'}: real reinforcement, hardpoint attack, and immediate move on ${map}`);
  } finally {
    await browser.close();
  }
}

async function checkModern(page, frame, out) {
  const formation = await frame.evaluate(async () => {
    const { w, p } = { w: game.world, p: game.human };
    const { type, at, target } = showcaseFixture;
    const { db } = await import('/js/gamedata.js');
    const { modelsForType, directState } = await import('/js/game/sim.js');
    const { preloadModels } = await import('/js/model.js');
    const escortType = db.type('Tartan_Patrol_Cruiser');
    const squadType = db.type('TIE_Fighter_Squadron');
    await preloadModels([...modelsForType(escortType), ...modelsForType(squadType)]);
    const cap = w.spawn(type, p, at.x, at.y, 0);
    const escort = w.spawn(escortType, p, -1160, 1280, 0);
    const flank = w.spawn(squadType, p, 350, 1750, 0);
    const visible = w.spawn(squadType, target.player, 1400, 1780, 0);
    const rig = game.renderer.rig;
    rig.x = -200;
    rig.y = 1350;
    rig.dist = rig.home.dist * 1.85;
    target.direct = directState();
    showcaseFixture.modern = { cap, escort, flank, visible, target };
    return [cap, escort, flank, visible, target].map(u => [u.type.name, u.x, u.y]);
  });
  const legend = frame.locator('.space-overview-key');
  const production = frame.locator('.space-production');
  const box = await page.locator('#game').boundingBox();
  const render = () => frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const screen = async (pos, unit) => {
    const p = await frame.evaluate(
      ([pos, unit]) => (unit ? game.ui.screenOf(showcaseFixture.modern[unit]) : game.renderer.project(...pos, {})),
      [pos, unit]
    );
    return [p.x + box.x, p.y + box.y];
  };
  const click = async (pos, button, unit) => {
    const at = await screen(pos, unit);
    await page.mouse.move(...at);
    await page.mouse.click(...at, { button });
  };
  await render();
  await click(null, 'left', 'flank');
  assert(await frame.evaluate(() => game.ui.selection[0] === showcaseFixture.modern.flank), 'Select the second group in the close view');
  await page.keyboard.press('Control+Digit2');
  assert(await frame.evaluate(() => game.ui.groups.get(2)?.includes(showcaseFixture.modern.flank)), 'Assign the second control group');
  await click(null, 'left', 'cap');
  await page.mouse.move(810, 390);
  for (let i = 0; i < 5; i++) {
    await page.mouse.wheel(0, 420);
    await render();
  }
  if (!baseline) await legend.waitFor({ state: 'visible' });
  else assert.equal(await legend.count(), 0);
  await frame.evaluate(() => {
    const { target, visible } = showcaseFixture.modern,
      w = game.world;
    w.fog = true;
    target.seenBy = 0;
    visible.fighters[0].seenBy |= game.human.bit;
  });
  await render();
  const markers = await frame.evaluate(() => {
    const { cap, flank, target, visible } = showcaseFixture.modern,
      u = game.ui;
    const has = x => x._iconFrame === u.overlayFrame;
    const p = u.screenOf(target);
    return {
      cap: has(cap),
      flank: has(flank),
      enemy: has(visible),
      hidden: has(target),
      hiddenPick: u.pick(p.x, p.y) === target,
      group: u.spaceOverview?.groups.get(flank) ?? null
    };
  });
  assert.equal(markers.hidden, false);
  assert.equal(markers.hiddenPick, false);
  if (!baseline) {
    assert.deepEqual(markers, { cap: true, flank: true, enemy: true, hidden: false, hiddenPick: false, group: 2 });
    const intel = await frame.evaluate(() => {
      const { visible, target } = showcaseFixture.modern;
      const u = game.ui,
        w = game.world;
      const before = u.contactMemory.records.get(visible.id);
      const fighter = visible.fighters[0];
      const original = [fighter.x, fighter.seenBy];
      fighter.x += 900;
      fighter.seenBy = 0;
      u.contactMemory.update(u, [visible, target]);
      const after = u.contactMemory.records.get(visible.id);
      const stale = [...u.contactMemory.stale(w.time, u.contactMemory.visible)];
      [fighter.x, fighter.seenBy] = original;
      return {
        before,
        after,
        stale: stale.some(p => p.x === before?.x && p.y === before?.y),
        neverSeen: !u.contactMemory.records.has(target.id)
      };
    });
    assert(intel.before && intel.stale && intel.neverSeen, JSON.stringify(intel));
    assert.deepEqual(intel.after, intel.before, 'The hidden unit did not update its old contact');
  }
  const flankScreen = await screen(null, 'flank');
  const hit = await frame.evaluate(
    ([x, y]) => ({ over: document.elementFromPoint(x, y)?.className, type: game.ui.pick(x, y)?.type.name }),
    flankScreen
  );
  await click(null, 'left', 'flank');
  assert(
    await frame.evaluate(() => game.ui.selection[0] === showcaseFixture.modern.flank),
    `Select the second group from its visible marker: ${JSON.stringify({ flankScreen, hit })}`
  );
  await click([330, 2300, 0], 'right');
  assert.equal(await frame.evaluate(() => showcaseFixture.modern.flank.order.kind), 'move');
  await page.screenshot({ path: join(out, 'tactical-overview.png') });
  await frame.evaluate(() => {
    const r = game.renderer.rig;
    Object.assign(r, r.home, { x: -290, y: 1250, dist: Math.min(r.home.dist * 1.7, 2600) });
    game.world.fog = false;
  });
  await render();
  if (!baseline) await legend.waitFor({ state: 'hidden' });
  assert(await frame.evaluate(() => game.ui.selection[0] === showcaseFixture.modern.flank), 'Zoom transition keeps selection');

  const sel = await frame.evaluate(() => {
    const { cap, escort } = showcaseFixture.modern;
    game.ui.select([cap, escort]);
    window.modernCommandLog = [];
    const command = game.command.bind(game);
    game.command = cmd => {
      modernCommandLog.push(cmd);
      return command(cmd);
    };
    return [cap.id, escort.id];
  });
  const from = await screen([-300, 1520, 0]);
  const to = await screen([450, 1860, 0]);
  await page.mouse.move(...from);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(...to, { steps: 10 });
  await frame.waitForFunction(() => game.ui.moveDrag?.on && game.ui.moveDrag.at?.length === 2);
  if (!baseline) await frame.getByText('Formation · 2 slots · Release to move', { exact: true }).waitFor();
  const preview = await frame.evaluate(async () => {
    const md = game.ui.moveDrag;
    const { formationOrders } = await import('/js/game/space-command-view.js');
    return { p: formationOrders(md, game.world), h: md.face, issued: modernCommandLog.length };
  });
  assert.deepEqual(
    preview.p.map(p => p[0]),
    sel
  );
  assert.equal(preview.issued, 0, 'Preview must not send a command');
  await page.screenshot({ path: join(out, 'formation-preview.png') });
  await page.mouse.up({ button: 'right' });
  const release = await frame.evaluate(() => modernCommandLog[0]);
  assert.equal(release.c, 'formmove');
  assert.deepEqual(release.p, preview.p);
  assert.equal(release.h, preview.h);
  if (!baseline) await frame.locator('.space-formation-readout').waitFor({ state: 'hidden' });

  const build = await frame.evaluate(async () => {
    const w = game.world,
      p = game.human,
      b = p.station;
    const { db } = await import('/js/gamedata.js');
    const type =
      w.buildOptions(b, p).find(t => t.name === 'TIE_Interceptor_Squadron' && !w.cantBuild(b, t, p)) ||
      w.buildOptions(b, p).find(t => !w.cantBuild(b, t, p) && t.has('Squadron_Units'));
    if (!type) throw Error('The stock opening station must have an affordable squadron');
    game.command({ c: 'build', b: b.id, type: type.name, n: 2 });
    const q = w.queuesOf(b, p).find(([, list]) => list[0]?.type === type)?.[1];
    if (q?.length !== 2) throw Error('The two real construction orders were not accepted');
    p.credits = 0; // fixture starting condition for the credit-blocked state
    return { name: db.t(type.str('Text_ID')), selected: game.ui.selection.map(s => s.id), n: q.length };
  });
  assert.deepEqual(build.selected, sel, 'The station was never selected');
  if (!baseline) {
    const summary = production.locator('summary');
    await production.getByText('Production · 1 building · 1 queued · 1 in reserve', { exact: true }).waitFor();
    await summary.press('Enter');
    await production.getByText(`${build.name} · queued`, { exact: true }).waitFor();
    assert.match(await production.innerText(), /Star Destroyer/i);
    assert.match(await production.innerText(), /· credits/);
    await page.screenshot({ path: join(out, 'production.png') });
    await frame.evaluate(() => showcaseFixture.step(40));
    await production.getByText(new RegExp(`${build.name} · [1-9]\\d*%`)).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await frame.waitForFunction(() => innerWidth === 390);
    assert(await production.evaluate(n => n.getBoundingClientRect().right <= innerWidth));
    await page.screenshot({ path: join(out, 'production-narrow.png') });
  } else assert.equal(await production.count(), 0);
  if (!baseline) {
    const events = await frame.evaluate(async () => {
      const { recordTurningPoint } = await import('/js/game/battle-timeline.js');
      const { cap, target } = showcaseFixture.modern;
      const w = game.world,
        me = game.human,
        out = [];
      w.fog = false;
      w.onTurningPoint = (kind, u, source, part) => recordTurningPoint(out, kind, u, source, part, me, s => w.viewerSees(s), 330);
      try {
        cap.shield = 1;
        cap.shieldDownTimer = 0;
        w.damage(cap, 100, { damageType: 'Damage_Default', attacker: target.player, from: target, hull: false });
        const engine = cap.hardpoints.find(h => h.destroyable && h.alive && h.kind.includes('ENGINE'));
        if (!engine) throw Error('Star Destroyer engine fixture unavailable');
        engine.health = 1;
        w.damage(cap, 100, { damageType: 'Damage_Default', attacker: target.player, from: target, hp: engine, shields: false });
        w.kill(cap, target.player, target);
      } finally {
        delete w.onTurningPoint;
      }
      return out;
    });
    assert.deepEqual(
      events.map(e => e.kind),
      ['shields', 'hardpoint', 'lost']
    );
    assert(
      events.every(e => /Calamari/i.test(e.source)),
      JSON.stringify(events)
    );
  }
  return { formation, markers, preview, release, build };
}

async function checkCommands(page, frame, out) {
  const panel = frame.locator('.space-fleet-panel');
  const feedback = frame.locator('.space-command-feedback');
  assert.equal(await panel.count(), baseline ? 0 : 1, 'Candidate not mounted? Try --checkout.');
  const render = () => frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const box = await page.locator('#game').boundingBox();
  const point = async ([x, y, z = 0]) => {
    const p = await frame.evaluate(([x, y, z]) => game.renderer.project(x, y, z, {}), [x, y, z]);
    return [box.x + p.x, box.y + p.y];
  };
  const onField = async (world, button = 'left') => {
    const at = await point(world);
    await page.mouse.move(...at);
    await page.mouse.click(...at, { button });
  };
  const p = await frame.evaluate(() => {
    const { target, at } = showcaseFixture;
    game.renderer.rig.x = -250;
    game.renderer.rig.y = 1080;
    return { blocked: [target.x, target.y], clear: [at.x, at.y] };
  });
  if (!baseline) await frame.evaluate(async () => {
    const { db } = await import('/js/gamedata.js');
    const { modelsForType } = await import('/js/game/sim.js');
    const { preloadModels } = await import('/js/model.js');
    const type = db.type('Tartan_Patrol_Cruiser');
    await preloadModels([...modelsForType(type)]);
    const guard = game.world.spawn(type, game.human, -1230, 1860, 0);
    showcaseFixture.guard = guard;
    game.ui.select([guard]);
  });
  await render();
  await frame.locator('[data-component="B_REINFORCEMENT"]:visible').click();
  await frame.locator('#reinforceWin .rslot').first().press('Enter');
  await frame.waitForFunction(() => !!game.ui.placing);
  const order = frame.getByRole('button', { name: /^Guard .+ on arrival$/ });
  if (!baseline) {
    assert.equal(await order.getAttribute('aria-pressed'), 'false');
    await order.click();
    assert.equal(await order.getAttribute('aria-pressed'), 'true');
  }
  await onField(p.blocked);
  const rejection = await frame.evaluate(() => {
    const { type } = showcaseFixture;
    return {
      why: game.ui.placing?.why,
      count: game.human.reinforcements.filter(t => t === type).length,
      active: !!game.ui.placing,
      ships: game.world.units.filter(u => !u.dead && u.type === type).length
    };
  });
  console.log('Drop rejection:', JSON.stringify(rejection));
  assert(rejection.active && rejection.why && rejection.count === 1 && rejection.ships === 0);
  if (!baseline) {
    await feedback.getByText('Drop blocked', { exact: true }).waitFor();
    assert.match(await feedback.innerText(), /Find room|Move the drop marker|Choose an area/);
    assert.equal(await feedback.evaluate(n => getComputedStyle(n).pointerEvents), 'none');
    assert(
      await feedback.evaluate(n => {
        const a = n.getBoundingClientRect(),
          b = document.querySelector('#reinforceWin').getBoundingClientRect();
        return a.left >= b.right || a.top >= b.bottom || a.right <= b.left || a.bottom <= b.top;
      }),
      'Feedback panel leaves the native reserve tray readable'
    );
  } else await frame.locator('#messages .bad').getByText(rejection.why, { exact: true }).waitFor();
  await page.screenshot({ path: join(out, 'drop-blocked.png') });
  await page.mouse.move(...(await point(p.clear)));
  if (!baseline) await feedback.getByText('Valid drop location', { exact: true }).waitFor();
  await onField(p.clear);
  const fleet = await frame.evaluate(async () => {
    const { type, step } = showcaseFixture;
    const { db } = await import('/js/gamedata.js');
    const { modelsForType } = await import('/js/game/sim.js');
    const { preloadModels } = await import('/js/model.js');
    const w = game.world,
      me = game.human;
    const ship = w.units.find(u => !u.dead && u.type === type && u.player === me);
    if (!ship || game.ui.placing || me.reinforcements.includes(type)) throw Error('Valid retry did not place exactly one reserved ship');
    const guard = showcaseFixture.guard;
    if (guard && (ship.order.kind !== 'guard' || ship.order.target !== guard)) throw Error('Deployment did not carry the initial guard order');
    step(155);
    if (guard && (ship.hyper || ship.order.kind !== 'guard' || ship.order.target !== guard)) throw Error('Guard order not active on arrival');
    if (guard) w.removeUnit(guard);
    const types = ['TIE_Fighter_Squadron', 'Tartan_Patrol_Cruiser'].map(n => db.type(n));
    await preloadModels(types.flatMap(t => [...modelsForType(t)]));
    const squad = w.spawn(types[0], me, -120, 1380, 0);
    const escort = w.spawn(types[1], me, -1250, 1510, 0);
    const roster = [ship, squad, escort];
    showcaseFixture.commandFleet = roster;
    game.renderer.rig.x = -320;
    game.renderer.rig.y = 1150;
    return roster.map(u => ({ id: u.id, type: u.type.name, x: u.x, y: u.y, z: u.z || 0 }));
  });
  console.log('Fleet:', JSON.stringify(fleet));
  if (!baseline) await feedback.waitFor({ state: 'hidden' });
  if (await frame.locator('#reinforceWin').isVisible()) await page.keyboard.press('KeyN');
  await render();
  const rect = await frame.evaluate(() => {
    const pts = showcaseFixture.commandFleet.map(u => game.ui.screenOf(u));
    return [
      Math.min(...pts.map(p => p.x)) - 18,
      Math.min(...pts.map(p => p.y)) - 18,
      Math.max(...pts.map(p => p.x)) + 18,
      Math.max(...pts.map(p => p.y)) + 18
    ];
  });
  await page.mouse.move(box.x + rect[0], box.y + rect[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + rect[2], box.y + rect[3], { steps: 8 });
  await page.mouse.up();
  const selection = () => frame.evaluate(() => game.ui.selection.map(u => u.id).sort((a, b) => a - b));
  const ids = fleet.map(u => u.id).sort((a, b) => a - b);
  assert.deepEqual(await selection(), ids, 'Drag selects the three fleet roles');
  await page.keyboard.press('Control+Digit1');
  const group = panel.getByRole('button', { name: /^Group 1:/ });
  if (!baseline) {
    await group.waitFor();
    assert.match(await group.getAttribute('aria-label'), /Star Destroyer/);
    assert.match(await group.getAttribute('aria-label'), /TIE/);
    assert.match(await group.getAttribute('aria-label'), /Tartan/);
  }
  await page.screenshot({ path: join(out, 'fleet.png') });
  if (!baseline) {
    for (const [i, role] of ['Capital ships', 'Fighters', 'Escorts'].entries()) {
      const filter = panel.getByRole('button', { name: `${role} · 1`, exact: true });
      await filter.press('Enter');
      assert.deepEqual(await selection(), [fleet[i].id]);
      assert.equal(await frame.evaluate(() => document.activeElement === game.renderer.dom), true);
      await group.click();
      assert.deepEqual(await selection(), ids);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await frame.waitForFunction(() => game.renderer.width === 390);
    assert(
      await panel.evaluate(n => {
        const b = n.getBoundingClientRect();
        return b.width > 0 && b.left >= 0 && b.right <= innerWidth && n.scrollWidth <= n.clientWidth;
      })
    );
    await page.screenshot({ path: join(out, 'fleet-narrow.png') });
    await page.setViewportSize({ width: 1440, height: 900 });
    await frame.waitForFunction(() => game.renderer.width === 1440);
  }
  await onField([-480, 1850]);
  assert.deepEqual(await selection(), []);
  await page.keyboard.press('Digit1');
  assert.deepEqual(await selection(), ids, 'Original keyboard recall still works');
  if (!baseline) await panel.getByRole('button', { name: 'Capital ships · 1', exact: true }).click();
  else await onField([fleet[0].x, fleet[0].y, fleet[0].z]);
  assert.deepEqual(await selection(), [fleet[0].id]);
  await page.keyboard.press('KeyT');
  assert.equal(await frame.evaluate(() => game.ui.armed), 'attack');
  await onField([-480, 1850], 'right');
  assert.equal(await frame.evaluate(() => game.ui.armed), 'attack');
  if (!baseline) {
    await feedback.getByText('Attack needs a target', { exact: true }).waitFor();
    assert.match(await feedback.innerText(), /Right-click a visible enemy.*Esc to cancel/);
  }
  await page.screenshot({ path: join(out, 'attack-rejected.png') });
  const enemy = await frame.evaluate(() => {
    const u = showcaseFixture.target;
    return [u.x, u.y, u.z + u.height * 0.4];
  });
  await onField(enemy, 'right');
  const attack = await frame.evaluate(() => {
    const [ship] = showcaseFixture.commandFleet;
    return { armed: game.ui.armed, kind: ship.order.kind, target: ship.order.target === showcaseFixture.target };
  });
  assert.deepEqual(attack, { armed: null, kind: 'attack', target: true });
  if (!baseline) await feedback.waitFor({ state: 'hidden' });
  return { fleet, rejection, attack };
}

async function checkOrders(page, frame, out) {
  const ship = await frame.evaluate(() => {
    const { ship, step } = showcaseFixture;
    step(110);
    if (ship.hyper) throw Error('Fixture ship did not land');
    const rig = game.renderer.rig;
    rig.x = -220;
    rig.y = 1400;
    return [ship.id, ship.x, ship.y, ship.z];
  });
  // Give the real camera and world model a frame to publish the new position.
  await frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const clickAt = async ([x, y, z = 0], button) => {
    const p = await frame.evaluate(([x, y, z]) => game.renderer.project(x, y, z, {}), [x, y, z]);
    const offset = await page.locator('#game').boundingBox();
    const at = { x: p.x + offset.x, y: p.y + offset.y };
    await page.mouse.move(at.x, at.y);
    await page.mouse.click(at.x, at.y, { button });
  };
  const snapshot = () =>
    frame.evaluate(() => {
      const s = showcaseFixture.ship;
      const point = o => [Math.round(o.x), Math.round(o.y)];
      return { kind: s.order.kind, active: point(s.order), queue: (s.queue || []).map(point), selected: game.ui.selection.map(u => u.id) };
    });
  const near = (p, q) => assert(Math.hypot(p[0] - q[0], p[1] - q[1]) < 8, `${p} must be near ${q}`);
  const hud = frame.locator('.space-order-readout');
  const [active, first, second, replace] = [
    [-380, 1400],
    [-100, 1880],
    [690, 1420],
    [180, 1260]
  ];
  await clickAt(ship.slice(1), 'left');
  assert.deepEqual((await snapshot()).selected, [ship[0]], 'Real field click selects the fixture ship');
  if (!baseline) assert.equal(await hud.isVisible(), false, 'No movement card for a resting ship');
  await clickAt(active, 'right');
  if (!baseline) {
    await hud.getByText('Now: Move · 0 queued', { exact: true }).waitFor();
    assert.match(await hud.innerText(), /right-click to replace/i);
  }
  await page.keyboard.down('Shift');
  try {
    if (!baseline) await hud.getByText('Right-click empty space to add a waypoint.', { exact: true }).waitFor();
    await clickAt(first, 'right');
  } finally {
    await page.keyboard.up('Shift');
  }
  const waypointButton = frame.locator('[data-component="C_BUTTON03"]:visible');
  await waypointButton.click();
  if (!baseline) await hud.getByText('Waypoint mode: left-click to add. Esc to exit.', { exact: true }).waitFor();
  await clickAt(second, 'left');
  await page.keyboard.press('Escape');
  assert.equal(await frame.evaluate(() => game.ui.armed), null);
  if (!baseline) await hud.getByText('Now: Move · 2 queued', { exact: true }).waitFor();
  const queued = await snapshot();
  assert.equal(queued.kind, 'move');
  near(queued.active, active);
  assert.equal(queued.queue.length, 2);
  queued.queue.forEach((p, i) => near(p, [first, second][i]));
  // Observe the labels the actual battle overlay paints, not just strings in the DOM.
  const labels = () =>
    frame.evaluate(async () => {
      const r = game.renderer,
        ctx = r.ctx,
        fill = ctx.fillText,
        seen = new Set();
      ctx.fillText = function (text, ...args) {
        if (text === 'NOW' || text === '1' || text === '2') seen.add(text);
        fill.call(this, text, ...args);
      };
      try {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      } finally {
        delete ctx.fillText;
      }
      return [...seen].sort((a, b) => (a === 'NOW' ? 0 : +a) - (b === 'NOW' ? 0 : +b));
    });
  const drawn = await labels();
  assert.deepEqual(drawn, baseline ? [] : ['NOW', '1', '2']);
  await page.screenshot({ path: join(out, 'waypoints.png') });
  if (!baseline) {
    await page.setViewportSize({ width: 390, height: 844 });
    await frame.waitForFunction(() => innerWidth === 390);
    assert(
      await hud.evaluate(n => {
        const b = n.getBoundingClientRect();
        return (
          b.width > 0 &&
          b.left >= 0 &&
          b.right <= innerWidth &&
          n.scrollWidth <= n.clientWidth &&
          getComputedStyle(n).pointerEvents === 'none'
        );
      }),
      'Readout fits the narrow viewport and does not capture clicks'
    );
    await page.screenshot({ path: join(out, 'waypoints-narrow.png') });
    await page.setViewportSize({ width: 1440, height: 900 });
    await frame.waitForFunction(() => game.renderer.width === 1440);
  }
  await clickAt(replace, 'right');
  const replaced = await snapshot();
  near(replaced.active, replace);
  assert.deepEqual(replaced.queue, []);
  if (!baseline) {
    await hud.getByText('Now: Move · 0 queued', { exact: true }).waitFor();
    assert.deepEqual(await labels(), ['NOW']);
    await page.screenshot({ path: join(out, 'replaced.png') });
    // A click on empty space clears selection and its route readout.
    await clickAt(first, 'left');
    await hud.waitFor({ state: 'hidden' });
  }
  return { ship, queued, drawn, replaced };
}

run().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
