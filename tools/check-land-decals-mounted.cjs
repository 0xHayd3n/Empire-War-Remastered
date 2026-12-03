// Controlled regression on the mounted stock FoC Clash on Tatooine vignette.
// Measures the decal batch and its land-scene draw, not pixels or live unit orders.
// Use --baseline to serve the original modules in this browser context only.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');
const baseline = process.argv.includes('--baseline');

(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  let page;
  try {
    page = await b.newPage({ viewport: { width: 1366, height: 768 } });
    await useCheckout(page, { fiber: true });
    if (baseline) {
      for (const name of ['landdecals', 'land-scars', 'landgame', 'terrain-craters']) {
        const file = `public/js/game/${name}.js`;
        const body = execFileSync('git', ['show', `479ed2ee69d1cf9fb8b061084f87aaf135cc3f86:${file}`], {
          cwd: resolve(__dirname, '..'),
          encoding: 'utf8'
        });
        await page.route(`**/js/game/${name}.js`, route => route.fulfill({ contentType: 'text/javascript', body }));
      }
    }
    await page.goto('http://127.0.0.1:8590/#ground-offensive', { waitUntil: 'domcontentloaded' });
    await page.locator('#game').waitFor({ state: 'attached', timeout: 120000 });
    page.setDefaultTimeout(120000);
    const frame = page.frameLocator('#game');
    const report = await frame.locator('body').evaluate(
      async () => {
        const until = performance.now() + 130000;
        const wait = () => new Promise(r => setTimeout(r, 120));
        while (!window.game?.ui || game.warming || !game.world?.units?.length) {
          if (performance.now() > until) throw Error(`No mounted battle: ${location.href}`);
          await wait();
        }
        game.paused = false;
        while (!game.world.units.some(u => u.tracks && !u.dead && u.seen !== false)) {
          if (performance.now() > until) throw Error(`No tracked unit on ${game.map.file}`);
          await wait();
        }
        const g = game,
          w = g.world,
          D = g.decals,
          R = g.renderer;
        if (!R.isFiberRenderer || g.gpuOn || !(R.getContext() instanceof WebGL2RenderingContext))
          throw Error('Mounted land renderer is not Fiber/WebGL2');
        const u = w.units.find(u => u.tracks && !u.dead && u.seen !== false);
        g.paused = true;
        const x = u.x,
          seen = u.seen;
        // Track one stock vehicle under controlled positions/visibility without intervening sim ticks.
        const stamps = () => D.next;
        const countSince = i => (stamps() + 2400 - i) % 2400;
        const start = stamps();
        for (let i = 0; i < 12; i++) {
          u.x += 5;
          D.trail([u], null, null, null);
        }
        const visible = countSince(start),
          hiddenAt = stamps(),
          odo = u.tracks.S.odo;
        u.seen = false;
        for (let i = 0; i < 20; i++) {
          u.x += 10;
          D.trail([u], null, null, null);
        }
        const hidden = countSince(hiddenAt),
          hiddenOdo = u.tracks.S.odo - odo,
          revealAt = stamps();
        u.seen = true;
        u.x += 1;
        D.trail([u], null, null, null);
        const revealBurst = countSince(revealAt);
        u.x = x;
        u.seen = seen;
        u.markAt[0] = x;

        const S = g.scars;
        const proj = {
          num: (k, d) => ({ Projectile_Blast_Area_Range: 46, Projectile_Blast_Area_Damage: 70, Projectile_Damage: 40 })[k] ?? d,
          str: () => ''
        };
        const site = (dx, concealed) => {
          const ax = x + dx,
            ay = u.y;
          const i = D.next;
          D.put(ax, ay, 8, 6, 0, { uv: [0, 0, 1, 1], strength: 1, bump: 0, tex: 1 }, { born: w.time, seconds: 60 });
          const z = S.visibleZ(ax, ay);
          const hit = S.shot({ ax, ay, z, ground: true, damage: 40, w: { proj } }, concealed);
          const at = () => S.visibleZ(ax, ay);
          return { hit, z, at, drift: () => Math.abs(D.mesh.instanceMatrix.array[16 * i + 14] - 0.35 - at()) };
        };
        const visibleHit = site(26, false),
          fogHit = site(-48, true);
        const fogBefore = fogHit.z - fogHit.at();
        if (fogHit.hit) {
          const fogged = w.viewFogged,
            reveal = S.nextReveal;
          try {
            w.viewFogged = () => false;
            S.nextReveal = w.time;
            S.update();
          } finally {
            w.viewFogged = fogged;
            S.nextReveal = reveal;
          }
        }
        const round = n => +n.toFixed(3);
        let draws = 0;
        const onDraw = D.mesh.onBeforeRender;
        const frames = R.fiberFrames;
        D.mesh.onBeforeRender = (...args) => {
          if (args[0] === R) draws++;
          onDraw.apply(D.mesh, args);
        };
        try {
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        } finally {
          D.mesh.onBeforeRender = onDraw;
        }
        g.modeSuspended = true;
        return {
          map: g.map.file,
          renderer: 'Fiber/WebGL2',
          draws,
          frames: R.fiberFrames - frames,
          trail: { visible, hidden, hiddenOdo, revealBurst },
          crater: { hit: visibleHit.hit, depth: round(visibleHit.z - visibleHit.at()), drift: round(visibleHit.drift()) },
          fogCrater: { hit: fogHit.hit, before: round(fogBefore), depth: round(fogHit.z - fogHit.at()), drift: round(fogHit.drift()) }
        };
      },
      { timeout: 160000 }
    );
    console.log(JSON.stringify(report));
    assert.match(report.map, /tatooine/i);
    assert.ok(report.draws > 0 && report.frames > 0, 'the decal batch must submit on actual Fiber');
    assert.ok(report.trail.visible > 0, 'visible drive control');
    assert.equal(report.trail.hidden, 0);
    assert.equal(report.trail.hiddenOdo, 0);
    assert.ok(report.crater.hit && report.crater.depth > 0.5, 'published crater control');
    assert.ok(
      report.fogCrater.hit && report.fogCrater.before === 0 && report.fogCrater.depth > 0.5,
      'concealed then published crater control'
    );
    const values = [report.trail.revealBurst, report.crater.drift, report.fogCrater.drift];
    assert.deepEqual(values, [0, 0, 0]);
  } finally {
    await page?.close();
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
