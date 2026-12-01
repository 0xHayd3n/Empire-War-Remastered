// Mounted regression: move a dense stock TIE group and watch its assigned patrol slots.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');
const startFleet = require('./mounted-space-roster.cjs');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(90000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await useCheckout(page, { fiber: true });
    await page.goto(process.env.EW_BASE || 'http://127.0.0.1:8590/');
    const frame = page.frameLocator('#game');
    await frame.locator('[data-id="TITLE_PLAY"]').waitFor();
    const navigated = page.waitForEvent('framenavigated', f => f.url().includes('nospaceworker'));
    await page.locator('#game').evaluate(el => {
      const url = new URL(el.src);
      url.searchParams.set('nospaceworker', '');
      el.src = url.href;
    });
    const play = await navigated;
    await play.locator('[data-id="TITLE_PLAY"]').waitFor();
    await startFleet(play, 2);
    await play.waitForFunction(() => window.game?.world?.units.length && !game.warming);
    const result = await play.evaluate(async tight => {
      const { db } = await import('/js/gamedata.js');
      const { seedSim } = await import('/js/game/simrandom.js');
      const g = window.game, w = g.world;
      if (g.workerMode || !w.battlePhysicsRule) throw Error('Expected a live solo page-owned space battle with Rapier');
      g.paused = true;
      g.settle();
      seedSim(20429);
      const type = db.type('TIE_Fighter_Squadron');
      const count = 24;
      const ox = (w.min.x + w.max.x) / 2, oy = (w.min.y + w.max.y) / 2;
      const x = ox - 2300, y = oy - 1000, dest = { x: ox + 2000, y }, gap = tight ? 90 : 240;
      const squad = Array.from({ length: count }, (_, i) => {
        const s = w.spawn(type, g.human, x + (i % 6) * gap, y + (Math.floor(i / 6) - 1.5) * gap, 0);
        s.scanTimer = Infinity;
        s.playerHoldFire = true;
        return s;
      });
      g.command({ c: 'move', u: squad.map(s => s.id), ...dest });
      const orders = squad.map(s => s.order);
      const distinct = new Set(orders.map(p => `${p.x},${p.y}`)).size;
      const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      let peakClose = 0, maxDrift = 0, wingmanDrift = 0, landed = 0;
      const motion = w.ramImpacts.motionStops;
      const craft = squad.flatMap(s => s.fighters);
      const blocked = craft.map(() => 0), travels = craft.map(() => 0),
        from = craft.map(u => ({ x: u.x, y: u.y }));
      for (let i = 0; i < 1800; i++) {
        w.update(1 / 30);
        if (i < 1199) continue;
        for (let j = 0; j < craft.length; j++) {
          const u = craft[j], row = w.ramImpacts.rows.get(u);
          if (i >= 1200) {
            if (row?.epoch === w.ramImpacts.epoch && row.until < 1) blocked[j]++;
            travels[j] += distance(u, from[j]);
          }
          from[j].x = u.x;
          from[j].y = u.y;
        }
        if (i % 30 !== 29) continue;
        const lead = squad.map(s => s.fighters[0]);
        landed = squad.filter(s => s.order.kind === 'idle').length;
        if (lead.some(f => !f)) throw Error('A squadron was lost during the movement fixture');
        let close = 0;
        for (let j = 0; j < count; j++) for (let k = j + 1; k < count; k++) {
          if (distance(lead[j], lead[k]) < 85) close++;
        }
        const drift = Math.max(...lead.map((f, j) => distance(f, orders[j])));
        peakClose = Math.max(peakClose, close);
        maxDrift = Math.max(maxDrift, drift);
        wingmanDrift = Math.max(wingmanDrift, ...squad.flatMap((s, j) => s.fighters.map(u => distance(u, lead[j]))));
      }
      return {
        count, type: type.name, craft: craft.length, survivors: craft.filter(u => !u.dead).length,
        accepted: orders.filter(o => o.kind === 'move').length, distinct, arrived: landed,
        peakClose, wingmanDrift: Math.round(wingmanDrift), stops: w.ramImpacts.motionStops - motion,
        persistentlyBlocked: blocked.filter(n => n > 300).length, minTravel: Math.round(Math.min(...travels)),
        maxDrift: Math.round(maxDrift), fiber: g.renderer.renderer.isFiberRenderer === true && g.renderer.renderer.fiberFrames > 0
      };
    }, process.argv.includes('--tight'));
    console.log(result);
    assert.equal(result.fiber, true, 'the mounted battle must run on Fiber');
    assert.equal(result.accepted, result.count);
    assert.equal(result.distinct, result.count);
    assert.equal(result.arrived, result.count, 'all squadrons must complete the move');
    assert.equal(result.survivors, result.craft, 'formation flight must not kill any fighters');
    assert(result.maxDrift <= 185, `idle fighters must stay near their assigned slots (worst ${result.maxDrift})`);
    assert(result.peakClose <= 12, `squadrons must not converge into a ball (worst ${result.peakClose} close pairs)`);
    assert.equal(result.persistentlyBlocked, 0, 'individual fighters must not be repeatedly stopped by normal formation flight');
    assert(result.minTravel > 100, `every fighter must keep flying its patrol (least ${result.minTravel} units in 20 seconds)`);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
