// Real pointer input against the mounted stock FoC game with the space worker.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

const map = '_MP_SPACE_KUAT.TED';
const bomber = 'Y-Wing_Squadron';
const ship = 'Star_Destroyer';
async function run(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await useCheckout(page, { fiber: true });
  await page.goto('http://127.0.0.1:8590/', { waitUntil: 'domcontentloaded' });
  const ui = page.frameLocator('#game');
  const play = ui.locator('[data-id="TITLE_PLAY"]:visible');
  await play.waitFor();
  const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
  await frame.evaluate(async ({ bomber, ship }) => {
    const { instantRoster, shipsOf, INSTANT_BUDGET_MAX: budget } = await import('/js/game/instantbattle.js');
    const players = ['Rebel', 'Empire'].map((faction, team) => {
      const name = team ? ship : bomber;
      const row = instantRoster(faction).find(r => shipsOf(r.type).some(t => t.name === name));
      if (!row) throw Error(`Missing stock roster entry ${name}`);
      return { faction, team, budget, army: [row.name], kind: team ? 'medium' : 'you', color: team ? '#ff4444' : '#4488ff' };
    });
    localStorage.setItem('swr-instant-setup', JSON.stringify({ turn: Math.PI, budget, players }));
  }, { bomber, ship });
  await play.click();
  await ui.locator('[data-id="IDC_INSTANT_BATTLE_BUTTON"]:visible').click();
  const board = ui.locator('.op-setup[data-profile="stock"]');
  await board.getByRole('searchbox', { name: 'Search battlefields' }).fill('Kuat space');
  await board.locator(`[data-source="stock"][data-domain="space"][data-file="${map}" i]`).click();
  await board.locator('.op-go:enabled').click();
  const wait = (fn, arg, timeout = 10000) => frame.waitForFunction(fn, arg, { timeout }).then(h => h.jsonValue());
  await wait(() => window.game?.setup.instant && game.mirror?.ready && game.mirror.stats.records > 0 && game.renderer.renderer.fiberFrames > 1 &&
    !game.warming && !game.controlsLocked && !document.querySelector('.battle-plate') && document.querySelector('#loading.hidden'), null, 90000);
  await wait(({ bomber, ship }) => game.world.squads.some(q => !q.dead && !q.hyper && q.player === game.human && q.type.name === bomber) &&
    game.world.units.some(u => !u.dead && !u.hyper && u.player.team !== game.human.team && u.type.name === ship), { bomber, ship }, 30000);
  const setup = await frame.evaluate(async ({ bomber, ship, map }) => {
    const { edition } = await import('/js/edition.js');
    const { loadContent } = await import('/js/content.js');
    const g = game, w = g.world, ui = g.ui;
    const wing = w.squads.find(q => !q.dead && q.player === g.human && q.type.name === bomber);
    const hull = w.units.find(u => !u.dead && u.player.team !== g.human.team && u.type.name === ship);
    if (edition() !== 'foc' || (await loadContent()).mods.length || g.setup.mapFile.toUpperCase() !== map || !wing || !hull)
      throw Error(`Stock fixture changed (wing=${!!wing}, ship=${!!hull})`);
    const index = hull.hardpoints.findIndex(h => h.kind === 'HARD_POINT_SHIELD_GENERATOR' && h.alive && h.targetable && h.destroyable);
    if (index < 0) throw Error('No targetable stock shield-generator hardpoint');
    // A stable view for the click; don't modify the worker's positions or orders.
    ui.following = null;
    g.cine.stop();
    if (!g.paused) g.togglePause(false);
    g.noSave = true;
    const sent = [], command = g.command;
    g.command = function (op) { sent.push(op); return command.call(this, op); };
    window.hardpointFixture = { wing, hull, index, sent };
    return { index, name: hull.hardpoints[index].def.name, rule: g.mirror.battlePhysicsRule };
  }, { bomber, ship, map });
  console.log('Mounted stock Kuat', setup);
  const host = await page.locator('#game').boundingBox();
  assert(host, 'mounted play frame not visible');
  const mouse = (p, button) => page.mouse.click(host.x + p.x, host.y + p.y, { button });
  const centre = name => frame.evaluate(name => {
    const u = hardpointFixture[name], rig = game.renderer.rig;
    rig.x = u.x;
    rig.y = u.y;
    rig.dist = name === 'hull' ? 1550 : 1800;
    rig.apply(0);
  }, name);
  await centre('wing');
  const pick = await wait(() => {
    const { wing } = hardpointFixture, ui = game.ui;
    const p = ui.screenOf(wing);
    return !p.behind && ui.pick(p.x, p.y) === wing && document.elementFromPoint(p.x, p.y) === ui.r.dom && p;
  });
  await mouse(pick, 'left');
  await wait(() => game.ui.selection.length === 1 && game.ui.selection[0] === hardpointFixture.wing).catch(async e => {
    console.error(await frame.evaluate(() => ({ selected: game.ui.selection.map(x => x.type.name), mouse: game.ui.mouse, cine: game.cine.on, armed: game.ui.armed, paused: game.paused })));
    throw e;
  });
  await centre('hull');
  const hullCentre = await wait(() => {
    const { hull } = hardpointFixture, ui = game.ui;
    const p = ui.screenOf(hull);
    return !p.behind && ui.pick(p.x, p.y) === hull && document.elementFromPoint(p.x, p.y) === ui.r.dom && p;
  });
  await page.mouse.move(host.x + hullCentre.x, host.y + hullCentre.y);
  await wait(() => game.ui.hover === hardpointFixture.hull);
  const aim = await wait(() => {
    const { hull, index } = hardpointFixture, ui = game.ui;
    const h = hull.hardpoints[index], at = h.worldPos({});
    const p = ui.r.project(at.x, at.y, at.z, {});
    return h.alive && !p.behind && document.elementFromPoint(p.x, p.y) === ui.r.dom && p;
  });
  await mouse(aim, 'right');
  const command = await frame.evaluate(() => {
    const { hull, sent } = hardpointFixture;
    return { sent: sent.at(-1), target: hull.id };
  });
  assert.equal(command.sent?.c, 'attack', 'click did not send an attack');
  assert.equal(command.sent.t, command.target, 'click did not target the Star Destroyer');
  assert.equal(command.sent.hp, setup.index, 'click targeted the hull or a different hardpoint');
  await frame.evaluate(() => { if (game.paused) game.togglePause(false); });
  const order = await wait(() => {
    const { wing, hull } = hardpointFixture;
    return wing.order.kind === 'attack' && wing.order.target === hull && { hp: wing.order.hp?.def.name ?? null };
  });
  assert.equal(order.hp, setup.name, 'worker mirror lost the clicked generator from the bomber attack order');

  const aimAway = await frame.evaluate(() => {
    const { hull } = hardpointFixture, ui = game.ui;
    const p = ui.screenOf(hull);
    return [p.x - 360, p.x + 360].map(x => ({ x, y: p.y })).find(o =>
      document.elementFromPoint(o.x, o.y) === ui.r.dom && !ui.pick(o.x, o.y) && !ui.amongHardpoints(hull, o.x, o.y));
  });
  assert(aimAway, 'No empty canvas point away from the hull');
  await page.mouse.move(host.x + aimAway.x, host.y + aimAway.y);
  await wait(() => !game.ui.hover);
  await frame.evaluate(() => {
    const fixture = window.hardpointFixture, ui = game.ui;
    const hp = fixture.hull.hardpoints[fixture.index], worldPos = hp.worldPos, draw = ui.drawOverlay;
    // drawHp projects the actual part on the HUD canvas, even when it is not hovered.
    hp.worldPos = function (out) {
      if (fixture.overlay && !ui.hover) fixture.drawn = true;
      return worldPos.call(this, out);
    };
    ui.drawOverlay = function (...args) {
      fixture.overlay = true;
      fixture.drawn = false;
      try { return draw.apply(this, args); } finally { fixture.overlay = false; }
    };
  });
  await wait(() => hardpointFixture.drawn && !game.ui.hover);
  await page.keyboard.press('x');
  await wait(() => hardpointFixture.wing.order.kind !== 'attack' && !hardpointFixture.drawn);
  assert.deepEqual(errors, [], 'Unexpected page errors');
  console.log(`PASS: clicked ${setup.name}; worker echoed the exact part, the marker stayed visible off-hover, and Stop cleared it`);
}

(async () => {
  const repeats = process.argv.includes('--once') ? 1 : 2;
  for (let i = 0; i < repeats; i++) {
    const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
    try { await run(browser); } finally { await browser.close(); }
  }
})().catch(e => { console.error(e); process.exitCode = 1; });