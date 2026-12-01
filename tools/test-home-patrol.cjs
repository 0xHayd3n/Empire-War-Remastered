// Mounted stock Universal. No saves, launches or changes to player preferences.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright-core');
(async () => {
  const url = process.env.SWR_PATROL_URL || 'http://127.0.0.1:8590/',
    shots = process.env.SWR_PATROL_SHOTS,
    browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  const errors = [];
  try {
    const open = async (width, height, reducedMotion, hash = '#patrol-home', blockScene = false) => {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion, hasTouch: width < 500 });
      page.setDefaultTimeout(90000);
      page.on('pageerror', e => errors.push(e.message));
      if (blockScene) await page.route('**/homepatrolscene.js', route => route.abort());
      await page.goto(url + hash);
      const frame = page.frameLocator('#game'), menu = frame.locator('.title-menu');
      await menu.waitFor();
      return { page, frame, menu, stage: menu.locator('.home-patrol'), canvas: menu.locator('.ph-frame canvas'), play: menu.getByRole('button', { name: 'Play', exact: true }) };
    };
    const capture = (page, label) => shots && page.screenshot({ path: path.join(shots, `patrol-home-${label}.png`), animations: 'disabled' });
    const assertFill = async (canvas, width, height) => {
      await canvas.waitFor();
      const b = await canvas.boundingBox();
      assert(b && Math.abs(b.x) <= 1 && Math.abs(b.y) <= 1 && b.width >= width - 1 && b.height >= height - 1, JSON.stringify(b));
    };
    const old = await open(1440, 900, 'reduce', '');
    assert.equal(await old.stage.count(), 0);
    await old.play.waitFor();
    await capture(old.page, 'before');
    await old.page.close();

    const desktop = await open(1440, 900, 'no-preference');
    const { page, menu, stage, canvas, play } = desktop;
    assert(await play.isVisible(), 'Play does not await the renderer');
    await assertFill(canvas, 1440, 900);
    assert.equal(await stage.getAttribute('data-cast'), '4');
    const facesCamera = async stage => assert(Number(await stage.getAttribute('data-facing')) > 0.95, 'opening view leads the avatar from the front');
    await facesCamera(stage);
    const [headX, headY, height] = (await stage.getAttribute('data-framing')).split(',').map(Number);
    assert(headX >= 0.60 && headX <= 0.75 && headY > 0.10 && headY < 0.35 && height >= 0.57,
      'cinematic opening keeps a close, unobstructed lead on the right of the navigation');
    assert(await menu.locator('.ld-actions').isVisible(), 'restores the original left navigation');
    assert.equal(await menu.locator('.ld-brand, .ld-script').count(), 0, 'no duplicate brand or script above the title');
    assert.equal(await menu.locator('.ld-mast h1').evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
    const rows = await menu.locator('.ld-row:visible > button').evaluateAll(buttons => buttons.map(b => {
      const rect = b.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, shape: getComputedStyle(b, '::before').clipPath };
    }));
    assert(rows.length >= 4 && rows.every((row, i) => row.shape.startsWith('polygon(') && (i === 0 || row.top > rows[i - 1].bottom + 5)),
      'the left rail has separate cut-corner controls');
    const callsign = menu.locator('.ph-callsign');
    assert.equal(await callsign.textContent(), 'Local player');
    const tag = await menu.evaluate(m => {
      const tag = m.querySelector('.ph-callsign'), frame = m.querySelector('.ph-frame').getBoundingClientRect(),
        [x, y] = m.querySelector('.home-patrol').dataset.framing.split(',').map(Number), b = tag.getBoundingClientRect();
      return { horizontal: Math.abs((b.left + b.width / 2 - frame.left) / frame.width - x), gap: frame.top + y * frame.height - b.bottom };
    });
    assert(tag.horizontal < 0.015 && tag.gap > 5 && tag.gap < 21, 'callsign sits just above the displayed lead');
    assert.equal(await stage.getAttribute('data-formation'), 'walk,walk,walk,walk');
    assert.equal(await menu.locator('#ld-destinations, .ld-brief, .ld-checkpoint, .ph-controls').count(), 0);
    const resume = menu.getByRole('button', { name: 'Continue Campaign', exact: true });
    const archive = desktop.frame.getByRole('dialog', { name: 'Recent Saves' });
    const [titleBox, resumeBox, playBox] = await Promise.all([menu.locator('h1').first().boundingBox(), resume.boundingBox(), play.boundingBox()]);
    assert(titleBox.y + titleBox.height < resumeBox.y && resumeBox.y + resumeBox.height < playBox.y);
    await resume.focus();
    await page.keyboard.press('Enter');
    await archive.getByText('No campaign saves yet.').waitFor();
    await page.keyboard.press('Escape');
    assert(await resume.evaluate(el => el === document.activeElement));
    await play.focus();
    const focusRing = await play.evaluate(el => {
      const outer = getComputedStyle(el, '::before'), inner = getComputedStyle(el, '::after');
      const rect = el.getBoundingClientRect();
      return el.matches(':focus-visible') && getComputedStyle(el).outlineStyle === 'none' &&
        outer.clipPath.startsWith('polygon(') && Math.abs(parseFloat(outer.width) - rect.width) < 1 &&
        Math.abs(parseFloat(outer.height) - rect.height) < 1 && inner.top === '3px';
    });
    assert(focusRing, 'the visible focus border follows the button face and dimensions');
    const overlays = await menu.evaluate(el => [
      getComputedStyle(el).backgroundImage,
      getComputedStyle(el, '::before').content,
      getComputedStyle(el, '::after').content,
      getComputedStyle(el.querySelector('.ph-frame'), '::after').backgroundImage,
      getComputedStyle(el.querySelector('.ld-main')).backgroundImage
    ]);
    assert.deepEqual(overlays, ['none', 'none', 'none', 'none', 'none'], 'no gradient on the live background or restored controls');
    const pose = () => stage.getAttribute('data-pose');
    const initial = await pose();
    const runtime = page.frames().find(f => f.parentFrame());
    await runtime.waitForFunction(initial => document.querySelector('.home-patrol')?.dataset.pose !== initial, initial, { timeout: 12000 });
    await capture(page, 'desktop');
    await runtime.evaluate(async () => {
      const { putSave } = await import('/js/game/savegame.js');
      await putSave({
        format: 'sw-revival-save', version: 2, name: 'Fixture · Alderaan', saved: '2025-03-02T12:00:00Z',
        mode: 'land', setup: { mapFile: '_MP_LAND_ALDERAAN.TED' }, summary: { mode: 'land', family: 'conquest', planet: 'Alderaan' }
      }, 'patrol-fixture');
    });
    await play.click();
    await menu.getByRole('tab', { name: 'Single Player' }).waitFor();
    await page.keyboard.press('Escape');
    await resume.locator('[data-kind="battlefield"] img').waitFor();
    await capture(page, 'checkpoint');
    await resume.click();
    await archive.getByText('Fixture · Alderaan').waitFor();
    await archive.getByRole('button', { name: 'Back', exact: true }).click();
    assert(await resume.evaluate(el => el === document.activeElement));
    await runtime.waitForFunction(() => {
      const stage = document.querySelector('.home-patrol');
      return stage.dataset.beat === 'scan' && stage.dataset.formation === 'stand,stand,stand,stand';
    });
    await runtime.waitForFunction(() => document.querySelector('.home-patrol').dataset.formation === 'walk,walk,walk,walk');
    await runtime.evaluate(async () => {
      const { campaignLibrary } = await import('/js/game/universalcampaign.js');
      const stock = (await campaignLibrary()).profiles.find(p => p.id === 'stock');
      const campaign = stock.rows.flatMap(r => r.variants).find(v => stock.maps[v.map].worlds.length > 4).id;
      const { putSave } = await import('/js/game/savegame.js');
      await putSave({ name: 'Fixture · Galaxy', saved: '2025-03-03T12:00:00Z', mode: 'galactic', setup: { campaign }, summary: { mode: 'galactic', family: 'conquest', campaign } }, 'patrol-galaxy-fixture');
    });
    await play.click();
    await menu.getByRole('tab', { name: 'Single Player' }).waitFor();
    assert.equal(await canvas.isVisible(), false);
    await page.keyboard.press('Escape');
    await play.waitFor();
    assert(await play.evaluate(el => el === document.activeElement));
    await resume.locator('[data-kind="campaign-chart"] img').waitFor();
    assert.equal(await stage.getAttribute('data-patrol'), 'patrol');
    await page.close();

    const phone = await open(390, 844, 'reduce');
    await assertFill(phone.canvas, 390, 844);
    assert.equal(await phone.stage.getAttribute('data-patrol'), 'still');
    await facesCamera(phone.stage);
    assert.equal(await phone.stage.getAttribute('data-formation'), 'stand,stand,stand,stand');
    assert(await phone.menu.locator('.ph-callsign').isVisible());
    assert.equal(await phone.stage.getByRole('button', { name: 'Pause patrol' }).count(), 0);
    const frames = await phone.stage.getAttribute('data-frames');
    await phone.page.waitForTimeout(600);
    assert.equal(await phone.stage.getAttribute('data-frames'), frames, 'still mode does not run a frame loop');
    assert(await phone.menu.evaluate(el => el.scrollWidth <= innerWidth));
    await capture(phone.page, 'phone');
    await phone.menu.getByRole('button', { name: 'Continue Campaign', exact: true }).tap();
    await phone.frame.getByRole('dialog', { name: 'Recent Saves' }).getByText('No campaign saves yet.').waitFor();
    await phone.page.close();

    const fallback = await open(1440, 900, 'reduce', '#patrol-home', true);
    await fallback.menu.locator('.home-patrol[data-ready="false"]').waitFor();
    assert.equal(await fallback.canvas.isVisible(), false);
    await fallback.play.click();
    await fallback.menu.getByRole('tab', { name: 'Single Player' }).waitFor();
    await fallback.page.close();
    assert.deepEqual(errors, []);
    console.log('PASS: mounted stock, shaped focus, clean title menu, saved battlefield and campaign-chart art, checkpoint picker and focus return, patrol, phone/reduced motion, and scene failure.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
