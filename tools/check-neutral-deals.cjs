const assert = require('node:assert/strict');
exports.checkDeals = async (frame, ui) => {
  const { name, index } = await frame.evaluate(async () => {
    game.storyDialog?.close();
    game.setUserPaused(true);
    const g = game.galaxy;
    const { db } = await import('/js/gamedata.js');
    const { stepVisibility } = await import('/js/game/galacticfog.js');
    const neutral = [...db.factions.values()].find(f => f.bool('Is_Neutral'))?.name;
    const p = g.planets.find(p => p.name === 'Sullust'),
      fleet = g.fleets.find(f => f.owner === g.active && f.units.length && !f.leg);
    if (!p || !fleet || !neutral) throw Error('Expected stock orbit fixture');
    p.owner = neutral;
    p.station = null;
    p.spaceLevel = 0;
    g.fleets = g.fleets.filter(f => f === fleet || f.planet !== p.index);
    fleet.planet = p.index;
    stepVisibility(g, g.active);
    await game.galacticLog.show(0);
    const { dealRows } = await import('/js/game/neutral-deals.js');
    if (
      !dealRows(
        g,
        () => true,
        () => {},
        () => {}
      ).length
    )
      throw Error(
        JSON.stringify({
          neutral,
          visibility: g.visibility?.viewer,
          ownerKnown: g.visibility?.planets[p.index]?.ownerKnown,
          path: g.universalPath,
          own: g.active,
          runtime: g.humans
        })
      );
    return { name: p.name, index: p.index };
  });
  await ui.getByRole('button', { name: new RegExp(`${name} neutral trade contract`) }).click({ timeout: 8000 });
  const sign = ui.getByRole('button', { name: 'Sign neutral trade contract', exact: true });
  try {
    await sign.click({ timeout: 8000 });
  } catch (e) {
    console.error(
      await frame.evaluate(() => ({
        prompt: game.galacticLog.dealPrompt?.name,
        busy: game.busy,
        log: Array.from(document.querySelectorAll('.galactic-log [role=button]'), b => b.getAttribute('aria-label'))
      }))
    );
    throw e;
  }
  const paid = await frame.evaluate(async index => {
    const g = game.galaxy;
    if (g.neutralDeal?.planet !== index) return null;
    const { stepIncome } = await import('/js/game/galacticeconomy.js');
    const before = g.ledger.find(r => r.kind === 'deal')?.value;
    if (before !== -300) throw Error(`Incorrect signed contract charge ${before}`);
    stepIncome(g, 0);
    stepIncome(g, g.fiscal.next - g.time + 0.001);
    return { remaining: g.neutralDeal.remaining, entries: g.ledger.filter(r => r.kind === 'deal').map(r => r.value) };
  }, index);
  assert.deepEqual(paid, { remaining: 2, entries: [-150] });
  await frame.evaluate(async () => {
    const { snapshot, putSave } = await import('/js/game/savegame.js');
    sessionStorage.setItem('swr-load', await putSave(snapshot(game, 'Neutral Contract fixture')));
    setTimeout(() => location.reload(), 0);
  });
  await frame.waitForFunction(() => window.game?.setup.restore && game.galaxy?.neutralDeal?.remaining === 2, null, { timeout: 90000 });
  const missed = await frame.evaluate(async index => {
    const g = game.galaxy;
    game.setUserPaused(true);
    const { stepIncome } = await import('/js/game/galacticeconomy.js');
    g.fleets.find(f => f.planet === index && f.owner === g.active).planet = g.planets.find(p => p.owner === g.active).index;
    const cycle = g.fiscal.cycle;
    for (let n = 0; n < 2; n++) stepIncome(g, g.fiscal.next - g.time + 0.001);
    return { remaining: g.neutralDeal.remaining, entries: g.ledger.filter(r => r.kind === 'deal' && r.cycle > cycle).map(r => r.value) };
  }, index);
  assert.deepEqual(missed, { remaining: 0, entries: [] });
  console.log(
    'PASS Neutral-world Deals: confirmed a contract, collected a fiscal payment, reloaded, and let it expire after the fleet left'
  );
};
