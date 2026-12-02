// Controlled local mission Hide() checks: a script-hidden unit must leave direct
// picking, hover and existing selection. Use --baseline for the original modules.
const assert = require('node:assert/strict');
const { launchBrave, useReviewCheckout } = require('./review-tactical-brave.cjs');

const URL = 'http://127.0.0.1:8590/';
let failures = 0;
const check = (label, ok, detail) => {
  if (ok) console.log('PASS ' + label);
  else {
    failures++;
    console.log('FAIL ' + label + (detail === undefined ? '' : ' :: ' + JSON.stringify(detail)));
  }
};

(async () => {
  const brave = await launchBrave({ headless: true });
  try {
    const context = await brave.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await useReviewCheckout(page);

    /* ---------------- land ---------------- */
    await page.goto(URL + '#ground-offensive');
    const frame = page.frameLocator('#game');
    await frame.locator('#loading.hidden').waitFor({ state: 'attached', timeout: 180000 });
    const body = frame.locator('body');
    const land = await body.evaluate(async () => {
      const tick = () => new Promise(requestAnimationFrame);
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const deadline = performance.now() + 150000;
      while ((!window.game?.world || game.warming || !game.ui || !game.world.units.length) && performance.now() < deadline) await wait(100);
      if (performance.now() >= deadline) return { failed: 'no live land battle' };
      const g = game,
        w = g.world,
        THREE = await import('three');
      g.paused = false;
      while (g.world.time < 2 && performance.now() < deadline) await wait(100);
      if (g.world.time < 2) return { failed: 'land battle did not advance' };
      g.paused = true;
      await wait(400);
      await tick();
      const squad = w.squads.find(q => q.side === g.ui.me && q.members.some(u => !u.dead && !u.inside && !u.structure));
      if (!squad) return { failed: 'no friendly squad' };
      const member = squad.members.find(u => !u.dead && !u.inside && !u.structure);
      const screen = u => {
        const p = new THREE.Vector3(u.x, u.y, u.z + (u.aimZ || 0) * 0.6).project(g.camera);
        return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight, behind: p.z >= 1 };
      };
      const r = g.renderer;
      const fiber =
        r.isFiberRenderer === true && r.getContext() instanceof WebGL2RenderingContext && r.fiberFrames > 0 && r.info.render.calls > 0;
      if (!g.scripts?.cmd) return { failed: 'no land script command surface' };
      const at = screen(member),
        ui = g.ui;
      ui.select([squad]);
      const before = { at, selected: ui.selection.includes(squad), hit: g.unitAt(at.x, at.y)?.type?.name ?? null };
      g.scripts.cmd().hide(squad, true);
      await tick();
      await tick();
      const at2 = screen(member);
      const after = { at: at2, hit: g.unitAt(at2.x, at2.y)?.type?.name ?? null };
      ui.mouse = { x: Math.round(at2.x), y: Math.round(at2.y), inside: true };
      ui.refresh();
      after.selected = ui.selection.includes(squad);
      g.modeSuspended = true;
      return {
        fiber,
        before,
        after,
        hover: ui.hover === squad,
        visible: member.holder?.visible,
        hidden: !!member.scriptHidden,
        name: member.type?.name
      };
    });
    if (land.failed) throw Error(land.failed);
    console.log('land payload', JSON.stringify(land));
    check('land: Hide() sets the script state and hides the model', land.hidden && land.visible === false, land);
    check('land: the drawn unit is clickable before Hide()', land.before.hit === land.name, land.before);
    check('land: a hidden squad is no longer clickable', land.after.hit !== land.name, land.after);
    check('land: a hidden squad is no longer hovered', land.hover === false);
    assert(land.fiber, 'expected mounted Fiber/WebGL2 and real land draws');
    check('land: selecting a squad works before Hide()', land.before.selected === true, land.before);
    check('land: a hidden squad leaves the selection', land.after.selected === false, land.after);
    await page.close();

    /* ---------------- space ---------------- */
    const space = await context.newPage();
    space.on('pageerror', e => errors.push(e.message));
    await useReviewCheckout(space);
    await space.goto(URL);
    const sf = space.frameLocator('#game');
    await sf.locator('[data-id="TITLE_PLAY"]:visible').waitFor({ timeout: 120000 });
    await require('./mounted-space-roster.cjs')(sf, 14);
    const sbody = sf.locator('body');
    const spaceOut = await sbody.evaluate(async () => {
      const tick = () => new Promise(requestAnimationFrame);
      const deadline = performance.now() + 180000;
      while (!(window.game?.world?.time > 6 && game.ui && game.world.units.length)) {
        if (performance.now() > deadline) return { failed: 'no live space battle' };
        await tick();
      }
      const g = game,
        w = g.world,
        ui = g.ui,
        r = g.renderer;
      g.paused = true;
      const { hiddenInJump } = await import('/js/game/sim.js');
      const all = w.selectablesInto([]);
      const ship =
        all.find(
          e => !e.isPad && !e.hyper && !hiddenInJump(e) && e.obj?.visible && e.player && e.player.team === ui.player.team && ui.sees(e)
        ) || all.find(e => !e.isPad && !e.hyper && !hiddenInJump(e) && e.obj?.visible && e.player && e.player.team === ui.player.team);
      if (!ship)
        return {
          failed: 'no selectable ship',
          kinds: all
            .slice(0, 10)
            .map(e => ({ n: e.type?.name, squad: !!e.isSquad, pad: !!e.isPad, obj: !!e.obj, fighters: e.fighters?.length ?? 0 }))
        };
      const home = ship.obj?.position || ship;
      const pos = (() => {
        const p = r.project(home.x, home.y, home.z || 0, {});
        return { x: Math.round(p.x), y: Math.round(p.y) };
      })();
      ui.select([ship.squad || ship]);
      const before = {
        pick: (() => {
          const hit = ui.pick(pos.x, pos.y);
          return hit ? (hit.isSquad ? hit.id : hit.id) : null;
        })(),
        still: ui.stillUnder(ship, pos.x, pos.y),
        pos,
        name: ship.type?.name,
        selected: ui.selection.includes(ship.squad || ship)
      };
      // The space `Hide()` fallback (scripts.js) writes these fields; the renderer already
      // honours them, the HUD and radar must too.
      const group = ship.isSquad ? ship : ship.squad;
      ship.scriptHidden = true;
      if (group) {
        group.scriptHidden = true;
        for (const f of group.fighters || group.members || []) f.scriptHidden = true;
      }
      await tick();
      await tick();
      ui.refresh?.();
      const after = {
        pick: (() => {
          const hit = ui.pick(pos.x, pos.y);
          return hit ? (hit.isSquad ? hit.id : hit.id) : null;
        })(),
        still: ui.stillUnder(ship, pos.x, pos.y),
        drawn: ship.obj.visible,
        selected: ui.selection.includes(ship.squad || ship) || (ship.squad || ship).selected === true
      };
      const gl = r.renderer;
      const fiber =
        gl.isFiberRenderer === true && gl.getContext() instanceof WebGL2RenderingContext && gl.fiberFrames > 0 && gl.info.render.calls > 0;
      return { fiber, before, after, id: ship.id, squadId: ship.squad?.id };
    });
    if (spaceOut.failed) throw Error(spaceOut.failed + ' ' + JSON.stringify(spaceOut));
    console.log('space payload', JSON.stringify(spaceOut));
    assert(spaceOut.fiber, 'expected mounted Fiber/WebGL2 and real space draws');
    check('space: Hide() stops the 3D draw', spaceOut.after.drawn === false, spaceOut.after);
    check(
      'space: the drawn ship is clickable before Hide()',
      spaceOut.before.pick === spaceOut.id || spaceOut.before.pick === spaceOut.squadId,
      spaceOut.before
    );
    check(
      'space: a hidden ship is no longer clicked',
      spaceOut.after.pick !== spaceOut.id && spaceOut.after.pick !== spaceOut.squadId,
      spaceOut.after
    );
    check('space: a hidden ship no longer keeps the hover', spaceOut.after.still === false);
    check('space: the ship is selected before Hide()', spaceOut.before.selected === true, spaceOut.before);
    check('space: a hidden ship leaves the selection', spaceOut.after.selected === false, spaceOut.after);

    check('no page errors', errors.length === 0, errors.slice(0, 3));
    await space.close();
  } finally {
    await brave.close();
  }
  if (failures) {
    console.error(failures + ' hidden-unit presentation check(s) failed');
    process.exitCode = 1;
  } else console.log('PASS: Hide() removes direct picks, hover and existing selection on land and in space');
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
