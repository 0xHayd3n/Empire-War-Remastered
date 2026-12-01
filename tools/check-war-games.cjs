const assert = require('node:assert/strict');

exports.check = async (frame, id) => {
  const panel = frame.locator('.war-game-readout');
  await panel.waitFor();
  await frame.locator('.battle-plate').waitFor({ state: 'hidden', timeout: 30000 });
  const focus = panel.getByRole('button', { name: 'Focus objective' });
  if (await focus.count()) {
    await focus.click();
    assert(
      await frame.evaluate(() => {
        const mark = game.warGame.activeMarks()[0].at;
        const view = game.landBattle ? game.view : game.renderer.rig;
        return Math.hypot(view.x - mark.x, view.y - mark.y) < 20;
      })
    );
  }
  const report = await score(frame, id);
  assert.equal(report.id, id);
  assert(report.won && report.over && report.noSave && report.fog, JSON.stringify(report));
  assert(report.control, JSON.stringify(report));
  await panel.getByText(/Victory ·/).waitFor();
  if (id === 'swap') {
    await panel.getByRole('button', { name: 'Play opposite side' }).click();
    await frame.waitForFunction(() => window.game?.warGame?.spec.state.leg === 1 && document.querySelector('#loading.hidden'));
    await frame.locator('.battle-plate').waitFor({ state: 'hidden', timeout: 30000 });
    assert.equal(await frame.evaluate(() => game.human.factionName.toUpperCase()), 'REBEL');
    const legTwo = await score(frame, id, true);
    assert.equal(legTwo.won, false);
    await panel.getByText('Series drawn · 1–1').waitFor();
    await panel.getByRole('button', { name: 'Retry scenario' }).click();
    await frame.waitForFunction(
      () => window.game?.warGame?.spec.state.leg === 1 && !game.warGame.result && document.querySelector('#loading.hidden')
    );
    assert.equal(await frame.evaluate(() => game.warGame.spec.state.first), 'won');
  }
  if (id === 'weekly') {
    await panel.getByRole('button', { name: 'Retry scenario' }).click();
    await frame.waitForFunction(
      () => window.game?.warGame?.spec.state.id === 'weekly' && !game.warGame.result && document.querySelector('#loading.hidden')
    );
    await frame.locator('.battle-plate').waitFor({ state: 'hidden', timeout: 30000 });
    const same = await score(frame, id);
    assert.deepEqual(same, report);
  }
  console.log('PASS War Game', id, report);
};

