// Two fresh mounted stock clients; a private local relay supplies lobby signaling.
const assert = require('node:assert/strict');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { launchBrave } = require('./brave-browser.cjs');
const { worker } = require('./test-relay-fixture.cjs');
const { walkAndBoard } = require('./battlefront-walk-fixture.cjs');
const base = process.env.BASE_URL || 'http://127.0.0.1:9556/';
const direct = process.argv.includes('--direct');

(async () => {
  const service = worker(mkdtempSync(join(tmpdir(), 'ew-space-guest-')), +(process.env.SWR_BF_RELAY_PORT || 9106));
  let browser;
  try {
    const relay = String(await service.ready).replace(/\/$/, '');
    browser = await launchBrave({ args: ['--enable-unsafe-swiftshader', '--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets'] });
    const errors = [];
    async function open(name, code) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      page.setDefaultTimeout(35000);
      page.on('pageerror', error => errors.push(`${name}: ${error.message}`));
      await page.addInitScript(({ relay, name, direct }) => {
        if (!direct) RTCPeerConnection.prototype.createOffer = () => Promise.reject(Error('Relay-only fixture'));
        localStorage.setItem('swr.lobby', relay);
        localStorage.setItem('swr.mpname', name);
        localStorage.setItem('swr.mptype', 'space');
        // Stock LAN space options currently show the co-op handoff toggle;
        // the lobby carries Battlefront mode from this saved preference.
        localStorage.setItem('swr-shooter', '1');
      }, { relay, name, direct });
      await page.goto(base);
      const ui = page.frameLocator('#game');
      await ui.locator('meta[name="swr-still-scope"][content="stock:stock"]').waitFor({ state: 'attached' });
      const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
      const params = new URLSearchParams({ multiplayer: 'lan', lobby: relay });
      if (code) params.set('join', code);
      // Open the native LAN setup on the mounted client with the disposable relay.
      await frame.goto(new URL(`/play.html?${params}`, frame.url()).href);
      return { page, frame, ui, ctl: id => ui.locator(`[data-id="${id}"]:visible`).first() };
    }
    const host = await open('Host Pilot');
    await host.ctl('IDC_LAN_HOST_GAME_BUTTON').click();
    await host.ctl('IDC_INTERNET_CREATE_GAME_BUTTON').click();
    await host.ctl('IDC_STAGING_MAP_LIST').getByText(/Shipyards of Kuat/i).first().click();
    assert(await host.frame.evaluate(() => globalThis.shooterMode === true), 'Battlefront lobby preference is active');
    const code = (await host.ui.getByText(/Join code.*LAN.*lobby/i).last().innerText()).split(':').at(-1).trim();
    assert(code);
    const guest = await open('Guest Pilot', code);
    const invite = guest.ui.getByRole('button', { name: 'Play in the browser' });
    if (await invite.waitFor({ timeout: 5000 }).then(() => true, () => false)) await invite.click();
    const confirm = guest.ctl('IDC_DIALOG_BOX_BUTTON_LEFT');
    if (await confirm.waitFor({ timeout: 8000 }).then(() => true, () => false)) await confirm.click();
    await guest.ctl('IDC_LAN_START_GAME_BUTTON').waitFor();
    const team = host.ctl('IDC_PLAYER_TEAM_1');
    if (!/Team 2/.test(await team.innerText())) {
      await team.click();
      await host.ui.getByText('Team 2', { exact: true }).last().click();
    }
    await guest.ctl('IDC_LAN_START_GAME_BUTTON').click();
    await host.ctl('IDC_LAN_START_GAME_BUTTON').click();
    console.log('Space Battlefront lobby started; waiting for mounted deploy screens.');
    await Promise.all([host, guest].map(({ frame }) => frame.waitForFunction(() => window.game?.spaceShooter?.state === 'deploy' && !!game.spaceNet,
      undefined, { timeout: 155000, polling: 250 })));
    const hostCraft = host.ui.locator('.ss-ship:visible').filter({ hasNot: host.ui.getByText('Hangar', { exact: true }) });
    await hostCraft.first().click();
    await host.ui.locator('.ss-launch:visible:enabled').click();
    await host.frame.waitForFunction(() => game.spaceShooter.state === 'fly' && !!game.spaceShooter.me, undefined, { timeout: 25000 });
    const pad = await walkAndBoard(guest);
    await host.frame.waitForFunction(() => [...game.spaceNet.remote.values()].some(r => game.spaceNet.pilotName(r.me) === 'Guest Pilot'), undefined, { timeout: 22000 });
    const result = await host.frame.evaluate(team => {
      const g = game, n = g.spaceNet;
      const remote = [...n.remote.values()].find(r => n.pilotName(r.me) === 'Guest Pilot');
      const s = g.spaceShooter, before = s.target;
      const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), labels = [];
      const fill = ctx.fillText.bind(ctx);
      ctx.fillText = (text, ...args) => { labels.push(text); fill(text, ...args); };
      // Controlled aim for this check: use the actual guest's host-owned craft
      // and production target-panel draw, not synthetic pilot identities.
      s.target = remote.me;
      try { s.drawTargetPanel(ctx, 1280, 800); }
      finally { s.target = before; }
      return { team: remote.me.player.team.id, expectedTeam: team, map: g.setup.mapFile, fiber: !!g.renderer?.isFiberRenderer,
        label: labels.find(t => t.startsWith('GUEST PILOT · ')) || null, mode: [...n.session.links.values()][0]?.mode };
    }, pad.team);
    assert.equal(result.map.toUpperCase(), '_MP_SPACE_KUAT.TED');
    assert.equal(result.team, result.expectedTeam);
    assert(result.label, JSON.stringify(result));
    if (direct) assert.equal(result.mode, 'direct');
    assert.deepEqual(errors, []);
    console.log('PASS: guest walked to the ready pad, pressed E, received the visible craft for that pad, and the host HUD drew the pilot name.', { pad: pad.i, ...result });
  } finally { try { await browser?.close(); } finally { await service.dispose(); } }
})().catch(error => { console.error(error); process.exitCode = 1; });
