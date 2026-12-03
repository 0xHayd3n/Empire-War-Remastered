// The Instant Battle fleet editor rebuilds its catalog and fleet rows on every
// change. A keyboard player must keep a usable focus target while adding,
// removing and filtering ships, and must be able to open another fleet in the
// editor (for example an AI roster) without touching that fleet's settings.
// Run against the mounted Universal window:
//   node tools/check-instant-fleet-keyboard.cjs
// By default, play the checkout client over the shared mount. Set BASE_URL
// to check a packaged build or private host with no checkout substitution.
const assert = require('node:assert/strict'),
  { launchBrave } = require('./brave-browser.cjs'),
  { useCheckout } = require('./use-checkout-universal.cjs');

const HOST = process.env.BASE_URL || 'http://127.0.0.1:8590/';

const active = panel =>
  panel.evaluate(el => {
    const at = el.ownerDocument.activeElement;
    return {
      tag: at?.tagName || '',
      label: at?.getAttribute('aria-label') || '',
      text: at?.textContent?.trim().slice(0, 40) || '',
      pressed: at?.getAttribute('aria-pressed') ?? null,
      inside: !!at && el.contains(at)
    };
  });

(async () => {
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(30000);
    if (!process.env.BASE_URL) await useCheckout(page, { fiber: true });
    await page.goto(HOST);
    const ui = page.frameLocator('#game'), board = ui.locator('.op-setup');
    await ui.locator('[data-id=TITLE_PLAY]:visible').click({ timeout: 90000 });
    await ui.locator('[data-id=IDC_INSTANT_BATTLE_BUTTON]:visible').click();
    await board.getByRole('searchbox').first().fill('Kuat Forces of Corruption space');
    await board.locator('[data-source=stock][data-world=Kuat][data-domain=space]').first().click();
    await board.getByRole('tab', { name: 'Forces', exact: true }).click();
    await board.getByRole('button', { name: 'Edit fleets' }).click();
    const panel = board.locator('.ib-editor');
    await panel.getByRole('button', { name: 'Clear', exact: true }).click();

    const unit = name => panel.locator('.ib-unit').filter({ hasText: name }).first();
    const plusOf = u => u.locator('button').last();
    const minusOf = u => u.locator('button').nth(0);
    const count = u => u.locator('.ib-count').innerText();
    const budget = panel.locator('.ib-fleet.sel .ib-small');

    // 1. Enter on + adds a ship and keeps focus on the same add control.
    const fighter = unit('Z-95 Squadron');
    const add = plusOf(fighter);
    await add.focus();
    await page.keyboard.press('Enter');
    assert.equal(await count(fighter), '1', 'one Z-95 after the first Enter');
    let now = await active(panel);
    assert.equal(now.tag, 'BUTTON', 'focus stays on a control after the add');
    assert.equal(now.label, 'Add Z-95 Squadron', 'focus returns to the replacement add control');
    assert.equal(now.inside, true, 'focus stays inside the fleet editor');
    assert.equal(await add.isEnabled(), true, 'the add control is still enabled');

    // The second Enter must work: the redraw used to strand focus on <body>.
    await page.keyboard.press('Enter');
    assert.equal(await count(fighter), '2', 'a second Enter adds a second Z-95');

    // 2. Focus fallback: shrink the budget, then add until the + disables.
    //    When a unique/expensive entry can no longer be added, focus must land
    //    on that unit's remove control rather than <body> or the page.
    await budget.fill('1000');
    await page.keyboard.press('Tab');
    for (let i = 0; i < 30 && (await add.isEnabled()); i++) {
      await add.focus();
      await page.keyboard.press('Enter');
    }
    assert.equal(await add.isEnabled(), false, 'the + disables once the budget is spent');
    now = await active(panel);
    assert.equal(now.label, 'Remove Z-95 Squadron', 'a blocked + falls back to the unit\'s remove control');
    assert.equal(now.inside, true, 'the fallback stays inside the fleet editor');

    // The unique hero route exercises the same fallback: add a hero, the hero
    // button disables, and focus moves to its remove control instead of <body>.
    const hero = panel.locator('.ib-unit').filter({ hasText: 'unique' }).first();
    let heroChecked = 'no unique unit in this roster';
    if (await hero.count()) {
      await panel.getByRole('button', { name: 'Clear', exact: true }).click();
      await budget.fill('15000');
      await page.keyboard.press('Tab');
      const heroAdd = plusOf(hero);
      if (await heroAdd.isEnabled()) {
        await heroAdd.focus();
        await page.keyboard.press('Enter');
        assert.equal(await count(hero), '1', 'the hero is added once');
        assert.equal(await heroAdd.isEnabled(), false, 'the unique hero button disables after one copy');
        now = await active(panel);
        assert.match(now.label, /^Remove /, 'hero add falls back to the hero remove control');
        assert.equal(now.inside, true, 'the hero fallback stays inside the fleet editor');
        heroChecked = now.label;
      } else heroChecked = 'hero unaffordable at this budget';
    }

    // 3. Filter chips survive their own redraw.
    await panel.getByRole('button', { name: 'Clear', exact: true }).click();
    const chip = panel.locator('.ib-chips .ib-btn').nth(1);
    const chipText = await chip.evaluate(el => el.textContent.trim());
    await chip.focus();
    await page.keyboard.press('Enter');
    now = await active(panel);
    assert.equal(now.tag, 'BUTTON', 'focus stays on a filter chip after filtering');
    assert.equal(now.text, chipText, 'focus stays on the same filter chip');
    assert.equal(now.pressed, 'true', 'the focused filter reads as pressed');

    // 4. A labelled, keyboard-reachable action opens each fleet in the editor
    //    without changing that fleet's settings.
    const rows = panel.locator('.ib-fleet');
    assert.ok((await rows.count()) >= 2, 'the setup has a player and an AI fleet');
    const ai = rows.nth(1);
    const readRow = row =>
      row.evaluate(el => ({
        sel: el.classList.contains('sel'),
        controls: [...el.querySelectorAll('select, .ib-small')].map(c => c.value),
        sum: el.querySelector('.ib-sum')?.textContent || ''
      }));
    const aiPick = ai.locator('.ib-pick');
    assert.equal(await aiPick.count(), 1, 'the AI row exposes a fleet selection action');
    assert.equal(await aiPick.getAttribute('aria-pressed'), 'false', 'the AI fleet is not open yet');
    const beforeAi = await readRow(ai);
    assert.equal(beforeAi.sel, false);
    await aiPick.focus();
    await page.keyboard.press('Enter');
    assert.equal((await readRow(ai)).sel, true, 'Enter on the fleet action opens the AI roster');
    assert.equal(await aiPick.getAttribute('aria-pressed'), 'true', 'the opened fleet action reads as pressed');
    now = await active(panel);
    assert.equal(now.label.startsWith('Editing '), true, 'focus stays on the fleet action that was used');
    assert.equal(now.inside, true, 'focus stays inside the fleet editor');
    const afterAi = await readRow(ai);
    assert.deepEqual(afterAi.controls, beforeAi.controls, 'opening the AI fleet changes no settings');
    assert.equal(afterAi.sum, beforeAi.sum, 'opening the AI fleet changes no roster');
    const armyTitle = panel.locator('.ib-army h2'),
      title = () => armyTitle.evaluate(el => el.textContent);
    assert.match(await title(), /(Easy|Medium|Hard) AI/, 'the right pane shows the AI roster');
    const playerPick = rows.nth(0).locator('.ib-pick');
    await playerPick.focus();
    await page.keyboard.press('Enter');
    assert.equal((await readRow(rows.nth(0))).sel, true, 'the player fleet can be reopened by keyboard');
    assert.match(await title(), /Your fleet/, 'the right pane returns to the player roster');

    // 5. The existing mouse route still switches the pane from the row summary.
    await ai.locator('.ib-fleet-bottom .ib-sum').click();
    assert.equal((await readRow(ai)).sel, true, 'clicking the AI row summary still opens its roster');
    assert.match(await title(), /(Easy|Medium|Hard) AI/);

    // 6. Leaving the editor returns to the same battlefield, still ready.
    await panel.getByRole('button', { name: 'Battlefield', exact: true }).click();
    assert.equal(await board.getByRole('button', { name: 'Edit fleets' }).isVisible(), true, 'Battlefield returns to the setup board');
    assert.equal(await board.locator('.op-go').isEnabled(), true, 'the chosen battlefield is still ready to start');

    console.log(JSON.stringify({ host: HOST, fighter: await count(fighter), heroChecked, filter: chipText, aiSettings: afterAi.controls }, null, 1));
    console.log('PASS Instant Battle fleet editor: focus survives add, remove and filter redraws; each fleet opens from a labelled keyboard action without changing its settings.');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
