// The superlaser ribbon's texture animation is presentation, like the tractor
// beam's dots beside it: one authored frame per 1/30 s, frozen while the battle
// is paused and scaled by the speed control. Stepping it once per rendered frame
// made the beam finish its animation during a pause and run faster on a fast display.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { useCheckout } = require('./use-checkout-universal.cjs');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/Shader Error|GL_INVALID|GPUValidationError|Error while (?:validating|parsing)/.test(m.text())) errors.push(m.text().slice(0, 300));
  });
  try {
    await useCheckout(page, { fiber: true });
    await page.goto('http://127.0.0.1:8590/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    const frame = page.frameLocator('#game');
    await frame.locator('.title-menu [data-id="TITLE_PLAY"]').waitFor({ state: 'attached', timeout: 120000 });
    await require('./mounted-space-roster.cjs')(frame, 8);
    const report = await frame.locator('body').evaluate(async () => {
      const raf = () => new Promise(requestAnimationFrame);
      const end = performance.now() + 180000;
      while ((!window.game?.world?.units?.length || window.game.warming) && performance.now() < end) await raf();
      const g = window.game,
        w = g.world,
        R = g.renderer;
      const { db } = await import('/js/gamedata.js');
      const { modelsForType } = await import('/js/game/sim.js');
      const { preloadModels } = await import('/js/model.js');
      const { useAbility } = await import('/js/game/abilities.js');
      // A real stock superweapon: Death Star II and Eclipse both carry a 5-frame,
      // 35-45 unit wide superlaser ribbon that burns for twelve seconds.
      const type = db.type('Eclipse_Super_Star_Destroyer') || db.type('Death_Star_II');
      if (!type) throw Error('No stock superlaser hull in the mounted data');
      const target = w.units
        .filter(u => u.player.id >= 0 && u.player.team !== g.human.team && !u.dead && u.type && !u.isFighter)
        .sort((a, b) => (b.hitRadius || 0) - (a.hitRadius || 0))[0];
      if (!target) throw Error('No enemy hull to fire at');
      await preloadModels([...modelsForType(type)]);
      g.midStep = false;
      g.paused = true;
      w.aiSuspended = true;
      w.fog = false; // The hull must stay rendered so its ribbon is the thing under test.
      target.invulnerable = true;
      const x = target.x - 2600,
        y = target.y,
        heading = Math.atan2(target.y - y, target.x - x);
      const weapon = w.spawn(type, g.human, x, y, heading);
      if (!weapon) throw Error('The superweapon hull did not spawn');
      weapon.invulnerable = true;
      weapon.heading = heading;
      weapon.syncObj?.();
      const st = weapon.abilityState('SUPER_LASER');
      if (!st) throw Error('The hull has no superlaser ability');
      const refused = useAbility(w, weapon, 'SUPER_LASER', true, target);
      if (refused) throw Error('Superlaser refused: ' + refused);
      // Drive the real simulation ticks until the ability's beam is in the world.
      let ticks = 0;
      while (ticks < 360 && !w.beams.some(b => b.kind === 'superlaser')) {
        w.update(1 / 30);
        ticks++;
      }
      if (!w.beams.some(b => b.kind === 'superlaser')) throw Error('No superlaser beam after ' + ticks + ' ticks');
      // The uv origin the ribbon shader scrolls is the animation phase.
      const phase = () => {
        let value = null;
        for (const mesh of R.superLasers?.meshes?.values() || [])
          if (mesh.count > 0) value = mesh.geometry.attributes.uv.array[0];
        return value;
      };
      const draw = () => {
        R.render(w, 0, null);
        return phase();
      };
      const round = v => (v === null ? null : +v.toFixed(4));
      const pausedClock = w.time;
      const still = [];
      for (let i = 0; i < 4; i++) {
        still.push(round(draw()));
        await raf();
      }
      const atResume = round(still[still.length - 1]);
      g.paused = false;
      R.render(w, 1 / 30, null);
      const afterTick = round(phase());
      return {
        fiber: R.renderer?.isFiberRenderer === true,
        fiberFrames: R.renderer?.fiberFrames || 0,
        webgl2: R.renderer?.getContext?.() instanceof WebGL2RenderingContext,
        map: w.map?.file || g.setup?.mapFile,
        hull: type.name,
        frames: st.def.spec ? st.def.spec.num('Num_Anim_Frames', 1) : 1,
        ticks,
        pausedClock: +pausedClock.toFixed(3),
        frozenClock: +w.time.toFixed(3),
        still,
        atResume,
        afterTick
      };
    });
    assert.equal(report.fiber, true, 'The mounted window must use the Fiber renderer');
    assert.ok(report.fiberFrames > 0, 'Genuine Fiber draws: ' + report.fiberFrames);
    assert.equal(report.webgl2, true, 'Fiber must be drawing through WebGL2');
    assert.ok(report.frames > 1, 'The mounted data must animate the beam texture: ' + report.frames);
    assert.equal(report.still[0] === null, false, 'The beam ribbon is drawn: ' + JSON.stringify(report.still));
    assert.equal(new Set(report.still).size, 1, 'The beam does not animate while the battle clock is paused: ' + JSON.stringify(report.still));
    assert.equal(report.frozenClock, report.pausedClock, 'The paused battle clock did not advance');
    assert.notEqual(report.afterTick, report.atResume, 'The beam still animates on a resumed 1/30 s tick: ' + report.afterTick);
    assert.deepEqual(errors, [], 'No page or shader errors');
    console.log(JSON.stringify({ ...report, errors }));
  } finally {
    await page.close().catch(() => {});
    await browser.close().catch(() => {});
  }
})();
