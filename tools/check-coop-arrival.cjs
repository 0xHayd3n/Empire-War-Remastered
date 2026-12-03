// Stock mounted Universal + two independent browsers over a disposable loopback relay.
const assert = require('node:assert/strict');
const { mkdtempSync, existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { launchBrave } = require('./brave-browser.cjs');
const { worker } = require('./test-relay-fixture.cjs');
const port = +(process.env.SWR_COOP_RELAY_PORT || 9026);
const relay = `http://127.0.0.1:${port}`;
const base = process.env.BASE_URL || 'http://127.0.0.1:8590/';
(async () => {
  let browser;
  const service = worker(mkdtempSync(join(tmpdir(), 'ew-relief-coop-')), port);
  try {
    const readyRelay = await service.ready;
    assert.equal(new URL(readyRelay).port, String(port));
    assert.equal((await fetch(relay)).status, 200);
    // Disposable test Brave is explicitly allowed to talk to our loopback-only relay.
    browser = await launchBrave({
      args: ['--enable-unsafe-swiftshader', '--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets']
    });
    const errors = [];
    const launch = async name => {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await context.addInitScript(
        ({ relay, name, relayOnly }) => {
          if (relayOnly) RTCPeerConnection.prototype.createOffer = () => Promise.reject(Error('Relay-only fixture'));
          localStorage.setItem('swr.lobby', relay);
          localStorage.setItem('swr.mpname', name);
          localStorage.setItem('swr.mptype', 'space');
          localStorage.setItem('swr.game', 'foc');
          // This fixture exercises the native reinforcement picker and its guard action.
          localStorage.setItem('swr-ui-layout-v1-space', JSON.stringify({ presentation: 'original' }));
        },
        { relay, name, relayOnly: !!(process.env.EW_CHECK_COOP_REJOIN || process.env.EW_CHECK_FINAL_COOP) }
      );
      const page = await context.newPage();
      page.setDefaultTimeout(17000);
      page.on('pageerror', error => {
        errors.push(error.message);
        console.error(error);
      });
      page.on('console', msg => {
        if (msg.type() === 'error' && /WebSocket|lobby|Content Security/.test(msg.text())) console.error(msg.text());
      });
      if (process.argv.includes('--checkout')) {
        await page.route(
          url =>
            url.hostname === '127.0.0.1' &&
            (/^\/js\/[\w./-]+\.js$/.test(url.pathname) || url.pathname === '/play.html' || /^\/[\w-]+\.css$/.test(url.pathname)),
          async route => {
            const pathname = new URL(route.request().url()).pathname;
            const file = join(__dirname, '..', 'public', pathname);
            if (!existsSync(file)) return route.continue();
            if (pathname === '/play.html') {
              const response = await route.fetch();
              const glue = (await response.text()).match(/<meta name="swr-universal"[\s\S]*?(?=<\/head>)/)?.[0];
              assert(glue, 'Expected mounted play metadata');
              return route.fulfill({ response, body: readFileSync(file, 'utf8').replace('</head>', `${glue}</head>`) });
            }
            return route.fulfill({
              path: file,
              headers: { 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' }
            });
          }
        );
      }
      await page.goto(base);
      const ui = page.frameLocator('#game');
      await ui.locator('meta[name="swr-still-scope"][content="stock:stock"]').waitFor({ state: 'attached', timeout: 60000 });
      const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
      return { page, ui, frame, ctl: id => ui.locator(`[data-id="${id}"]:visible`).first() };
    };
    const host = await launch('Host');
    await host.frame.goto(new URL(`/play.html?multiplayer=lan&lobby=${encodeURIComponent(relay)}`, host.frame.url()).href);
    await host.ctl('IDC_LAN_HOST_GAME_BUTTON').click({ timeout: 60000 });
    await host.ctl('IDC_INTERNET_CREATE_GAME_BUTTON').click();
    try {
      await host.ctl('IDC_LAN_START_GAME_BUTTON').waitFor({ timeout: 35000 });
    } catch (e) {
      console.error('Host UI:', await host.frame.locator('body').innerText());
      throw e;
    }
    const maps = host.ctl('IDC_STAGING_MAP_LIST');
    try {
      await maps
        .getByText(/Shipyards of Kuat/i)
        .first()
        .click({ timeout: 4500 });
    } catch (e) {
      console.error('Staging maps:', await maps.textContent({ timeout: 1500 }).catch(() => '<none>'));
      throw e;
    }
    await host.ctl('IDC_SELECT_OPTIONS').click();
    await host.ui.getByRole('checkbox', { name: 'Co-op reserve handoff (experimental)' }).click();
    await host.ctl('IDC_BUTTON_ACCEPT').click();
    const codeLine = host.ui.getByText(/Join code.*LAN.*lobby/i).last();
    const code = (await codeLine.innerText()).split(':').at(-1).trim();
    assert(code);
    const support = await launch('Support');
    await support.frame.goto(
      new URL(`/play.html?multiplayer=lan&join=${encodeURIComponent(code)}&lobby=${encodeURIComponent(relay)}`, support.frame.url()).href
    );
    const inBrowser = support.ui.getByRole('button', { name: 'Play in the browser' });
    if (await inBrowser.waitFor({ timeout: 4000 }).then(() => true, () => false)) await inBrowser.click();
    const acceptInvite = support.ctl('IDC_DIALOG_BOX_BUTTON_LEFT');
    if (await acceptInvite.waitFor({ timeout: 12000 }).then(() => true, () => false)) await acceptInvite.click();
    try {
      await support.ctl('IDC_LAN_START_GAME_BUTTON').waitFor({ timeout: 35000 });
    } catch (e) {
      console.error('Support UI:', await support.frame.locator('body').innerText());
      throw e;
    }
    const team = host.ctl('IDC_PLAYER_TEAM_1');
    if (!/Team 1/.test(await team.innerText())) {
      await team.click();
      await host.ui.getByText('Team 1', { exact: true }).last().click();
    }
    const bot = host.ctl('IDC_PLAYER_NAME_2');
    if (!(await bot.isVisible())) throw Error('Expected third staging slot');
    await bot.click();
    await host.ui
      .getByText(/medium/i, { exact: true })
      .last()
      .click();
    const other = host.ctl('IDC_PLAYER_TEAM_2');
    if (!/Team 2/.test(await other.innerText())) {
      await other.click();
      await host.ui.getByText('Team 2', { exact: true }).last().click();
    }
    await support.ctl('IDC_LAN_START_GAME_BUTTON').click();
    await host.ctl('IDC_LAN_START_GAME_BUTTON').click();
    const ready = c =>
      c.frame.waitForFunction(() => window.game?.lock?.started && game.coopHud && !game.warming, null, { timeout: 110000 });
    await Promise.all([ready(host), ready(support)]);
    if (process.env.COOP_FIBER === '1') {
      const engines = await Promise.all([host, support].map(({ frame }) => frame.evaluate(() => ({
        fiber: game.renderer.renderer.isFiberRenderer === true && game.renderer.renderer.fiberFrames > 0,
        engine: game.renderer.spaceWrecks?.R.version(),
        rule: game.setup.battlePhysicsRule,
        network: !!game.setup.net
      }))));
      for (const client of engines)
        assert.deepEqual(client, { fiber: true, engine: '0.17.3', rule: 0, network: true });
      console.log('PASS both co-op clients draw on Fiber with local Rapier effects and the network physics rules');
    }
    assert.match(await host.ui.locator('.convoy-run-readout').innerText(), /Fleet commander/);
    assert.match(await support.ui.locator('.convoy-run-readout').innerText(), /Support ·/);
    if (process.env.EW_CHECK_SHARED_PLAN) {
      const before = await support.frame.evaluate(() => game.lock.orderLog.length);
      await support.ui.getByLabel('Battle plan marker').selectOption('Drop lane');
      await support.ui.getByRole('button', { name: 'Place marker', exact: true }).click();
      const frameBox = await support.page.locator('#game').boundingBox();
      await support.page.mouse.click(frameBox.x + frameBox.width / 2, frameBox.y + frameBox.height / 2);
      await host.ui.getByText('Drop lane · partner marker').waitFor();
      await host.ui.getByRole('button', { name: 'Acknowledge marker' }).click();
      await support.ui.getByText('Drop lane · acknowledged').waitFor();
      assert.equal(await support.frame.evaluate(() => game.lock.orderLog.length), before);
      console.log('PASS Shared battle plan: labeled marker and partner acknowledgement, no simulation order');
    }
    if (process.env.EW_CHECK_COOP_REJOIN) {
      const peer = await support.frame.evaluate(() => game.lock.me);
      assert.equal(await host.frame.evaluate(p => game.lock.session.linkMode(p), peer), 'relay');
      assert.equal(await support.frame.evaluate(() => game.lock.session.linkMode(0)), 'relay');
      await support.frame.evaluate(() => game.lock.session.ws.close(4001, 'fixture connection drop'));
      await host.frame.waitForFunction(p => game.lock.gone.has(p), peer);
      assert(await host.frame.evaluate(p => game.lock.session.admitted.has(p), peer));
      await Promise.all([host, support].map(c => c.frame.waitForFunction(p =>
        game?.lock?.epoch === 1 && game.lock.started && !game.warming && !game.lock.gone.has(p) && game.lock.reserveSupport === p,
        peer, { timeout: 90000 })));
      assert.equal(await support.frame.evaluate(() => game.lock.me), peer);
      console.log('PASS co-op rejoin: same authenticated Support seat, new shared battle epoch');
    }
    let cameraWatch;
    if (process.env.EW_CHECK_FINAL_COOP) {
      const restart = support.ui.getByRole('button', { name: 'Enable restart reclaim' });
      await restart.click();
      const shortcut = await support.ui.getByRole('link', { name: 'Reclaim Support shortcut' }).getAttribute('href');
      const peer = await support.frame.evaluate(() => game.lock.me);
      // Reload the browser's battle document, not the same NetSession reconnect path.
      await support.frame.goto(new URL(shortcut, support.frame.url()).href);
      await Promise.all([host, support].map(c => c.frame.waitForFunction(p =>
        window.game?.lock?.epoch >= 1 && game.lock.started && !game.warming && !game.lock.gone.has(p) && game.lock.reserveSupport === p,
        peer, { timeout: 80000 })));
      assert.equal(await support.frame.evaluate(() => game.lock.me), peer);
      assert.equal(await support.frame.evaluate(() => game.setup.direct), true);
      console.log('PASS Support restart: new game document, same authenticated peer, host snapshot');

      const box = host.frame.locator('.delayed-watch');
      await box.locator('summary').click();
      await box.getByRole('button', { name: 'Enable and create invite' }).click();
      const input = box.getByLabel('Spectator invite link');
      await input.waitFor();
      const invite = new URL(await input.inputValue());
      const invitedAt = Date.now();
      await box.locator('summary').click();
      cameraWatch = await browser.newPage();
      await cameraWatch.route('**/delayed-watch.html', r => r.fulfill({ path: join(__dirname, '../public/delayed-watch.html'), contentType: 'text/html' }));
      for (const path of ['delayed-watch.js', 'delayed-watch-page.js']) {
        await cameraWatch.route('**/js/game/' + path, r => r.fulfill({ path: join(__dirname, '../public/js/game',path), contentType:'application/javascript' }));
      }
      await cameraWatch.addInitScript(() => {
        const Socket = window.WebSocket;
        window.WebSocket = class extends Socket {
          constructor(url) {
            super(url);
            this.addEventListener('open', () => this.send(JSON.stringify({t:'to',to:0,d:{m:'{"k":"cmd","cmd":{"c":"pause"}}'}})));
            this.addEventListener('message', e => {
              const m = JSON.parse(e.data); (window.received ||= []).push({ type:m.t, at:Date.now() });
            });
          }
        };
      });
      await cameraWatch.goto(invite.href);
      await cameraWatch.getByText(/waiting for the first 60-second-old map/).waitFor();
      assert(!await host.frame.evaluate(() => game.paused));
      // Even an accidental early send raw from the host must not reach viewers.
      await host.frame.evaluate(() => {
        const s = game.lock.session;
        s.broadcast({ k:'never-for-watchers' });
        s.out({ t:'watch-frame', frame:{ time:123456 } });
      });
      cameraWatch.checkDelay = async () => {
        await cameraWatch.getByText(/Match time \d+:\d+ · delayed view/).waitFor({ timeout: 75000 });
        const frames = await cameraWatch.evaluate(() => window.received);
        const first = frames.find(r=>r.type==='watch-frame');
        assert(first.at - invitedAt >= 59_000, JSON.stringify(frames));
        assert(!frames.some(r=>['from','join','welcome'].includes(r.type)));
        assert(!await host.frame.evaluate(() => game.paused));
        console.log(`PASS Delayed Match Spectating: first view after ${(first.at - invitedAt)/1000}s, no lockstep messages or command route`);
      };
    }
    const controls = await support.frame.evaluate(() => {
      const g = game,
        w = g.world,
        p = g.human;
      const escort = w.units.find(u => u.player === p && u.isMobile && !u.dead);
      if (!escort) throw Error('Expected an opening mobile ship');
      g.ui.select([escort]);
      const type = p.reinforcements[0];
      const blocked = g.command({ c: 'move', u: [escort.id], x: 9, y: 499 });
      let drop = null;
      for (let y = w.min.y + 280; y < w.max.y - 280 && !drop; y += 140)
        for (let x = w.min.x + 280; x < w.max.x - 280; x += 140)
          if (!w.cantReinforce(p, x, y, 200, type, 0)) {
            drop = { x, y };
            break;
          }
      return { blocked, drop, type: type.name, escort: escort.id, before: p.reinforcements.length };
    });
    assert(controls.drop && controls.blocked.why);
    const rejected = await host.frame.evaluate(({ type, drop }) => game.command({ c: 'reinforce', type, ...drop }), controls);
    assert(rejected.why);
    await support.ui.locator('[data-component="B_REINFORCEMENT"]:visible').click();
    await support.ui.locator('#reinforceWin .rslot').first().press('Enter');
    const order = support.ui.getByRole('button', { name: /^Guard .+ on arrival$/ });
    await order.click();
    const placed = await support.frame.evaluate(({ type, escort, drop }) => {
      if (game.ui.placing?.escort !== escort) return false;
      game.command({ c: 'reinforce', type, escort, ...drop });
      return true;
    }, controls);
    assert(placed);
    const arrival = c =>
      c.frame.waitForFunction(
        ({ escort, before }) => {
          const g = game;
          return (
            g.human.reinforcements.length === before - 1 &&
            g.world.units.find(u => u.player === g.human && !u.dead && !u.hyper && u.order.target?.id === escort)?.id
          );
        },
        controls,
        { timeout: 45000 }
      );
    const [id, otherId] = await Promise.all([arrival(host).then(h => h.jsonValue()), arrival(support).then(h => h.jsonValue())]);
    assert.equal(id, otherId);
    const move = { c: 'move', u: [id], x: controls.drop.x + 260, y: controls.drop.y };
    await host.frame.evaluate(cmd => game.command(cmd), move);
    for (const c of [host, support]) {
      await c.frame.waitForFunction(
        ({ u, x, y }) => game.world.units.some(e => e.id === u[0] && e.order.kind === 'move' && e.order.x === x && e.order.y === y),
        move
      );
      assert(!(await c.frame.evaluate(() => game.lock.desynced)));
    }
    if (process.env.EW_CHECK_FINAL_COOP) {
      await host.frame.evaluate(id => game.ui.select([game.world.selectables().find(u=>u.id===id)]), id);
      await host.ui.getByRole('button', { name:'Assign selection to Support' }).click();
      await support.ui.getByText('Support commands 1 assigned unit.').waitFor();
      const order = { ...move, y: move.y + 250 };
      assert((await host.frame.evaluate(o => game.command(o), order)).why);
      assert((await support.frame.evaluate(o => game.command({ ...o, u:[...o.u,-12] }), order)).why);
      await support.frame.evaluate(o => game.command(o), order);
      for(const c of [host,support]) await c.frame.waitForFunction(({u,x,y})=>game.world.units.some(e=>e.id===u[0] && e.order.kind==='move' && e.order.x===x && e.order.y===y),order);
      await host.ui.getByRole('button', { name:'Return selection to Commander' }).click();
      await support.ui.getByText('No field units assigned to Support.').waitFor();
      assert((await support.frame.evaluate(o => game.command(o), order)).why);
      console.log('PASS Co-op unit assignments: transfer, mixed order rejected, support move synchronized, return revokes permission');
      await cameraWatch.checkDelay();
    }
    assert.deepEqual(errors, []);
    console.log(`PASS two-player reserve handoff: Support deploys unit ${id} with Guard; Commander issues the next move on both clients.`);
  } finally {
    await browser?.close();
    await service.dispose();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
