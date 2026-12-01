// Mounted Universal regression: an attack order must produce damage, visible fire and decoded weapon audio.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');
const { fleetSpec, stageFleet } = require('./webgpu-fleet-engagement.cjs');

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 640 }, serviceWorkers: 'block' });
    await useCheckout(page, { fiber: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if (/Shader Error|GL_INVALID|WebGL: INVALID_/.test(msg.text())) errors.push(msg.text()); });
    await page.goto('http://127.0.0.1:8590/' + (process.argv.includes('--webgl') ? '#webgl' : ''));
    const ui = page.frameLocator('#game');
    const mod = process.argv.includes('--fotr') ? '1976399102' : '';
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    if (mod) {
      await ui.locator('[data-id="TITLE_PLAY"]:visible').waitFor({ timeout: 60000 });
      await frame.evaluate(id => parent.postMessage({ kind: 'universal-select', id, mode: 'instant' }, document.querySelector('meta[name="swr-universal"]').content), mod);
    } else {
      for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON']) await ui.locator(`[data-id="${id}"]:visible`).first().click({ timeout: 60000 });
    }
    const board = ui.locator(`.op-setup[data-profile="${mod || 'stock'}"]`);
    await board.getByRole('searchbox').fill(mod ? 'Kuat space' : 'Abregado Rae Forces of Corruption space');
    const map = mod ? '_MOD_SPACE_KUAT_OCEANFOREST_01_LOW_SHIPYARD_RING_AN.ted' : fleetSpec.map;
    await board.locator(`[data-source="${mod || 'stock'}"][data-file=${JSON.stringify(map)} i]`).first().click();
    await board.locator('.op-go:enabled').click();
    await frame.waitForFunction(() => window.game?.renderer?.draw && game.world?.time > 1 && !game.warming, null, { timeout: 90000 });
    assert.equal((await frame.evaluate(() => game.setup.mapFile)).toUpperCase(), map.toUpperCase());
    const result = await frame.evaluate(async () => {
      const g = game, w = g.world, audio = g.audio, r = g.renderer;
      g.paused = true;
      if (g.cine?.on) g.cine.stop();
      const aud = { ctx: audio.ctx?.state, sfxVolume: audio.sfxVolume, menuOnly: audio.menuOnly, hasAudio: !!w.audio, volume: audio.master?.gain.value };
      const { db } = await import('/js/gamedata.js');
      const events = new Map(), play = audio.play;
      audio.play = function (name, x, ...args) {
        const key = name?.trim().toUpperCase();
        const event = key && db.sfx.get(key);
        if (event && x !== undefined) events.set(key, event.name);
        return play.call(this, name, x, ...args);
      };
      window.battleFeedback = { events };
      const { loadContent } = await import('/js/content.js');
      const { edition } = await import('/js/edition.js');
      return { aud, edition: edition(), order: (await loadContent()).mods.map(m => m.workshop).reverse(), map: g.setup.mapFile,
        backend: r.renderer.isFiberRenderer ? 'fiber' : r.gpu ? 'webgpu' : 'webgl', orbital: !!r.fiberOrbital };
    });
    console.log('boot:', result);
    assert.equal(result.edition, 'foc');
    assert.deepEqual(result.order, mod ? [mod] : []);
    assert.equal(result.backend, process.argv.includes('--webgl') ? 'webgl' : 'fiber');
    assert.equal(result.orbital, result.backend === 'fiber');
    if (!mod) console.log('fixture:', await frame.evaluate(stageFleet, { ...fleetSpec, warmTicks: 12 }));
    else console.log('fixture:', await frame.evaluate(async () => {
      const { seedSim } = await import('/js/game/simrandom.js');
      const { execute } = await import('/js/game/commands.js');
      const { db } = await import('/js/gamedata.js');
      const g = game, w = g.world;
      const { modelsForType } = await import('/js/game/sim.js');
      const { preloadModels } = await import('/js/model.js');
      const types = ['Skirmish_CR90', 'Skirmish_Arquitens'].map(name => db.type(name));
      const players = [g.human, w.players.find(p => p.id >= 0 && p.team !== g.human.team)];
      if (!players[1] || types.some(t => !t)) throw Error('Missing pinned FotR ships');
      await preloadModels(types.flatMap(type => [...modelsForType(type)]));
      g.settle();
      g.midStep = false;
      w.aiSuspended = true;
      w.fog = false;
      for (const u of [...w.units]) w.removeUnit(u);
      for (const q of w.squads) q.dead = true;
      w.units.length = w.squads.length = w.projectiles.length = w.respawns.length = 0;
      for (const team of w.teams) team.station = null;
      w.time = 10;
      seedSim(20261201);
      const ships = types.map((type, i) => w.spawn(type, players[i], i ? 450 : -450, 0, i ? Math.PI : 0));
      for (let i = 0; i < ships.length; i++) execute(w, ships[i].player, { c: 'attack', u: [ships[i].id], t: ships[1 - i].id });
      Object.assign(g.renderer.rig, { x: 0, y: 0, dist: 2600, yaw: 0 });
      const { weaponFireSound } = await import('/js/game/weaponswap.js');
      battleFeedback.missileEvents = ships.flatMap(u => u.hardpoints.filter(h => h.proj?.str('Projectile_Category').trim().toUpperCase() === 'MISSILE').map(h => weaponFireSound(u.type, h).toUpperCase()));
      return { ships: ships.map(u => u.type.name), missileEvents: battleFeedback.missileEvents };
    }));
    const fight = await frame.evaluate(async () => {
      const g = game, w = g.world, r = g.renderer, audio = g.audio;
      const n = w.projectiles.length;
      const health = u => u.health + u.shield + (u.hardpoints || []).reduce((sum, h) => sum + (h.health || 0), 0);
      const before = new Map(w.units.filter(u => u.player.id >= 0).map(u => [u, health(u)]));
      let shots = n;
      const decoded = new Set(), types = new Set();
      const collect = () => {
        for (const [key, instanceName] of battleFeedback.events)
          if ([...(audio.instances.get(instanceName) || [])].some(i => i.source?.buffer && i.gain?.gain.value > 0)) decoded.add(key);
      };
      for (let j = 0; j < 25; j++) {
        for (let i = 0; i < 6; i++) {
          w.update(1 / 30);
          shots = Math.max(shots, w.projectiles.length);
          for (const p of w.projectiles) if (!p.hidden) types.add(p.def);
        }
        await new Promise(requestAnimationFrame);
        collect();
      }
      const damage = [...before].filter(([u, h]) => health(u) < h).map(([u, h]) => [u.type.name, Math.round(h - health(u))]);
      const projectiles = [...types].map(p => [p.name, p.str('Projectile_Category').trim().toUpperCase()]);
      return { shots, damage, visibleShots: w.projectiles.filter(p => !p.hidden).length, projectiles, decoded: [...decoded], missileDecoded: battleFeedback.missileEvents?.some(e => decoded.has(e)), audioState: audio.ctx?.state };
    });
    console.log('fight:', fight);
    assert.deepEqual(errors, []);
    assert(fight.shots && fight.damage.length, 'No projectiles or damage');
    assert(fight.projectiles.some(([, category]) => category === 'LASER'), 'No visible laser rounds in flight');
    assert(fight.projectiles.some(([, category]) => category === 'MISSILE'), 'No visible missiles in flight');
    assert(fight.audioState === 'running' && fight.decoded.length, 'No decoded weapon effects with nonzero gain');
    if (mod) assert(fight.missileDecoded, 'No mounted missile launch cue decoded');
    // Render the retail GPU batches in isolation: no sky, muzzle flash or HUD can count as a shot.
    for (const category of ['LASER', 'MISSILE']) {
      const pixels = await frame.evaluate(async category => {
        const T = await import('three'), { renderer: view, world } = game, r = view.renderer;
        const is = p => !p.hidden && p.def.str('Projectile_Category').trim().toUpperCase() === category;
        for (let i = 0; i < 180 && !world.projectiles.some(is); i++) world.update(1 / 30);
        const all = world.projectiles, shots = all.filter(is);
        if (!shots.length) throw Error('No in-flight shot for pixel probe: ' + category);
        world.projectiles = shots;
        try {
          for (let i = 0; i < 90 && !shots.some(p => p.fxs?.length); i++) {
            await new Promise(requestAnimationFrame);
            if (shots.every(p => p.def.num('Projectile_Custom_Render', 0) > 0)) break;
          }
          await new Promise(requestAnimationFrame);
          const meshes = [view.pills.mesh, view.kites.mesh, view.missileHeads?.mesh, ...view.shotModels.pools.map(p => p.im)]
            .filter(m => m?.visible && (m.isInstancedMesh ? m.count : m.geometry.instanceCount) > 0);
          const scene = new T.Scene(), target = new T.WebGLRenderTarget(960, 640), prior = r.getRenderTarget();
          scene.background = new T.Color(0);
          for (const m of meshes) scene.add(m.clone());
          const attached = shots.filter(p => p.fxs?.length);
          try {
            r.setRenderTarget(target);
            r.clear();
            r.render(scene, view.camera);
            const bytes = new Uint8Array(960 * 640 * 4);
            r.readRenderTargetPixels(target, 0, 0, 960, 640, bytes);
            let lit = 0, peak = 0;
            for (let i = 0; i < bytes.length; i += 4) {
              const c = Math.max(bytes[i], bytes[i + 1], bytes[i + 2]);
              if (c >= 10) lit++;
              peak = Math.max(peak, c);
            }
            return { category, shots: shots.length, draws: meshes.length, emitters: attached.length, lit, peak };
          } finally { r.setRenderTarget(prior); target.dispose(); }
        } finally { world.projectiles = all; }
      }, category);
      console.log('pixels:', pixels);
      assert(pixels.lit > 0, `${category} did not paint any projectile pixels`);
      if (mod && category === 'MISSILE') assert(pixels.emitters > 0, 'The authored missile trail never attached');
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
