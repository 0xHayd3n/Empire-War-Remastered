// Two mounted clients; the game still owns host/guest roles. The default run keeps
// game traffic on a private relay (reliable loopback, no ICE). `--direct` leaves
// negotiation alone and requires the real RTCDataChannel route instead: the same
// staged stamp and the same guest reconstruction, with no relayed game payload.
// `--switch` starts there, then tears the direct link down on the host alone: the
// session must keep the peer and finish the battle over the relay.
const assert = require('node:assert/strict');
const { mkdtempSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { launchBrave } = require('./brave-browser.cjs');
const { worker } = require('./test-relay-fixture.cjs');
const switched = process.argv.includes('--switch');
const direct = switched || process.argv.includes('--direct');
const base = process.env.BASE_URL || 'http://127.0.0.1:8590/';
const port = +(process.env.SWR_BF_RELAY_PORT || (direct ? 9028 : 9027));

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
      await context.addInitScript(({ relay, name, direct }) => {
        if (!direct) {
          // Exercise the supported reliable relay route, independent of headless ICE.
          RTCPeerConnection.prototype.createOffer = () => Promise.reject(Error('Relay-only fixture'));
        } else {
          // Transport meter: message kinds and byte counts per data channel, and how
          // many game payloads fell back to the lobby socket. No SDP, candidates,
          // addresses or credentials are read or recorded.
          const stats = (window.__rtcStats = { sent: {}, recv: {}, bytes: {}, relayed: 0 });
          const bump = (bag, key, by = 1) => (bag[key] = (bag[key] || 0) + by);
          const kind = text => {
            try {
              const m = JSON.parse(text);
              if (m?.k === 'sh-s' && Array.isArray(m.pl)) return 'sh-s:roster';
              if (m?.k === 'sh-all' && !Array.isArray(m.cr)) return 'sh-all:missing-craters';
              return m && m._part !== undefined ? 'part' : String((m && m.k) || '?');
            } catch {
              return '?';
            }
          };
          const send = RTCDataChannel.prototype.send;
          RTCDataChannel.prototype.send = function (data) {
            if (typeof data === 'string') {
              bump(stats.sent, this.label + ':' + kind(data));
              bump(stats.bytes, this.label + ':send', data.length);
            }
            return send.call(this, data);
          };
          const onmessage = Object.getOwnPropertyDescriptor(RTCDataChannel.prototype, 'onmessage');
          Object.defineProperty(RTCDataChannel.prototype, 'onmessage', {
            configurable: true,
            get() {
              return onmessage.get.call(this);
            },
            set(fn) {
              const metered = fn && (event => {
                if (typeof event.data === 'string') {
                  bump(stats.recv, this.label + ':' + kind(event.data));
                  bump(stats.bytes, this.label + ':recv', event.data.length);
                }
                fn(event);
              });
              onmessage.set.call(this, metered);
            }
          });
          const socketSend = WebSocket.prototype.send;
          WebSocket.prototype.send = function (data) {
            if (typeof data === 'string') {
              try {
                const m = JSON.parse(data);
                if (m && m.t === 'to' && m.d && typeof m.d.m === 'string') stats.relayed++;
              } catch {}
            }
            return socketSend.call(this, data);
          };
        }
        localStorage.setItem('swr.lobby', relay);
        localStorage.setItem('swr.mpname', name);
        localStorage.setItem('swr.mptype', 'land');
      }, { relay, name, direct });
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
    // Safe transport metadata: link mode, channel and ICE state, and the meter's
    // message-kind counts. Never SDP, candidates, addresses or credentials.
    const transport = ({ frame }) => frame.evaluate(() => {
      const net = game.shooterNet, peer = net.role === 'host' ? net.session.links.keys().next().value : 0;
      const link = net.session.links.get(peer), stats = window.__rtcStats || null;
      return {
        role: net.role, mode: link?.mode ?? null, dc: link?.dc?.readyState ?? null, pc: link?.pc?.connectionState ?? null,
        peers: net.peers.size, links: net.session.links.size, ready: !!net.ready, battleTime: game.world.time,
        handlers: net.session.handlers.message?.length || 0, baseline: !!net.cratersIn,
        relayed: stats ? stats.relayed : null, sent: stats?.sent || {}, recv: stats?.recv || {}, bytes: stats?.bytes || {}
      };
    });
    const directOnly = async where => {
      const peers = await Promise.all([host, client].map(transport));
      const wrong = peers.filter(t => t.mode !== 'direct' || t.dc !== 'open' || t.pc !== 'connected' || t.relayed !== 0);
      assert.deepEqual(wrong, [], `${where}: not a direct link: ${JSON.stringify(peers)}`);
      return peers;
    };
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
    // ShooterNet exists before the renderer warms up. Wait for the actual match
    // loop before starting the short transport deadline, especially on SwiftShader.
    await Promise.all([host, client].map(({ frame }) => frame.waitForFunction(() => !!window.game?.shooterNet && !!game.scars &&
      !game.warming && document.getElementById('loading')?.classList.contains('hidden'),
      undefined, { timeout: 150000, polling: 250 }).catch(async error => {
      console.error('Battlefront start:', errors, await frame.evaluate(() => ({
        mode: window.game?.setup?.mode, role: window.game?.setup?.shooterNet?.role, warming: !!window.game?.warming,
        loading: document.getElementById('loading')?.innerText.trim().slice(-350)
      }))); throw error;
    })));
    await Promise.all([
      host.frame.waitForFunction(() => game.shooterNet.peers.size > 0, undefined, { timeout: 40000, polling: 250 }),
      client.frame.waitForFunction(() => !!game.shooterNet.cratersIn, undefined, { timeout: 40000, polling: 250 })
    ]).catch(async error => {
      console.error('Crater baseline:', errors, await Promise.all([host, client].map(transport)));
      throw error;
    });
    if (direct) console.log('Direct link up:', JSON.stringify((await directOnly('before stamp')).map(t => ({ role: t.role, mode: t.mode, pc: t.pc }))));
    // Stamp one crater through the production terrain path, then require the real
    // guest to rebuild it at the same drawn offset.
    const stamp = async () => {
      const record = await host.frame.evaluate(async () => {
        const { CELL } = await import('/js/game/terrain.js');
        const { terrain } = game.world, scars = game.scars;
        const stride = (terrain.width || terrain.size) - 1;
        for (let j = 4; j < (terrain.height || terrain.size) - 4; j++) for (let i = 4; i < stride - 4; i++) {
          if (terrain.paint.triAt[2 * (j * stride + i)] < 0) continue;
          const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL, before = scars.netList().length;
          // a clear cell, so a later stamp cannot land on an earlier one and match its record
          if (scars.pits.craters.some(c => Math.hypot(c.x - x, c.y - y) < 60)) continue;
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
      return { record, remote };
    };
    const { record, remote } = await stamp();
    if (direct) {
      // Also require a periodic roster snapshot, not just the reliable join and
      // crater event. It normally uses the fast channel, with reliable fallback.
      await client.frame.waitForFunction(() => {
        const recv = window.__rtcStats?.recv;
        return recv && ((recv['fast:sh-s:roster'] || 0) + (recv['game:sh-s:roster'] || 0)) > 0;
      }, undefined, { timeout: 20000, polling: 250 });
      const [h, g] = await directOnly('after stamp and roster snapshot');
      assert((g.recv['game:sh-all'] || 0) + (g.recv['game:part'] || 0) > 0, 'guest got no roster baseline over the channel: ' + JSON.stringify(g.recv));
      assert((h.sent['game:sh-e'] || 0) > 0 && (g.recv['game:sh-e'] || 0) > 0, 'crater event missed the channel: ' + JSON.stringify({ sent: h.sent, recv: g.recv }));
      assert((h.bytes['game:send'] || 0) > 0 && (g.bytes['game:recv'] || 0) > 0, 'no game bytes crossed the channel');
      console.log('Direct transport:', JSON.stringify({ host: { sent: h.sent, bytes: h.bytes }, guest: { recv: g.recv, bytes: g.bytes }, relayed: [h.relayed, g.relayed] }));
    }
    if (switched) {
      // One-sided direct failure: the host's peer connection is torn down while its
      // lobby socket stays up. The session must keep the peer on both sides and
      // carry the next stamp over the relay instead of dropping the link.
      const cut = await host.frame.evaluate(() => {
        const net = game.shooterNet, link = net.session.links.get([...net.peers][0]);
        const before = { mode: link.mode, peers: net.peers.size };
        link.pc.close();
        return before;
      });
      assert.equal(cut.mode, 'direct');
      assert.equal(cut.peers, 1);
      await Promise.all([
        host.frame.waitForFunction(() => [...game.shooterNet.session.links.values()].every(l => l.mode === 'relay'), undefined, { timeout: 20000, polling: 100 }),
        client.frame.waitForFunction(() => game.shooterNet.session.links.get(0)?.mode === 'relay', undefined, { timeout: 20000, polling: 100 })
      ]);
      const kept = await Promise.all([host, client].map(({ frame }) => frame.evaluate(() => ({
        over: !!game.over, peers: game.shooterNet.peers.size, links: game.shooterNet.session.links.size
      }))));
      assert.deepEqual(kept.map(k => [k.over, k.links]), [[false, 1], [false, 1]], JSON.stringify(kept));
      assert.equal(kept[0].peers, 1);
      const after = await stamp();
      // both directions move onto the lobby socket: the host's snapshots and the
      // guest's own status, which it sends about once a second of battle time
      await Promise.all([host, client].map(({ frame }) =>
        frame.waitForFunction(() => (window.__rtcStats?.relayed || 0) > 0, undefined, { timeout: 20000, polling: 250 })));
      const [h, g] = await Promise.all([host, client].map(transport));
      assert(h.relayed > 0 && g.relayed > 0, 'the relay never carried the post-switch traffic: ' + JSON.stringify([h.relayed, g.relayed]));
      console.log('Switchover kept the session:', JSON.stringify({ cut, kept, mode: [h.mode, g.mode], relayed: [h.relayed, g.relayed], crater: after.record }));
    }
    assert.deepEqual(errors, []);
    console.log(
      switched
        ? 'PASS: a one-sided direct failure keeps the peer on both sides and the next crater still crosses, now over the relay.'
        : direct
          ? 'PASS: mounted Battlefront host stamps once and the real guest rebuilds the same crater over a direct RTCDataChannel, with no relayed game traffic.'
          : 'PASS: mounted Battlefront host stamps once and the real guest reconstructs the same crater.',
      record,
      remote
    );
  } finally {
    try { await browser?.close(); } finally { await service.dispose(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
