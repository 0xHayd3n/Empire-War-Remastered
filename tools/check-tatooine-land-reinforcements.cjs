// Stock FoC reinforcement loop through mounted Universal. Only the clock and AI
// are controlled; selection, purchase, deployment and orders use real inputs.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { launch } = require('./check-tatooine-land-parity.cjs');

const point = [1734.7, 806.25], captureAt = [1734.7, 761.25], dropAt = [1649.7, 781.25];
const type = 'Imperial_Stormtrooper_Squad';
const squadSize = 9, companySize = 18;

async function run(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const frame = await launch(page, false);
  const ui = page.frameLocator('#game');
  const host = await page.locator('#game').boundingBox();
  const click = ({ x, y }, button = 'left') => page.mouse.click(host.x + x, host.y + y, { button });
  const wait = (fn, arg, timeout = 10000) => frame.waitForFunction(fn, arg, { timeout }).then(h => h.jsonValue());
  const start = await frame.evaluate(async ({ point, type }) => {
    const g = game, w = g.world;
    const { edition } = await import('/js/edition.js');
    const { loadContent } = await import('/js/content.js');
    const { seedSim } = await import('/js/game/simrandom.js');
    if (edition() !== 'foc' || (await loadContent()).mods.length || g.setup.mapFile.toUpperCase() !== '_MP_LAND_TATOOINE.TED' ||
        g.factions[g.me] !== 'Empire' || g.setup.net || g.setup.instant || w.shooter || !g.renderer.isFiberRenderer)
      throw Error('Expected mounted stock Empire FoC land skirmish on Tatooine (Fiber)');
    g.paused = true;
    w.aiSuspended = true;
    seedSim(20261202);
    const post = w.points.find(p => p.reinforce && Math.hypot(p.x - point[0], p.y - point[1]) < 1);
    const capturer = g.ownSquads().find(q => q.id === 20 && q.type.name === type);
    const barracks = w.units.find(u => u.side === g.me && u.type.name === 'E_Ground_Barracks');
    if (!post || post.side !== -1 || !capturer || !barracks || w.ready[g.me].length)
      throw Error('Stock opening units, neutral post, or empty reserve changed');
    return { side: g.me, cap: w.popCap(g.me), capturer: capturer.id, barracks: barracks.squad.id,
      home: [barracks.x, barracks.y], initial: w.squads.map(q => q.id), renderer: 'Fiber', rule: w.battlePhysicsRule };
  }, { point, type });

  const pan = async ([x, y]) => {
    await click(await frame.evaluate(([x, y]) => {
      const { playMin: lo, playMax: hi } = game.map, r = document.querySelector('#minimap').getBoundingClientRect();
      return { x: r.left + (x - lo[0]) / (hi[0] - lo[0]) * r.width, y: r.top + (hi[1] - y) / (hi[1] - lo[1]) * r.height };
    }, [x, y]));
    await wait(([x, y]) => Math.hypot(game.view.x - x, game.view.y - y) < 60, [x, y]);
  };
  const select = async id => {
    await click(await wait(id => {
      const g = game, q = g.world.squads.find(q => q.id === id);
      if (!q || g.controlsLocked || g.cine?.on) return false;
      for (const u of q.members) if (u && !u.dead && !u.inside) for (const dz of [6, 10, 15, 4]) {
        const { x, y, behind } = g.ui.screenOf({ x: u.x, y: u.y, z: u.z + dz });
        if (!behind && document.elementFromPoint(x, y) === g.renderer.domElement && g.unitAt(x, y)?.squad === q) return { x, y };
      }
      return false;
    }, id));
    await wait(id => game.ui.selection.length === 1 && game.ui.selection[0].id === id, id);
  };
  const ground = ([x, y]) => wait(([x, y]) => {
    const g = game, screen = g.ui.screenOf({ x, y, z: g.world.groundZ(x, y) });
    const hit = g.groundAt(screen.x, screen.y);
    return !screen.behind && hit && document.elementFromPoint(screen.x, screen.y) === g.renderer.domElement &&
      Math.hypot(x - hit.x, y - hit.y) < 12 ? { x: screen.x, y: screen.y } : false;
  }, [x, y]);
  const stepUntil = async (seconds, fn, arg, label) => {
    for (let n = 0; n < Math.ceil(seconds / 1.5); n++) {
      await frame.evaluate(() => {
        for (let i = 0; i < 45 && !game.world.spawnsPending; i++) game.world.update(1 / 30);
      });
      // Let the real model/company spawn complete before advancing further.
      await wait(() => !game.world.spawnsPending, null, 30000);
      const result = await frame.evaluate(fn, arg);
      if (result) return result;
    }
    assert.fail(label);
  };

  await select(start.capturer);
  await pan(captureAt);
  await click(await ground(captureAt), 'right');
  const cap = await stepUntil(66, point => {
    const w = game.world, p = w.points.find(p => p.reinforce && Math.hypot(p.x - point[0], p.y - point[1]) < 1);
    return p.side === game.me && w.popCap(game.me);
  }, point, 'Company did not capture the neutral point');
  assert(cap > start.cap, 'Captured point did not grant reinforcement capacity');

  await pan(start.home);
  await select(start.barracks);
  const slot = await wait(type => game.ui.bar.slots.find(s => s.item?.build?.name === type && s.el.offsetWidth)?.el.dataset.component || false, type);
  await ui.locator(`[data-component="${slot}"]:visible`).click();
  await stepUntil(30, type => game.world.ready[game.me].filter(t => t.name === type).length === 1, type, 'Barracks purchase did not reach reserve');
  await pan(captureAt);
  await ui.locator('[data-component="B_REINFORCEMENT"]:visible').click();
  const card = ui.locator('#reinforceWin .rslot[role="button"]');
  await card.waitFor();
  const drag = async (xy, valid) => {
    const landing = await ground(xy), box = await card.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(host.x + landing.x, host.y + landing.y, { steps: 12 });
    const preview = await wait(({ point, valid }) => {
      const g = game, ghost = g.ghosts?.[0];
      const ring = g.zones.some(z => z.visible && Math.hypot(z.position.x - point[0], z.position.y - point[1]) < 1);
      const tint = ghost?.mat.uniforms.tint.value.getHex();
      return ring && ghost?.holder.visible && tint === (valid ? 0x55ff77 : 0xff5544);
    }, { point, valid });
    assert(preview);
    await page.mouse.up();
  };
  await drag([1455, 806.25], false);
  assert(await frame.evaluate(type => {
    const w = game.world;
    return w.ready[game.me].filter(t => t.name === type).length === 1 && !w.transports.length && !game.ui.placing;
  }, type), 'Rejected drop spent the reserve, started a transport, or left placement armed');
  const count = () => frame.evaluate(type => game.world.ready[game.me].filter(t => t.name === type).length, type);
  const opener = ui.locator('[data-component="B_REINFORCEMENT"]:visible');
  const close = ui.locator('#reinforceWin .rclose');
  await card.press('Enter');
  assert(await frame.evaluate(() => !!game.ui.placing), 'reserve card should arm placement');
  await close.press('Enter');
  assert(await opener.evaluate(e => e === document.activeElement), 'closing via keyboard returns focus to the tray opener');
  assert(await frame.evaluate(() => !game.ui.placing && !game.ui.dragPlace && !game.ui.placeList), 'closing the tray must disarm placement');
  await click(await ground(dropAt));
  assert.equal(await count(), 1, 'a normal battlefield click cannot spend the reserve after Close');
  assert.equal(await frame.evaluate(() => game.world.transports.length), 0);
  await opener.click();
  await card.press('Enter');
  await opener.click();
  assert(await frame.evaluate(() => !game.ui.placing), 'toggling the tray shut must also cancel placement');
  await opener.click();
  await drag(dropAt, true);
  const pending = await wait(({ type, dropAt }) => {
    const w = game.world, t = w.transports.find(t => t.side === game.me && t.typeName === type);
    return !w.ready[game.me].length && t?.stage === 'land' && Math.hypot(t.x - dropAt[0], t.y - dropAt[1]) < 12 && t.pending?.id;
  }, { type, dropAt }, 30000);

  await page.keyboard.press('Control+a');
  const inboundSelection = await frame.evaluate(() => game.ui.selection.map(q => q.id));
  assert(inboundSelection.includes(start.capturer), 'Ctrl+A did not select the company already on the ground');
  assert(!inboundSelection.includes(pending), `Ctrl+A selected incoming company ${pending} before it landed`);

  const landed = await stepUntil(70, ({ initial, type, companySize }) => {
    const q = game.world.squads.filter(q => !initial.includes(q.id) && q.side === game.me && q.type.name === type && !q.arriving);
    const members = q.flatMap(q => q.members);
    return members.length === companySize && members.every(u => u && !u.dead && !u.inside) && q.map(q => q.id);
  }, { initial: start.initial, type, companySize }, 'Not all 18 purchased Stormtroopers disembarked');
  await page.keyboard.press('Control+a');
  const groundSelection = await frame.evaluate(() => game.ui.selection.map(q => q.id));
  assert(landed.every(id => groundSelection.includes(id)), 'Ctrl+A missed the disembarked squads');

  const id = landed[0];
  await select(id);
  const route = await frame.evaluate(id => {
    const w = game.world, q = w.squads.find(q => q.id === id), at = w.teamOf(q) || q.members[0];
    for (const [dx, dy] of [[-110, 0], [0, 110], [110, 0], [0, -110]]) {
      const x = at.x + dx, y = at.y + dy;
      if (w.clear(at.x, at.y, x, y, 1)) return { start: [at.x, at.y], goal: [x, y] };
    }
    return null;
  }, id);
  assert(route, 'No short open movement lane for landed company');
  await click(await ground(route.goal), 'right');
  await stepUntil(9, ({ id, route, squadSize }) => {
    const q = game.world.squads.find(q => q.id === id), at = game.world.teamOf(q) || q.members[0];
    return q.members.length === squadSize && Math.hypot(at.x - route.start[0], at.y - route.start[1]) >= 60;
  }, { id, route, squadSize }, 'Disembarked squad did not move on a new order');
  assert.deepEqual(errors, [], 'Unexpected page errors');
  console.log(`PASS: captured post, showed valid/invalid previews, dismissed placement without spending, called transport, excluded the inbound company from Ctrl+A, and moved a landed squad (${start.renderer}, rule ${start.rule}).`);
}

(async () => {
  for (let i = 0; i < 2; i++) {
    console.log(`Mounted Tatooine reinforcement route ${i + 1}/2`);
    const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
    try { await run(browser); } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
