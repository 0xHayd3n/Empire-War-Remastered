// Mounted Universal land badge regression. Uses this checkout's client with
// real launch routes and art, in disposable browser storage.
// node tools/check-battle-unit-badges.cjs [workshop-id] [--eaw] [--guest-crest]
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { launch } = require('./check-projectile-matrix.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    await useCheckout(context, { fiber: true });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const id = process.argv.slice(2).find(arg => /^\d+$/.test(arg));
    const edition = process.argv.includes('--eaw') ? 'eaw' : 'foc';
    const { frame, map, blocked } = await launch(page, { id, edition, domain: 'land' });
    assert(!blocked, blocked);
    await frame.evaluate(() => {
      game.cine?.stop();
      game.paused = true;
      window.badgeTestTarget = () => game.iconHits?.find(({ u }) =>
        u.side === game.me && !u.inside && !u.structure && !u.type.bool('Is_Named_Hero') &&
        !u.type.bool('Is_Generic_Hero') && game.unitBadges?.image(u.squad.type, u.type));
    });
    await frame.waitForFunction(() => !!window.badgeTestTarget(), null, { timeout: 20000 });
    const result = await frame.evaluate(async checkGuest => {
      const { setViewOption } = await import('/js/game/viewpreferences.js');
      const { paintPortraitHealthGradient } = await import('/js/game/portrait-health-gradient.js');
      const { iconAtlas } = await import('/js/icons.js');
      const { db } = await import('/js/gamedata.js');
      const { edition } = await import('/js/edition.js');
      const healthColors = ['#35e04a', '#e0c435', '#e04535'];
      const g = game, w = g.world, { u } = window.badgeTestTarget();
      delete window.badgeTestTarget;
      const q = u.squad;
      g.ui.select([q]);
      const painter = g.unitBadges, art = painter.image(q.type, u.type);
      const faction = db.faction(w.factions[u.side]);
      const sourceFaction = faction?.detachment?.profile === db.universalProfile ? db.faction(faction.detachment.faction) : faction;
      const crestName = sourceFaction?.str('Multiplayer_Map_Preview_Icon');
      let guestCrest;
      if (checkGuest) {
        const { soloLibrary } = await import('/js/game/solooperationlibrary.js');
        const { profiles } = await soloLibrary();
        const source = profiles.find(p => p.id === '1770851727');
        if (!source?.skirmishEmblems?.Empire) throw Error('The fixture requires the installed Remake Empire crest');
        const f = revision => ({ detachment: { profile: source.id, revision, faction: 'Empire' } });
        const visitor = f(source.revision), stale = f('0'.repeat(64));
        const read = entry => painter.factionMarks.get(entry, iconAtlas());
        read(stale);
        for (let i = 0; !read(visitor) && i < 80; i++) await new Promise(resolve => setTimeout(resolve, 50));
        guestCrest = { profile: source.id, source: source.skirmishEmblems.Empire.source, resolved: !!read(visitor), stale: !!read(stale) };
      }
      let crest = painter.factionMarks.get(faction, iconAtlas());
      for (let i = 0; !crest && crestName && i < 20; i++) {
        await new Promise(resolve => setTimeout(resolve, 50));
        crest = painter.factionMarks.get(faction, iconAtlas());
      }
      const mode = {}, all = w.units;
      try {
        // Count both draw passes for the same already selected squad.
        w.units = all.filter(member => member.squad === q);
        const ctx = g.bars.getContext('2d'), fill = ctx.fillRect, draw = ctx.drawImage;
        for (const style of ['remastered', 'classic', 'off', 'no-icon']) {
          setViewOption('unitBadgeStyle', style === 'classic' ? 'classic' : 'remastered');
          setViewOption('barMode', style === 'off' ? 'off' : 'native');
          window.showAllLandUnitIcons = style !== 'no-icon';
          const seen = { bars: 0, layers: [] };
          ctx.fillRect = function(x, y, w, h) {
            if (h === 3 && healthColors.includes(this.fillStyle)) seen.bars++;
            return fill.apply(this, arguments);
          };
          ctx.drawImage = function(image) {
            if (image === art) seen.layers.push('portrait');
            if (image instanceof HTMLCanvasElement && image.width === 64 && image.height === 64 &&
                arguments.length === 5 && style !== 'classic') seen.layers.push('gradient');
            if (crest && image instanceof HTMLCanvasElement && image.width === crest.width && image.height === crest.height &&
                arguments.length === 9 && style === 'remastered') seen.layers.push('watermark');
            return draw.apply(this, arguments);
          };
          try { g.drawBars(); }
          finally { delete ctx.fillRect; delete ctx.drawImage; }
          mode[style] = seen;
        }
      } finally {
        w.units = all;
        setViewOption('barMode', 'native');
        window.showAllLandUnitIcons = true;
      }
      const cv = document.createElement('canvas');
      cv.width = cv.height = 120;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      const options = { type: q.type, body: u.type, x: 60, y: 70, size: 36, color: '#407abd' };
      const pixels = () => ctx.getImageData(0, 0, 120, 120).data;
      const draw = (opts, badge = painter) => {
        ctx.clearRect(0, 0, 120, 120);
        badge.paint(ctx, { ...options, ...opts });
        return pixels();
      };
      const point = (data, x, y) => [...data.slice((y * 120 + x) * 4, (y * 120 + x) * 4 + 4)];
      const plain = draw({}), highlighted = draw({ selected: true });
      const specimens = [1, 0.48, 0.1, 0].map(health => {
        ctx.clearRect(0, 0, 120, 120);
        paintPortraitHealthGradient(ctx, 60, 90, 32, 36, health);
        const data = pixels();
        let total = 0, weightedY = 0, peak = [0, 0, 0, 0], firstY = null, lastY = null;
        for (let y = 0; y < 120; y++) {
          const sample = point(data, 60, y);
          total += sample[3];
          weightedY += y * sample[3];
          if (sample[3] > peak[3]) peak = sample;
          if (sample[3] > 5) { firstY ??= y; lastY = y; }
        }
        const base = point(data, 60, 89)[3];
        const sides = [42, 77].map(x => point(data, x, 89)[3]);
        const outside = [41, 78].map(x => point(data, x, 89)[3]);
        return { health, midpoint: total ? weightedY / total : null, peak, firstY, lastY, base, sides, outside,
          topAlpha: point(data, 60, 58)[3] };
      });
      // Compare the exact same fill with and without the crest. The draw
      // must crop texture rows, not shrink or translate the emblem.
      const specimenCrest = crest || document.createElement('canvas');
      if (!crest) {
        specimenCrest.width = specimenCrest.height = 24;
        const mask = specimenCrest.getContext('2d');
        mask.fillRect(2, 10, 20, 4);
        mask.fillRect(10, 2, 4, 20);
      }
      const marks = [1, 0.48, 0.04].map(health => {
        ctx.clearRect(0, 0, 120, 120);
        paintPortraitHealthGradient(ctx, 60, 90, 32, 36, health);
        const plain = pixels();
        ctx.clearRect(0, 0, 120, 120);
        const drawImage = ctx.drawImage;
        let geometry = null;
        ctx.drawImage = function(source, sx, sy, sw, sh, dx, dy, dw, dh) {
          if (arguments.length === 9) geometry = { x: dx, y: dy - sy * dw / sw, width: dw, clippedTop: dy };
          return drawImage.apply(this, arguments);
        };
        try { paintPortraitHealthGradient(ctx, 60, 90, 32, 36, health, specimenCrest); }
        finally { delete ctx.drawImage; }
        const marked = pixels();
        let difference = 0, leaks = 0;
        for (let i = 0; i < marked.length; i += 4) {
          if (![0, 1, 2, 3].some(j => marked[i + j] !== plain[i + j])) continue;
          difference++;
          if (Math.floor(i / (120 * 4)) + 1 <= 90 - 32 * health) leaks++;
        }
        return { health, difference, leaks, geometry };
      });
      let glyphDiffers = false, inkPreserved = false;
      for (let i = 0; i < (options.y - options.size / 2) * 120 * 4; i += 4) {
        if (plain[i + 3] !== highlighted[i + 3] || plain[i] !== highlighted[i]) glyphDiffers = true;
        if (plain[i] === 64 && plain[i + 1] === 122 && plain[i + 2] === 189 && plain[i + 3] === 255 &&
            plain.slice(i, i + 4).every((c, j) => highlighted[i + j] === c)) inkPreserved = true;
      }
      setViewOption('barShields', true);
      const shield = point(draw({ health: 0.42, shield: 0.5 }), 54, 28);
      setViewOption('barShields', false);
      const noShield = point(draw({ health: 0.42, shield: 0.5 }), 54, 28);
      const opaque = document.createElement('canvas');
      opaque.width = opaque.height = 32;
      opaque.getContext('2d').fillRect(0, 0, 32, 32);
      const fallback = point(draw({ health: 0.42, atlas: opaque, rect: { x: 0, y: 0, w: 32, h: 32 } }, new painter.constructor(null, true)), 60, 89);
      const lit = draw({ health: 1 });
      let paintedPortraitPixels = 0, tintedPixels = 0;
      for (let y = 54; y < 88; y++) for (let x = 44; x < 76; x++) {
        const i = (y * 120 + x) * 4;
        if (plain[i + 3] !== 255) continue;
        paintedPortraitPixels++;
        if (plain.slice(i, i + 3).some((c, j) => Math.abs(c - lit[i + j]) > 2)) tintedPixels++;
      }
      return { type: q.type.name, selected: q.selected, mode, specimens, glyphDiffers, inkPreserved, shield, noShield, fallback,
        paintedPortraitPixels, tintedPixels, faction: faction?.name, mounted: db.universalProfile, edition: edition(),
        renderer: g.gpu ? (g.gpu.isFiberRenderer ? 'fiber-webgpu' : 'webgpu') : 'webgl',
        crestName, crestFound: !!crest, guestCrest, marks };
    }, process.argv.includes('--guest-crest') && !id && edition === 'foc');
    console.log(JSON.stringify({ profile: id || 'stock', map, ...result }));
    assert.equal(result.edition, edition, 'The mounted game actually runs the requested edition');
    assert.equal(result.mounted, id || 'stock', 'The mounted game actually runs the requested profile');
    assert(result.selected, 'Expected an actual selected squad');
    if (!id || id === '1770851727') assert(result.crestFound, 'The mounted faction crest must be visible on the tested profiles');
    if (result.guestCrest) {
      assert(result.guestCrest.resolved, 'A visiting faction uses its own verified crest');
      assert(!result.guestCrest.stale, 'No host or current revision substitute for a mismatched detachment');
    }
    assert.deepEqual(result.mode.remastered, { bars: 0, layers: ['gradient', ...(result.crestFound ? ['watermark'] : []), 'portrait'] },
      'The meter and available faction watermark sit behind the prepared portrait, without a duplicate bar');
    const [whole, cropped, spent] = result.marks;
    assert(whole.difference > cropped.difference && cropped.difference > 0, 'Damage crops the visible faction mark');
    assert.equal(whole.geometry.x, cropped.geometry.x);
    assert.equal(whole.geometry.width, cropped.geometry.width);
    assert(Math.abs(whole.geometry.y - cropped.geometry.y) < 0.001, 'Crest stays anchored as health drains');
    assert(cropped.geometry.clippedTop > whole.geometry.clippedTop, 'The crop follows the top of the fill');
    assert.equal(whole.leaks + cropped.leaks, 0, 'No emblem above the current fill');
    assert.equal(spent.difference, 0, 'The emblem disappears once fully clipped');
    assert.equal(result.mode.classic.bars, 1, 'Classic keeps its single bar');
    assert.deepEqual(result.mode.off, { bars: 0, layers: ['portrait'] }, 'Health-off preference still works');
    assert(result.mode['no-icon'].bars > 0, 'Unbadged units keep standalone vitals');
    const [full, medium, low, empty] = result.specimens;
    assert(full.peak[3] > medium.peak[3] && medium.peak[3] > low.peak[3] && low.peak[3] > 0, 'The gradient fades as health drops');
    assert(full.midpoint < medium.midpoint && medium.midpoint < low.midpoint, 'The gradient midpoint moves down');
    assert(full.firstY < medium.firstY && medium.firstY < low.firstY, 'Rectangle shrinks from the top');
    for (const sample of [full, medium, low]) {
      assert.equal(sample.lastY, 89, 'Bottom edge stays fixed');
      assert.deepEqual(sample.sides, [sample.base, sample.base], 'No sideways feathering');
      assert.deepEqual(sample.outside, [0, 0], 'Straight sides keep the same width');
    }
    assert(full.peak[1] > full.peak[0] && medium.peak[0] > medium.peak[1] && medium.peak[1] > medium.peak[2] * 2 &&
      low.peak[0] > low.peak[1] * 2, 'Green, amber and red health cues');
    assert.equal(empty.peak[3], 0, 'No gradient at zero health');
    assert(full.topAlpha < 5, 'The top fades to clear');
    assert(result.paintedPortraitPixels > 0 && result.tintedPixels === 0, 'The gradient does not tint the portrait');
    assert(result.glyphDiffers && result.inkPreserved, 'Highlighted class glyph retains its owner color');
    assert.deepEqual(result.shield, [74, 168, 255, 255], 'Shield still draws separately');
    assert.equal(result.noShield[3], 0, 'Shield preference still works');
    assert(result.fallback[3] > 0 && result.fallback[0] > result.fallback[1], 'The base stays visible underneath opaque fallback art');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
