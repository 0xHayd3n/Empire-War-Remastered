// Two mounted clients over a private relay; the game still owns host/guest roles.
const assert = require('node:assert/strict');
const { mkdtempSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { launchBrave } = require('./brave-browser.cjs');
const { worker } = require('./test-relay-fixture.cjs');
const base = process.env.BASE_URL || 'http://127.0.0.1:8590/';
const port = +(process.env.SWR_BF_RELAY_PORT || 9027);

(async () => {
  const service = worker(mkdtempSync(join(tmpdir(), 'ew-bf-relay-')), port);
  let browser;
  try {
    const relay = await service.ready;
    browser = await launchBrave({
      args: ['--enable-unsafe-swiftshader', '--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets']
    });
    const errors = [];
    async function open(name, code) {
      const context = await browser.newContext({ viewport: { width: 1100, height: 760 } });
      await context.addInitScript(({ relay, name }) => {
        // Exercise the supported reliable relay route, independent of headless ICE.
        RTCPeerConnection.prototype.createOffer = () => Promise.reject(Error('Relay-only fixture'));
        localStorage.setItem('swr.lobby', relay);
        localStorage.setItem('swr.mpname', name);
        localStorage.setItem('swr.mptype', 'land');
      }, { relay, name });
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      page.on('pageerror', error => errors.push(`${name}: ${error.message}`));
      await page.goto(base);
      const ui = page.frameLocator('#game');
      await ui.locator('meta[name="swr-still-scope"][content="stock:stock"]').waitFor({ state: 'attached' });
      const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
      const params = new URLSearchParams({ multiplayer: 'lan', lobby: relay });
      if (code) params.set('join', code);
      await frame.goto(new URL(`/play.html?${params}`, frame.url()).href);
      return { ui, frame, ctl: id => ui.locator(`[data-id="${id}"]:visible`).first() };
    }
    const host = await open('Host');
    await host.ctl('IDC_LAN_HOST_GAME_BUTTON').click();
    await host.ctl('IDC_INTERNET_CREATE_GAME_BUTTON').click();
    const maps = host.ctl('IDC_STAGING_MAP_LIST');
    await maps.getByText(/Clash on Tatooine/i).first().click();
    await host.ctl('IDC_SELECT_OPTIONS').click();
    const battlefront = host.ui.getByRole('checkbox', { name: 'Battlefront mode', exact: true });
    // The authored checkbox uses .on; its cloned aria-checked can be stale.
    if (!(await battlefront.evaluate(el => el.classList.contains('on')))) await battlefront.click();
    assert(await battlefront.evaluate(el => el.classList.contains('on')));
    await host.ctl('IDC_BUTTON_ACCEPT').click();
    const code = (await host.ui.getByText(/Join code.*LAN.*lobby/i).last().innerText()).split(':').at(-1).trim();
    assert(code);
    console.log('Staged host; opening guest');
    const client = await open('Guest', code);
    const inviteChoice = client.ui.getByRole('button', { name: 'Play in the browser' });
    if (await inviteChoice.waitFor({ timeout: 4000 }).then(() => true, () => false)) await inviteChoice.click();
    const accept = client.ctl('IDC_DIALOG_BOX_BUTTON_LEFT');
    if (await accept.waitFor({ timeout: 8000 }).then(() => true, () => false)) await accept.click();
    await client.ctl('IDC_LAN_START_GAME_BUTTON').waitFor();
    const team = host.ctl('IDC_PLAYER_TEAM_1');
    if (!/Team 2/.test(await team.innerText())) {
      await team.click();
      await host.ui.getByText('Team 2', { exact: true }).last().click();
    }
    await client.ctl('IDC_LAN_START_GAME_BUTTON').click();
    await host.ctl('IDC_LAN_START_GAME_BUTTON').click();
    console.log('Both peers launched');
    await Promise.all([host, client].map(({ frame }) => frame.waitForFunction(() => !!window.game?.shooterNet && !!game.scars,
      undefined, { timeout: 105000, polling: 250 }).catch(async error => {
      console.error('Battlefront start:', errors, await frame.evaluate(() => ({
        mode: window.game?.setup?.mode, role: window.game?.setup?.shooterNet?.role,
        loading: document.body.innerText.trim().slice(-350)
      }))); throw error;
    })));
    await host.frame.waitForFunction(() => game.shooterNet.peers.size > 0, undefined, { timeout: 40000, polling: 250 });
    await client.frame.waitForFunction(() => !!game.shooterNet.cratersIn, undefined, { timeout: 40000, polling: 250 }).catch(async error => {
      console.error('Crater baseline:', errors, await Promise.all([host, client].map(({ frame }) => frame.evaluate(() => {
        const net = game.shooterNet;
        return { role: net.role, ready: net.ready, peers: net.peers.size, hostTime: net.hostT, battleTime: game.world.time };
      }))));
      throw error;
    });
    const record = await host.frame.evaluate(async () => {
      const { CELL } = await import('/js/game/terrain.js');
      const { terrain } = game.world, scars = game.scars;
      const stride = (terrain.width || terrain.size) - 1;
      for (let j = 4; j < (terrain.height || terrain.size) - 4; j++) for (let i = 4; i < stride - 4; i++) {
        if (terrain.paint.triAt[2 * (j * stride + i)] < 0) continue;
        const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL, before = scars.netList().length;
        game.shooter.digCrater(x + 0.2, y + 0.7, 18.04, 4.002);
        const rows = scars.netList();
        if (rows.length <= before) continue;
        scars.pits.sync();
        const [ax, ay, r, d] = rows.at(-1);
        return { x: ax, y: ay, r, d, offset: scars.pits.drawnOffsetAt(ax, ay) };
      }
      return null;
    });
    assert(record && record.offset < 0, JSON.stringify(record));
    await client.frame.waitForFunction(({ x, y, r, d }) => game.scars.pits.craters.some(c =>
      c.x === x && c.y === y && c.radius === r && c.depth === d), record, { timeout: 20000, polling: 250 });
    const remote = await client.frame.evaluate(({ x, y, r, d }) => {
      const { scars, shooter } = game;
      scars.pits.sync();
      return { role: game.shooterNet.role, count: scars.pits.craters.filter(c => c.x === x && c.y === y && c.radius === r && c.depth === d).length,
        offset: scars.pits.drawnOffsetAt(x, y), refused: shooter.digCrater(x + 100, y, r, d) === false };
    }, record);
    assert.equal(remote.role, 'client');
    assert.equal(remote.offset, record.offset);
    assert.equal(remote.count, 1);
    assert(remote.refused);
    assert.deepEqual(errors, []);
    console.log('PASS: mounted Battlefront host stamps once and the real guest reconstructs the same crater.', record, remote);
  } finally {
    try { await browser?.close(); } finally { await service.dispose(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
