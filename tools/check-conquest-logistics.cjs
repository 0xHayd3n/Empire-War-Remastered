const assert = require('node:assert/strict');
exports.checkLogistics = async (run, ui) => {
  await run.evaluate(async () => {
    const g = game.galaxy;
    const { suppliedWorlds } = await import('/js/game/conquest-logistics.js');
    const open = suppliedWorlds(g),
      home = g.universalRules.supply.home;
    if (!g.universalRules.orbit || !open.has(home)) throw Error('Expected active logistics rules and supplied home');
    game.select(home);
    await game.galacticLog.show(0);
  });
  await ui.getByRole('button', { name: /Fleet blueprint · Plan a roster/ }).click();
  await ui
    .getByRole('button', { name: /^Add: / })
    .first()
    .click();
  const preview = await run.evaluate(async () => {
    const { blueprintRows } = await import('/js/game/fleetblueprints.js');
    const g = game.galaxy,
      v = game.galacticLog.blueprintView;
    return blueprintRows(
      g,
      v,
      'test',
      () => {},
      () => {},
      game.selected
    ).map(r => r.text);
  });
  assert(preview.some(t => t.includes('Estimated credits') && t.includes('No orders placed')));
  await ui.getByRole('button', { name: 'Save fleet blueprint' }).click();
  await run.waitForFunction(() => game.galacticLog.blueprintView?.notice === 'Saved to this browser.');
  await ui.getByRole('button', { name: 'Close fleet blueprint' }).click();
  await ui.getByRole('button', { name: /Fleet blueprint · Plan a roster/ }).click();
  assert.equal(await run.evaluate(() => game.galacticLog.blueprintView.ships.length), 1);
  await ui.getByRole('button', { name: 'Close fleet blueprint' }).click();
  const rates = await run.evaluate(async () => {
    const g = game.galaxy;
    const { db } = await import('/js/gamedata.js');
    const { stepProduction } = await import('/js/game/galacticproduction.js');
    const { supplyReadout } = await import('/js/game/conquest-logistics.js');
    const p = g.planets[g.universalRules.supply.home];
    // Use the native production clock against an actual fleet unit without completing a purchase.
    const { forceKind } = await import('/js/game/galaxy.js');
    const t = db.type('Corellian_Corvette');
    if (forceKind(t) !== 'starship') throw Error(`Expected native ship record, got ${forceKind(t)}`);
    const old = [p.station, p.stationOwner];
    p.station ||= db.type('Rebel_Star_Base_1');
    p.stationOwner = g.active;
    const q = { type: t, left: 100, owner: g.active };
    p.production.space.unshift(q);
    const held = supplyReadout(g, p.index);
    stepProduction(g, 10);
    const connected = q.left;
    const root = g.universalRules.supply.home;
    g.universalRules.supply.home = g.planets.find(p => p.owner === 'Empire').index;
    stepProduction(g, 10);
    const cut = q.left;
    const cutText = supplyReadout(g, p.index);
    g.universalRules.supply.home = root;
    stepProduction(g, 10);
    const restored = q.left;
    p.production.space.shift();
    [p.station, p.stationOwner] = old;
    return { connected, cut, restored, held: /connected/.test(held), label: /Supply cut/.test(cutText) };
  });
  assert.deepEqual(rates, { connected: 90, cut: 85, restored: 75, held: true, label: true });
  await run.evaluate(async () => {
    game.galacticLog.close();
    const g = game.galaxy;
    const { db } = await import('/js/gamedata.js');
    const p = g.planets.find(p => p.name === 'Sullust');
    p.owner = 'Empire';
    p.station = null;
    p.stationOwner = null;
    p.spaceLevel = 0;
    p.orbitalStructures = [];
    g.fleets = g.fleets.filter(f => f.planet !== p.index);
    const old = g.fleets.length;
    g.fleets.push({
      planet: p.index,
      owner: g.active,
      units: [{ type: db.type('Corellian_Corvette') }],
      path: [],
      dest: -1,
      leg: null,
      pos: null,
      slot: 0
    });
    game.applyResult({ mode: 'space', planet: p.index, sides: ['Rebel', 'Empire'], winner: 'attacker', alive: [`${old}:0`] });
    await game.galacticLog.show(0);
  });
  await ui.getByRole('button', { name: /Choose orbital recon at Sullust/ }).click();
  await run.waitForFunction(() => game.galaxy.universalRules.orbit.recon);
  await run.evaluate(async () => {
    const { putSave, snapshot } = await import('/js/game/savegame.js');
    sessionStorage.setItem('swr-load', await putSave(snapshot(game, 'Disposable logistics check')));
    setTimeout(() => location.reload(), 0);
  });
  await run.waitForFunction(
    () => window.game?.galactic && game.setup.restore && game.galacticLog && game.galaxy?.universalRules?.orbit?.recon,
    null,
    { timeout: 90000 }
  );
  const launched = await run.evaluate(async () => {
    const g = game.galaxy,
      p = g.universalRules.orbit.planet;
    const { db } = await import('/js/gamedata.js');
    const { stageStart } = await import('/js/game/transit.js');
    const f = g.fleets.find(f => f.planet === p && f.owner === 'Rebel');
    const t = db.type('Rebel_Infantry_Squad');
    if (!t) throw Error('Expected Rebel infantry company');
    const record = { type: t, owner: 'Rebel' };
    f.units.push(record);
    game.battle = { p, mode: 'land', attacker: 'Rebel', defender: 'Empire', records: [record] };
    const setup = game.landBattleSetup();
    setTimeout(() => stageStart(setup), 0);
    return {
      recon: setup.campaign.orbitalRecon,
      consumed: setup.campaign.galaxy.universalRules.orbit.planet === null,
      supply: Number.isInteger(g.universalRules.supply.home)
    };
  });
  assert.deepEqual(launched, { recon: true, consumed: true, supply: true });
  await run.waitForFunction(
    () => window.game?.landBattle && game.setup.campaign?.orbitalRecon && game.ui && document.querySelector('#loading.hidden'),
    null,
    { timeout: 90000 }
  );
  assert.equal(await run.evaluate(() => game.world.revealUntil[game.me]), 18);
  console.log(
    'PASS stock Equal Footing: blueprint save and preview; supply cut and restoration; orbital recon accepted, reloaded and used in the native invasion'
  );
};
