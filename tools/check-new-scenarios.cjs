const assert = require('node:assert/strict');
exports.check = async (frame, scenario) => {
  await frame.locator('.battle-plate').waitFor({ state: 'hidden', timeout: 30000 });
  if (scenario === 'practice') {
    const start = () =>
      frame.evaluate(() => ({
        seed: game.setup.seed,
        units: game.practice.units.map(u => [u.type.name, u.id, u.spawnX ?? u.x, u.spawnY ?? u.y]),
        noSave: game.noSave
      }));
    await frame.getByRole('button', { name: 'Reset matchup' }).waitFor();
    const before = await start();
    assert(before.noSave && before.seed);
    assert.deepEqual(
      before.units.map(u => u[0]),
      ['Star_Destroyer', 'Calamari_Cruiser']
    );
    await frame.evaluate(() => (game.practice.units[0].health /= 2));
    await frame.getByRole('button', { name: 'Reset matchup' }).click();
    await frame.waitForFunction(
      () =>
        window.game?.practice &&
        document.querySelector('#loading.hidden') &&
        game.practice.units[0].health === game.practice.units[0].maxHealth
    );
    const after = await start();
    assert.equal(after.seed, before.seed);
    assert.deepEqual(
      after.units.map(u => u.slice(0, 2)),
      before.units.map(u => u.slice(0, 2))
    );
    console.log('PASS Practice Range: chosen ships, seed and opening IDs restored; damage reset');
    return;
  }
  await frame.getByRole('checkbox', { name: 'Ground route preview' }).check();
  const r = await frame.evaluate(() => {
    const w = game.world,
      e = game.extract;
    if (!e) throw Error('Expected Capture & Extract on mounted Kuat');
    game.paused = true;
    const capturers = w.units.filter(u => u.captures && u.side === game.me && u.kind === 'INFANTRY' && !u.dead && !u.inside);
    const [u, escort] = capturers;
    const route = game.previewGroundRoute(u, e.core, performance.now());
    if (!route) throw Error('Native terrain preview did not run');
    const puts = (unit, p) => Object.assign(unit, { x: p.x, y: p.y });
    puts(u, e.core);
    game.stepEnd(0);
    const picked = e.carrier === u;
    w.hurt(u, 1e9, null);
    game.stepEnd(0);
    const dropped = !e.carrier && e.lost === u;
    puts(escort, e.core);
    game.stepEnd(0);
    puts(escort, e.home[game.me]);
    game.stepEnd(0);
    return { picked, dropped, delivered: e.winner === game.me && w.winner === game.myTeam, route: !!route.way };
  });
  assert.deepEqual(r, { picked: true, dropped: true, delivered: true, route: true });
  console.log(
    'PASS Capture & Extract: pickup, death drop, friendly recovery and extraction victory on Kuat. Terrain preview found a real route.'
  );
};