function score(frame, id, lose = false) {
  return frame.evaluate(
    ({ id, lose }) => {
      const g = game,
        s = g.warGame,
        w = g.world;
      g.paused = true;
      const { kind } = s;
      let control = false,
        detail;
      if (g.landBattle) {
        const q = w.squads.find(
          q => q.side === g.me && !q.native && !q.arriving && q.members.some(u => !u.dead && u.foot && u.captures && !u.inside)
        );
        if (!q) throw Error('Missing native opening infantry');
        const man = q.members.find(u => !u.dead && u.foot && u.captures);
        const landStep = dt => {
          w.time += dt;
          g.stepEnd(dt);
        };
        if (kind === 'silent') {
          const relay = s.sites[0];
          Object.assign(man, { x: relay.x + 160, y: relay.y });
          const foe = w.team[g.players.findIndex(p => p.team !== g.myTeam)];
          const C = w.fowCell || 15;
          man.vis = new Map([[foe, { at: w.time, cell: Math.floor(man.x / C) * 65536 + Math.floor(man.y / C) }]]);
          const before = s.alarm;
          landStep(0.1);
          const observed = s.alarm;
          const watched = observed > before && !s.carrier;
          for (const u of w.units) if (u.side === g.me) u.vis?.clear();
          for (let i = 0; i < 4; i++) landStep(0.1);
          const cooled = s.alarm < observed;
          Object.assign(man, relay.x !== undefined ? { x: relay.x, y: relay.y } : {});
          landStep(0.1);
          const pickup = s.carrier === man && s.activeMarks()[0].label === 'Extraction';
          Object.assign(man, s.home);
          landStep(0.1);
          detail = { watched, cooled, pickup };
          control = watched && cooled && pickup;
        } else {
          const [a, b] = s.sites;
          for (const u of w.units)
            if (u !== man && u.captures && s.sites.some(p => Math.hypot(u.x - p.x, u.y - p.y) <= p.radius + 5)) {
              u.x = a.x + 420;
              u.y = a.y + 380;
            }
          const capture = p => {
            Object.assign(man, { x: p.x, y: p.y });
            for (let i = 0; i < 600 && p.side !== g.me; i++) {
              w.time += 0.1;
              w.updatePoints(0.1);
            }
            return p.side === g.me;
          };
          const capturedB = capture(b);
          for (let i = 0; i < 90; i++) landStep(0.1);
          const gated = capturedB && s.index === 0 && !s.result;
          const capturedA = capture(a);
          for (let i = 0; i < 82; i++) landStep(0.1);
          const advance = capturedA && s.index === 1 && !s.result;
          const recapturedB = capture(b);
          for (let i = 0; i < 82; i++) landStep(0.1);
          detail = { capturedB, gated, capturedA, advance, recapturedB, t: w.time, index: s.index };
          control = gated && advance && recapturedB;
        }
      } else {
        const own = s.players.indexOf(g.human);
        const first = s.fleets[own][0];
        const killFleet = i => {
          if (i === own && !lose) throw Error('Unexpected friendly removal');
          const killer = s.players[i === own ? 1 - own : own];
          for (const e of s.fleets[i])
            if (e.isSquad) for (const f of e.fighters.slice()) w.kill(f, killer);
            else w.kill(e, killer);
        };
        const tick = (dt = 1 / 30) => {
          w.time += dt;
          s.step();
        };
        const position = (u, at) => {
          u.x = at.x;
          u.y = at.y;
          if (u.isSquad)
            for (const f of u.fighters) {
              f.x = at.x;
              f.y = at.y;
            }
        };
        if (kind === 'rush') {
          const foe = s.fleets[1 - own][0];
          position(first, s.sites[0]);
          position(foe, s.sites[0]);
          for (let i = 0; i < 30; i++) tick();
          control = s.total.every(n => n === 0) && !s.result;
          position(foe, s.homes[1 - own]);
          for (let i = 0; i < 800 && !s.result; i++) tick();
        } else if (kind === 'uncharted') {
          position(first, s.sites[1]);
          tick();
          control = s.index === 0 && s.activeMarks().length === 1 && s.activeMarks()[0].at === s.sites[0];
          position(first, { x: s.sites[0].x - 380, y: s.sites[0].y });
          g.command({ c: 'move', u: [first.id], x: s.sites[0].x, y: s.sites[0].y });
          for (let i = 0; i < 240 && s.index === 0; i++) {
            w.update(1 / 30);
            s.step();
          }
          control = control && s.index === 1 && first.x > s.sites[0].x - 340;
          for (const at of s.sites.slice(1)) {
            position(first, at);
            tick();
          }
        } else if (kind === 'endurance') {
          const hp = (first.health *= 0.72);
          killFleet(1);
          tick();
          control = s.wave === 1 && !s.result && s.fleets[own][0] === first && first.health === hp;
          killFleet(1);
          tick();
          control = control && s.wave === 2 && !s.result && first.health === hp;
          killFleet(1);
          tick();
        } else if (kind === 'standoff') {
          killFleet(2);
          tick();
          control =
            !s.result &&
            s.players.length === 3 &&
            new Set(s.players.map(p => p.team)).size === 3 &&
            s.players[2].factionName.toUpperCase() === 'UNDERWORLD';
          killFleet(1);
          tick();
        } else {
          control = !s.result && s.players.every(p => !p.team.station && p.reinforcements.length === 0) && !g.mirror;
          if (id === 'duel') control = control && s.fleets.every(f => f.length === 1 && f[0].noGarrison);
          if (id === 'draft') control = control && s.fleets[own].length === 3;
          killFleet(lose ? own : 1 - own);
          tick();
        }
      }
      return {
        id: s.spec.state.id,
        kind,
        won: s.result?.won ?? null,
        reason: s.result?.reason,
        over: g.over,
        noSave: g.noSave,
        fog: g.setup.fog === true,
        control,
        detail,
        seed: s.spec.setup.seed
      };
    },
    { id, lose }
  );
}
