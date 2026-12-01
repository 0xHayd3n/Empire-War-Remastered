import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const mount = 'http://127.0.0.1:8590/';
const routes = ['home', 'solo', 'campaign', 'skirmish'];
const usage = `Usage: node tools/smoke-universal-ui.mjs [${routes.join('|')}] [--screenshot]\nUses the mounted Universal window at ${mount} (default: home).`;
try {
  const {
    values,
    positionals: [route = 'home', ...extra]
  } = parseArgs({
    allowPositionals: true,
    options: { help: { type: 'boolean', short: 'h' }, screenshot: { type: 'boolean' } }
  });
  if (values.help) console.log(usage);
  else if (extra.length || !routes.includes(route)) throw new Error(`Unknown smoke route: ${extra.join(' ') || route}`);
  else process.exitCode = await smoke(route, values.screenshot);
} catch (error) {
  console.error(`${error.message}\n${usage}`);
  process.exitCode = 2;
}

async function smoke(route, screenshot) {
  let browser,
    page,
    phase = 'Launch Chrome',
    result;
  const pageErrors = [];
  try {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'], timeout: 15000 });
    phase = 'Connect to mounted Universal';
    page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    page.on('pageerror', error => {
      if (pageErrors.length < 5) pageErrors.push(error.message);
    });
    const response = await page.goto(mount, { waitUntil: 'domcontentloaded', timeout: 15000 });
    assert(response?.ok(), `HTTP ${response?.status() ?? 'no response'}`);
  } catch (error) {
    console.error(`BLOCKED ${route}: ${phase} — ${error.message.split('\n')[0]}`);
    await browser?.close();
    return 2;
  }

  try {
    page.setDefaultTimeout(30000);
    const game = page.frameLocator('#game');
    const control = id => game.locator(`.title-menu [data-id="${id}"]:visible`);
    const home = game.locator('.title-menu[data-section="home"]');
    const play = game.locator('.title-menu[data-section="play"]');
    const step = async (name, check) => {
      phase = name;
      await check();
      console.log(`PASS ${name}`);
    };

    await step('Universal Home and Play entry appear', () => home.locator('[data-id="TITLE_PLAY"]').waitFor({ timeout: 45000 }));
    await step('Play opens from Home', async () => {
      await control('TITLE_PLAY').click();
      await play.getByRole('heading', { name: 'Play', exact: true }).waitFor();
    });
    if (route === 'home') {
      await step('Back returns from Play to Home', async () => {
        await play.getByRole('button', { name: 'Back', exact: true }).click();
        await home.waitFor();
      });
    } else {
      await step('Solo offers Campaign and Skirmish', async () => {
        await control('IDC_MAIN_MENU_SINGLE_PLAYER_GAMES').click();
        await control('IDC_CUSTOM_CAMPAIGN_BUTTON').waitFor();
        await control('IDC_SKIRMISH_GAMES_BUTTON').waitFor();
      });
      if (route === 'campaign') {
        await step('Campaign setup shows a selected scenario', async () => {
          await control('IDC_CUSTOM_CAMPAIGN_BUTTON').click();
          await game.locator('[data-universal-screen="campaign"] .uc-map-choice[aria-pressed="true"]').waitFor();
        });
      } else if (route === 'skirmish') {
        await step('Skirmish setup lists maps and requires a selection', async () => {
          await control('IDC_SKIRMISH_GAMES_BUTTON').click();
          const board = game.locator('[data-universal-screen="skirmish"]');
          await board.locator('[data-planet-group]').first().waitFor();
          assert(await board.locator('.op-go').isDisabled(), 'Launch should be disabled before a map is selected');
        });
      }
    }
    result = 0;
  } catch (error) {
    console.error(`FAIL ${phase}: ${error.message.split('\n')[0]}`);
    result = 1;
  } finally {
    if (screenshot) {
      try {
        const path = join(await mkdtemp(join(tmpdir(), 'ewr-universal-smoke-')), `${route}.png`);
        await page.screenshot({ path, timeout: 5000 });
        console.log(`Screenshot: ${path}`);
      } catch (error) {
        console.error(`Screenshot unavailable: ${error.message.split('\n')[0]}`);
      }
    }
    await browser.close();
  }
  for (const error of pageErrors) console.error(`FAIL uncaught page error: ${error.split('\n')[0]}`);
  if (pageErrors.length) result = 1;
  console.log(`${result ? 'FAIL' : 'PASS'} ${route} at ${mount} — navigation only; visual quality, battles and saves not checked.`);
  return result;
}
