const assert = require('node:assert/strict');
exports.check = async (frame, ui, { mounted = false } = {}) => {
  const pin = await frame.evaluate(async mounted => {
    game.storyDialog?.close();
    game.setUserPaused(true);
    const g = game.galaxy,
      me = g.active,
      { db } = await import('/js/gamedata.js');
    const { productionCandidates, productionBlock } = await import('/js/game/galacticproduction.js');
    const { forceKind } = await import('/js/game/galaxy.js');
    const types = productionCandidates(me, 'space').filter(t => forceKind(t) === 'starship');
    const p = g.planets.find(
      p => p.owner === me && p.station && g.links[p.index]?.length >= 2 && types.some(t => !productionBlock(g, p.index, me, t))
    );
    if (!p) throw Error('Expected active native shipyard');
    if (!g.universalRules?.supply) {
      if (!mounted) throw Error('The checkout launch did not apply the selected fleet supply lanes rule');
      // A running mount may have an older campaign start endpoint. Exercise the
      // checkout rule in this disposable session without changing the host.
      const { beginUniversalRules } = await import('/js/game/universalrules.js');
      const original = g.universalRules;
      beginUniversalRules(g, { supplyLanes: true }, []);
      g.universalRules = { ...original, ...g.universalRules };
      if (!g.universalRules.supply) throw Error('Mounted fixture could not initialize native supply');
    }
    const to = g.links[p.index].map(l => g.planets[l.to]).find(q => !q.background && !q.destroyed && !q.restricted && q.selectable);
    const type = types.find(t => !productionBlock(g, p.index, me, t));
    to.owner = to.stationOwner = me;
    to.station = p.station;
    to.spaceLevel = p.spaceLevel;
    to.garrison = [];
    p.garrison = [];
    p.production.space = [];
    to.production.space = [];
    const companyTypes = [...db.types.values()].filter(
      type => type.has('Company_Transport_Unit') && type.list('Affiliation').some(s => s.toUpperCase() === me.toUpperCase())
    );
    const { companyTransport, planetAllowsCompany } = await import('/js/game/invasion.js');
    const company = companyTypes.find(t => companyTransport(t) && planetAllowsCompany(to, t));
    if (!company) throw Error('Expected native Rebel transportable company');
    const troops = [
      { type: company, owner: me },
      { type: company, owner: me }
    ];
    p.garrison.push(...troops);
    const man = { owner: me, planet: p.index, units: [{ type }], slot: 0, path: [], leg: null };
    g.fleets = g.fleets.filter(f => ![p.index, to.index].includes(f.planet));
    g.fleets.push(man);
    game.select(p.index);
    window.qm = { p, to, type, troops, man, company };
    await game.galacticLog.show(0);
    return { type: type.name };
  }, mounted);
  const open = async () => {
    await ui.getByRole('button', { name: 'Quartermaster', exact: true }).click();
    return ui.getByRole('dialog', { name: 'Quartermaster', exact: true });
  };
  const book = await open(),
    tab = n => book.getByRole('button', { name: n, exact: true });
  await book.getByLabel('Treasury reserve floor', { exact: true }).fill('999999');
  await tab('Save reserve floor').click();
  await book.getByLabel('Ship to repeat').selectOption(pin.type);
  await book.getByLabel('Repeat quantity').fill('2');
  await tab('Start repeat order').click();
  const budget = await frame.evaluate(async () => {
    const { stepRepeatProduction, productionFloorWarning } = await import('/js/game/galacticproduction.js');
    const g = game.galaxy,
      { p, type } = qm;
    const account = g.players.find(p => p.faction === g.active),
      before = account.credits;
    stepRepeatProduction(g);
    const held =
      before === account.credits &&
      !p.production.space.length &&
      g.quartermaster.repeat.left === 2 &&
      !!productionFloorWarning(g, p.index, g.active, type);
    g.quartermaster.floor = 50;
    stepRepeatProduction(g);
    const once = account.credits < before && p.production.space.length === 1 && g.quartermaster.repeat.left === 1;
    const after = account.credits;
    stepRepeatProduction(g);
    return { held, once, single: account.credits === after && p.production.space.length === 1 };
  });
  assert.deepEqual(budget, { held: true, once: true, single: true });
  await tab('Fleet callsigns').click();
  await book.getByLabel('Fleet callsign').fill('Rim Survey');
  await tab('Save callsign').click();
  assert.equal(await frame.evaluate(() => qm.man.callsign), 'Rim Survey');
  await tab('Supply & recommission').click();
  await tab('Build supply depot').click();
  await tab('Enable captured yard delays').click();
  const supply = await frame.evaluate(async () => {
    const g = game.galaxy,
      { p } = qm,
      { suppliedWorlds } = await import('/js/game/conquest-logistics.js'),
      { noteYardCapture, yardHeld } = await import('/js/game/quartermaster-rules.js');
    g.universalRules.supply.home = -1;
    const before = !suppliedWorlds(g).has(p.index);
    g.time += 8.1;
    const after = suppliedWorlds(g).has(p.index);
    noteYardCapture(g, p, 'Empire');
    return { before, after, held: yardHeld(g, p, g.active) };
  });
  assert.deepEqual(supply, { before: true, after: true, held: true });
  await tab('Victory tracker').click();
  await book.getByText(/Defeat risk/).waitFor();
  await tab('Supply & recommission').click();
  await tab('Pay to recommission now').click();
  assert(await frame.evaluate(() => !game.galaxy.quartermaster.yards[qm.p.index]));
  // Native unstarted queue and same price transfer, using the Quartermaster confirmation.
  await frame.evaluate(async () => {
    const { queueUnit } = await import('/js/game/galacticproduction.js');
    const g = game.galaxy,
      { p, type } = qm;
    const why = queueUnit(g, p.index, g.active, type);
    if (why) throw Error(why);
  });
  await tab('Transfer waiting build').click();
  const toName = await frame.evaluate(async () => {
    const { db } = await import('/js/gamedata.js');
    return db.t(qm.to.type.str('Text_ID')) || qm.to.name;
  });
  await tab(`Transfer to ${toName}`).click();
  assert(
    await frame.evaluate(() => qm.p.production.space.length === 1 && qm.p.production.space[0].repeat && qm.to.production.space.length === 1)
  );
  await tab('Troop lift').click();
  await book.getByLabel('Landing world').selectOption(String(await frame.evaluate(() => qm.to.index)));
  await book.getByLabel('Lift type').selectOption('evac');
  await book.getByRole('checkbox').last().check();
  await book.getByRole('checkbox').first().check();
  await book.getByText(/2 embark/).waitFor();
  await tab('Launch troop lift').click();
  const delivery = await frame.evaluate(async () => {
    const { stepFleets } = await import('/js/game/fleets.js'),
      { landLift, liftPreview } = await import('/js/game/campaign-lift.js');
    const g = game.galaxy,
      { p, to, troops } = qm;
    const f = g.fleets.find(f => f.lift);
    if (!f) throw Error('No native lift in flight');
    const order = f.units[0] === troops[1] && f.units[1] === troops[0] && f.lift.evacuation;
    stepFleets(g, 30000, (f, at) => {
      if (f.lift) landLift(g, f, at);
    });
    return { order, landed: to.garrison.every(u => troops.includes(u)) && to.garrison.length === 2, empty: p.garrison.length === 0 };
  });
  assert.deepEqual(delivery, { order: true, landed: true, empty: true });
  await frame.evaluate(() => {
    // Stock mounted navigation/visibility; simulate an explicitly stealth-enabled scout record.
    qm.man.units[0].stealth = true;
    game.galaxy.visibility.planets[qm.to.index].discovered = true;
  });
  await tab('Recon flyby').click();
  await tab(`Scout ${toName}`).click();
  const recon = await frame.evaluate(async () => {
    const g = game.galaxy,
      { p, to, man } = qm;
    const { stepFleets } = await import('/js/game/fleets.js'),
      { stepRecon } = await import('/js/game/campaign-lift.js');
    if (!man.recon) throw Error('No scout launched');
    const premature = !to.visibilityModifiers?.some(m => m.source === 'quartermaster:recon');
    stepFleets(g, 30000);
    stepRecon(g);
    g.time += 2.1;
    stepRecon(g);
    const seen =
      to.visibilityModifiers?.some(m => m.source === 'quartermaster:recon' && m.owner === g.active && m.expires > g.time) === true;
    stepFleets(g, 30000);
    stepRecon(g);
    return { premature, seen, home: !man.recon && man.planet === p.index };
  });
  assert.deepEqual(recon, { premature: true, seen: true, home: true });
  await frame.evaluate(async () => {
    game.galacticLog.close();
    const { snapshot, putSave } = await import('/js/game/savegame.js');
    sessionStorage.setItem('swr-load', await putSave(snapshot(game, 'Quartermaster continuity fixture')));
    setTimeout(() => location.reload(), 0);
  });
  const save = await frame.waitForFunction(() => window.game?.setup.restore && game.galaxy?.quartermaster?.floor === 50, null, {
    timeout: 90000
  });
  assert(save);
  const restored = await frame.evaluate(async () => {
    const g = game.galaxy,
      r = g.quartermaster.repeat;
    const { stepRepeatProduction } = await import('/js/game/galacticproduction.js');
    const p = g.players.find(pl => pl.faction === g.active),
      before = p.credits;
    stepRepeatProduction(g);
    return {
      left: r?.left,
      queue: r && g.planets[r.planet].production.space.filter(q => q.repeat).length,
      call: g.fleets.some(f => f.callsign === 'Rim Survey'),
      noDouble: before === p.credits
    };
  });
  assert.deepEqual(restored, { left: 1, queue: 1, call: true, noDouble: true });
  console.log(
    'PASS Quartermaster: floor prevents spend; repeat single enqueue; native transfer/lift, callsign, supply delay and early repair; OPFS reload retains one pending request'
  );
};
