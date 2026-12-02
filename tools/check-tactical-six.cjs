const assert = require('node:assert/strict');
exports.check = async (frame, scenario) => {
  await frame.locator('.battle-plate').waitFor({ state: 'hidden', timeout: 30000 });
  if (scenario === 'race') {
    const result = await frame.evaluate(async () => {
      const g = game,
        w = g.world,
        r = g.race,
        p = g.human;
      if (!r || !p.station) throw Error('Expected native station and opt-in race');
      g.paused = true;
      w.aiSuspended = true;
      const { db } = await import('/js/gamedata.js'),
        type = db.type('Star_Destroyer');
      for (let i = 0; i < 4 && !w.buildOptions(p.station, p).includes(type); i++) w.upgradeStation(p, p.station);
      p.credits = 50000;
      const station = p.station,
        before = p.credits,
        why = w.startBuild(station, type, p);
      if (why) throw Error(why + ' / level ' + station.type.name);
      const queue = [...station.buildQueues.values()].find(q => q.some(o => o.type === type));
      if (!queue) throw Error('Native queue absent');
      queue.find(o => o.type === type).left = 0.001;
      w.update(1 / 30);
      if (!(r.tickets.get(p) > 0) || !p.reinforcements.includes(type)) throw Error('Paid build did not produce an eligible reserve');
      const foe = w.players.find(q => q.id >= 0 && q !== p);
      for (const u of w.units) if (u.player === foe && !u.isStation) w.removeUnit(u);
      const deny = w.deployReinforcement(p, type, station.x + 850, station.y + 500, 0);
      if (deny) throw Error(deny);
      const ship = [...r.built][0];
      Object.assign(ship, { x: r.at.x, y: r.at.y, hyper: null });
      for (const q of w.squads) if (q.player !== p) q.dead = true;
      r.next = Infinity;
      r.step();
      w.time += 7.9;
      r.step();
      const early = w.winner;
      w.time += 0.2;
      r.step();
      return {
        eligible: ship.type.name,
        paid: p.credits < before,
        early: early == null,
        won: w.winner === p.team,
        station: !!foe.station && !foe.station.dead
      };
    });
    assert.deepEqual(result, { eligible: 'Star_Destroyer', paid: true, early: true, won: true, station: true });
    console.log('PASS Shipyard Race: native paid build, reserve deployment, and eight-second beacon victory with rival station intact');
    return;
  }
  const state = await frame.evaluate(async () => {
    const g = game,
      w = g.world;
    g.paused = true;
    const { db } = await import('/js/gamedata.js');
    const { pickupPair, stepPickup } = await import('/js/game/transport-pickup.js');
    const foot = w.squads.find(q => q.side === g.me && q.members.some(u => u.kind === 'INFANTRY' && u.captures && !u.dead));
    if (!foot) throw Error('Missing native infantry');
    const names = [...db.types.values()]
      .filter(t => t.num('Num_Garrison_Slots', 0) > 0 && /VEHICLE|TRANSPORT|WALKER|HOVER/i.test(t.str('LandBehavior')))
      .map(t => t.name);
    let match;
    for (const type of [...new Set(names)].slice(0, 30)) {
      const sq = await w.spawn(type, foot.x + 40, foot.y, 0, g.me);
      if (sq && (match = pickupPair(g, [foot, sq]))) break;
    }
    window.utilities = { foot, match, stepPickup };
    if (match) g.ui.select([match.q, match.s]);
    return { names, matched: match?.u.type.name, preview: !!g.previewGroundRoute };
  });
  assert(state.preview && state.matched, JSON.stringify(state));
  await frame.getByRole('button', { name: 'Mark aim point' }).click();
  assert.equal(await frame.evaluate(() => game.mapIntent), 'fire-preview');
  await frame.getByRole('button', { name: 'Plan transport pickup' }).click();
  assert.equal(await frame.evaluate(() => game.mapIntent), 'pickup');
  const result = await frame.evaluate(async () => {
    const g = game,
      w = g.world,
      { match, stepPickup } = utilities;
    const { terrainOcclusion } = await import('/js/game/ground-fire-preview.js');
    const ridge = terrainOcclusion(x => (x >= 10 && x <= 20 ? 15 : 0), { x: 0, y: 0, z: 5 }, { x: 35, y: 0, z: 5 }, 10);
    const cmd = { c: 'pickup', u: [match.q.id, match.s.id], x: match.q.x + 25, y: match.q.y };
    g.command(cmd);
    const first = w.pickup;
    if (!first) throw Error('Expected native rendezvous');
    g.command({ c: 'cancel-pickup' });
    const canceled = w.pickup === null && !match.q.entering;
    g.command(cmd);
    const j = w.pickup;
    match.q.members.forEach(u => Object.assign(u, j.a));
    Object.assign(match.u, j.b);
    stepPickup(g);
    const tending = j.boarding && match.q.entering === match.u;
    for (let i = 0; i < 15 && !match.q.members.some(u => u.inside === match.u); i++) w.update(1 / 30);
    stepPickup(g);
    const boarded = match.q.members.some(u => u.inside === match.u) && w.pickup === null;
    return { ridge: !!ridge, canceled, tending, boarded };
  });
  assert.deepEqual(result, { ridge: true, canceled: true, tending: true, boarded: true });
  console.log(`PASS ground utility: direct terrain test and native rendezvous/boarding intent with ${state.matched}`);
};
