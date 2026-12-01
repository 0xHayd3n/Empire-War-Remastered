// Mounted check: no pack edits, save state, or battle launch.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright-core');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 850 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(30000);
    const checkout = process.argv.includes('--checkout');
    if (checkout) {
      // Keep the real mount and game data; substitute only these edited modules in this browser.
      await page.route(
        url => url.hostname === '127.0.0.1' && /^\/js\/game\/(skirmishcommandpicker|commandmarkdesigns)\.js$/.test(url.pathname),
        route =>
          route.fulfill({
            path: path.join(__dirname, '..', 'public', new URL(route.request().url()).pathname),
            contentType: 'text/javascript'
          })
      );
    }
    await page.goto('http://127.0.0.1:8590/');
    const frame = page.frameLocator('#game');
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON']) {
      await frame.locator(`[data-id="${id}"]:visible`).click({ timeout: 60000 });
    }
    const board = frame.locator('[data-universal-screen="skirmish"]');
    await board.evaluate(async () => {
      try {
        await import('/js/game/commandmarkdesigns.js');
      } catch (cause) {
        throw Error('The mount is not serving the Foundry checkout. Use --checkout to check the edit without replacing the mount.', {
          cause
        });
      }
      const { CommandRing } = await import('/js/game/commandring.js');
      const set = CommandRing.prototype.set;
      CommandRing.prototype.set = function (...args) {
        window.foundryRing = this;
        CommandRing.prototype.set = set;
        return set.apply(this, args);
      };
    });
    await board.getByRole('tab', { name: 'Teams' }).click();
    await board.locator('[data-choose-seat="0"]').click();
    const stage = board.locator('.op-command-stage[data-ready="true"]');
    const header = stage.locator('.op-family-current');
    const crest = header.locator('.uc-crest');
    await crest.waitFor();
    assert.notEqual(await crest.getAttribute('data-standard'), 'split-pennant', 'starting roster must not borrow the pilot design');
    await stage.getByRole('searchbox').fill('Imperial Militia Commander');
    const marker = stage.locator('.op-family-current svg[data-standard="split-pennant"]');
    await marker.waitFor();
    const assign = stage.locator('.op-ring-assign');
    assert.equal(await assign.getAttribute('data-source'), '1770851727');
    assert.equal(await assign.getAttribute('data-faction'), 'Warlords');
    assert.equal(await header.locator('.op-crest-credit').innerText(), 'Universal marker');
    assert.match(await marker.locator('title').textContent(), /no verified pack emblem/);
    await marker.evaluate(async svg => {
      const { focus, hologram } = window.foundryRing;
      const ink = focus.p.facts[focus.id].color.toLowerCase();
      if (svg.querySelector('path').getAttribute('fill').toLowerCase() !== ink) throw Error('Wrong roster ink');
      const im = new Image();
      im.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
      await im.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 24;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(im, 0, 0, 24, 24);
      for (const [x, y, filled] of [
        [4, 10, true],
        [19, 10, true],
        [12, 10, false],
        [0, 0, false]
      ]) {
        const a = ctx.getImageData(x, y, 1, 1).data[3];
        if (a > 127 !== filled) throw Error(`24 px marker coverage at (${x}, ${y}): ${a}`);
      }
      const end = performance.now() + 10000;
      const mesh = hologram.mesh;
      while (mesh.userData.seat !== focus.key && performance.now() < end) await new Promise(requestAnimationFrame);
      const part = mesh.children[0];
      if (mesh.userData.seat !== focus.key || !part) throw Error('Pilot marker did not project');
      if ('#' + part.material.uniforms.tint.value.getHexString() !== ink) throw Error('Wrong projector ink');

      const { commandMark } = await import('/js/game/skirmishcommandpicker.js');
      const alternate = commandMark({ ...focus.p, id: 'different-profile' }, focus.id);
      if (alternate.dataset.standard === 'split-pennant') throw Error('Another profile borrowed the pilot design');
      const art = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"/>');
      const verified = commandMark({ ...focus.p, skirmishEmblems: { [focus.id]: { art, source: 'Fixture' } } }, focus.id);
      if (verified.dataset.crestKind !== 'emblem' || verified.src !== art) throw Error('The fallback masked a provided emblem');
    });
    if (process.env.SHOT) await stage.screenshot({ path: process.env.SHOT });
    console.log(
      `PASS Split Pennant (${checkout ? 'mounted + checkout modules' : 'mounted'}): exact Remake seat, 24 px mark and live projection, other rosters unchanged, provided art wins.`
    );
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
