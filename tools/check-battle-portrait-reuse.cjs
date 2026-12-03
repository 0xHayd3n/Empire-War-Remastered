// A real cold / repeat launch through the mounted Universal battle setup.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { launch } = require('./check-projectile-matrix.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');
const domain = process.argv.includes('--space') ? 'space' : 'land';
const id = process.argv.find(a => a.startsWith('--profile='))?.split('=')[1];

(async () => {
  const browser = await launchBrave({ args:['--enable-unsafe-swiftshader'] });
  try {
    const context = await browser.newContext({ viewport:{width:1280,height:800}, serviceWorkers:'block' });
    await useCheckout(context, { fiber: true });
    const runs = [];
    for (let i = 0; i < 2; i++) {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      try {
        const { frame, blocked } = await launch(page, { id, domain });
        assert.ok(!blocked, blocked);
        const check = await frame.evaluate(() => {
          const g = game, w = g.world, land = g.landBattle;
          g.paused = true;
          g.cine?.stop();
          const squads = land ? w.squads.filter(q => q.side === g.me && !q.structure && !q.arriving && q.members.length && !q.dead)
            : w.selectables().filter(u => u.player === g.human && (u.isMobile || u.isSquad) && !u.dead);
          g.ui.select(squads);
          g.ui.bar?.refresh?.();
          const r = g.portraitReport;
          const prepared = [...document.querySelectorAll('.hslot .ic[data-art-source="prepared"]')];
          return { scope:r?.scope, planned:r?.planned, baked:r?.baked, reused:r?.reused, deferred:r?.deferred, failures:r?.failures.length,
            selection:prepared.length, badges:prepared.filter(n => n.querySelector('.portrait-insignia')).length, map:g.setup.mapFile };
        });
        assert.deepEqual(errors, []);
        assert(check.planned > 0 && check.selection > 0 && check.badges > 0, 'Prepared art and class should appear together');
        runs.push(check);
      } finally { await page.close(); }
    }
    console.log(JSON.stringify(runs));
    assert(runs[0].baked > 0, 'Expected a cold bake in disposable storage');
    assert.equal(runs[0].scope, runs[1].scope);
    assert.equal(runs[0].map, runs[1].map);
    assert(runs[1].reused > 0, 'Expected a hit after a fresh page loads the same profile');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
