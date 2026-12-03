const assert = require('node:assert/strict');
exports.launchCard = async (page, board) => {
  await board.getByText('Campaign start cards', { exact: true }).click();
  const event = page.waitForEvent('download');
  await board.getByRole('button', { name: 'Download current campaign start' }).click();
  const body = require('node:fs').readFileSync(await (await event).path());
  const card = JSON.parse(body);
  assert.equal(card.profile, 'stock');
  assert.equal(card.variant.frontTruce, true);
  const input = board.getByLabel('Open campaign start card');
  const pick = buffer => input.setInputFiles({ name: 'start.swrstart', mimeType: 'application/json', buffer });
  await pick(Buffer.from(JSON.stringify({ ...card, revision: 'fixture-other-revision' })));
  await board.getByText(/needs its original profile revision/).waitFor();
  await pick(body);
  await board.getByRole('button', { name: 'Launch card as new campaign' }).click();
};
exports.check = async (frame, ui) => {
  await frame.evaluate(async () => {
    game.storyDialog?.close();
    game.setUserPaused(true);
    const g = game.galaxy,
      owner = g.active,
      { db } = await import('/js/gamedata.js');
    const { safeRally } = await import('/js/game/galaxy-desk.js');
    const { stepVisibility } = await import('/js/game/galacticfog.js');
    const p = g.planets.find(p => p.owner === owner && p.station && g.links[p.index]?.length >= 2);
    if (!p || !g.universalRules?.frontTruce) throw Error('Need a friendly yard and enabled ceasefire');
    const neighbours = g.links[p.index].map(e => g.planets[e.to]).filter(p => !p.background && !p.restricted);
    const [to, foe] = neighbours;
    let type = db.type('Calamari_Cruiser');
    g.fleets = g.fleets.filter(f => ![p, to, foe].some(q => q.index === f.planet));
    to.owner = owner;
    if (to.station) to.stationOwner = owner;
    foe.owner = 'Empire';
    foe.stationOwner = 'Empire';
    const fleet = { planet: p.index, slot: 0, owner, path: [], leg: null, units: [{ type }, { type }] };
    g.fleets.push(fleet);
    stepVisibility(g, owner);
    Object.assign(g.visibility.planets[foe.index], { discovered: true, ownerKnown: true });
    assertFixture: if (!safeRally(g, p, to)) throw Error('Fixture not safe');
    game.select(p.index);
    window.gdesk = { p, to, foe, fleet, type };
    await game.galacticLog.show(0);
  });
  await ui.getByRole('button', { name: 'Galaxy tools', exact: true }).click();
  const dialog = ui.getByRole('dialog', { name: 'Galaxy tools', exact: true });
  const btn = name => dialog.getByRole('button', { name, exact: typeof name === 'string' });
  const name = await frame.evaluate(() => game.planetViews[gdesk.p.index].name);
  await dialog.getByLabel('Search known worlds').fill(name);
  await btn(/^Pin /).first().click();
  assert(await frame.evaluate(() => game.galaxy.worldPins.includes(gdesk.p.index)));
  await btn('Fleet detachment').click();
  await dialog.getByRole('checkbox').first().check();
  await dialog.getByText(/Task force:.*Reserve:/).waitFor();
  await btn('Confirm detachment').click();
  const ships = await frame.evaluate(() =>
    game.galaxy.fleets
      .filter(f => f.planet === gdesk.p.index && f.owner === game.me && f.units.some(u => u.type === gdesk.type))
      .map(f => f.units.length)
  );
  assert.deepEqual(ships, [1, 1]);
  await btn('Build prerequisites').click();
  await dialog.getByLabel('Production type').selectOption('Calamari_Cruiser');
  await dialog.getByText(/Starbase level [0-9].*Tech/).waitFor();
  await btn('Shipyard rally').click();
  const toLabel = await frame.evaluate(async () => {
    const { db } = await import('/js/gamedata.js');
    return db.t(gdesk.to.type.str('Text_ID')) || gdesk.to.name;
  });
  await btn(`Rally to ${toLabel}`).click();
  await btn('Front ceasefire').click();
  await btn('Offer ceasefire').click();
  await dialog.getByText(/Empire · 40s remaining/).waitFor();
  const result = await frame.evaluate(async () => {
    const g = game.galaxy,
      { p, to, foe, fleet, type } = gdesk;
    const { dispatchRally, activeCeasefire } = await import('/js/game/galaxy-desk.js');
    const { placeStartingForce, snapshotGalaxy } = await import('/js/game/galaxy.js');
    const { stepFleets } = await import('/js/game/fleets.js');
    const record = placeStartingForce(p, g.active, type, g.fleets);
    const moved = dispatchRally(g, { record, planet: p.index, owner: g.active, type });
    stepFleets(g, 30000);
    const arrived = g.fleets.some(f => f.planet === to.index && f.units.includes(record));
    to.owner = foe.owner;
    const second = placeStartingForce(p, g.active, type, g.fleets);
    const safe =
      !dispatchRally(g, { record: second, planet: p.index, owner: g.active, type }) &&
      g.fleets.some(f => f.planet === p.index && f.units.includes(second));
    const holds = activeCeasefire(g, p.index, foe.owner, g.active) && !game.battles.engage(p.index, foe.owner, g.active);
    const snap = snapshotGalaxy(g);
    g.time += 41;
    return {
      moved,
      arrived,
      safe,
      holds,
      expired: !activeCeasefire(g, p.index, foe.owner, g.active),
      stored: snap.worldPins.includes(p.index) && snap.yardRallies[p.index] === to.index && snap.frontTruce.enemy === foe.owner
    };
  });
  assert.deepEqual(result, { moved: true, arrived: true, safe: true, holds: true, expired: true, stored: true });
  console.log(
    'PASS campaign card and Galaxy tools: exact revision, pin, native split, prerequisites, safe rally/unsafe hold, ceasefire plus expiry'
  );
};
