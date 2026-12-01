const assert = require('node:assert/strict');
exports.checkPatrol = async (run, ui, page, host) => {
  const route = await run.evaluate(async () => {
    const g = game.galaxy;
    const { db } = await import('/js/gamedata.js');
    const { patrolChoices } = await import('/js/game/fleet-patrol.js');
    const { stampIds } = await import('/js/game/galaxy.js');
    game.storyDialog?.close();
    for (const p of g.planets) {
      if (p.owner !== g.active) continue;
      const f = {
        planet: p.index,
        owner: g.active,
        units: [{ type: db.type('Corellian_Corvette') }],
        path: [],
        dest: -1,
        leg: null,
        pos: null,
        slot: 2
      };
      g.fleets.unshift(f);
      const next = patrolChoices(g, f)[0];
      if (!next) {
        g.fleets.shift();
        continue;
      }
      g.fleets = g.fleets.filter(other => other === f || (f.planet !== other.planet && next.index !== other.planet));
      stampIds(g);
      game.select(p.index);
      await game.galacticLog.show(0);
      return { name: next.name, a: p.index, b: next.index, nid: f.nid };
    }
    throw Error('No adjacent friendly systems at scenario start');
  });
  await ui.getByRole('button', { name: 'Plan patrol · Fleet 3' }).click();
  await ui.getByRole('button', { name: `Patrol to ${route.name} and back` }).click();
  await ui.getByRole('button', { name: /^Stop patrol:/ }).waitFor();
  const history = await run.evaluate(async ({ a, b, nid }) => {
    const { getSave, putSave, snapshot, listSaves } = await import('/js/game/savegame.js');
    const { archiveCycle, newCheckpointBranch } = await import('/js/game/checkpoint-history.js');
    const { stepPatrols } = await import('/js/game/fleet-patrol.js');
    const g = game.galaxy;
    const f = g.fleets.find(f => f.nid === nid);
    game.galacticLog.close();
    game.setUserPaused(true);
    stepPatrols(game);
    if (f.leg?.b !== b) throw Error('Patrol did not issue its first leg');
    f.leg.t = 1e7;
    game.simulate(1 / 30);
    if (f.planet !== b || f.leg) throw Error('Patrolling fleet did not arrive');
    const branch = (game.setup.checkpointBranch = newCheckpointBranch());
    await archiveCycle(snapshot(game, 'Patrol archive 1'), branch);
    g.time = f.patrolAfter + 0.01;
    stepPatrols(game);
    if (f.leg?.b !== a) throw Error('Patrol did not turn for the return leg');
    const id = await archiveCycle(snapshot(game, 'Patrol archive 2'), branch);
    const source = await getSave(id);
    return { id, branch, delta: source.summary.checkpointDiff, rows: (await listSaves()).filter(r => r.id.includes(branch)).length };
  }, route);
  assert.equal(history.rows, 2);
  assert.match(history.delta, /1 fleet relocated or redirected/);
  await page.goto(host);
  await ui.locator('[data-id="CHOOSE_CAMPAIGN"]:visible').click();
  run = page.frames().find(f => f.parentFrame() === page.mainFrame());
  await ui.getByRole('button', { name: 'Branch from Patrol archive 2', exact: true }).click();
  await run.waitForFunction(
    branch =>
      window.game?.galaxy &&
      game.setup.restore &&
      game.setup.checkpointBranch &&
      game.setup.checkpointBranch !== branch &&
      game.galacticLog,
    history.branch,
    { timeout: 95000 }
  );
  const result = await run.evaluate(
    async ({ route, history }) => {
      const { db } = await import('/js/gamedata.js');
      const { getSave } = await import('/js/game/savegame.js');
      const { stepPatrols } = await import('/js/game/fleet-patrol.js');
      const { orderMove } = await import('/js/game/fleets.js');
      const g = game.galaxy;
      const f = g.fleets.find(f => f.nid === route.nid);
      game.setUserPaused(true);
      const resumed = f.patrol.join(',') === `${route.a},${route.b}` && f.leg.b === route.a;
      const enemy = {
        planet: route.b,
        owner: 'Empire',
        units: [{ type: db.type('Tartan_Patrol_Cruiser') }],
        path: [],
        dest: -1,
        leg: null,
        pos: null,
        slot: 0
      };
      g.fleets.push(enemy);
      if (!orderMove(g, enemy, route.a, null, null, { free: true, path: [route.a] })) throw Error('Could not stage hostile transit');
      stepPatrols(game);
      const old = await getSave(history.id);
      return {
        resumed,
        stopped: !f.patrol,
        finishesJump: !!f.leg,
        separate: old.setup.checkpointBranch === history.branch && old.name === 'Patrol archive 2'
      };
    },
    { route, history }
  );
  assert.deepEqual(result, { resumed: true, stopped: true, finishesJump: true, separate: true });
  console.log(
    'PASS patrol: native loop, visible threat cancellation, persisted route; checkpoint delta and branch restore without altering the source'
  );
};
