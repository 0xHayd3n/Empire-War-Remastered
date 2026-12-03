const assert = require('node:assert/strict');

exports.check = async (frame, side) => {
  await frame.locator('.battle-plate').waitFor({ state: 'hidden', timeout: 30000 });
  if (side === 'engineers') {
    await frame.evaluate(async () => {
      const g = game,
        w = g.world;
      g.paused = true;
      const caster = w.units.find(u => u.kind === 'INFANTRY' && u.side === g.me && !u.dead && !u.inside);
      if (!caster) throw Error('Native opening infantry missing');
      let armor = w.units.find(u => u.kind === 'VEHICLE' && u.side === g.me && !u.dead && !u.structure);
      if (!armor) {
        await w.spawn('AT_ST_Walker', caster.x + 35, caster.y, 0, g.me);
        armor = w.units.find(u => u.kind === 'VEHICLE' && u.type.name === 'AT_ST_Walker' && u.side === g.me);
      }
      if (!armor)
        throw Error(
          'Expected stock armor: ' +
            w.units
              .slice(-16)
              .map(u => `${u.type.name}:${u.kind}`)
              .join(', ')
        );
      armor.x = caster.x + 35;
      armor.y = caster.y;
      armor.health = armor.maxHealth / 2;
      caster.squad.foe = null;
      window.repairFixture = armor;
      g.ui.select([caster.squad]);
      g.ui.refresh();
    });
    const button = await frame.evaluate(() => ({
      field: game.world.fieldEngineers,
      settings: game.setup.fieldEngineers,
      mode: game.setup.mode,
      hud: game.ui.repairButton?.outerHTML,
      menu: game.menus.open,
      over: game.over,
      display: game.ui.repairButton && getComputedStyle(game.ui.repairButton).display,
      parent: game.ui.repairButton?.parentElement?.id,
      body: document.body.className
    }));
    assert(button.hud && !button.menu, JSON.stringify(button));
    await frame.getByRole('button', { name: 'Field repair · 1 charge' }).click({ timeout: 6000 });
    assert.equal(await frame.evaluate(() => repairFixture.health / repairFixture.maxHealth), 0.75);
    assert(await frame.getByRole('button', { name: 'Field repair used' }).isDisabled());
    assert(await frame.evaluate(() => game.landSnapshot('Field engineer receipt', { version: 2, build: '' }).battle.fieldRepairSpent));
    console.log('PASS Field Engineers: selected infantry repair a nearby stock vehicle once; spent charge is saved');
    return;
  }
  await frame.evaluate(async () => {
    const g = game,
      w = g.world;
    g.paused = true;
    const { db } = await import('/js/gamedata.js');
    const station = g.human.team.station;
    const start = w.units.find(u => u.player === g.human) || station || { x: 0, y: 0 };
    const carrier = w.spawn(db.type('Star_Destroyer'), g.human, start.x + 1500, start.y, 0);
    w.deploySquad(carrier);
    const enemy = g.ais[0].player;
    const enemyFighter = db.type('TIE_Fighter_Squadron');
    w.spawn(enemyFighter, enemy, carrier.x, carrier.y + 2500, 0);
    const s = w.squads.find(s => s.player === g.human && s.carrier && s.fighters.length && !s.dead && !s.hyper);
    if (!s) throw Error('Expected a native carrier squadron in the opening fleet');
    const f = s.fighters[0];
    f.health = f.maxHealth / 2;
    f.x = s.carrier.x + 100;
    f.y = s.carrier.y;
    window.supportFixture = { s, f, count: s.fighters.length };
    g.ui.select([s]);
  });
  await frame.getByRole('button', { name: 'Recover at carrier', exact: true }).click();
  const recover = await frame.evaluate(() => {
    const { s, f, count } = supportFixture,
      w = game.world;
    const guard = s.order.kind === 'guard' && s.order.target === s.carrier && s.order.recovery;
    w.updateSquad(s, 0.1);
    return guard && f.health > f.maxHealth / 2 && s.fighters.length === count;
  });
  assert(recover);
  await frame.getByRole('button', { name: 'Drop sensor decoy', exact: true }).click();
  assert(await frame.getByRole('button', { name: 'Decoy transmitting' }).isDisabled());
  const decoy = await frame.evaluate(() => {
    const g = game,
      w = g.world,
      ai = g.ais[0],
      d = w.decoy;
    const scout = w.squads.find(s => s.player === ai.player && !s.isBomber && !s.dead && !s.hyper);
    if (!scout) throw Error('Enemy patrol squadron missing');
    scout.x = d.x + 800;
    scout.y = d.y;
    scout.setOrder({ kind: 'idle' });
    ai.known = () => []; // No known real target in this test's contact cell.
    ai.production = ai.economy = ai.military = () => {};
    ai.timer = 0;
    ai.update(0.04);
    return d.investigated && scout.order.kind === 'move' && scout.order.x === d.x && scout.order.y === d.y;
  });
  assert(decoy);
  console.log(
    'PASS Carrier Recovery and Sensor Decoys: native squadron guards and repairs at its carrier; one idle enemy patrol investigates'
  );
};
