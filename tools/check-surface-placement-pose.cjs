// Mounted stock campaign: use an actual company whose infantry borrows another
// rig's idle. Check the bones on the *displayed map figure*, not a roster still.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    if (!process.env.SURFACE_GPU) await page.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped', '1'));
    await page.goto('http://127.0.0.1:8590/');
    const ui = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_CUSTOM_CAMPAIGN_BUTTON'])
      await ui.locator(`[data-id="${id}"]:visible`).click();
    const board = ui.locator('.uc-atlas');
    await board.getByRole('button', { name: /Equal Footing/ }).click();
    await board.locator('.uc-start').click();
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    await frame.waitForFunction(() => window.game?.story && game.view, null, { timeout: 120000 });
    const fixture = await frame.evaluate(async () => {
      const { db } = await import('/js/gamedata.js'),
        { surfaceModel } = await import('/js/game/surface-models.js');
      const body = db.type('Pirate_Soldier'),
        file = body.str('Land_Model_Name');
      const company = [...db.types.values()].find(
        t => t.has('Company_Units') && surfaceModel(t, 'unit').toUpperCase() === file.toUpperCase()
      );
      if (!company) throw Error('Missing stock pirate company');
      game.storyDialog?.close();
      game.userPaused = game.paused = true;
      const p = game.galaxy.planets.find(
        p => p.owner === game.me && p.garrison.length && p.groundStructures.length && p.type.str('Land_Tactical_Map')
      );
      // Disposable campaign, no save: stage the mounted company in one existing slot.
      p.garrison[0] = { ...p.garrison[0], type: company, owner: p.owner };
      game.zoomIn(p.index);
      return { company: company.name, world: p.type.name };
    });
    console.log('Opening', fixture);
    await frame.waitForFunction(() => game.surfaceCommand?.field?.relief.mesh, null, { timeout: 60000 });
    await frame.evaluate(() => game.surfaceCommand.setGround(true));
    await frame.waitForFunction(() => game.surfaceCommand.ground && game.surfaceCommand.field.blend >= 1);
    const inspect = async (kind, marker = null) => {
      const args = { kind, marker, name: fixture.company };
      await frame
        .waitForFunction(
          ({ kind, marker, name }) => {
            const s = game.surfaceCommand,
              r = s.groundRows.find(
                r =>
                  r.kind === kind &&
                  r.record &&
                  (kind === 'building' || r.record.type.name === name) &&
                  (marker == null || r.marker.id === marker)
              );
            return r && s.field.figures.get(r.key)?.root.visible && s.field.figures.get(r.key).measure > 0;
          },
          args,
          { timeout: 25000 }
        )
        .catch(async error => {
          console.error(
            'Destination not displayed',
            args,
            await frame.evaluate(() => {
              const s = game.surfaceCommand;
              return {
                active: s.active,
                ground: s.ground,
                zoom: s.zoomTarget,
                field: s.field?.blend,
                message: s.message,
                rows: s.groundRows
                  .filter(r => r.record)
                  .map(r => [
                    r.key,
                    r.record.type.name,
                    s.field?.figures.get(r.key)?.resolvedFile,
                    s.field?.figures.get(r.key)?.root.visible
                  ]),
                errors: game.storyDialog?.opened
              };
            }),
            errors
          );
          throw error;
        });
      return frame.evaluate(
        async ({ kind, marker, name, shot }) => {
          const s = game.surfaceCommand,
            r = s.groundRows.find(
              r =>
                r.kind === kind &&
                r.record &&
                (kind === 'building' || r.record.type.name === name) &&
                (marker == null || r.marker.id === marker)
            );
          const f = s.field.figures.get(r.key);
          let moved = 0,
            arms = 0;
          f.root.traverse(b => {
            const rest = b.userData.rest;
            if (!rest || b.quaternion.angleTo(rest.q) < 0.07) return;
            moved++;
            if (/arm|clav|hand|elbow/i.test(b.name)) arms++;
          });
          const renderer = game.renderer,
            canvas = renderer.domElement,
            cv = document.createElement('canvas');
          cv.width = canvas.width;
          cv.height = canvas.height;
          const ctx = cv.getContext('2d', { willReadFrequently: true });
          const framePixels = async () => {
            const gpu = renderer.readNext?.();
            s.field.render(renderer, game);
            renderer.endFrame?.();
            if (gpu) return (await gpu).data;
            ctx.drawImage(canvas, 0, 0);
            return ctx.getImageData(0, 0, cv.width, cv.height).data;
          };
          await framePixels();
          await renderer.settle?.();
          const full = await framePixels();
          let without;
          f.root.visible = false;
          try {
            without = await framePixels();
          } finally {
            f.root.visible = true;
          }
          const x = Math.round((r.x * cv.width) / innerWidth),
            y = Math.round((r.y * cv.height) / innerHeight),
            d = Math.ceil((76 * cv.height) / innerHeight);
          let pixels = 0;
          for (let j = Math.max(0, y - d); j < Math.min(cv.height, y + d); j++)
            for (let k = Math.max(0, x - d); k < Math.min(cv.width, x + d); k++) {
              const n = 4 * (j * cv.width + k);
              if (Math.abs(full[n] - without[n]) + Math.abs(full[n + 1] - without[n + 1]) + Math.abs(full[n + 2] - without[n + 2]) > 15)
                pixels++;
            }
          let crop;
          if (shot) {
            ctx.putImageData(new ImageData(new Uint8ClampedArray(full), cv.width, cv.height), 0, 0);
            const out = document.createElement('canvas');
            out.width = out.height = 224;
            out.getContext('2d').drawImage(cv, x - 40, y - 60, 80, 80, 0, 0, 224, 224);
            crop = out.toDataURL('image/png').split(',')[1];
          }
          return { key: r.key, marker: r.marker.id, type: r.record.type.name, file: f.resolvedFile, moved, arms, pixels, crop };
        },
        { ...args, shot: !!process.env.POSE_SHOT && kind === 'unit' && marker == null }
      );
    };
    for (const kind of ['unit', 'building']) {
      const before = await inspect(kind);
      if (before.crop) {
        require('node:fs').writeFileSync(process.env.POSE_SHOT, Buffer.from(before.crop, 'base64'));
        delete before.crop;
      }
      console.log('placement', fixture.world, before);
      assert(before.pixels >= 8, 'The figure must draw visible pixels at the first marker');
      if (kind === 'unit') assert(before.arms >= 2, 'On first display the pirate must have posed arms, not its ALO bind stance');
      const to = await frame.evaluate(key => {
        const s = game.surfaceCommand,
          from = s.byKey.get(key);
        s.nodes.get(key).click();
        const r = s.groundRows.find(r => !r.record && s.accepts(r));
        if (!r) throw Error('No movable destination');
        s.nodes.get(r.key).click();
        if (from.record.markerId !== r.marker.id) throw Error('Order did not move the campaign record');
        return { key: r.key, marker: r.marker.id };
      }, before.key);
      const after = await inspect(kind, to.marker);
      assert(after.pixels >= 8, 'The figure must draw visible pixels at the destination');
      assert.equal(after.file, before.file);
      assert.equal(after.type, before.type);
      assert.equal(after.arms, before.arms);
      assert.notEqual(before.marker, after.marker);
      console.log('after move', after);
    }
    assert.deepEqual(errors, []);
    console.log('PASS mounted pose, building and repositioning');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
