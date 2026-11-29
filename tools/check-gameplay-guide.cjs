// Mounted-player acceptance: no simulated Settings page or seeded preference.
const assert = require('node:assert/strict'),
  { chromium } = require('playwright-core'),
  { join } = require('node:path'),
  { tmpdir } = require('node:os');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  try {
    const p = await b.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    p.setDefaultTimeout(18000);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => {
      if (m.text().includes('Settings HUD preview')) console.error(m.text());
    });
    await p.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const f = p.frameLocator('#game'),
      s = f.getByRole('dialog', { name: 'Settings', exact: true }),
      tab = n => s.getByRole('tab', { name: n, exact: true }).click(),
      group = () => s.getByRole('combobox', { name: 'Settings group', exact: true }),
      guide = s.getByRole('complementary', { name: 'Setting preview' }),
      slider = n => s.getByRole('slider', { name: n, exact: true });
    const open = async () => {
      await f.getByRole('button', { name: 'System menu' }).click();
      await f.getByRole('button', { name: 'Settings', exact: true }).click();
      await tab('Gameplay');
    };
    await open();
    assert.equal(await guide.count(), 1);
    assert.equal(await guide.locator('h3').innerText(), 'Tactical game speed');
    const scene = async n => {
      await s.locator(`.us-guide[data-scene="${n}"]`).waitFor({ timeout: 60000 });
    };
    const image = () =>
      guide
        .locator('.us-game-stage canvas')
        .first()
        .evaluate(cv => cv.toDataURL());
    assert.equal(await guide.getAttribute('data-scene'), 'summary');
    const same = await guide.elementHandle();
    assert(!(await s.getByLabel('Soldiers per side').isVisible()));
    await tab('HUD');
    await group().selectOption('radar');
    const field = slider('Unit and planet marker size');
    await field.focus();
    await scene('radar');
    const start = await image();
    // Dispatch the same input events as a thumb drag, deliberately without change.
    await field.evaluate(n => {
      n.value = n.max;
      n.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.notEqual(await image(), start);
    assert.equal(await guide.locator('.us-guide-value').innerText(), '2×');
    await field.press('ArrowLeft');
    assert.equal(await field.getAttribute('aria-valuetext'), '1.5×');
    assert.equal(await s.evaluate(() => JSON.parse(localStorage.getItem('swr-player-view-v1')).radarScale), 1.5);
    assert(await same.evaluate(n => n === document.querySelector('.us-guide')));
    await p.screenshot({ path: join(tmpdir(), 'swr-gameplay-guide-desktop.png') });
    await s.getByLabel('Tactical grid texture').uncheck();
    assert.equal(await guide.locator('.us-guide-value').innerText(), 'Off');
    await group().selectOption('units');
    await slider('Overhead bar width').focus();
    await scene('units');
    const bars = await image();
    await slider('Overhead bar width').press('End');
    assert.notEqual(await image(), bars);
    await slider('Direct-control sight size').focus();
    await scene('pilot');
    await slider('Direct-control sight size').press('End');
    assert.notEqual(await guide.locator('.chase-reticle').evaluate(n => n.style.transform), 'scale(1)');
    await group().selectOption('navigation');
    await slider('Local radar zoom').focus();
    await scene('navigation');
    const local = await image();
    await slider('Local radar zoom').press('End');
    assert.notEqual(await image(), local);
    await group().selectOption('map');
    await slider('Planet name and income text size').focus();
    await scene('galaxy');
    const label = await image();
    await slider('Planet name and income text size').press('End');
    assert.notEqual(await image(), label);
    await group().selectOption('feedback');
    await slider('Crosshair opacity').focus();
    await scene('battlefront');
    await slider('Crosshair opacity').press('End');
    assert.equal(await guide.locator('.bf-reticle').evaluate(n => getComputedStyle(n).opacity), '1');
    await group().selectOption('radar');
    await field.focus();
    await scene('radar');
    await p.setViewportSize({ width: 390, height: 844 });
    await field.focus();
    await p.screenshot({ path: join(tmpdir(), 'swr-gameplay-guide-phone.png') });
    assert(
      await s.evaluate(n =>
        [n, ...n.querySelectorAll('[role=tabpanel]')].filter(v => v.offsetWidth).every(v => v.scrollWidth <= v.clientWidth + 1)
      )
    );
    await tab('UI Layout');
    await tab('Land');
    await s.getByRole('combobox', { name: 'Presentation', exact: true }).selectOption('shared');
    await s.getByRole('combobox', { name: 'Command dock', exact: true }).selectOption('right');
    await scene('layout');
    const body = guide.frameLocator('iframe');
    await body.locator('#cmdbar[data-shared-context] .shared-command-deck').waitFor();
    assert.equal(await body.locator('body').getAttribute('inert'), '');
    assert.equal(await guide.locator('.us-guide-value').innerText(), 'Upper right');
    await s.getByRole('combobox', { name: 'Presentation', exact: true }).selectOption('original');
    await body.locator('#cmdbar:not([data-shared-context]) canvas.plate').waitFor();
    assert(
      await body
        .locator('canvas.plate')
        .first()
        .evaluate(c =>
          c
            .getContext('2d')
            .getImageData(0, 0, c.width, c.height)
            .data.some(v => v)
        )
    );
    await tab('Replays and Spectate');
    await slider('Playback speed for new replays').press('Home');
    assert.equal(await guide.locator('.us-guide-value').innerText(), '1×');
    await s.getByRole('button', { name: 'Back', exact: true }).click();
    await p.reload();
    await open();
    await tab('HUD');
    await group().selectOption('radar');
    assert.equal(await field.getAttribute('aria-valuetext'), '1.5×');
    assert.equal(await s.getByLabel('Tactical grid texture').isChecked(), false);
    await s.getByRole('button', { name: 'Restore minimap defaults' }).click();
    await field.focus();
    assert.equal(await guide.locator('.us-guide-value').innerText(), '1×');
    assert.deepEqual(errors, []);
    console.log(
      'PASS: one Gameplay preview, real-time slider input, keyboard stops, mode layout, phone width, persisted values and reset.'
    );
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
