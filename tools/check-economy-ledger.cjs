const assert = require('node:assert/strict');
exports.checkLedger = async (frame, ui) => {
  const receipt = await frame.evaluate(async () => {
    game.storyDialog?.close();
    const g = game.galaxy;
    const { creditCap, stepIncome, adjustCredits } = await import('/js/game/galacticeconomy.js');
    const { productionCandidates, productionBlock, queueUnit } = await import('/js/game/galacticproduction.js');
    game.setUserPaused(true);
    const player = g.players.find(p => p.faction === game.me);
    const fleetTypes = productionCandidates(game.me, 'space');
    const p = g.planets.find(p => p.owner === game.me && fleetTypes.some(t => !productionBlock(g, p.index, game.me, t)));
    if (!p) throw Error('Expected a native production yard with an eligible ship');
    const type = fleetTypes.find(t => !productionBlock(g, p.index, game.me, t));
    if (!(creditCap(g, game.me) >= player.credits)) throw Error('Fixture must start under the cap');
    const before = player.credits;
    g.ledger.length = 0;
    if (queueUnit(g, p.index, game.me, type)) throw Error('Could not queue the unit');
    adjustCredits(g, game.me, 17);
    stepIncome(g, Math.max(0, g.fiscal.next - g.time) + 0.02);
    const ledger = g.ledger.slice();
    const total = ledger.reduce((sum, row) => sum + row.value, 0);
    await game.galacticLog.show(0);
    return { ledger, measured: player.credits - before, total, planet: p.index };
  });
  assert(receipt.ledger.some(row => row.planet === receipt.planet && row.kind === 'production' && row.value < 0));
  assert(receipt.ledger.some(row => row.kind === 'planet' && row.value > 0));
  assert(receipt.ledger.some(row => row.kind === 'trade' && row.value > 0));
  assert(receipt.ledger.some(row => row.kind === 'other' && row.value === 17));
  assert(Math.abs(receipt.total - receipt.measured) < 0.01);
  await ui.getByRole('button', { name: /Economy ledger · recent credit changes/ }).click();
  const open = ui.getByRole('button', { name: 'Close economy ledger', exact: true });
  await open.waitFor();
  await frame.evaluate(async () => {
    const { snapshot, putSave } = await import('/js/game/savegame.js');
    sessionStorage.setItem('swr-load', await putSave(snapshot(game, 'Disposable economy ledger')));
    setTimeout(() => location.reload(), 0);
  });
  await frame.waitForFunction(() => window.game?.galaxy && game.setup.restore && game.galacticLog && game.galaxy.ledger?.length, null, {
    timeout: 90000
  });
  assert.deepEqual(await frame.evaluate(() => game.galaxy.ledger), receipt.ledger);
  console.log('PASS Economy Ledger: production, income, trade, and other credits reconcile and survive OPFS reload');
};
