const assert = require('node:assert/strict');
exports.checkDesk = async frame => {
  await frame.locator('.battle-plate').waitFor({ state: 'hidden', timeout: 30000 });
  await frame.evaluate(async () => {
    const g = game,
      w = g.world,
      { db } = await import('/js/gamedata.js'),
      { type } = showcaseFixture;
    g.paused = true;
    const ship = w.spawn(type, g.human, -780, 970, 0),
      scout = w.spawn(db.type('TIE_Fighter_Squadron'), g.human, -1000, 500, 0);
    const station = g.human.team.station;
    g.ui.select([ship, scout, station].filter(Boolean));
    window.commandDeskFixture = { ship, scout };
  });
  const panel = frame.locator('.tactical-desk');
  await panel.getByText('Tactical tools', { exact: true }).click();
  await panel.getByText('Move: 2 eligible · 1 skipped', { exact: true }).waitFor();
  await panel.getByLabel('Selection filter').selectOption('Capital ships');
  await panel.getByRole('button', { name: 'Apply filter' }).click();
  assert(await frame.evaluate(() => game.ui.selection.length === 1 && game.ui.selection[0] === commandDeskFixture.ship));
  await frame.evaluate(() => Object.assign(game.renderer.rig, { x: -450, y: 980, dist: 2350 }));
  await panel.getByRole('button', { name: 'Save view 1', exact: true }).click();
  await frame.evaluate(() => Object.assign(game.renderer.rig, { x: 800, y: -320, dist: 2000 }));
  await panel.getByRole('button', { name: 'Go to view 1', exact: true }).click();
  assert(
    await frame.evaluate(
      () => game.renderer.rig.x === -450 && game.renderer.rig.y === 980 && game.ui.selection[0] === commandDeskFixture.ship
    )
  );
  await panel.getByLabel('Formation pace').selectOption('50%');
  await frame.evaluate(() => {
    const g = game,
      { ship } = commandDeskFixture;
    g.command({ c: 'move', u: [ship.id], x: 600, y: 1300, ...g.ui.formationPace() });
    g.command({ c: 'move', u: [ship.id], x: 800, y: 1220, waypoint: true });
    g.command({ c: 'move', u: [ship.id], x: 910, y: 1440, waypoint: true });
    commandDeskFixture.current = ship.order;
  });
  assert.equal(await frame.evaluate(() => commandDeskFixture.ship.order.pace), 0.5);
  await panel.getByText('Edit queued waypoints', { exact: true }).click();
  const first = panel.locator('li').filter({ hasText: 'Waypoint 1' });
  await first.getByRole('button', { name: 'Relocate', exact: true }).click();
  const moved = await frame.evaluate(() => {
    const g = game,
      { ship } = commandDeskFixture;
    const before = ship.queue[0].x;
    g.ui.runArmed(g.renderer.width / 2, g.renderer.height / 2);
    g.ui.arm(null);
    return before !== ship.queue?.[0]?.x && ship.order === commandDeskFixture.current;
  });
  assert(moved, 'Relocation preserves the active order');
  await panel.locator('li').filter({ hasText: 'Waypoint 2' }).getByRole('button', { name: 'Remove', exact: true }).click();
  assert.equal(await frame.evaluate(() => commandDeskFixture.ship.queue.length), 1);
  await panel.getByLabel('Weapon range overlay').check();
  const drawn = await frame.evaluate(() => {
    const g = game,
      ctx = document.createElement('canvas').getContext('2d');
    let strokes = 0;
    const draw = ctx.stroke.bind(ctx);
    ctx.stroke = () => {
      strokes++;
      draw();
    };
    g.ui.tacticalDesk.draw(ctx, g.renderer);
    return strokes;
  });
  assert(drawn > 0);
  await panel.getByText('Ability watchlist', { exact: true }).click();
  await frame.evaluate(async () => {
    const g = game,
      { db } = await import('/js/gamedata.js');
    const cruiser = g.world.spawn(db.type('Calamari_Cruiser'), g.human, -480, 250, 0);
    const ability = cruiser.abilityState('DEFEND');
    if (!ability) throw Error('Calamari defense ability missing');
    ability.cooldown = 10;
    window.deskAbility = ability;
    g.ui.select([cruiser]);
  });
  await panel.getByLabel('Ability to watch').selectOption('DEFEND');
  await panel.getByRole('button', { name: 'Pin ability', exact: true }).click();
  await panel.getByText(/: cooling/).waitFor();
  await frame.evaluate(() => {
    game.ui.select([]);
    deskAbility.cooldown = 0;
  });
  await panel.getByText(/: ready/).waitFor();
  await frame.evaluate(() => {
    const w = game.world;
    w.storyBlips = new Map([
      ['fixture known', { x: 403, y: 512 }],
      ['fixture hidden', { x: 615, y: 811 }]
    ]);
    w.viewFogged = (x, y) => x === 615 && y === 811;
  });
  await panel.getByText('Objective jump list', { exact: true }).click();
  const safe = panel.getByRole('button', { name: /Jump to Story marker · fixture known/ });
  await safe.waitFor();
  assert.equal(await panel.getByRole('button', { name: /fixture hidden/ }).count(), 0);
  await panel.getByRole('button', { name: /Pin Story marker · fixture known/ }).click();
  await safe.click();
  assert(await frame.evaluate(() => game.renderer.rig.x === 403 && game.renderer.rig.y === 512));
  await panel.getByText('Minimap layers', { exact: true }).click();
  await panel.getByLabel('Objectives', { exact: true }).uncheck();
  await panel.getByLabel('Friendly orders', { exact: true }).check();
  await panel.getByLabel('Last-known contacts', { exact: true }).check();
  const mode = await frame.evaluate(() => ({ layers: game.ui.tacticalDesk.layers, fog: game.world.fog }));
  assert.deepEqual(mode.layers, { objectives: false, orders: true, contacts: true, zones: false });
  assert.equal(mode.fog, false);
  console.log(
    'PASS tactical tools: mixed selection, camera, formation pace, live waypoint edit, weapon overlay, tracked cooldown, objective fog gate and minimap toggles'
  );
};
exports.checkLand = async frame => {
  await frame.locator('.battle-plate').waitFor({ state: 'hidden', timeout: 30000 });
  const panel = frame.locator('.tactical-desk');
  await panel.getByText('Tactical tools', { exact: true }).click();
  await frame.evaluate(() => {
    const g = game,
      w = g.world;
    const u = w.units.find(u => u.side === g.me && !u.dead && u.kind === 'INFANTRY');
    if (!u) throw Error('Expected stock infantry');
    g.paused = true;
    g.following = null;
    g.ui.select([u.squad]);
    Object.assign(g.view, { x: u.x + 40, y: u.y, dist: 270 });
    window.landDeskUnit = u;
  });
  await panel.getByLabel('Clear foliage in front of selection').check();
  const sample = await frame.evaluate(async () => {
    const { lighting } = await import('/js/model.js'),
      { gfx } = await import('/js/gfx.js');
    const g = game,
      R = g.gpuOn ? g.gpu : g.renderer,
      u = landDeskUnit;
    gfx.canopyFade = 0;
    const hits = [];
    for (const method of ['render', 'renderWithBackdrop'])
      if (R[method]) {
        const orig = R[method];
        R[method] = function (...args) {
          if (lighting.canopyView.value.w > 0) hits.push(lighting.canopyCenter.value.toArray());
          return orig.apply(this, args);
        };
      }
    await new Promise(resolve => setTimeout(resolve, 600));
    const restored = lighting.canopyView.value.w === 0 && lighting.canopyCenter.value.lengthSq() === 0;
    return { hits, restored, select: g.ui.selection.includes(u.squad), backend: g.gpuOn ? 'WebGPU' : 'WebGL' };
  });
  assert(
    sample.hits.some(p => p.every(Number.isFinite) && p.some(x => Math.abs(x) > 0.01)),
    JSON.stringify(sample)
  );
  assert(sample.restored && sample.select);
  await panel.getByLabel('Clear foliage in front of selection').uncheck();
  await panel.getByText('Minimap layers', { exact: true }).click();
  await panel.getByLabel('Reinforcement points', { exact: true }).check();
  assert(await frame.evaluate(() => game.ui.tacticalDesk.layers.zones));
  console.log(
    `PASS land tactical tools: ${sample.backend} main pass targets selected unit; fade uniforms reset after draw; native selection retained`
  );
};
