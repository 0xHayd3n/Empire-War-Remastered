// Mounted mission acceptance. --checkout substitutes checkout JS and the new launch option
// in this browser only, for when the mounted server serves an older checkout.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { parseArgs } = require('node:util');
const { chromium } = require('playwright-core');

(async () => {
  const { values } = parseArgs({
    options: { checkout: { type: 'boolean' }, preflight: { type: 'boolean' }, play: { type: 'boolean' }, help: { type: 'boolean' } }
  });
  if (values.help) return console.log('Usage: node tools/check-frontier-mission.cjs [--checkout] [--preflight | --play]');
  if (values.preflight && values.play) throw Error('Choose --preflight or --play');
  const { frontier } = await import('../public/js/game/frontiermission.js');
  const browser = await chromium.launch({ channel: 'chrome', headless: !values.play });
  try {
    for (const outcome of values.play ? ['play'] : values.preflight ? ['preflight'] : ['won', 'lost']) {
      const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(30000);
        page.on('pageerror', e => console.error('Mounted page error:', e.message));

        page.on('response', r => {
          if (r.status() >= 400 && new URL(r.url()).pathname.endsWith('.js'))
            console.error('Mounted module:', new URL(r.url()).pathname, r.status());
        });
        if (values.checkout) await useCheckout(page);
        const ui = page.frameLocator('#game');
        await page.goto('http://127.0.0.1:8590/');
        for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_CUSTOM_CAMPAIGN_BUTTON']) {
          try {
            await ui.locator(`[data-id="${id}"]:visible`).click();
          } catch (error) {
            const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
            if (frame)
              console.error(
                (
                  await frame
                    .locator('body')
                    .innerText()
                    .catch(() => '')
                ).slice(-500)
              );
            throw error;
          }
        }
        const board = ui.locator('.uc-atlas');
        await board.getByRole('button', { name: /Equal Footing/ }).click();
        await board.getByRole('tab', { name: 'Faction', exact: true }).click();
        await board.locator('[data-field="faction"] input[value="Rebel"]').check();
        await board.getByRole('tab', { name: 'Settings', exact: true }).click();
        await board.getByRole('radio', { name: frontier.title }).check();
        await board.getByText(/Keep Bespin under Rebel control through 3 completed income cycles/).waitFor();
        await board.locator('.uc-start').click();
        const gameFrame = page.frames().find(f => f.parentFrame() === page.mainFrame());
        await gameFrame.waitForFunction(
          () => window.game?.galaxy?.universalRules?.frontier && game.victory && game.galacticLog && !game.warming,
          null,
          { timeout: 90000 }
        );
        const validation = await gameFrame.evaluate(async () => {
          game.storyDialog?.close();
          game.setUserPaused(true);
          const { frontier, frontierProblems } = await import('/js/game/frontiermission.js');
          const paths = await (await fetch('/api/find?q=' + encodeURIComponent(frontier.landMap.replace('.', '\\.')))).json();
          return { issues: frontierProblems(game.galaxy), map: paths.some(key => key.split('\\').at(-1) === frontier.landMap) };
        });
        assert.deepEqual(validation, { issues: [], map: true });
        console.log(
          `PASS mounted preflight: ${frontier.player}/${frontier.opponent}, ${frontier.planet}, linked approach, initial fleet, and ${frontier.landMap}`
        );
        if (outcome === 'preflight') continue;
        await gameFrame.evaluate(() => game.galacticLog.show(0));
        if (outcome === 'play') {
          console.log(
            `Playing ${frontier.title} in a disposable window. Close the droid log, then resume campaign time. Close this window when done.`
          );
          if (!page.isClosed()) await page.waitForEvent('close', { timeout: 0 });
          continue;
        }
        await ui.getByRole('button', { name: 'Defend: Bespin', exact: true }).waitFor();
        assert.match(
          await gameFrame.evaluate(async () => {
            const { objectiveRows } = await import('/js/game/universalobjectives.js');
            return objectiveRows(game.galaxy, () => {})
              .map(row => row.text)
              .join('\n');
          }),
          /Hold the Frontier: 0 of 3 income cycles completed/
        );
        const result = await gameFrame.evaluate(async outcome => {
          const { frontier } = await import('/js/game/frontiermission.js');
          const { stepIncome, fiscalCycleSeconds } = await import('/js/game/galacticeconomy.js');
          const g = game.galaxy;
          game.galacticLog.close();
          if (outcome === 'lost') {
            // Controlled ownership input; no claim of an AI attack or battle balance.
            g.planets.find(p => p.name === frontier.planet).owner = frontier.opponent;
            game.victory.update();
          } else {
            for (let i = 1; i <= frontier.cycles; i++) {
              stepIncome(g, fiscalCycleSeconds());
              game.victory.update();
              if (i < frontier.cycles && game.over) throw Error('Mission finished earlier than specified');
            }
          }
          return { over: game.over, status: g.universalRules.frontier.status };
        }, outcome);
        assert.deepEqual(result, { over: true, status: outcome });
        await ui.locator('[data-id="IDC_VICTORY_STATIC"]:visible').waitFor();
        const score = ui.locator('[data-id="IDC_VICTORY_STATIC"]:visible');
        const label = await score.evaluate(el => el.getAttribute('aria-label') || el.textContent || '');
        assert.match(label, outcome === 'won' ? /victory/i : /defeat/i);
        console.log(`PASS ${outcome}: mission ends in the campaign score screen`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});

async function useCheckout(page) {
  const { launchPlan } = await import('./universal-atlas.mjs');
  const local = url => url.hostname === '127.0.0.1';
  const publicRoot = path.join(__dirname, '..', 'public');
  let expected;
  await page.route(
    url => local(url) && /^\/js\/(?:[\w.-]+\/)*[\w.-]+\.js$/.test(url.pathname),
    route => {
      const file = path.join(publicRoot, new URL(route.request().url()).pathname);
      if (!fs.existsSync(file)) return route.continue();
      return route.fulfill({ path: file, contentType: 'text/javascript', headers: { 'Cross-Origin-Resource-Policy': 'same-origin' } });
    }
  );
  await page.route(
    url => local(url) && url.pathname === '/play.html',
    async route => {
      const response = await route.fetch();
      const original = await response.text();
      const mount = original.match(/<meta name="swr-universal"[^>]*>[\s\S]*?(?=<\/head>)/i)?.[0];
      if (!mount) return route.fulfill({ response });
      const body = fs.readFileSync(path.join(publicRoot, 'play.html'), 'utf8').replace('</head>', () => mount + '</head>');
      return route.fulfill({ response, body });
    }
  );
  await page.route(
    url => local(url) && /^\/api\/universal\/atlas\/(start|consume)$/.test(url.pathname),
    async route => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/start')) {
        const q = route.request().postDataJSON();
        if (!q.frontier) return route.continue();
        const atlas = await (await fetch(new URL(`/api/universal/atlas?language=${q.language || 0}`, url))).json();
        expected = launchPlan(atlas, q).setup;
        return route.continue();
      }
      if (!expected) return route.continue();
      const response = await route.fetch();
      const setup = await response.json();
      assert.equal(setup.campaign, expected.campaign);
      assert.equal(setup.faction, expected.faction);
      await route.fulfill({ response, json: { ...setup, universalOptions: expected.universalOptions } });
      expected = null;
    }
  );
}
