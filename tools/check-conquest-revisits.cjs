// Open two different owned planets through the mounted host. A loaded planet with
// unchanged sites should not pose and compile the same garrison again on return.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    if (process.env.SURFACE_GL) await page.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped', '1'));
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const ui = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_CUSTOM_CAMPAIGN_BUTTON'])
      await ui.locator(`.title-menu [data-id="${id}"]`).click();
    const board = ui.locator('.uc-atlas');
    await board.getByRole('button', { name: /Equal Footing/ }).click();
    await board.locator('.uc-start').click();
    const f = page.frames().find(x => x.parentFrame() === page.mainFrame());
    await f.waitForFunction(() => window.game?.story && game.view, null, { timeout: 120000 });
    const stats = await f.evaluate(async () => {
      const g = game, s = g.surfaceCommand;
      g.storyDialog?.close(); g.setUserPaused(true);
      const own = g.galaxy.planets.filter(p => p.owner === g.me && !p.background && !p.destroyed && p.type.str('Land_Tactical_Map'));
      const a = own.find(p => p.garrison.length && p.groundStructures.length), b = own.find(p => p !== a);
      // Interpose only on the optical treatment's canvas pass, not ordinary HUD portraits.
      const proto = CanvasRenderingContext2D.prototype, draw = proto.drawImage;
      let prints = 0;
      proto.drawImage = function (...args) {
        if (this.filter.startsWith('saturate(') && this.filter.includes('contrast(')) prints++;
        return draw.apply(this, args);
      };
      // A selection that lives for only one event-loop turn should not start a map load.
      const transient = own.find(p => p !== a && p !== b);
      g.select(transient.index);
      await new Promise(resolve => setTimeout(resolve, 0));
      const warmedTransient = s.warm?.planet === transient;
      async function ground(p) {
        const t = performance.now();
        g.zoomIn(p.index); s.setGround(true);
        do {
          await new Promise(requestAnimationFrame);
          if (performance.now() - t > 30000) throw Error(`No ground view of ${p.name}`);
        } while (s.planet !== p || !s.ground || !s.field?.landing?.ready || !s.field.tablet?.mesh.visible);
        return Math.round(performance.now() - t);
      }
      await ground(a);
      const coldPrints = prints;
      const field = s.field, figures = new Map(field.figures), ticket = field.landing, source = field.photoRef.sourcePath;
      await ground(b);
      const ms = await ground(a);
      const result = { renderer: g.renderer.constructor.name, planet: a.name, via: b.name, field: s.field === field, ms, sites: figures.size,
        reused: [...figures].filter(([key, fig]) => s.field.figures.get(key) === fig).length,
        sameTicket: field.landing === ticket, coldPrints, warmedTransient };
      const occupied = s.groundRows.find(r => r.kind === 'unit' && r.record && field.figures.has(r.key));
      await ground(b);
      // The campaign may change while the player inspects another world.
      const slot = a.garrison.indexOf(occupied?.record);
      if (slot < 0) throw Error('Expected an occupied, modeled garrison site');
      a.garrison.splice(slot, 1);
      await ground(a);
      result.liveRoster = !s.groundRows.some(r => r.record === occupied.record) &&
        field.figures.get(occupied.key) !== figures.get(occupied.key) && field.landing !== ticket;
      proto.drawImage = draw;

      // Evict A, then abandon a fresh approach to A in the SAME input turn.
      // Even cached VFS bytes must not be decoded on B's render thread.
      await ground(b); await ground(transient);
      const { ChunkReader, fetchBinary } = await import('/js/vfs.js');
      const bytes = await fetchBinary(source), chunks = ChunkReader.prototype.chunks;
      let obsoleteParses = 0;
      ChunkReader.prototype.chunks = function (start, end) {
        if (this.buf === bytes && start === 0 && end === bytes.byteLength) obsoleteParses++;
        return chunks.call(this, start, end);
      };
      try {
        g.zoomIn(a.index);
        if (!s.loading) throw Error('Expected a new field request after eviction');
        await ground(b);
        result.obsoleteParses = obsoleteParses;
      } finally { ChunkReader.prototype.chunks = chunks; }

      // A ground gesture arriving after speculation started but before the field
      // exists should adopt that work, not prefetch twice or take a scenery photo.
      g.zoomOut();
      const timeout = performance.now() + 10000;
      while (g.view.zoom || g.view.dir) {
        if (performance.now() > timeout) throw Error('Did not return to map');
        await new Promise(requestAnimationFrame);
      }
      const preload = s.warmPieces, opened = Promise.withResolvers();
      let calls = 0;
      s.warmPieces = function (p) {
        if (p === a && ++calls === 1) queueMicrotask(() => {
          if (!s.warm?.pending || s.warm.field) return opened.reject(Error('Expected a pending selection'));
          ground(a).then(opened.resolve, opened.reject);
        });
        return preload.call(this, p);
      };
      let timer;
      try {
        g.select(a.index);
        await Promise.race([opened.promise, new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error('Selected planet never warmed')), 30000);
        })]);
        result.adoptedDirect = calls === 1 && !!s.field.directPrint && !s.field.exposures;
      } finally { delete s.warmPieces; clearTimeout(timer); }
      return result;
    });
    console.log(stats);
    assert(stats.field && stats.sites > 0 && stats.reused === stats.sites && stats.sameTicket, 'unchanged return rebuilt placement art');
    assert.equal(stats.liveRoster, true, 'changed garrison must supersede cached placement art');
    assert.equal(stats.coldPrints, 1, 'only the final placement print needs an optical treatment');
    assert.equal(stats.warmedTransient, false, 'transient selection launched a speculative field');
    assert.equal(stats.obsoleteParses, 0, 'abandoned planet still decoded its map');
    assert.equal(stats.adoptedDirect, true, 'adopted selection ignored direct landing or repeated model prefetch');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
