// Reuse the mounted campaign-window launcher; choose and score each branch independently.
const assert = require('node:assert/strict');
exports.checkRelief = async (run, supported) => {
  const wait = fn => run.waitForFunction(fn, null, { timeout: 90000 });
  const enter = name =>
    run.evaluate(async name => {
      const { db } = await import('/js/gamedata.js');
      const { stageStart } = await import('/js/game/transit.js');
      const g = game.galaxy;
      game.paused = true;
      const p = g.planets.find(p => p.name === name);
      g.fleets = g.fleets.filter(f => f.planet !== p.index);
      const fleet = (owner, type) => ({
        planet: p.index,
        owner,
        units: [{ type: db.type(type) }],
        path: [],
        dest: -1,
        leg: null,
        pos: null,
        slot: 0
      });
      g.fleets.push(fleet('Rebel', 'Calamari_Cruiser'), fleet('Empire', 'Tartan_Patrol_Cruiser'));
      p.station = null;
      p.spaceLevel = 0;
      p.orbitalStructures = [];
      game.battle = { p: p.index, mode: 'space', attacker: 'Rebel', defender: 'Empire' };
      const setup = game.battleSetup();
      setTimeout(() => stageStart(setup), 0);
      return setup.campaign.relief;
    }, name);
  assert.equal(await enter('Sullust'), 'sullust');
  await wait(() => window.game?.campaignBook && game.menus && game.setup.campaign?.relief === 'sullust');
  await run.evaluate(async won => {
    const { battleResult } = await import('/js/game/campaignbattle.js');
    const cb = game.setup.campaign;
    const side = won ? cb.attacker : cb.defender;
    game.campaignOutcome = { ...battleResult(game.world, game.campaignBook, cb, side.team), mode: 'space', sides: cb.sides };
    setTimeout(() => game.returnToGalaxy(), 0);
  }, supported);
  await wait(() => window.game?.galactic && game.lastResult?.relief === 'sullust');
  const phase = supported ? 'supported' : 'unsupported';
  assert.equal(await run.evaluate(() => game.galaxy.universalRules.relief.phase), phase);
  await run.evaluate(async () => {
    const { snapshot, putSave } = await import('/js/game/savegame.js');
    sessionStorage.setItem('swr-load', await putSave(snapshot(game, 'Relief Line branch fixture')));
    setTimeout(() => location.reload(), 0);
  });
  await wait(
    () => window.game?.galactic && game.setup.restore && !game.lastResult && game.galaxy?.universalRules.relief && game.pendingBattle
  );
  assert.equal(await enter('Bespin'), phase);
  await wait(() => window.game?.campaignBook && game.menus && ['supported', 'unsupported'].includes(game.setup.campaign?.relief));
  const outcome = await run.evaluate(async () => {
    const g = game;
    g.paused = true;
    const { tendReliefYard } = await import('/js/game/relief-operation.js');
    const yard = g.campaignBook.reliefYard;
    if (!yard) return { present: false, heal: false };
    const u = [...g.campaignBook.entity.values()].find(u => u.type.name === 'Calamari_Cruiser');
    Object.assign(u, { x: yard.x + 150, y: yard.y, hyper: null });
    const hp = u.hardpoints.find(h => h.destroyable && h.alive);
    u.health *= 0.6;
    hp.health *= 0.6;
    const [hull, part] = [u.health, hp.health];
    tendReliefYard(g.world, yard, 1);
    return { present: !yard.dead && yard.player === g.human, heal: u.health > hull && hp.health > part };
  });
  assert.deepEqual(outcome, { present: supported, heal: supported });
  await run.evaluate(async () => {
    const { snapshot, putSave } = await import('/js/game/savegame.js');
    sessionStorage.setItem('swr-load', await putSave(snapshot(game, 'Relief Line tactical fixture')));
    setTimeout(() => location.reload(), 0);
  });
  await wait(() => window.game?.setup?.restore && game.loadedSave && game.menus);
  const yard = await run.evaluate(() => {
    const y = game.campaignBook.reliefYard;
    return {
      restored: !!y && !y.dead && y.reliefSupport && game.world.units.includes(y),
      count: game.world.units.filter(u => u.reliefSupport && !u.dead).length
    };
  });
  assert.deepEqual(yard, { restored: supported, count: +supported });
  console.log(`PASS Relief Line ${phase}: result, galactic branch and tactical OPFS reload, opening and repair`);
};
