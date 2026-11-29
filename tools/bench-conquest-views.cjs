// Run on a mounted Universal stock game. Each invocation uses disposable browser storage.
// Default: map -> orbit (with its real terrain exposure) -> land -> orbit -> map -> revisit.
// GC_DIRECT_LAND=1 requests placement during the cold approach instead. GC_PROFILE=1 samples JS.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader']
  });
  try {
    const direct = !!process.env.GC_DIRECT_LAND;
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 }
    });
    const errors = [];
    // Count real auxiliary contexts, including a failed photo that later falls back to a relief.
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      window.surveyContexts = new Set();
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (/^webgl/.test(kind) && window.game?.surfaceCommand?.active && this !== game.renderer.domElement)
          window.surveyContexts.add(this);
        return get.call(this, kind, ...args);
      };
    });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (/shader error|validation error|failed to compile/i.test(m.text())) errors.push(m.text().slice(0, 180));
    });
    if (process.env.SURFACE_GL) await page.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped', '1'));
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const ui = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_CUSTOM_CAMPAIGN_BUTTON'])
      await ui.locator(`.title-menu [data-id="${id}"]`).click();
    const board = ui.locator('.uc-atlas');
    await board.getByRole('button', { name: /Equal Footing/ }).click();
    await board.locator('.uc-start').click();
    const f = page.frames().find(x => x.parentFrame() === page.mainFrame());
    await f.waitForFunction(() => window.game?.story && game.view, null, {
      timeout: 150000
    });
    await page.locator('.battle-plate').waitFor({ state: 'hidden' });
    const photo = !!process.env.GC_SURVEY_PHOTO;
    if (photo) await f.evaluate(async () => (await import('/js/game/viewpreferences.js')).setViewOption('surveyPrint', 'photo'));
    const world = await f.evaluate(() => {
      game.storyDialog?.close();
      const p = game.galaxy.planets.find(
        p => p.owner === game.me && p.garrison.length && p.groundStructures.length && p.type.str('Land_Tactical_Map')
      );
      return {
        index: p.index,
        planet: p.name,
        worlds: game.galaxy.planets.length,
        renderer: game.renderer.constructor.name
      };
    });
    console.log(world);
    const profile = process.env.GC_PROFILE && (await page.context().newCDPSession(page));
    if (profile) await profile.send('Profiler.enable');
    const results = {};
    const stages = ['map', 'entry', ...(direct ? [] : ['exposure', 'landing']), 'ground', 'orbit', 'exit', 'revisit'];
    for (const stage of stages) {
      if (profile) await profile.send('Profiler.start');
      const sample = (results[stage] = await f.evaluate(
        async ({ stage, direct, index }) => {
          const g = game,
            s = g.surfaceCommand,
            start = performance.now(),
            intervals = [],
            cpu = [],
            restore = [];
          let last = start,
            inputMs,
            done,
            at,
            matrixWalks = 0,
            starBytes = 0;
          function wrap(o, key, hook) {
            const orig = o[key],
              own = Object.hasOwn(o, key);
            o[key] = function (...args) {
              return hook(orig, this, args);
            };
            restore.push(() => {
              if (own) o[key] = orig;
              else delete o[key];
            });
          }
          wrap(g, 'present', (fn, self, args) => {
            const t = performance.now();
            try {
              return fn.apply(self, args);
            } finally {
              cpu.push(performance.now() - t);
            }
          });
          wrap(g, 'updateSceneMatrices', (fn, self, args) => {
            ++matrixWalks;
            return fn.apply(self, args);
          });
          const stars = g.exposure.spiral?.stars.geometry.attributes;
          if (stars && g.renderer.framed)
            wrap(g.renderer, 'framed', (fn, self, args) => {
              if (args[0] === stars.source || args[0] === stars.radiance) starBytes += 4 * args[2];
              return fn.apply(self, args);
            });
          const landed = () => !!(s.ground && s.field?.tablet?.mesh.visible && s.field.detailReady);
          try {
            if (stage === 'entry') {
              g.storyDialog?.close();
              g.setUserPaused(true); // No AI battle or story modal can interrupt the input sequence.
            }
            if (stage === 'entry' || stage === 'revisit') {
              g.zoomIn(index);
              if (direct || stage === 'revisit') s.setGround(true);
            }
            if (stage === 'landing') s.setGround(true);
            if (stage === 'orbit') s.setGround(false, false);
            if (stage === 'exit') g.zoomOut();
            inputMs = Math.round(performance.now() - start);
            do {
              await new Promise(requestAnimationFrame);
              at = performance.now();
              intervals.push(at - last);
              last = at;
              switch (stage) {
                case 'entry':
                  done = direct ? landed() : g.view.zoom === 1 && s.active && !s.root.hidden;
                  break;
                case 'exposure':
                  done = !!s.field?.detailReady && !!s.field.landing?.ready;
                  break;
                case 'landing':
                case 'revisit':
                  done = landed();
                  break;
                case 'exit':
                  done = g.view.zoom === 0 && !s.active && g.nameHits?.length;
                  break;
                default:
                  done = intervals.length >= 120;
              }
            } while (!done && at - start < 45000);
          } finally {
            for (const fn of restore.reverse()) fn();
          }
          function stats(list) {
            list.sort((a, b) => a - b);
            const q = p => Number(list[Math.max(0, Math.ceil(p * list.length) - 1)]?.toFixed(1));
            return { p50: q(0.5), p95: q(0.95), max: q(1) };
          }
          return {
            done: !!done,
            inputMs,
            ms: Math.round(at - start),
            frames: intervals.length,
            intervalMs: stats(intervals),
            over50ms: intervals.filter(x => x > 50).length,
            presentCpuMs: stats(cpu),
            matrixWalks,
            starBytes,
            print: s.field?.printKind,
            secondaryContexts: window.surveyContexts.size
          };
        },
        { stage, direct, index: world.index }
      ));
      console.log(stage, JSON.stringify(sample));
      assert(sample.done, `${stage} failed to finish`);
      if (stage === 'ground') {
        const photographed = photo && !direct;
        assert.equal(sample.secondaryContexts, photographed ? 1 : 0, 'only the optional photograph starts another WebGL renderer');
        assert.equal(sample.print, photographed ? 'photo' : 'relief', 'land on the finished print, not the temporary first light');
        if (process.env.GC_GROUND_SHOT) await page.screenshot({ path: process.env.GC_GROUND_SHOT });
      }
      assert.equal(sample.starBytes, 0, 'immutable stars must not be streamed through the per-frame arena');
      if (stage === 'ground' || stage === 'orbit') assert.equal(sample.matrixWalks, 0, 'isolated view walked the hidden galaxy');
      if (profile) {
        const { profile: data } = await profile.send('Profiler.stop');
        console.log(
          'CPU samples',
          data.nodes
            .filter(n => n.hitCount && n.callFrame.url.includes('/js/'))
            .sort((a, b) => b.hitCount - a.hitCount)
            .slice(0, 12)
            .map(
              n =>
                `${n.hitCount} ${n.callFrame.functionName} @${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`
            )
            .join('; ')
        );
      }
    }
    assert.deepEqual(errors, []);
    if (process.env.MAX_ENTRY_MS) assert(results.entry.ms <= Number(process.env.MAX_ENTRY_MS), 'entry budget exceeded');
    if (process.env.MAX_FRAME_MS)
      assert(
        stages.every(s => results[s].intervalMs.max <= Number(process.env.MAX_FRAME_MS)),
        'long frame budget exceeded'
      );
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
