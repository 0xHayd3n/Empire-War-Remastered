// Stock Heart of the Maw dialogs and Thrawn's Revenge New Republic table.
// Use a mounted Universal launcher running this checkout's atlas server code.
const assert = require('node:assert/strict');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const host = process.env.BASE_URL || 'http://127.0.0.1:8590/';
const menuId = 'IDD_GAME_OPTIONS_DIALOG';
(async () => {
  const b = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    for (let r = 1; r <= +(process.env.ROUNDS || 2); r++) {
      const p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
      try {
        if (!process.env.BASE_URL) await useCheckout(p, { fiber: true });
        p.setDefaultTimeout(20000);
        const errors = [];
        p.on('pageerror', e => errors.push(e.message));
        await p.goto(host);
        const f = p.frameLocator('#game');
        await f.getByRole('button', { name: 'Play', exact: true }).click();
        await f.getByRole('button', { name: 'Galactic Conquest', exact: true }).click();
        const board = f.locator('.uc-atlas[open]');
        const prepare = board.getByRole('button', { name: 'New Republic', exact: true });
        await prepare.click();
        const labels = await board.evaluate(e => [...e.querySelectorAll('tbody tr')].filter(r => r.offsetHeight > 0 && r.innerText.includes('Thrawn')).map(r => r.cells[0].innerText.trim().replace(/\s+/g, ' ')));
        console.log(JSON.stringify({ r, labels }));
        assert.equal(labels.length, 9, 'preserve the existing nine campaign families');
        assert(labels.some(s => /Deep Core Conflict/i.test(s)), JSON.stringify(labels));
        assert(!labels.some(s => /CAMPAIGN[ _]HEADER/i.test(s)), JSON.stringify(labels));
        if (r === 1) await p.screenshot({ path: join(tmpdir(), 'ew-fix2-thrawn-names.png') });
        await board.getByRole('button', { name: 'Galactic Civil War', exact: true }).click();
        await board.getByRole('tab', { name: 'Scenario-based', exact: true }).click();
        const maw = board.getByRole('button', { name: /Heart of the Maw/ }).first();
        if (!await maw.count()) {
          const misc = board.getByRole('button', { name: /Miscellaneous/ }).first();
          if (await misc.count()) await misc.click();
        }
        await maw.click();
        await board.getByRole('button', { name: 'Start campaign', exact: true }).click();
        const fr = await p.locator('#game').elementHandle().then(h => h.contentFrame());
        const story = f.getByRole('dialog', { name: /Active Story Objectives/i });
        await story.waitFor({ state: 'visible', timeout: 80000 });
        assert(await story.evaluate(n => n.contains(document.activeElement)), 'opening objective dialog takes focus on its first visible frame');
        await p.keyboard.press('Tab');
        assert(await story.evaluate(n => n.contains(document.activeElement)), 'Tab stays in objectives');
        if (r === 1) await p.screenshot({ path: join(tmpdir(), 'ew-fix2-objectives-keyboard.png') });
        await p.keyboard.press('Escape');
        await story.waitFor({ state: 'hidden', timeout: 1500 });
        await fr.waitForFunction(() => window.game?.galaxy?.campaign?.name === 'Sandbox_Heart_Of_The_Maw_Underworld');
        const opener = f.getByRole('button', { name: 'Main Menu', exact: true });
        await opener.focus();
        await p.keyboard.press('Enter');
        const menu = f.locator(`[data-layout-dialog="${menuId}"]`);
        await menu.waitFor();
        const info = await menu.ariaSnapshot();
        assert.match(info, /button.*Save Game/i);
        assert.match(info, /button.*Resume Game/i);
        const ids = new Set();
        for (let j = 0; j < 6; j++) {
          const id = await menu.evaluate(el => el.contains(document.activeElement) && document.activeElement.dataset.id);
          assert(id, 'Tab focus never leaves the menu');
          ids.add(id);
          await p.keyboard.press('Tab');
        }
        for (const id of ['IDC_SAVE_GAME', 'IDC_LOAD_GAME', 'IDC_INGAME_OPTIONS', 'IDC_GAME_OPTIONS_QUIT', 'IDC_GAME_OPTIONS_RESUME']) assert(ids.has(id), id);
        const save = menu.locator('[data-id="IDC_SAVE_GAME"]');
        for (let tab = 0; tab < 6 && !(await save.evaluate(el => el === document.activeElement)); tab++) await p.keyboard.press('Tab');
        assert(await save.evaluate(el => el === document.activeElement));
        if (r === 1) await p.screenshot({ path: join(tmpdir(), 'ew-fix2-main-menu-keyboard.png') });
        await p.keyboard.press('Enter');
        const saveDialog = f.locator('[data-layout-dialog="IDD_SAVE_GAME_DIALOG"]');
        await saveDialog.waitFor({ state: 'visible' });
        await saveDialog.locator('[data-id="IDC_SAVE_GAME_NAME_EDIT"] input:focus').waitFor();
        await p.keyboard.press('Escape');
        await menu.waitFor({ state: 'visible' });
        assert(await save.evaluate(el => el === document.activeElement), 'Save restores focus to the menu action');
        await p.keyboard.press('Escape');
        await menu.waitFor({ state: 'hidden' });
        assert.equal(await fr.evaluate(() => document.activeElement?.dataset.control), 'B_OPTION_G', 'Escape restores the HUD opener');
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({ r, host, labels, checked: [...ids], stock: await fr.evaluate(() => game.galaxy.campaign.name), build: await fr.evaluate(async () => (await import('/js/build.js')).BUILD) }));
      } finally { await p.close(); }
    }
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
