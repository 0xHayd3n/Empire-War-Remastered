// Stock FoC over a private local relay. The guest browser isn't opened until
// the host has entered a running match. Seat selection uses the authored UI.
const assert = require('node:assert/strict');
const { mkdtempSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { launchBrave } = require('./brave-browser.cjs');
const { worker } = require('./test-relay-fixture.cjs');
const kinds = ['land', 'space', 'land-battlefront', 'space-battlefront', 'instant', 'campaign'];
const base = process.env.BASE_URL || 'http://127.0.0.1:9596/';

function state() {
  const g = window.game, lock = g?.lock || g?.net?.lock;
  return { mode: g?.setup?.mode, map: g?.setup?.mapFile, hot: !!g?.setup?.hotjoin, time: g?.world?.time,
    epoch: lock?.epoch, tick: lock?.tick, faction: g?.localFaction, me: g?.human?.id ?? g?.me,
    shooter: g?.shooterNet?.role ?? g?.spaceNet?.role,
    hashes: [...(lock?.hashes || new Map())].filter(([, h]) => typeof h === 'number').slice(-15) };
}

async function run(browser, relay, kind) {
  const instant = kind === 'instant', campaign = kind === 'campaign', space = kind.startsWith('space'), shooter = kind.endsWith('-battlefront');
  const contexts = [], errors = [];
  async function open(name, code) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    contexts.push(ctx);
    await ctx.addInitScript(({ relay, name, type, shooter }) => {
      RTCPeerConnection.prototype.createOffer = () => Promise.reject(Error('Relay-only fixture'));
      localStorage.setItem('swr.lobby', relay);
      localStorage.setItem('swr.mpname', name);
      localStorage.setItem('swr.mptype', type);
      localStorage.setItem('swr-shooter', shooter ? '1' : '0');
    }, { relay, name, type: space ? 'space' : instant ? 'instant' : campaign ? 'campaign' : 'land', shooter });
    const page = await ctx.newPage();
    page.setDefaultTimeout(40000);
    page.on('pageerror', e => errors.push(String(e.stack || e.message).split('\n').slice(0, 5).join('\n')));
    await page.goto(base);
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    const ui = page.frameLocator('#game');
    await ui.locator('meta[name="swr-still-scope"][content="stock:stock"]').waitFor({ state: 'attached' });
    await frame.goto(new URL(`/play.html?${new URLSearchParams({ multiplayer: 'lan', lobby: relay })}`, frame.url()).href);
    const button = id => ui.locator(`[data-id="${id}"]:visible`).first();
    if (code) {
      await button('IDC_SWR_JOIN_BY_CODE').click();
      const box = ui.getByPlaceholder('qzbw4yqhd');
      await box.fill(code);
      await box.press('Enter');
    }
    return { page, frame, ui, button };
  }
  try {
    const h = await open('Fixture Host');
    await h.button('IDC_LAN_HOST_GAME_BUTTON').click();
    await h.button('IDC_INTERNET_CREATE_GAME_BUTTON').click();
    const maps = h.button('IDC_STAGING_MAP_LIST');
    if (instant) {
      const map = h.ui.locator('#instantBattle .ib-maprow').filter({ hasText: /^Shipyards of Kuat$/i }).first();
      await map.waitFor().catch(async e => {
        console.error('Instant Battle setup:', (await h.frame.locator('body').innerText()).slice(-950).replace(/Join code.*$/gm, 'Join code [redacted]'), errors);
        throw e;
      });
      if (!(await map.evaluate(el => el.classList.contains('sel')))) await map.click();
    }
    else await maps.getByText(campaign ? /Heart of the Maw/i : space ? /Shipyards of Kuat/i : /Clash on Tatooine/i).first().click();
    const code = (await h.ui.getByText(/Join code.*LAN.*lobby/i).last().innerText()).split(':').at(-1).trim();
    assert(code);
    if (instant) {
      await h.ui.getByRole('button', { name: 'Hot Join: Off', exact: true }).click();
      await h.ui.getByRole('button', { name: 'Randomize All', exact: true }).click();
      await h.ui.getByRole('button', { name: 'Start Battle', exact: true }).click();
    } else {
      await h.button('IDC_SELECT_OPTIONS').click();
      await h.ui.getByText('Hot join', { exact: true }).filter({ visible: true }).last().click();
      await h.button('IDC_BUTTON_ACCEPT').click();
      for (let row = 1; row < 4; row++) {
        const name = h.button(`IDC_PLAYER_NAME_${row}`);
        if (/Open/i.test(await name.innerText())) continue;
        await name.click();
        await h.ui.getByText('Open', { exact: true }).last().click();
      }
      if (!campaign) {
        await h.button('IDC_PLAYER_TEAM_1').click();
        await h.ui.getByText('Team 2', { exact: true }).last().click();
      }
      await h.button('IDC_LAN_START_GAME_BUTTON').click();
    }
    await h.frame.waitForFunction(() => window.game?.setup?.hotjoin && !game.warming && (game.world?.time > 1 || game.net?.lock?.tick > 10), undefined, { timeout: 155000, polling: 250 })
      .catch(async e => { console.error('Host before join:', await h.frame.evaluate(state), errors); throw e; });
    const before = await h.frame.evaluate(state);
    console.log(`${kind}: host running, opening guest`);
    const g = await open('Late Fixture', code);
    await g.button('IDC_PLAYER_NAME_1').click();
    await g.ui.getByText('Take this slot', { exact: true }).last().click();
    await g.frame.waitForFunction(() => {
      const a = window.game, lock = a?.lock || a?.net?.lock;
      return a?.setup?.hotjoin && !a.warming && (lock?.epoch > 0 && lock?.tick > 10 || a.world?.time > 2 && (a.shooterNet?.ready || a.spaceNet?.started));
    }, undefined, { timeout: 155000, polling: 250 }).catch(async e => { console.error('Guest after join:', await g.frame.evaluate(state), errors); throw e; });
    const [host, guest] = await Promise.all([h.frame.evaluate(state), g.frame.evaluate(state)]);
    assert.equal(guest.mode, host.mode);
    assert.equal(guest.map, host.map);
    if (shooter) {
      assert.equal(host.shooter, 'host');
      assert.equal(guest.shooter, 'client');
      assert(host.time > before.time && guest.me !== host.me);
      if (!space) assert(await g.frame.evaluate(() => game.shooterNet.cratersIn));
    } else {
      assert(host.epoch > before.epoch);
      assert.equal(guest.epoch, host.epoch);
      if (campaign) assert.notEqual(guest.faction, host.faction);
      else assert(guest.me !== host.me && Math.abs(host.time - guest.time) < 2);
      const matched = host.hashes.filter(([tick, hash]) => guest.hashes.some(([at, got]) => tick === at && hash === got));
      if (host.hashes.length && guest.hashes.length) assert(matched.length, 'host and guest should share a state hash');
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${kind}: late guest took a running seat`, { before, host, guest });
  } finally {
    for (const ctx of contexts) await ctx.close();
  }
}

(async () => {
  const cases = process.argv.slice(2);
  assert(cases.every(k => kinds.includes(k)), kinds.join(', '));
  const service = worker(mkdtempSync(join(tmpdir(), 'ew-universal-hot-join-')), +(process.env.SWR_BF_RELAY_PORT || 9117));
  let browser;
  try {
    const relay = String(await service.ready).replace(/\/$/, '');
    browser = await launchBrave({ args: ['--enable-unsafe-swiftshader', '--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets'] });
    for (const kind of cases.length ? cases : kinds) await run(browser, relay, kind);
  } finally { try { await browser?.close(); } finally { await service.dispose(); } }
})().catch(e => { console.error(e); process.exitCode = 1; });
