const assert = require('node:assert/strict');
exports.check = async (frame, ui) => {
  await frame.evaluate(async () => {
    game.storyDialog?.close();
    game.setUserPaused(true);
    const g = game.galaxy,
      me = game.me;
    const { db } = await import('/js/gamedata.js');
    const { designateFlagship } = await import('/js/game/campaignvessels.js');
    const p = g.planets.find(p => p.owner === me && p.station);
    const enemy = g.planets.find(
      p =>
        p.owner === 'Empire' &&
        g.routes.some(
          r =>
            ((r.a === p.index && g.planets[r.b].owner === p.owner) || (r.b === p.index && g.planets[r.a].owner === p.owner)) &&
            r.type.num('Credit_Gain_Factor', 0) > 0
        )
    );
    if (!p || !enemy || !g.universalRules.blockades) throw Error('Expected friendly station and hostile trade route');
    const cruiser = { type: db.type('Calamari_Cruiser') },
      type = cruiser.type;
    const place = (p, record) => ({ owner: me, planet: p.index, units: [record], leg: null, path: [], slot: 0 });
    g.fleets = g.fleets.filter(f => ![p.index, enemy.index].includes(f.planet));
    const fleet = place(p, cruiser);
    g.fleets.push(fleet, place(enemy, { type }));
    enemy.station = null;
    enemy.spaceLevel = 0;
    if (!designateFlagship(g, fleet, cruiser)) throw Error('Expected commissioned cruiser');
    cruiser.vessel.condition = { hull: 0.5, parts: [] };
    const { stepVisibility } = await import('/js/game/galacticfog.js');
    stepVisibility(g, me);
    window.campaignSix = { p, enemy, fleet, cruiser };
    game.select(p.index);
    await game.galacticLog.show(0);
  });
  const btn = name => ui.getByRole('button', { name, exact: typeof name === 'string' });
  await btn('Galactic Operations Board').click();
  await btn('Dockside repairs').click();
  await btn(/^Start hull repairs/).click();
  const dock = await frame.evaluate(async () => {
    const { stepDock } = await import('/js/game/campaign-operations.js');
    const { adjustCredits } = await import('/js/game/galacticeconomy.js');
    const g = game.galaxy,
      { cruiser, fleet, enemy } = campaignSix;
    const account = g.players.find(p => p.faction === g.active),
      before = account.credits;
    g.time += 2.1;
    stepDock(g, adjustCredits);
    fleet.planet = enemy.index;
    stepDock(g, adjustCredits);
    const result = { hull: cruiser.vessel.condition.hull, paid: before - account.credits, stopped: g.dockRepair === null };
    game.select(enemy.index);
    return result;
  });
  assert.deepEqual(dock, { hull: 0.55, paid: 50, stopped: true });
  await btn('Orbital blockade').click();
  await btn(/^Establish blockade/).click();
  await btn(/^Blockading.*trade income suspended/).waitFor();
  const trade = await frame.evaluate(async () => {
    const { planetIncome } = await import('/js/game/galacticeconomy.js');
    const { snapshotGalaxy } = await import('/js/game/galaxy.js');
    const { enemy } = campaignSix,
      g = game.galaxy,
      muted = [];
    planetIncome(g, enemy, enemy.owner, null, muted);
    const snap = snapshotGalaxy(g);
    g.fleets = g.fleets.filter(f => f.planet !== enemy.index);
    const back = [];
    planetIncome(g, enemy, enemy.owner, null, back);
    const has = terms => terms.some(t => t.label === 'TEXT_ECONOMY_TRADE_ROUTES' && t.value > 0);
    return {
      cut: !has(muted),
      restored: has(back),
      recorded: snap.warChronicle.some(e => e.kind === 'blockade') && snap.blockade === enemy.index
    };
  });
  assert.deepEqual(trade, { cut: true, restored: true, recorded: true });
  await btn('War chronicle').click();
  await btn(/Blockade established/).waitFor();
  console.log('PASS campaign operations: paid hull work, departure cancellation, trade suppression/restoration, and chronicle record');
};
