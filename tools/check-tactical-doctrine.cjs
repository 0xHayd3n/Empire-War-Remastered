const assert = require('node:assert/strict');

exports.check = async (frame, mode) => {
  await frame.locator('.battle-plate').waitFor({ state: 'hidden', timeout: 30000 });
  const land = mode.startsWith('ground');
  const panel = frame.locator(land ? '.land-doctrine' : '.doctrine-panel');
  if (mode.endsWith('-off')) {
    assert.equal(await panel.count(), 0);
    assert.equal(await frame.locator('.war-game-readout').count(), 0);
    assert(await frame.evaluate(() => !game.world.tacticalDoctrine && !game.noSave));
    return console.log('PASS opt-out:', mode, 'has no field controls or save restriction');
  }
  assert(await frame.evaluate(() => game.world.tacticalDoctrine && game.noSave));
  await panel.locator('summary').click();
  if (!land) {
    await frame.evaluate(async () => {
      const g = game,
        w = g.world;
      g.paused = true;
      const { db } = await import('/js/gamedata.js');
      const { modelsForType } = await import('/js/game/sim.js');
      const { preloadModels } = await import('/js/model.js');
      const types = ['Star_Destroyer', 'Tartan_Patrol_Cruiser', 'TIE_Fighter_Squadron'];
      await preloadModels(types.flatMap(name => [...modelsForType(db.type(name))]));
      const spawn = (i, p, x, y) => w.spawn(db.type(types[i]), p, x, y, 0);
      const c = spawn(0, g.human, 0, 0),
        t = spawn(1, g.human, 560, 0),
        a = spawn(2, g.human, 300, -600);
      const f = spawn(2, g.ais[0].player, 900, -600);
      if (!c || !t || !a || !f) throw Error('Native FoC test fleet unavailable');
      const h = c.hardpoints.find(h => h.kind === 'HARD_POINT_ENGINE');
      c.health = c.maxHealth * 0.5;
      h.health = h.maxHealth * 0.3;
      window.field = { c, t, a, f, h };
      g.ui.select([c]);
      g.ui.refreshHUD?.();
    });
    await panel.getByRole('button', { name: 'Damage control: Engine', exact: true }).click();
    const result = await frame.evaluate(async () => {
      const g = game,
        w = g.world,
        { c, t, a, f, h } = field;
      const command = (kind, units, mode, x = 1500, y = 0) => g.command({ c: 'doctrine', kind, mode, u: units.map(u => u.id), x, y });
      const repaired = h.health / h.maxHealth > 0.64 && c.health === c.maxHealth * 0.5;
      const spent = !!command('repair', [c], 'hull')?.why;
      const healthy = !!command('tow', [t, c])?.why;
      h.alive = false;
      h.health = 0;
      const before = c.x,
        disabled = !c.engineAlive();
      command('tow', [t, c]);
      for (let i = 0; i < 45; i++) w.updateShip(c, 1 / 30);
      const towed = c.x > before + 1 && h.health === 0 && !c.engineAlive() && c.order.kind === 'move' && !!c.emergencyTow;
      t.setOrder({ kind: 'idle' });
      w.updateShip(c, 1 / 30);
      const cut = !c.emergencyTow && c.order.kind === 'idle';
      const noCarrier = !!command('sortie', [t], 'assemble')?.why;
      command('sortie', [c, t], 'screen');
      w.deploySquad(c);
      for (let i = 0; i < 100 && !w.squads.some(s => s.carrier === c); i++) w.updateGarrison(c, 0.1, true);
      const launch = w.squads.some(s => s.carrier === c && s.order.kind === 'guard' && s.order.target === t);
      const none = !!command('intercept', [c])?.why;
      const { interceptTarget } = await import('/js/game/space-doctrine.js');
      command('intercept', [a], null, 300, -600);
      const lead = f.fighters[0];
      for (const u of f.fighters) {
        u.x = 400;
        u.y = -600;
        u.seenBy = g.human.bit;
      }
      const inZone = interceptTarget(a, lead);
      for (const u of f.fighters) u.seenBy = 0;
      const fog = !interceptTarget(a, lead);
      for (const u of f.fighters) {
        u.x = 1200;
        u.seenBy = g.human.bit;
      }
      a.target = a.fireTarget = f;
      w.updateSquad(a, 0.05);
      const leaves = !a.target && !a.fireTarget && a.order.interceptZone;
      return { repaired, spent, healthy, disabled, towed, cut, noCarrier, launch, none, inZone, fog, leaves };
    });
    assert(Object.values(result).every(Boolean), JSON.stringify(result));
    console.log('PASS space field orders: native launch, tow release, repair choice and intercept boundary/fog', result);
    return;
  }
  const result = await frame.evaluate(async () => {
    const g = game,
      w = g.world,
      me = g.me,
      foeSide = g.players.findIndex((_, i) => i !== me && !w.ally(me, i));
    g.paused = true;
    const p = w.points.find(p => !p.reinforce);
    const crew = w.units.find(u => u.kind === 'INFANTRY' && u.foot && u.side === me && !u.dead && u.weapon);
    if (!p || !crew) throw Error('Stock Kuat infantry or capture point absent');
    const old = p.side;
    crew.x = p.x - 85;
    crew.y = p.y;
    const enemyType = crew.type.name;
    await w.spawn(enemyType, p.x + 210, p.y, 0, foeSide);
    const enemy = w.units.filter(u => u.side === foeSide && u.kind === 'INFANTRY' && u.foot && u.weapon).at(-1);
    if (!enemy) throw Error('Native opposing infantry absent');
    enemy.x = p.x + 210;
    enemy.y = p.y;
    enemy.seen = true;
    const cmd = (kind, at = p, list = [crew.squad]) => g.command({ c: 'doctrine', kind, u: list.map(q => q.id), x: at.x, y: at.y });
    const empty = !!cmd('smoke', p, [])?.why;
    cmd('smoke', p);
    const smoke = w.fieldSmoke,
      cooldown = !!cmd('smoke', p)?.why;
    const { doctrineHit, tickLandDoctrine } = await import('/js/game/land-doctrine.js');
    const shot = { sx: enemy.x, sy: enemy.y };
    const direct = doctrineHit(w, crew, enemy, shot, 100, false) === 40;
    const indirect = doctrineHit(w, crew, enemy, shot, 100, true) === 100 && !!w.batteryEstimate;
    const noTrack = w.batteryEstimate.x !== enemy.x && !w.batteryEstimate.target;
    w.time = smoke.until + 0.1;
    const expired = doctrineHit(w, crew, enemy, shot, 100, false) === 100;
    enemy.seen = false;
    const hidden = !!cmd('suppress', enemy)?.why;
    enemy.seen = true;
    cmd('suppress', enemy);
    doctrineHit(w, enemy, crew, { sx: crew.x, sy: crew.y }, 1, false);
    const suppressed = enemy.suppressedUntil > w.time && enemy.squad === crew.squad.suppress?.target;
    const slows = w.paceOf(enemy);
    w.time += 4;
    const recovered = w.paceOf(enemy) > slows;
    p.side = foeSide;
    const hostile = !!cmd('aid', p)?.why;
    p.side = me;
    for (const u of w.units) if (u !== enemy && !w.ally(u.side, me) && u.side >= 0 && Math.hypot(u.x - p.x, u.y - p.y) <= 105) u.x += 300;
    cmd('aid', p);
    crew.health = crew.maxHealth / 2;
    crew.lastHit = w.time - 5;
    tickLandDoctrine(w, 1);
    const heals = crew.health / crew.maxHealth > 0.54;
    const hp = crew.health;
    enemy.x = p.x + 55;
    tickLandDoctrine(w, 1);
    const contested = crew.health === hp;
    p.side = foeSide;
    tickLandDoctrine(w, 1);
    const lost = !w.aidStation;
    p.side = old;
    g.ui.select([crew.squad]);
    window.groundField = { crew, enemy, p };
    return { empty, cooldown, direct, indirect, noTrack, expired, hidden, suppressed, recovered, hostile, heals, contested, lost };
  });
  assert(Object.values(result).every(Boolean), JSON.stringify(result));
  await panel.getByRole('button', { name: 'Lay smoke screen', exact: true }).click();
  assert(await frame.evaluate(() => game.mapIntent === 'doctrine:smoke'));
  const extra = await frame.evaluate(async () => {
    const g = game,
      w = g.world,
      { crew, enemy, p } = groundField;
    const { db } = await import('/js/gamedata.js');
    const { canExit } = await import('/js/game/landbase.js');
    const { pickupPair, stepPickup } = await import('/js/game/transport-pickup.js');
    const { useAbility } = await import('/js/game/landabilities.js');
    const send = (kind, list, at = {}) => g.command({ c: 'doctrine', kind, u: list.map(q => q.id), x: at.x, y: at.y });
    const blank = !!send('dismount', [crew.squad])?.why;
    const hostQ = await w.spawn('HAV_Juggernaut', crew.x + 45, crew.y, 0, g.me);
    const m = pickupPair(g, [crew.squad, hostQ]);
    if (!m) throw Error('Native transport/infantry pairing missing');
    g.command({ c: 'pickup', u: [m.q.id, m.s.id], x: m.q.x + 25, y: m.q.y });
    const j = w.pickup;
    if (!j) throw Error('Native rendezvous could not be plotted');
    m.q.members.forEach(u => Object.assign(u, j.a));
    Object.assign(m.u, j.b);
    stepPickup(g);
    for (let i = 0; i < 30 && !m.q.members.some(u => u.inside === m.u); i++) w.update(1 / 30);
    const host = m.u,
      boarded = m.q.members.some(u => u.inside === host);
    const start = { x: host.x, y: host.y };
    for (let i = 0; i < 32 && !canExit(w, host); i++) {
      const a = (i * Math.PI) / 4,
        r = 80 + 60 * Math.floor(i / 8);
      const at = w.nearestOpen(start.x + r * Math.cos(a), start.y + r * Math.sin(a), host.need || 1);
      if (at) {
        Object.assign(host, at);
        host.holder.position.set(at.x, at.y, w.groundZ(at.x, at.y));
      }
    }
    const exit = canExit(w, host);
    send('dismount', [hostQ]);
    w.hurt(host, host.maxHealth * 0.1);
    const above = host.holds?.length > 0;
    host.health = host.maxHealth * 0.5;
    host.gravHeld = true;
    w.hurt(host, host.maxHealth * 0.15);
    const blocked = host.holds?.length > 0;
    host.gravHeld = false;
    const { tickLandDoctrine } = await import('/js/game/land-doctrine.js');
    tickLandDoctrine(w, 0.03);
    const ejected = !host.holds?.length && m.q.members.length > 0 && m.q.members.every(u => !u.inside);
    const at = w.nearestOpen(p.x + 250, p.y, 1);
    let sapper;
    const candidates = ['Underworld_Merc_Squad', 'Underworld_Merc', 'Underworld_Merc_Team', 'Underworld_Merc_Converted_To_Enemy'];
    for (const type of candidates) {
      const squad = await w.spawn(type, at.x, at.y, 0, enemy.side);
      if (squad?.abilityState('PROXIMITY_MINES')) {
        sapper = squad;
        break;
      }
    }
    if (!sapper) throw Error('Native Underworld Merc proximity-mine ability missing');
    const caster = sapper.members.find(u => u.abilityKinds.has('PROXIMITY_MINES'));
    const why = useAbility(w, sapper, 'PROXIMITY_MINES', { x: caster.x, y: caster.y });
    if (why) throw Error(why);
    for (let i = 0; i < 80 && !w.units.some(u => u.proximityMine); i++) await new Promise(r => setTimeout(r, 50));
    const mine = w.units.find(u => u.proximityMine && !u.dead);
    if (!mine) throw Error('Native mine did not spawn');
    const spot = d =>
      Object.assign(
        m.q.members.find(u => !u.dead),
        { x: mine.x - d, y: mine.y }
      );
    spot(90);
    mine.seen = false;
    const unseen = !!send('clear', [m.q], mine)?.why;
    mine.seen = true;
    const empty = !!send('clear', [], mine)?.why;
    spot(10);
    for (const u of m.q.members) Object.assign(u, { x: mine.x - 10, y: mine.y });
    const tooClose = !!send('clear', [m.q], mine)?.why && !mine.dead;
    spot(90);
    send('clear', [m.q], mine);
    const cleared = mine.dead && mine.mineDisarmed && w.units.some(u => u !== mine && u.proximityMine && !u.dead);
    return { blank, boarded, exit, above, blocked, ejected, unseen, empty, tooClose, cleared };
  });
  assert(Object.values(extra).every(Boolean), JSON.stringify(extra));
  console.log('PASS native emergency dismount and proximity-mine clearance', extra);
  console.log('PASS ground field orders: received-shot estimate, smoke counter, suppression and contested aid', result);
};
