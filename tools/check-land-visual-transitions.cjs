// Controlled fixture on mounted stock FoC Tatooine: checks chase-camera framing,
// CSS visibility and removal of an animation-less transport. No retail bytes or saves.
// --baseline overrides only the three production files with their pinned Nightly bytes.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const { homedir } = require('node:os');
const { join, resolve } = require('node:path');
const { useCheckout } = require('./use-checkout-universal.cjs');

(async () => {
  const projectLauncher = join(__dirname, 'brave-browser.cjs');
  const launcher = process.env.EWR_BRAVE_LAUNCHER
    ? resolve(process.env.EWR_BRAVE_LAUNCHER)
    : existsSync(projectLauncher)
      ? projectLauncher
      : join(homedir(), '.pi', 'agent', 'skills', 'agent-browsers', 'browser.cjs');
  const browser = await require(launcher).launchBrave({ headless: true });
  let page;
  try {
    page = await browser.newPage({ viewport: { width: 1000, height: 640 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(150000);
    await useCheckout(page, { fiber: true });
    if (process.argv.includes('--baseline')) {
      for (const name of ['/js/game/chaseview.js', '/js/game/cinematictransport.js', '/style.css']) {
        const body = execFileSync('git', ['show', `479ed2ee69d1cf9fb8b061084f87aaf135cc3f86:public${name}`], {
          cwd: resolve(__dirname, '..'),
          encoding: 'utf8'
        });
        await page.route(
          url => url.hostname === '127.0.0.1' && url.pathname === name,
          route => route.fulfill({ contentType: name.endsWith('.css') ? 'text/css' : 'application/javascript', body })
        );
      }
    }
    await page.goto('http://127.0.0.1:8590/#ground-offensive', { waitUntil: 'domcontentloaded' });
    const frame = page.frameLocator('#game');
    await frame.locator('#loading.hidden').waitFor({ state: 'attached' });
    const result = await frame.locator('body').evaluate(async () => {
      const step = () => new Promise(requestAnimationFrame);
      const deadline = performance.now() + 90000;
      while ((!window.game?.ownSquads || game.warming || !game.world.units.length) && performance.now() < deadline) await step();
      const g = game,
        w = g.world,
        r = g.renderer;
      const fiber = r.isFiberRenderer === true && !g.gpuOn && r.getContext() instanceof WebGL2RenderingContext;
      if (!fiber) throw Error('Expected mounted Fiber/WebGL2');
      const { CinematicTransports } = await import('/js/game/cinematictransport.js');
      const T = await import('three');
      g.paused = true;
      globalThis.directControl = true;
      const scale = u => Math.max(u.hitRadius || 0, u.aimZ || 0, 8);
      const list = g
        .ownSquads()
        .filter(q => !q.dead && q.members?.[0]?.holder && !q.members[0].inside)
        .sort((a, b) => scale(a.members[0]) - scale(b.members[0]));
      if (list.length < 2) throw Error('Need a light and heavy stock subject');
      const [small, big] = [list[0], list.at(-1)];
      const start = r.fiberFrames;
      let draws = 0;
      const render = r.render;
      r.render = function (scene, camera) {
        const result = render.call(this, scene, camera);
        if (scene === g.scene && this.info.render.calls > 0) draws++;
        return result;
      };
      g.ui.select([small]);
      g.toggleDirect();
      g.toggleChase();
      const C = g.chase;
      // Set a partially completed blend deterministically; all three orders use game methods.
      C.k = 0.5;
      C.look(300, 0);
      const oldYaw = C.yaw,
        oldDist = C.dist;
      g.releaseDirect();
      g.ui.select([big]);
      g.toggleDirect();
      g.toggleChase();
      const chase = { oldYaw, oldDist, yaw: C.yaw, heading: big.members[0].heading, distance: C.dist, min: C.min };
      g.cine.start({ playerCamera: true });
      await step();
      const during = [getComputedStyle(C.reticle).display, getComputedStyle(C.note).display];
      g.cine.stop();
      await step();
      const after = [getComputedStyle(C.reticle).display, getComputedStyle(C.note).display];
      g.releaseDirect();

      // Explicit missing-asset fixture: ready LAND leg with both clips absent.
      // Keep the real land scene and draw a proxy mesh instead of changing the installed stock assets.
      const holder = new T.Mesh(new T.BoxGeometry(6, 6, 6), new T.MeshBasicMaterial({ color: 0xff813e }));
      holder.frustumCulled = false;
      holder.position.set(g.view.x, g.view.y, w.groundZ(g.view.x, g.view.y) + 20);
      let proxyDraws = 0;
      holder.onBeforeRender = renderer => {
        if (renderer === r) proxyDraws++;
      };
      g.scene.add(holder);
      const unit = { holder };
      const q = { members: [unit] };
      const clock = { time: 0, scene: g.scene };
      const manager = new CinematicTransports({ world: clock });
      manager.entries.push({ ready: true, q, mode: 1, anim: null, at: 0, takeoff: null, request: { idle: 2, persist: false } });
      const waitDraw = async () => {
        const old = draws,
          timeout = performance.now() + 9000;
        while (draws === old && performance.now() < timeout) await step();
        if (draws === old) throw Error(`No scene draw (Fiber frames ${r.fiberFrames}, suspended ${g.modeSuspended})`);
      };
      await waitDraw();
      const beforeProxyDraws = proxyDraws;
      for (let i = 1; i <= 90; i++) {
        clock.time = i / 30;
        manager.update();
      }
      await waitDraw();
      const transport = {
        beforeProxyDraws,
        afterProxyDraws: proxyDraws - beforeProxyDraws,
        attached: holder.parent === g.scene,
        remaining: manager.entries.length
      };
      holder.removeFromParent();
      holder.geometry.dispose();
      holder.material.dispose();
      g.modeSuspended = true;
      r.render = render;
      return { map: g.map.file, fiber, frames: r.fiberFrames - start, draws, chase, sight: { during, after }, transport };
    });
    console.log(JSON.stringify(result));
    assert.deepEqual(errors, []);
    assert.match(result.map, /tatooine/i);
    assert.ok(result.fiber && result.frames > 0 && result.draws > 0);
    assert.ok(result.transport.beforeProxyDraws > 0, 'transport proxy must be drawn before its idle window ends');
    const { chase, sight, transport } = result;
    assert.deepEqual(
      {
        chase: chase.yaw === chase.heading && chase.distance >= chase.min,
        sight: sight.during.every(v => v === 'none') && sight.after.every(v => v === 'block'),
        transport: !transport.attached && transport.remaining === 0 && transport.afterProxyDraws === 0
      },
      { chase: true, sight: true, transport: true }
    );
  } finally {
    await page?.close();
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
