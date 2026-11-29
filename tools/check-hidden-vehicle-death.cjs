// Mounted timing/control fixture: identical T2-B deaths with a finite, different-model
// clone. Only the detailed non-obstacle must avoid the second Three.js instance.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const p = await browser.newPage(),
      errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.goto('http://127.0.0.1:8590/#vehicle-wrecks');
    const body = p.frameLocator('#game').locator('body');
    const result = await body.evaluate(async () => {
      const until = performance.now() + 120000;
      while (!window.game?.vehicleWrecks || !game.ui || game.warming) {
        if (performance.now() > until) throw Error('No mounted wreck fixture');
        await new Promise(r => setTimeout(r, 60));
      }
      const { world: w, vehicleWrecks: layer } = game,
        { db } = await import('/js/gamedata.js');
      const tanks = w.units.filter(u => u.type.name === 'T2B_Tank'),
        walker = w.units.find(u => u.type.name === 'AT_ST_Walker');
      if (!game.paused || tanks.length !== 3 || !walker.anims.die) throw Error('Unexpected fixture');
      const wait = 0.5,
        duration = walker.anims.die.duration,
        file = walker.type.str('Land_Model_Name');
      const fading = w.units.filter(u => u.type.name === 'AT_ST_Walker').slice(0, 2);
      const clones = new Map(),
        keys = ['captured', 'fallback', 'obstacle', 'hiddenFade', 'stockFade'];
      const resolve = db.type.bind(db);
      db.type = name => clones.get(name) || resolve(name);
      const addParts = layer.buildVehicle.bind(layer);
      layer.buildVehicle = (u, r) => u !== tanks[1] && u !== fading[1] && addParts(u, r);
      const ends = [],
        events = new Map();
      for (const [hook, kind] of [
        ['onFx', 'fx'],
        ['onSound', 'sfx']
      ]) {
        const old = w[hook];
        w[hook] = function (name, ...args) {
          if (events.has(name)) ends.push([events.get(name), kind, w.time]);
          else old?.apply(this, [name, ...args]);
        };
      }
      const survivors = [],
        spawn = w.spawnSurvivors.bind(w);
      w.spawnSurvivors = u => {
        survivors.push(u);
        return spawn(u);
      };
      const controls = [...tanks, ...fading].map((u, i) => {
        const key = keys[i],
          cname = 'CHECK_CLONE_' + key,
          orig = u.type,
          target = Object.create(orig),
          clone = Object.create(orig);
        const fx = 'CHECK_FX_' + key,
          sfx = 'CHECK_SFX_' + key;
        events.set(fx, key);
        events.set(sfx, key);
        // Stock AT-ST art and its real indexed DIE clip; only clone policy/timing is synthetic.
        clone.str = k => ({ Land_Model_Name: file, Specific_Death_Anim_Index: i < 3 ? '0' : '', Death_SFXEvent_End_Die: sfx })[k] || '';
        clone.list = k => (k === 'Death_Explosions_End' && i < 3 ? [fx] : []);
        clone.num = (k, d) => ({ Death_Persistence_Duration: wait, Custom_Hard_XExtent: 16, Custom_Hard_YExtent: 16 })[k] ?? d;
        clone.has = k => k === 'Death_Persistence_Duration';
        clone.bool = k => k === 'Death_Clone_Is_Obstacle' && key === 'obstacle';
        clones.set(cname, clone);
        target.list = k => (k === 'Death_Clone' ? ['Damage_Normal', cname] : orig.list(k));
        u.type = target;
        const inst = u.inst,
          n = u.holder.children.length;
        w.hurt(u, 1e9, null);
        return { u, inst, n, key };
      });
      // Let both the visible controls and the clock-only case resolve the selected clone clip.
      const timeout = performance.now() + 15000;
      while (!controls.every(({ u }) => Math.abs(u.lieFor - wait - duration) < 1e-6) && performance.now() < timeout)
        await new Promise(r => setTimeout(r, 20));
      const obs = tanks[2],
        cells = [...(obs.footprint || [])];
      const samples = controls.map(({ u, inst, n, key }) => ({
        key,
        original: u.inst === inst,
        added: u.holder.children.length - n,
        hidden: !u.holder.visible,
        animated: !!u.anim,
        parts: layer.live.find(r => r.u === u)?.pieces.length || 0,
        clock: u.lieFor,
        survivorCalls: survivors.filter(v => u === v).length
      }));
      w.aiSuspended = true;
      const start = w.time;
      const fades = [0, 0],
        skin = w.skin.bind(w);
      w.skin = u => {
        const i = fading.indexOf(u);
        if (i >= 0 && u.fadeAt !== undefined) fades[i]++;
        return skin(u);
      };
      const blocked = cells.length > 0 && cells.every(k => !w.open[k]);
      for (let i = 0; i < Math.ceil((duration + wait + 1) * 30); i++) w.update(1 / 30);
      return {
        samples,
        fades,
        clock: duration + wait,
        ends: ends.map(([k, t, at]) => [k, t, at - start]),
        blocked,
        unblocked: cells.length > 0 && cells.every(k => w.open[k]),
        gone: controls.every(({ u }) => u.gone),
        drawn: layer.live.find(r => r.u === tanks[0])?.pieces.every(p => p.root.visible && p.root.parent === game.scene)
      };
    });
    console.log(JSON.stringify(result));
    const [kept, fallback, obstacle] = result.samples;
    assert(kept.original && !kept.added && !kept.animated, 'captured non-obstacle built or bound an invisible clone');
    assert(kept.hidden && kept.parts >= 2 && result.drawn);
    assert(!fallback.original && fallback.added === 1 && fallback.animated && !fallback.hidden && !fallback.parts);
    assert(!obstacle.original && obstacle.added === 1 && obstacle.animated && obstacle.parts && result.blocked && result.unblocked);
    assert(result.gone && result.samples.every(s => s.survivorCalls === 1 && Math.abs(s.clock - result.clock) < 1e-6));
    for (const { key } of result.samples.slice(0, 3))
      for (const effect of ['fx', 'sfx']) {
        const hits = result.ends.filter(e => e[0] === key && e[1] === effect);
        assert(hits.length === 1 && hits[0][2] >= result.clock - 1e-6 && hits[0][2] <= result.clock + 1 / 30 + 1e-6);
      }
    const fadeEnds = result.ends.filter(e => e[0].endsWith('Fade'));
    assert(
      result.fades[0] === 0 &&
        result.fades[1] > 0 &&
        fadeEnds.length === 2 &&
        fadeEnds.every(e => e[1] === 'sfx') &&
        fadeEnds[0][2] === fadeEnds[1][2] &&
        fadeEnds[0][2] > result.clock
    );
    assert.deepEqual(errors, []);
    console.log('PASS: hidden clone skipped; authored timing, end effects, fallback and obstacle lifetime preserved');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
