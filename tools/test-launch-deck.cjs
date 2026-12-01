// Mounted Home only. Fresh Chrome contexts isolate OPFS and localStorage from player data.
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright-core');

(async () => {
  const port = Number(process.env.SWR_LAUNCH_DECK_PORT || 8780),
    base = `http://127.0.0.1:${port}/`,
    shots = process.env.SWR_LAUNCH_DECK_SHOTS,
    server = spawn(process.execPath, ['server.mjs', '--universal', '--port', String(port)], {
      cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'inherit']
    });
  let browser;
  try {
    await new Promise((resolve, reject) => {
      server.stdout.on('data', chunk => { if (chunk.includes('Universal game:')) resolve(); });
      server.once('error', reject);
      server.once('exit', code => reject(Error(`Universal exited: ${code}`)));
    });
    browser = await chromium.launch({ channel: 'chrome' });
    const empty = 'No Galactic Conquest checkpoint yet.', errors = [];
    async function open(width, height, preview, reducedMotion = 'no-preference') {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion, hasTouch: width < 500 });
      page.setDefaultTimeout(40000);
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(base + (preview ? '#launch-deck' : ''));
      const f = page.frameLocator('#game'), menu = f.locator('.title-menu');
      await menu.getByText(empty, { exact: true }).waitFor();
      await menu.evaluate(async () => {
        await document.fonts.ready;
        const match = getComputedStyle(document.body).getPropertyValue('--title-photo').match(/url\("?([^\)"]+)/);
        if (match) {
          const art = new Image();
          art.src = match[1];
          await art.decode().catch(() => {});
        }
      });
      assert.equal(await menu.getAttribute('data-launch-deck'), preview ? '' : null);
      return { page, f, menu, ctl: id => menu.locator(`[data-id="${id}"]`) };
    }
    const capture = (page, name) => shots && page.screenshot({ path: path.join(shots, `launch-deck-${name}.png`), animations: 'disabled' });
    const baseline = await open(1440, 900, false);
    assert(await baseline.menu.locator('.home-rail').isVisible());
    await capture(baseline.page, 'before');
    await baseline.page.close();

    const { page, f, menu, ctl } = await open(1440, 900, true);
    const play = ctl('TITLE_PLAY'), workshop = ctl('TITLE_WORKSHOP'), brief = menu.locator('.ld-brief h2'),
      focused = button => button.evaluate(el => document.activeElement === el && el.matches(':focus-visible')),
      scene = () => menu.evaluate(el => getComputedStyle(el, '::before').backgroundImage),
      section = () => menu.getAttribute('data-section');
    assert.equal(await play.count(), 1);
    assert(await menu.getByRole('button', { name: 'Play', exact: true }).isVisible());
    assert(await ctl('CONTINUE').isDisabled());
    await capture(page, 'desktop');
    const backdrop = await scene();
    assert.match(backdrop, /\/api\/title-orbit\.jpg/, 'mounted orbit art is part of the persistent scene');
    const marker = b => b.evaluate(el => {
      const mark = getComputedStyle(el, '::before');
      return [mark.content, mark.width, mark.backgroundColor];
    });
    const unmarked = await marker(workshop);
    await play.focus();
    await page.keyboard.press('ArrowDown');
    assert(await focused(workshop), 'ArrowDown skips unavailable Continue');
    assert.equal(await brief.textContent(), 'Workshop');
    assert.equal(await section(), 'home');
    assert.equal(await scene(), backdrop, 'preview browsing does not change the scene');
    assert.equal(await workshop.getAttribute('data-preview'), '');
    const [mark, width, paint] = await marker(workshop);
    assert.notDeepEqual([mark, width, paint], unmarked);
    assert.equal(width, '3px');
    assert.notEqual(paint, 'rgba(0, 0, 0, 0)', 'preview paints a marker independently of its backing');
    assert.equal(await workshop.evaluate(el => getComputedStyle(el).outlineColor), 'rgb(255, 255, 255)');
    await capture(page, 'keyboard');
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await menu.getByRole('tab', { name: 'Single Player' }).waitFor();
    assert.equal(await section(), 'play');
    assert(await menu.getByRole('button', { name: 'Galactic Conquest', exact: true }).isVisible());
    assert(await focused(ctl('TITLE_BACK')));
    await page.keyboard.press('Escape');
    assert.equal(await section(), 'home');
    assert(await focused(play), 'Escape returns visible focus to Play');
    await ctl('TITLE_CUSTOMIZE').hover();
    assert.equal(await brief.textContent(), 'Army Painter');
    await menu.locator('.ld-brand').hover();
    assert.equal(await brief.textContent(), 'Play');
    await workshop.click();
    assert.equal(await section(), 'workshop');
    await ctl('TITLE_BACK').click();
    assert.equal(await section(), 'home');
    assert(await workshop.evaluate(el => document.activeElement === el));
    await ctl('cog').click();
    await menu.getByRole('heading', { name: 'System menu' }).waitFor();
    await page.keyboard.press('Escape');
    await menu.locator('.title-drawer').waitFor({ state: 'hidden' });
    assert(await focused(ctl('cog')));
    await page.close();

    const mobile = await open(390, 844, true, 'reduce');
    const phone = mobile.page, phoneMenu = mobile.menu, phonePlay = mobile.ctl('TITLE_PLAY');
    assert(await phoneMenu.evaluate(m => m.scrollWidth <= innerWidth));
    for (const id of ['TITLE_PLAY', 'CONTINUE', 'TITLE_WORKSHOP', 'TITLE_CUSTOMIZE', 'bell', 'cog']) {
      const r = await mobile.ctl(id).boundingBox();
      assert(r && r.x >= 0 && r.x + r.width <= 391 && r.y >= 0 && r.y + r.height <= 845 && r.height >= 44 && r.width >= 44, `${id} fits at 390px`);
    }
    await capture(phone, 'phone');
    const runtime = phone.frames().find(frame => frame.url().includes('/play.html'));
    await runtime.addStyleTag({ content: '.title-menu[data-launch-deck][data-section="home"]::before { background-image: none !important; }' });
    await phonePlay.focus();
    await phone.keyboard.press('ArrowDown');
    assert.equal(await phoneMenu.locator('.ld-brief h2').textContent(), 'Workshop');
    assert.equal(await phoneMenu.evaluate(m => m.getAnimations({ subtree: true }).length), 0);
    await capture(phone, 'phone-no-art');
    await phone.keyboard.press('Home');
    await phone.keyboard.press('Space');
    await mobile.f.getByRole('tab', { name: 'Single Player' }).waitFor();
    assert.equal(await phoneMenu.evaluate(m => m.getAnimations({ subtree: true }).length), 0);

    // Real save-list path and Universal recent-checkpoint handoff, with disposable metadata only.
    const save = 'Outer Rim Chronicle — ' + 'UnbrokenCheckpointName'.repeat(6);
    await runtime.evaluate(async name => {
      const { putSave } = await import('/js/game/savegame.js');
      await putSave({ name, saved: new Date(1700000000000).toISOString(), summary: { family: 'conquest' } }, 'launch-deck-fixture');
    }, save);
    await mobile.ctl('TITLE_BACK').tap();
    await phoneMenu.getByText(save, { exact: true }).waitFor();
    assert(await mobile.ctl('CONTINUE').isEnabled());
    assert(await phoneMenu.evaluate(m => m.scrollWidth <= innerWidth));
    assert(await phonePlay.evaluate(b => document.activeElement === b), 'Touch Back restores focus to Play without moving it to the incoming checkpoint');
    await phonePlay.focus();
    await phone.keyboard.press('ArrowDown');
    assert(await focused(mobile.ctl('CONTINUE')));
    assert.equal(await phoneMenu.locator('.ld-brief h2').textContent(), 'Continue Campaign');
    await capture(phone, 'phone-checkpoint');
    await phone.close();

    for (const [w, h] of [[768, 1024], [320, 568]]) {
      const { page: sized, menu: home } = await open(w, h, true, 'reduce');
      const iframe = sized.frames().find(frame => frame.url().includes('/play.html'));
      await iframe.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const layout = await home.evaluate(m => {
        const [main, brief] = m.querySelector('.ld-console').children;
        return {
          fits: m.scrollWidth <= innerWidth,
          left: brief.getBoundingClientRect().left,
          right: brief.getBoundingClientRect().right,
          separate: brief.offsetLeft >= main.offsetLeft + main.offsetWidth || brief.offsetTop >= main.offsetTop + main.offsetHeight,
          rows: [...main.querySelectorAll('button:not(:disabled)')].every(b =>
            b.hidden || b.scrollHeight <= b.clientHeight + 1 &&
            b.querySelector('.ld-name').getBoundingClientRect().right <= b.querySelector('.ld-chevron').getBoundingClientRect().left + 1)
        };
      });
      assert(layout.fits && layout.separate && layout.rows && layout.left >= 0 && layout.right <= w + 1, `200% text fits and rail/brief don't overlap at ${w}px: ${JSON.stringify(layout)}`);
      await sized.close();
    }
    assert.deepEqual(errors, []);
    console.log('PASS: mounted stock Home; preview marker and white focus; real Play/Back, Workshop and drawer recovery; 390px/no art/reduced motion; empty and long-name checkpoint; 320/768px fit at 200% root text.');
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
