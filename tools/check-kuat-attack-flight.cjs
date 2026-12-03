// Scored flight preset in a disposable mounted Universal Instant Battle.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

const common = { edition: 'foc', x: -1250, y: 0, tx: 0, ty: 0, heading: 0, targetHeading: Math.PI, seed: 47, ticks: 720 };
const preset = process.argv.includes('--fall') ? {
  ...common, profile: '1976399102', map: '_MOD_SPACE_KUAT_OCEANFOREST_01_LOW_SHIPYARD_RING_AN.TED',
  wing: 'H60_Tempest_Squadron_Buildable', hull: 'Skirmish_Recusant_Light_Destroyer'
} : {
  ...common, profile: 'stock', map: '_MP_SPACE_KUAT.TED', wing: 'TIE_Interceptor_Squadron', hull: 'Calamari_Cruiser'
};
const baseline = process.argv.includes('--baseline');
(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      if (window === window.top || !/^https?:$/.test(location.protocol)) return;
      // Fixed stepping needs the page to own the sim. Do not change the iframe URL
      // the mounted host associates with the pending launch.
      const has = URLSearchParams.prototype.has;
      URLSearchParams.prototype.has = function (name, ...args) {
        return name === 'nospaceworker' || has.call(this, name, ...args);
      };
    });
    await useCheckout(page, { fiber: true });
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const ui = page.frameLocator('#game');
    await ui.locator('[data-id="TITLE_PLAY"]:visible').waitFor();
    const gameFrame = () => page.frames().find(f => f.parentFrame() === page.mainFrame());
    const switchMode = (id, mode) => gameFrame().evaluate(({ id, mode }) => {
      parent.postMessage({ kind: 'universal-select', id, mode }, document.querySelector('meta[name="swr-universal"]').content);
    }, { id, mode });
    if (preset.profile !== 'stock') {
      await switchMode(preset.profile, 'title');
      await ui.locator(`meta[name="swr-still-scope"][content^="${preset.profile}:"]`).waitFor({ state: 'attached' });
      await ui.locator('[data-id="TITLE_PLAY"]:visible').waitFor();
    }
    await gameFrame().evaluate(async p => {
      const { instantRoster, shipsOf, INSTANT_BUDGET_MAX: budget } = await import('/js/game/instantbattle.js');
      const players = ['Empire', 'Rebel'].map((faction, team) => {
        const type = team ? p.hull : p.wing, roster = instantRoster(faction);
        const entry = roster.find(r => shipsOf(r.type).some(t => t.name === type));
        const army = p.profile === 'stock' ? [entry?.name].filter(Boolean) : roster.filter(r => !r.hero).slice(0, 14).map(r => r.name);
        if (!army.length) throw Error(`Preset unit not in roster: ${type}`);
        return { faction, team, budget, kind: team ? 'medium' : 'you', color: team ? '#ff4444' : '#4488ff', army };
      });
      localStorage.setItem('swr-instant-setup', JSON.stringify({ turn: Math.PI, budget, players }));
    }, preset);
    if (preset.profile === 'stock') {
      await ui.locator('[data-id="TITLE_PLAY"]:visible').click();
      await ui.locator('[data-id="IDC_INSTANT_BATTLE_BUTTON"]:visible').click();
    } else await switchMode(preset.profile, 'instant');
    const board = ui.locator(`.op-setup[data-profile="${preset.profile}"]`);
    await board.getByRole('searchbox', { name: 'Search battlefields' }).fill('Kuat space');
    await board.locator(`[data-source="${preset.profile}"][data-domain="space"][data-file="${preset.map}" i]`).first().click();
    await board.locator('.op-go:enabled').click();
    await ui.locator('#cmdbar:visible').waitFor({ timeout: 45000 }).catch(async e => {
      console.error('Mount:', errors, await gameFrame().evaluate(() => ({ mode:window.game?.setup?.type, notices:[...document.querySelectorAll('[role=status], [role=alert]')].map(x=>x.innerText).filter(Boolean).slice(0, 10), loading:document.querySelector('#loading')?.innerText?.slice(0, 350), ready:!!window.game?.ui?.bar, paused:window.game?.paused })).catch(() => 'frame unavailable'));
      throw e;
    });
    const frame = gameFrame();
    await frame.waitForFunction(() => window.game?.ui?.bar && game.setup.instant && document.querySelector('#loading.hidden'), null, { timeout: 45000 });
    const receipt = await frame.evaluate(async ({ p, baseline }) => {
      const { edition } = await import('/js/edition.js');
      const { loadContent } = await import('/js/content.js');
      const { seedSim } = await import('/js/game/simrandom.js');
      const { installBattlePhysics } = await import('/js/game/battle-physics.js');
      const { loadWreckPhysics } = await import('/js/game/rapier-runtime.js');
      game.paused = true;
      game.noSave = true;
      game.cine?.stop();
      const w = game.world;
      let wing, hull;
      if (p.profile === 'stock') {
        wing = w.squads.find(u => u.player === game.human && u.type.name === p.wing);
        hull = w.units.find(u => u.player.id >= 0 && u.player.team !== game.human.team && u.type.name === p.hull);
      } else {
        // The host may generate its own draft when changing profiles. Pin the
        // exact mounted types in the starting state, not its random opening fleet.
        const { db } = await import('/js/gamedata.js');
        const { modelsForType, resetEntityIds } = await import('/js/game/sim.js');
        const { preloadModels } = await import('/js/model.js');
        const types = [db.type(p.wing), db.type(p.hull)];
        if (types.some(t => !t)) throw Error('Pinned Workshop types unavailable');
        const names = new Set(), seen = new Set();
        for (const t of types) modelsForType(t, null, names, seen);
        await preloadModels([...names].filter(Boolean));
        for (const u of w.units) { u.dead = true; u.obj.visible = false; }
        for (const s of w.squads) s.dead = true;
        w.units.length = w.squads.length = 0;
        w.bonusHolders.length = 0;
        w.bonusGroups?.clear();
        seedSim(p.seed);
        resetEntityIds();
        wing = w.spawn(types[0], game.human, p.x, p.y, p.heading);
        const opposing = w.players.find(u => u.id >= 0 && u.team !== game.human.team);
        hull = w.spawn(types[1], opposing, p.tx, p.ty, p.targetHeading);
        if (!wing.isSquad || !hull.model || !hull.isMobile) throw Error('Pinned Workshop models or unit classes unavailable');
      }
      if (game.mirror || !w.ramImpacts || !wing || !hull || edition() !== p.edition || game.setup.mapFile.toUpperCase() !== p.map)
        throw Error(`Preset mismatch: ${edition()} ${game.setup.mapFile} worker=${!!game.mirror}; wing=${!!wing}, hull=${!!hull}`);
      if (baseline) installBattlePhysics(w, await loadWreckPhysics(), 'space', 6);
      for (const s of w.squads) if (s !== wing) s.dead = true;
      for (const u of w.units) if (u !== hull && u.squad !== wing) u.dead = true;
      w.time = 0;
      w.fog = false;
      seedSim(p.seed);
      hull.setOrder({ kind: 'idle' });
      hull.playerHoldFire = true;
      hull.garrison.length = 0;
      Object.assign(hull, { x: p.tx, y: p.ty, z: hull.type.num('Layer_Z_Adjust', 0), heading: p.targetHeading, speed: 0, roll: 0, hyper: null });
      hull.syncObj();
      wing.hyper = 0;
      for (const f of wing.fighters) {
        const z = hull.z + 55 + f.slot.z;
        Object.assign(f, { x: p.x + f.slot.x, y: p.y + f.slot.y, z, heading: p.heading, speed: f.maxSpeed * 0.8, pitch: 0, roll: 0, hyper: null });
        f.fstate.loop = f.fstate.avoid = undefined;
        f.syncObj();
      }
      game.settle();
      game.ui.select([wing]);
      const command = { c: 'attack', u: [wing.id], t: hull.id };
      game.command(command);
      if (wing.order.target !== hull) throw Error('Live game rejected the attack order');
      let lateShots = 0;
      const launch = w.launch.bind(w), damage = w.damage.bind(w);
      // Score actual launches, but don't let weapons end the flight test early.
      w.damage = (target, amount, opts) => { if (target !== hull || !opts?.proj) return damage(target, amount, opts); };
      w.launch = (projectile, shooter, ...rest) => {
        const fired = launch(projectile, shooter, ...rest);
        if (fired && shooter.squad === wing && w.time > 6) lateShots++;
        return fired;
      };
      const tracks = wing.fighters.map(f => ({ id: f.id, f, start: [f.x, f.y, f.z], a: Math.atan2(f.y - hull.y, f.x - hull.x), sweep: 0, distance: Infinity }));
      for (let i = 0; i < p.ticks; i++) {
        w.update(1 / 30);
        for (const s of tracks) {
          const dx = s.f.x - hull.x, dy = s.f.y - hull.y, a = Math.atan2(dy, dx), d = a - s.a;
          s.sweep += Math.atan2(Math.sin(d), Math.cos(d));
          s.a = a;
          s.distance = Math.min(s.distance, Math.hypot(dx, dy));
        }
      }
      return {
        edition: edition(), mods: (await loadContent()).mods.map(m => m.workshop), map: game.setup.mapFile,
        renderer: game.renderer.renderer.isFiberRenderer ? 'Fiber' : game.gpuOn ? 'WebGPU' : 'WebGL',
        rule: w.battlePhysicsRule, wing: wing.type.name, target: hull.type.name, seed: p.seed, ticks: p.ticks,
        command, stops: w.ramImpacts.motionStops, impacts: w.ramImpacts.impacts, lateShots,
        tracks: tracks.map(({ id, f, start, sweep, distance }) => ({ id, start, sweep: +sweep.toFixed(3), distance: +distance.toFixed(2), dead: f.dead }))
      };
    }, { p: preset, baseline });
    console.log(JSON.stringify(receipt));
    assert.deepEqual(errors, []);
    assert.deepEqual(receipt.mods, preset.profile === 'stock' ? [] : [preset.profile]);
    assert.equal(receipt.renderer, 'Fiber');
    assert(receipt.tracks.length > 1);
    assert.equal(receipt.impacts, 0, 'No ramming during ordinary attack');
    assert.equal(receipt.stops, 0, 'No collision stops during ordinary attack');
    assert(receipt.lateShots > 0, 'Fighters still fire on later passes');
    assert(receipt.tracks.every(s => !s.dead && Math.abs(s.sweep) > 1), 'Every fighter survives and turns around the target');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
