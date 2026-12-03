const assert = require('node:assert/strict');
exports.checkBattlePlanner = async (frame, ui) => {
  const site = await frame.evaluate(async () => {
    const { db } = await import('/js/gamedata.js');
    game.storyDialog?.close();
    const g = game.galaxy,
      p = g.planets.find(p => p.name === 'Sullust');
    p.owner = 'Empire';
    p.station = null;
    g.fleets = g.fleets.filter(f => f.planet !== p.index);
    const fleet = (owner, names) => ({
      planet: p.index,
      owner,
      units: names.map(n => ({ type: db.type(n), owner })),
      path: [],
      dest: -1,
      leg: null,
      pos: null,
      slot: 0
    });
    g.fleets.push(fleet('Rebel', ['Calamari_Cruiser', 'Corellian_Corvette']), fleet('Empire', ['Tartan_Patrol_Cruiser']));
    Object.assign(g.visibility.planets[p.index], { discovered: true, fleetContents: false, spaceLevel: true });
    const request = { p: p.index, mode: 'space', attacker: 'Rebel', defender: 'Empire', options: {} };
    await game.pendingBattle.show(request);
    return p.index;
  });
  const risk = ui.getByRole('complementary', { name: 'Auto-resolve risk' });
  assert.match(await risk.innerText(), /No reliable estimate/);
  const clean = await frame.evaluate(async p => {
    const { battleRisk } = await import('/js/game/battle-risk.js');
    const { simRandomState, simRandomDraws } = await import('/js/game/simrandom.js');
    const g = game.galaxy,
      r = game.pendingBattle.request;
    g.visibility.planets[p].fleetContents = true;
    const before = JSON.stringify([simRandomState(), simRandomDraws(), g.time, game.battles.history, g.fleets.map(f => f.units.length)]);
    const result = battleRisk(game, r);
    const hidden = g.fleets.find(f => f.planet === p && f.owner === 'Empire');
    hidden.units[0].stealth = true;
    const unobserved = battleRisk(game, r);
    delete hidden.units[0].stealth;
    const after = JSON.stringify([simRandomState(), simRandomDraws(), g.time, game.battles.history, g.fleets.map(f => f.units.length)]);
    if (before !== after || !result || unobserved) return false;
    game.pendingBattle.close();
    await game.pendingBattle.show(r);
    return true;
  }, site);
  assert(clean);
  assert.match(await risk.innerText(), /Sampled losses: \d+–\d+ friendly units/);
  const chosen = await frame.evaluate(async p => {
    const { db } = await import('/js/gamedata.js');
    const g = game.galaxy;
    game.pendingBattle.close();
    const units = ['Rebel_Infantry_Squad', 'Rebel_Infantry_Squad'].map(name => ({ type: db.type(name), owner: 'Rebel' }));
    if (!units[0].type) throw Error('Missing native infantry');
    const f = g.fleets.find(f => f.planet === p && f.owner === 'Rebel');
    f.units.push(...units);
    await game.pendingBattle.show({
      p,
      mode: 'land',
      attacker: 'Rebel',
      defender: 'Empire',
      options: { records: units, leads: [units[0]] }
    });
    return `${g.fleets.indexOf(f)}:${f.units.indexOf(units[1])}`;
  }, site);
  await ui.getByRole('combobox', { name: 'Opening landing company' }).selectOption('1');
  const staged = await frame.evaluate(() => {
    const r = game.pendingBattle.close();
    game.battle = { p: r.p, mode: r.mode, attacker: r.attacker, defender: r.defender, ...r.options };
    const s = game.landBattleSetup();
    window.landingFixture = s;
    return s.campaign.attacker.units.filter(u => u.opening).map(u => u.gid);
  });
  assert.deepEqual(staged, [chosen]);
  await frame.evaluate(async () => {
    const { stageStart } = await import('/js/game/transit.js');
    setTimeout(() => stageStart(landingFixture), 0);
  });
  await frame.waitForFunction(() => window.game?.landBattle && game.invasionBook && document.querySelector('#loading.hidden'), null, {
    timeout: 90000
  });
  assert(
    await frame.evaluate(
      gid =>
        game.invasionBook.companies.has(gid) &&
        game.invasionBook.waiting.some(u => u.gid !== gid) &&
        !game.invasionBook.waiting.some(u => u.gid === gid),
      chosen
    )
  );
  console.log(
    'PASS battle planner: fog omits forecast; known forecast leaves RNG and galaxy intact; chosen native company lands and other stays in reserve'
  );
};
