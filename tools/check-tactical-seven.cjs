const assert = require('node:assert/strict');
exports.check = async (frame, kind) => {
  await frame.locator('.battle-plate').waitFor({ state: 'hidden', timeout: 30000 });
  if (kind === 'defender') {
    await frame.getByRole('button', { name: 'Begin battle', exact: true }).waitFor();
    const args = await frame.evaluate(() => {
      const g = game,
        w = g.world,
        s = g.defensePlan,
        first = [...s.allowed][0];
      g.ui.select([first]);
      return [first.id, w.time, g.paused];
    });
    assert.equal(args[1], 0);
    assert.equal(args[2], true);
    await frame.getByRole('button', { name: 'Place fallback', exact: true }).click();
    const receipt = await frame.evaluate(async () => {
      const g = game,
        s = g.defensePlan;
      const { placeDefense } = await import('/js/game/defender-deployment.js');
      const edge = placeDefense(g, { x: s.x + 500, y: s.y });
      let placed = false;
      for (const x of [-130, -90, -45, 45, 90, 130])
        for (const y of [-110, -70, 0, 70, 110]) if (!placed && placeDefense(g, { x: s.x + x, y: s.y + y })) placed = true;
      return { edge, placed, time: g.world.time, group: [...s.placed.values()][0] };
    });
    assert.deepEqual(receipt, { edge: false, placed: true, time: 0, group: 'fallback' });
    await frame.getByRole('button', { name: 'Begin battle', exact: true }).click();
    await frame.waitForFunction(() => !game.defensePlan && game.world.time > 0);
    console.log('PASS defender deployment: legal placement, outside-ring refusal, no world ticks until Begin battle');
    return;
  }
  if (kind === 'shieldbreaker') {
    const ground = await frame.evaluate(() => {
      const g = game,
        w = g.world;
      if (!g.shieldGround) throw Error('Expected ground generator instance');
      g.paused = true;
      const target = g.shieldGround.target,
        ground = target.type.name;
      w.time = 80;
      w.hurt(target, 1e9, null);
      if (!target.dead) throw Error('Damage did not disable the generator');
      setTimeout(() => g.stepEnd(0), 0);
      return ground;
    });
    await frame.waitForFunction(() => window.game?.shieldSpace && document.querySelector('#loading.hidden'), null, { timeout: 90000 });
    const orbit = await frame.evaluate(async () => {
      const g = game,
        w = g.world,
        s = g.shieldSpace;
      g.paused = true;
      const { spaceShieldStep } = await import('/js/game/shieldbreaker.js');
      const window = g.setup.shieldWindow;
      w.damage(s.target, 1e12, { damageType: 'Damage_Default', shields: false });
      spaceShieldStep(g);
      return { window, won: w.winner === g.human.team, map: g.setup.mapFile };
    });
    assert.match(ground, /POWER_GENERATOR/i);
    assert.deepEqual(orbit, { window: 80, won: true, map: '_MP_SPACE_KUAT.TED' });
    console.log(
      'PASS Shieldbreaker: Kuat generator death carries an 80-second window into the real orbital battle and wins on station destruction'
    );
    return;
  }
  await frame.evaluate(async () => {
    const g = game,
      w = g.world,
      p = g.human,
      { db } = await import('/js/gamedata.js');
    g.paused = true;
    const capital = w.spawn(db.type('Star_Destroyer'), p, -650, 900, 0),
      escort = w.spawn(db.type('Tartan_Patrol_Cruiser'), p, -400, 900, 0);
    if (!capital || !escort) throw Error('Expected native escortees');
    window.screenFixture = { capital, escort };
    g.ui.select([capital, escort]);
  });
  await frame.getByRole('button', { name: 'Screen capital ship', exact: true }).click();
  const receipt = await frame.evaluate(async () => {
    const g = game,
      w = g.world,
      { capital, escort } = screenFixture,
      { db } = await import('/js/gamedata.js');
    const foe = w.players.find(p => p.id >= 0 && p !== g.human);
    const launch = w.spawn(db.type('Calamari_Cruiser'), foe, -250, 900, 0);
    const projectile = [...db.types.values()].find(
      t => t.tag.toLowerCase() === 'projectile' && t.str('Projectile_Category').toUpperCase() === 'MISSILE'
    );
    if (!projectile) throw Error('Expected a stock guided torpedo or missile');
    w.launch(projectile, launch, capital, null, escort.x + 80, escort.y, escort.z, 'Damage_Default', 0);
    if (!w.projectiles.some(p => p.target === capital && p.homing)) throw Error('No real guided missile in flight');
    w.updateProjectiles(1 / 30);
    return {
      guard: escort.order.target === capital && escort.order.kind === 'guard',
      intercepted: !w.projectiles.some(p => p.target === capital && p.homing),
      cooling: escort.screenAt > w.time
    };
  });
  assert.deepEqual(receipt, { guard: true, intercepted: true, cooling: true });
  console.log('PASS Point Defense: a native mobile guard screened a launched missile before it reached its charge');
};
