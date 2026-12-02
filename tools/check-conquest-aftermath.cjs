const assert = require('node:assert/strict');
exports.checkAftermath = async (run, ui) => {
  const mount = await run.evaluate(async () => {
    const g = game.galaxy;
    const { db } = await import('/js/gamedata.js');
    const { stageStart } = await import('/js/game/transit.js');
    const p = g.planets.find(p => p.name === 'Sullust');
    p.owner = 'Empire';
    p.stationOwner = 'Empire';
    p.station = db.type('Empire_Star_Base_1');
    p.spaceLevel = 1;
    g.fleets = g.fleets.filter(f => f.planet !== p.index);
    const record = { type: db.type('Rebel_Infantry_Squad'), owner: 'Rebel' };
    if (!record.type) throw Error('No native infantry squad');
    g.fleets.push({ owner: 'Rebel', planet: p.index, units: [record], path: [], leg: null, dest: -1, pos: null });
    game.battle = { p: p.index, mode: 'land', attacker: 'Rebel', defender: 'Empire', records: [record], raid: true };
    const setup = game.landBattleSetup();
    setTimeout(() => stageStart(setup), 0);
    return p.index;
  });
  await run.waitForFunction(
    () => window.game?.landBattle && game.invasionBook && game.ui && document.querySelector('#loading.hidden'),
    null,
    { timeout: 90000 }
  );
  const raid = await run.evaluate(async () => {
    const { landInvasionResult } = await import('/js/game/campaignland.js');
    const cb = game.setup.campaign;
    const result = landInvasionResult(game.world, game.invasionBook, cb, cb.attacker.side);
    game.campaignOutcome = result;
    setTimeout(() => game.returnToGalaxy(), 0);
    return result.surfaceRaid;
  });
  assert(raid);
  await run.waitForFunction(
    i => window.game?.galaxy?.universalRules?.raids === i && game.galacticLog && game.lastResult?.mode === 'land',
    mount,
    { timeout: 90000 }
  );
  await run.evaluate(() => game.galacticLog.show(0));
  await ui.getByRole('button', { name: 'Sullust: prioritize shipbuilding (+25% ships)', exact: true }).click();
  const levels = await run.evaluate(async i => {
    const g = game.galaxy,
      p = g.planets[i];
    game.galacticLog.close();
    const { db } = await import('/js/gamedata.js');
    const { stepProduction } = await import('/js/game/galacticproduction.js');
    const t = db.type('Corellian_Corvette');
    p.station = db.type('Rebel_Star_Base_1');
    p.stationOwner = 'Rebel';
    p.spaceLevel = 1;
    const q = { type: t, left: 100, owner: 'Rebel' };
    p.production.space.unshift(q);
    stepProduction(g, 4);
    const boosted = q.left;
    g.fiscal.cycle += 2;
    stepProduction(g, 4);
    p.production.space.shift();
    const { putSave, snapshot } = await import('/js/game/savegame.js');
    sessionStorage.setItem('swr-load', await putSave(snapshot(game, 'Disposable reconstruction and raid')));
    setTimeout(() => location.reload(), 0);
    return { boosted, expired: q.left };
  }, mount);
  assert.deepEqual(levels, { boosted: 95, expired: 91 });
  await run.waitForFunction(i => window.game?.setup?.restore && game.galaxy?.universalRules.raids === i && game.galacticLog, mount, {
    timeout: 90000
  });
  const planned = await run.evaluate(async i => {
    const g = game.galaxy;
    const { db } = await import('/js/gamedata.js');
    const { stageStart } = await import('/js/game/transit.js');
    const p = g.planets[i];
    p.station = db.type('Empire_Star_Base_1');
    p.stationOwner = 'Empire';
    g.fleets = g.fleets.filter(f => f.planet !== i);
    const fleet = (owner, type) => ({
      planet: i,
      owner,
      units: [{ type: db.type(type) }],
      path: [],
      dest: -1,
      leg: null,
      pos: null,
      slot: 0
    });
    g.fleets.push(fleet('Rebel', 'Calamari_Cruiser'), fleet('Empire', 'Star_Destroyer'));
    game.battle = { p: i, mode: 'space', attacker: 'Rebel', defender: 'Empire' };
    const setup = game.battleSetup();
    setTimeout(() => stageStart(setup), 0);
    return { effect: setup.campaign.delayedLaunches, consumed: g.universalRules.raids === true };
  }, mount);
  assert.deepEqual(planned, { effect: true, consumed: true });
  await run.waitForFunction(() => window.game?.world?.delayedLaunchTeam && game.ui && document.querySelector('#loading.hidden'), null, {
    timeout: 90000
  });
  const launched = await run.evaluate(() => {
    const g = game,
      w = g.world,
      target = g.campaignBook.station;
    g.paused = true;
    w.time = 19;
    const count = u => u.garrison.reduce((n, x) => n + x.live.length, 0);
    w.updateGarrison(target, 1, true);
    const delayed = count(target) === 0 && !target.startingPlaced;
    w.time = 21;
    w.updateGarrison(target, 1, true);
    return { delayed, running: target.startingPlaced };
  });
  assert.deepEqual(launched, { delayed: true, running: true });
  console.log(
    'PASS Post-conquest priorities and Surface raids: landed raid result, two-cycle production boost, OPFS restore and one-use delay on native fighter launches'
  );
};
