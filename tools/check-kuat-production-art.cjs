// Mounted Kuat skirmish: verify occupied production slots contain actual pixels.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');

(async () => {
  const stock = process.argv.includes('--stock'), missing = process.argv.includes('--missing-art'), native = process.argv.includes('--native');
  const id = stock ? 'stock' : '1976399102';
  const map = stock ? '_MP_SPACE_KUAT.TED' : '_MOD_SPACE_KUAT_OCEANFOREST_01_LOW_SHIPYARD_RING_AN.ted';
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const p = await b.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await useCheckout(p, { fiber: true });
    await p.goto(`http://127.0.0.1:8590/${native ? '#native' : ''}`);
    const ui = p.frameLocator('#game'), child = () => p.frames().find(f => f.parentFrame() === p.mainFrame());
    const click = id => ui.locator(`[data-id="${id}"]:visible`).first().click({ timeout: 20000 });
    await ui.locator('[data-id="TITLE_PLAY"]:visible').waitFor({ timeout: 25000 });
    if (stock) {
      for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON']) await click(id);
    } else {
      await child().evaluate(id => parent.postMessage({ kind: 'universal-select', id, mode: 'skirmish' }, document.querySelector('meta[name="swr-universal"]').content), id);
    }
    const board = ui.locator(`.op-setup[data-profile="${id}"]`);
    await board.getByRole('searchbox').fill('Kuat space', { timeout: 30000 });
    await board.locator(`[data-source="${id}"][data-domain="space"][data-file="${map}" i]`).first().click({ timeout: 25000 });
    await board.locator('.op-go:enabled').click({ timeout: 25000 });
    const f = child();
    await f.waitForFunction(() => window.game?.ui?.bar && game.world?.time > 0 && document.querySelector('#loading.hidden'), null, { timeout: 60000 });
    const receipt = await f.evaluate(async missing => {
      const g = game, { ui } = g, { bar } = ui;
      g.paused = true;
      const { iconNameFor } = await import('/js/game/hud.js');
      const { db } = await import('/js/gamedata.js');
      const { visibleIconRect } = await import('/js/icons.js');
      const builder = g.world.units.find(u => u.player === g.human && !u.dead && bar.listedBuildOptions(u).length > 0);
      if (!builder) throw Error('No friendly factory');
      ui.select([builder]);
      bar.refresh();
      const types = [...new Set(bar.slots.map(s => s.item?.build).filter(Boolean))];
      if (!types.length) throw Error('Factory selection did not open production');
      const original = types.filter(t => !!visibleIconRect(iconNameFor(t))).length;
      if (missing) {
        const { companySpaceUnits } = await import('/js/game/sim.js');
        const affected = [...types, ...types.flatMap(t => [...companySpaceUnits(t), ...t.list('Squadron_Units').map(n => db.type(n))])];
        for (const t of new Set(affected.filter(Boolean))) { t.props.set('icon_name', ['__missing_product_fixture__.tga']); t._raw?.delete('Icon_Name'); }
        bar.sig = null;
        bar.refresh();
        const deadline = performance.now() + 10000;
        while (!bar.root.querySelector('.hslot.build .ic[data-art-source="model"]') && performance.now() < deadline)
          await new Promise(resolve => setTimeout(resolve, 100));
      }
      const cards = await Promise.all(bar.slots.filter(s => s.item?.build).map(async s => {
        const el = s.el.querySelector('.ic'), bg = getComputedStyle(el).backgroundImage;
        const image = new Image(), url = el.querySelector('img.surface-portrait')?.src || /^url\("(.*)"\)$/.exec(bg)?.[1];
        let ink = false;
        if (url) {
          image.src = url;
          try {
            await image.decode();
            const c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
            const ctx = c.getContext('2d'); ctx.drawImage(image, 0, 0);
            ink = ctx.getImageData(0, 0, c.width, c.height).data.some((a,i) => i % 4 === 3 && a > 50);
          } catch {}
        }
        return { name: s.item.build.name, cost: s.el.querySelector('.cost').textContent, source: el.dataset.artSource, ink };
      }));
      bar.portraits.dispose(); // Cancel outstanding preview-worker work before closing the disposable browser.
      return { map: g.setup.mapFile, edition: (await import('/js/edition.js')).edition(), order: (await (await import('/js/content.js')).loadContent()).mods.map(x => x.workshop), fiber: !!g.renderer.renderer.isFiberRenderer, original, cards };
    }, missing);
    console.log(JSON.stringify(receipt));
    assert.equal(receipt.map.toUpperCase(), map.toUpperCase());
    assert.equal(receipt.edition, 'foc');
    assert.deepEqual(receipt.order, stock ? [] : [id]);
    assert.equal(receipt.fiber, !native);
    assert(receipt.original && receipt.cards.length, 'Need an original-art control');
    assert(receipt.cards.every(c => c.cost && c.ink), 'Occupied production cards must show their cost and painted art');
    if (missing) assert(receipt.cards.some(c => c.source === 'model'), 'Mounted models must restore actual unit art when the authored portrait is missing');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
