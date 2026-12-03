const assert = require('node:assert/strict');
exports.check = async (frame, ui) => {
  const data = await frame.evaluate(async () => {
    const g = game.galaxy,
      me = game.me;
    game.storyDialog?.close();
    game.setUserPaused(true);
    const { db } = await import('/js/gamedata.js');
    const { stepVisibility } = await import('/js/game/galacticfog.js');
    const { snapshotGalaxy } = await import('/js/game/galaxy.js');
    const { directTravelSeconds } = await import('/js/game/fleets.js');
    const type = db.type('Calamari_Cruiser'),
      type2 = db.type('Nebulon_B_Frigate');
    const to = g.planets.find(
      p =>
        p.owner === me &&
        p.station &&
        !p.restricted &&
        g.links[p.index].filter(l => !g.planets[l.to].restricted && !g.planets[l.to].background).length >= 2
    );
    if (!to) throw Error('No stock yard with two usable direct lanes');
    const origins = g.links[to.index]
      .filter(l => !g.planets[l.to].restricted && !g.planets[l.to].background)
      .map(l => g.planets[l.to])
      .slice(0, 2);
    const fleet = (p, speedScale) => ({ owner: me, planet: p.index, path: [], slot: 0, units: [{ type, speedScale }] });
    const fleets = [fleet(origins[0], 0.6), fleet(origins[1], 1)];
    g.fleets = [...g.fleets.filter(f => f.owner !== me && ![to, ...origins].some(p => p.index === f.planet)), ...fleets];
    for (const p of origins) {
      p.owner = me;
      if (p.station) p.stationOwner = me;
    }
    const make = (type, left, total, payg = false) => ({ type, owner: me, left, total, cost: 100, ...(payg ? { payg, paid: 0 } : {}) });
    to.production.space = [make(type, 5, 10, true), make(type, 9, 9), make(type2, 3, 3)];
    g.players.find(p => p.faction === me).credits = 0;
    stepVisibility(g, me);
    const chosen = g.visibility.planets[to.index];
    if (!Number.isFinite(chosen.surveyed)) throw Error('Expected live full survey on owned yard');
    const persisted = snapshotGalaxy(g).visibility.planets[to.index].surveyed;
    game.select(to.index);
    const times = fleets.map(f => directTravelSeconds(g, f, to.index));
    window.opsFixture = { fleets, to };
    await game.galacticLog.show(0);
    return { persisted, times, yard: db.t(to.type.str('Text_ID')) || to.name };
  });
  assert(Number.isFinite(data.persisted));
  assert(data.times.every(t => t > 0));
  const button = name => ui.getByRole('button', { name, exact: typeof name === 'string' });
  await button('Galactic Operations Board').click();
  await button(`Waiting for credits · ${data.yard}`).waitFor();
  await button('Shipyard schedule').click();
  await button(/Move .* earlier/).click();
  assert.deepEqual(await frame.evaluate(() => opsFixture.to.production.space.map(q => [q.type.name, q.left])), [
    ['Calamari_Cruiser', 5],
    ['Nebulon_B_Frigate', 3],
    ['Calamari_Cruiser', 9]
  ]);
  await button('Planetary intel').click();
  await button(`${data.yard} · Full orbital and surface intel · live`).waitFor({ timeout: 7000 });
  await button('Fleet rendezvous').click();
  await button(/^Include fleet 1/).click();
  await button(/^Include fleet 2/).click();
  await button('Schedule synchronized departures').click();
  const outcome = await frame.evaluate(async () => {
    const { stepRendezvous } = await import('/js/game/operations-board.js');
    const { stepFleets } = await import('/js/game/fleets.js');
    const g = game.galaxy,
      plan = game.rendezvous,
      { fleets, to } = opsFixture;
    if (!plan) throw Error('No live schedule');
    const receipts = [];
    for (let i = 0; i < 20000 && receipts.length < 2; i++) {
      g.time += 1 / 30;
      stepRendezvous(game);
      stepFleets(g, 1, (f, at) => {
        if (fleets.includes(f) && at === to.index) receipts.push(i);
      });
    }
    return receipts;
  });
  assert.equal(outcome.length, 2);
  assert(Math.abs(outcome[0] - outcome[1]) <= 1);
  console.log('PASS Operations Board, Shipyard Scheduling, Planetary Intel and Synchronized Arrivals:', outcome);
};
