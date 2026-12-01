// Exercise accepted orders on live mounted populations; no game or mod XML is edited.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const host = process.env.BASE_URL || 'http://127.0.0.1:8590/';
let stockStats;
const cases = {
  foc: { id: 'stock', edition: 'foc', search: 'Kuat Forces of Corruption space', file: '_MP_SPACE_KUAT.TED' },
  eaw: { id: 'stock', edition: 'eaw', search: 'Kuat', file: '_MP_SPACE_KUAT.TED' },
  fall: {
    id: '1976399102',
    edition: 'foc',
    search: 'Kuat Fall of the Republic space',
    file: '_MOD_SPACE_KUAT_OCEANFOREST_01_LOW_SHIPYARD_RING_AN.ted'
  },
  thrawn: {
    id: '1125571106',
    edition: 'foc',
    search: 'Kuat Thrawn space',
    file: '_MOD_SPACE_KUAT_OCEANFOREST_01_LOW_SHIPYARD_RING_AN.ted'
  },
  revan: { id: '3417277973', edition: 'foc', search: 'Kuat Revan space', file: '_MOD_SPACE_KUAT_OCEANFOREST_01_LOW_SHIPYARD_RING_AN.ted' },
  rebellion: { id: '1397421866', edition: 'foc', search: 'Kuat Awakening Rebellion space', file: '_MP_SPACE_KUAT.TED' },
  clonewars: { id: '3387971722', edition: 'foc', search: 'Kuat Awakening Clone Wars space', file: '_MP_SPACE_KUAT.TED' },
  remake: { id: '1770851727', edition: 'foc', search: 'Kuat Remake space', file: '_Space_Planet_Kuat_01.ted' }
};

async function check(browser, key, received = null) {
  const c = cases[key];
  assert(c, `Unknown case ${key}`);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  try {
    await context.addInitScript(edition => {
      if (window === window.top) return;
      localStorage.setItem('swr.game', edition);
      sessionStorage.setItem('swr-webgpu-dropped', '1');
    }, c.edition);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => {
      errors.push(e.message);
      console.error('Page:', e.message);
    });
    page.setDefaultTimeout(45000);
    if (process.argv.includes('--checkout')) await require('./use-checkout-universal.cjs').useCheckout(page);
    await page.goto(host);
    const ui = page.frameLocator('#game');
    await ui.locator('[data-id="TITLE_PLAY"]:visible').waitFor();
    if (c.id !== 'stock') {
      const initial = page.frames().find(f => f.parentFrame() === page.mainFrame());
      await initial.evaluate(
        id =>
          parent.postMessage(
            { kind: 'universal-select', id, mode: 'profile-play' },
            document.querySelector('meta[name="swr-universal"]').content
          ),
        c.id
      );
      await ui.locator(`meta[name="swr-pack-revision"][content^="${c.id}:"]`).waitFor({ state: 'attached' });
      const control = ui.locator('[data-id="TITLE_PLAY"]:visible, [data-id="TITLE_BACK"]:visible').first();
      await control.waitFor({ timeout: 20000 });
      if ((await control.getAttribute('data-id')) === 'TITLE_BACK') await control.click();
    }
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON'])
      await ui.locator(`[data-id="${id}"]:visible`).click();
    let board = ui.locator('.op-setup');
    await board.getByRole('searchbox', { name: 'Search battlefields' }).fill(c.search);
    const map = board.locator(`[data-source="${c.id}"][data-domain="space"][data-file="${c.file}" i]`).first();
    await map.click();
    board = ui.locator(`.op-setup[data-profile="${c.id}"]`);
    if (process.env.EW_CHECK_STAT_DIFF) {
      await board.getByRole('tab', { name:'Settings' }).click();
      await board.getByText('Compare mounted units', { exact:true }).click();
      const compare = board.locator('.unit-compare'), picker = compare.getByLabel('Unit 1', { exact:true });
      const names = await picker.locator('option').evaluateAll(options => options.map(o => o.value));
      const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
      const data = await frame.evaluate(async names => {
        const { db } = await import('/js/gamedata.js');
        const { statRecord } = await import('/js/game/unit-stat-diff.js');
        const { loadContent, describeContent } = await import('/js/content.js');
        return { profile:describeContent(await loadContent()), records:Object.fromEntries(names.map(n => [n,statRecord(db.type(n),'space')])) };
      }, names);
      if (key === 'foc') stockStats = data;
      const shared = stockStats && names.find(n => stockStats.records[n] && JSON.stringify(data.records[n]) !== JSON.stringify(stockStats.records[n]));
      if (key !== 'foc') assert(shared, `No changed common unit between stock and ${data.profile}`);
      const unit = shared || names[0];
      await picker.selectOption(unit);
      await compare.getByText('Compare Unit 1 across playsets', { exact:true }).click();
      const panel = compare.locator('.stats-diff');
      const event = page.waitForEvent('download');
      await panel.getByRole('button', { name:'Download Unit 1 baseline' }).click();
      const downloaded = JSON.parse(require('node:fs').readFileSync(await (await event).path(), 'utf8'));
      assert.deepEqual(downloaded.stats,data.records[unit]);
      if (shared) { downloaded.profile = stockStats.profile; downloaded.stats = stockStats.records[unit]; }
      const load = value => panel.getByLabel('Load unit stat baseline').setInputFiles({ name:'unit.swrunit', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(value)) });
      await load(downloaded);
      await panel.getByRole('row', { name:/health/ }).waitFor();
      const changed = await panel.getByText('Changed',{exact:true}).count();
      assert.equal(changed, Object.keys(downloaded.stats).filter(k=>downloaded.stats[k]!==data.records[unit][k]).length);
      await load({ ...downloaded, unit:'NOT_THE_UNIT' });
      await panel.getByRole('status').filter({hasText:/baseline for this unit ID/}).waitFor();
      assert.deepEqual(errors, []);
      console.log(`PASS stat diff ${key}: ${data.profile}; ${unit}; ${changed} changed fields; wrong unit refused`);
      return;
    }
    if (process.env.EW_CHECK_COMPARE) {
      await board.getByRole('tab', { name: 'Settings' }).click();
      await board.getByText('Compare mounted units', { exact: true }).click();
      const table = board.locator('.unit-compare');
      await table.getByRole('table').waitFor();
      const picker = table.getByLabel('Unit 1', { exact: true });
      const names = await picker.locator('option').evaluateAll(options => options.map(o => o.value));
      const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
      const selected = await frame.evaluate(async names => {
        const { db } = await import('/js/gamedata.js');
        return names.map(name => [name, db.type(name).num('Tactical_Health', NaN)]).find(([, hp]) => hp > 0);
      }, names);
      assert(selected, 'Expected a mounted unit with authored health');
      await picker.selectOption(selected[0]);
      assert.equal(
        await table
          .getByRole('row', { name: /Health \(type data\)/ })
          .getByRole('cell')
          .first()
          .innerText(),
        selected[1].toLocaleString()
      );
      assert.deepEqual(errors, []);
      console.log(`PASS ${key}: compare reads native mounted unit ${selected.join(' · ')} health`);
      return;
    }
    if (process.env.EW_CHECK_CHALLENGE) {
      await board.getByRole('tab', { name: 'Settings' }).click();
      await board.getByText('Battle challenges', { exact: true }).click();
      const upload = async card =>
        board
          .getByLabel('Open battle challenge file')
          .setInputFiles({ name: 'fixture.swrchallenge', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(card)) });
      if (!received) {
        const output = page.waitForEvent('download');
        await board.getByRole('button', { name: 'Download battle challenge' }).click();
        const file = await output;
        const card = JSON.parse(require('node:fs').readFileSync(await file.path(), 'utf8'));
        await upload({
          ...card,
          content: {
            ...card.content,
            mods: [...card.content.mods, { name: 'Missing fixture', workshop: '999999999999', source: 'mounted' }]
          }
        });
        await board.getByText(/missing Missing fixture/).waitFor();
        assert(await board.getByRole('button', { name: 'Start imported challenge' }).isDisabled());
        return check(browser, key, card);
      }
      await upload(received);
      await board.getByText(/Ready to start/).waitFor();
      await board.getByRole('button', { name: 'Start imported challenge' }).click();
      console.log(`PASS ${key}: native challenge round trip into a fresh profile, missing requirement rejected`);
    } else await board.locator('.op-go:enabled').click();
    const frame = page.frames().find(f => f.parentFrame() === page.mainFrame());
    await frame.waitForFunction(
      () => window.game?.ui?.fleetPanel && game.world?.time > 0 && document.querySelector('#loading.hidden'),
      null,
      { timeout: 150000 }
    );
    const receipt = await frame.evaluate(async () => {
      const { edition } = await import('/js/edition.js');
      const { loadContent } = await import('/js/content.js');
      const { BUILD } = await import('/js/build.js');
      const w = game.world,
        native = document.getElementById('cmdbar');
      const ship = w.selectables().find(u => u.player === game.human && (u.isMobile || u.isSquad) && !u.dead && !u.hyper);
      if (ship) game.ui.select([ship]);
      return {
        edition: edition(),
        map: game.setup.mapFile,
        build: BUILD,
        mods: (await loadContent()).mods.map(m => m.workshop),
        backend: game.gpuOn ? 'webgpu' : 'webgl',
        worker: !!game.mirror,
        hud: !!game.ui.bar && !!native?.getClientRects().length,
        ship: ship?.type.name
      };
    });
    console.log(key, JSON.stringify(receipt));
    assert.equal(receipt.edition, c.edition);
    assert.equal(receipt.map.toLowerCase(), c.file.toLowerCase());
    assert.deepEqual(receipt.mods, c.id === 'stock' ? [] : [c.id]);
    assert.equal(receipt.backend, 'webgl');
    assert(receipt.hud, 'Native command bar still mounted');
    assert(receipt.ship, 'Expected a mobile unit or squadron in the mounted opening roster');
    assert(!receipt.ship.startsWith('UXF_'), 'The case must exercise the mounted native roster, not a guest detachment');
    await frame.evaluate(() => {
      const w = game.world,
        s = game.ui.selection[0];
      for (const [x, y, waypoint] of [
        [w.min.x + 200, w.min.y + 200, false],
        [w.max.x - 200, w.min.y + 200, true],
        [w.max.x - 200, w.max.y - 200, true]
      ])
        game.command({ c: 'move', u: [s.id], x, y, waypoint });
    });
    const orders = ui.locator('.space-order-readout');
    await orders.getByText('Now: Move · 2 queued', { exact: true }).waitFor();
    if (process.env.EW_CHECK_WORKER_WAYPOINT) {
      if (key === 'foc') assert(receipt.worker, 'Expected the native battle worker on the stock map');
      const before = await frame.evaluate(() => {
        const u = game.ui.selection[0];
        return { x: u.order.x, y: u.order.y, count: u.queue.length };
      });
      const desk = ui.locator('.tactical-desk');
      await desk.getByText('Tactical tools', { exact: true }).click();
      await desk.getByText('Edit queued waypoints', { exact: true }).click();
      await desk.getByRole('button', { name: 'Remove', exact: true }).last().click();
      await orders.getByText('Now: Move · 1 queued', { exact: true }).waitFor();
      assert.deepEqual(await frame.evaluate(() => {
        const u = game.ui.selection[0];
        return [u.order.x,u.order.y];
      }), [before.x,before.y]);
      console.log(`PASS ${key}: Tactical tools edited the ${receipt.worker ? 'worker' : 'page-owned'} queue without replacing its current move`);
      return;
    }
    await page.keyboard.press('Control+Digit1');
    const group = ui.locator('.space-fleet-panel').getByRole('button', { name: /^Group 1:/ });
    await group.waitFor();
    assert((await group.getAttribute('aria-label')).length > 'Group 1: '.length);
    await group.click();
    await frame.evaluate(() => {
      const w = game.world,
        s = game.ui.selection[0];
      game.command({ c: 'move', u: [s.id], x: w.min.x + 200, y: w.max.y - 200 });
    });
    await orders.getByText('Now: Move · 0 queued', { exact: true }).waitFor();
    if (process.env.EW_CHECK_PRODUCTION) {
      const builder = await frame.evaluate(() => {
        const w = game.world,
          p = game.human,
          b = p.station;
        const t = b && w.buildOptions(b, p).find(t => t.has('Squadron_Units') && !w.cantBuild(b, t, p));
        if (t) game.command({ c: 'build', b: b.id, type: t.name });
        return t?.name;
      });
      assert(builder, 'Expected an affordable squadron from the mounted profile');
      const production = ui.locator('.space-production');
      await production
        .locator('summary')
        .getByText(/1 building/)
        .waitFor();
      assert(await frame.evaluate(() => game.ui.selection[0] !== game.human.station));
      console.log(`Production: ${builder} appeared without selecting its builder`);
    }
    if (process.env.EW_CHECK_BATTLE_REVIEW) {
      assert(receipt.worker, 'Replay cut requires a worker-backed skirmish');
      const fork = process.env.EW_CHECK_BATTLE_REVIEW === 'fork';
      const breakdown = process.env.EW_CHECK_BATTLE_REVIEW === 'loss';
      const cut = await frame.evaluate(
        async ({ until, breakdown }) => {
          const { captureReplay, validateReplay } = await import('/js/game/replay.js');
          const deadline = performance.now() + 40000;
          while (game.world.time < (until + 30) / 30 && performance.now() < deadline)
            await new Promise(resolve => setTimeout(resolve, 100));
          const replay = await captureReplay(game);
          if (!replay || validateReplay(replay) || !Array.isArray(replay.timeline) || replay.until <= until)
            throw Error('Expected a real worker recording');
          const moment = { until, x: game.world.min.x + 650, y: game.world.min.y + 650 };
          // The opening fleet has no capitals. Supply one annotation to exercise
          // the real report button without substituting the worker replay inputs.
          const read = game.mirror.replayLog.bind(game.mirror);
          game.mirror.replayLog = async () => ({
            ...(await read()),
            timeline: [ breakdown ? {
                kind: 'loss-detail', step: moment.until, name: 'Fixture escort', source: 'Fixture visible attacker', x: moment.x, y: moment.y,
                shieldsAt: moment.until - 5, hits: [{ step: moment.until, source: '', hull: 120, shields: 0 }]
              } : {
                kind: 'hardpoint',
                id: 999,
                step: moment.until,
                name: 'Fixture flagship',
                part: 'Engines destroyed',
                x: moment.x,
                y: moment.y
              }
            ]
          });
          await game.showSummary(true);
          return moment;
        },
        { until: fork ? 480 : 330, breakdown }
      );
      await ui.getByText(breakdown ? 'Friendly loss breakdown' : 'Flagship timeline', { exact: true }).click();
      if (breakdown) {
        await ui.getByText(/Recent hits · final hit: Fixture visible attacker/).click();
        await ui.getByText(/Unidentified source · 120 hull/).waitFor();
        await ui.getByRole('button', { name: /^0:11.*Fixture escort.*Ship lost/ }).press('Enter');
      }
      let original;
      if (fork) {
        const downloaded = page.waitForEvent('download');
        await ui.getByRole('button', { name: 'Download original replay' }).click();
        original = JSON.parse(require('node:fs').readFileSync(await (await downloaded).path(), 'utf8'));
        await ui.getByRole('button', { name: /^Try from before this event:/ }).press('Enter');
      } else if (!breakdown) await ui.getByRole('button', { name: /^0:11.*Fixture flagship.*Engines destroyed/ }).press('Enter');
      const expected = fork ? cut.until - 150 : cut.until;
      await frame.waitForFunction(t => game?.setup?.replay && game.paused && game.world.time >= t - 0.5, expected / 30, { timeout: 75000 });
      const replayed = await frame.evaluate(() => ({
        until: game.setup.replay.until,
        focus: game.setup.replay.focus,
        fog: game.world.fog && !game.reveal,
        status: document.getElementById('messages').textContent
      }));
      assert.equal(replayed.until, expected);
      assert.deepEqual(replayed.focus, { x: cut.x, y: cut.y });
      assert(replayed.fog);
      assert.match(replayed.status, /Replay reached the reported moment and is paused/);
      assert.doesNotMatch(replayed.status, /drifted/);
      if (process.env.EW_CHECK_FINAL_REPLAY) {
        const panel = frame.locator('.replay-desk');
        await panel.getByText(/Tick 330\//).waitFor();
        const before = await frame.evaluate(() => game.replayReceipt);
        assert.equal(before.drift, null);
        const originalViewer = await frame.evaluate(() => game.world.viewer.id);
        const team = panel.getByLabel('Team perspective');
        const other = (await team.locator('option').evaluateAll(opts=>opts.map(o=>o.value))).find(x=>Number(x)!==originalViewer);
        await team.selectOption(other);
        assert.equal(await frame.evaluate(() => game.world.viewer.id), Number(other));
        assert(await frame.evaluate(() => game.world.fog && !game.reveal));
        await panel.getByLabel('Bookmark name').fill('Engine event');
        await panel.getByRole('button', {name:'Add bookmark'}).click();
        await panel.getByRole('button', {name:'Back 10 seconds'}).click();
        await panel.getByText(/Tick 30\//).waitFor({timeout:75000});
        await panel.getByRole('button', {name:'Engine event · 330'}).click();
        await panel.getByText(/Tick 330\//).waitFor({timeout:75000});
        const after = await frame.evaluate(() => ({ receipt:game.replayReceipt, view:game.world.viewer.id, paused:game.paused }));
        assert.equal(after.receipt.hash, before.hash);
        assert.equal(after.receipt.drift, null);
        assert.equal(after.view, Number(other));
        assert(after.paused);
        const dl = page.waitForEvent('download');
        await panel.getByRole('button',{name:'Download with bookmarks'}).click();
        const saved = JSON.parse(require('node:fs').readFileSync(await (await dl).path(),'utf8'));
        assert.deepEqual(saved.bookmarks, [{ tick:330,label:'Engine event' }]);
        assert(saved.until > 330 && saved.inputs.length);
        console.log('PASS Replay desk: backward seek, bookmark jump, team fog, matching tick 330 state hash and portable bookmark');
      }
      if (fork) {
        await ui.getByRole('button', { name: 'Take command' }).click();
        const command = await frame.evaluate(() => {
          const s = game.world.selectables().find(u => u.player === game.human && (u.isSquad || u.isMobile) && !u.dead);
          const x = 113,
            y = 507;
          game.command({ c: 'move', u: [s.id], x, y });
          return { x, y };
        });
        await frame.waitForFunction(t => game.world.time > t + 0.5, expected / 30);
        const downloaded = page.waitForEvent('download');
        await ui.getByRole('button', { name: 'Download branch replay' }).click();
        const file = await downloaded;
        const branch = JSON.parse(require('node:fs').readFileSync(await file.path(), 'utf8'));
        assert.equal(file.suggestedFilename(), 'battle-branch.swrreplay');
        assert.deepEqual(
          branch.inputs.filter(([at]) => at < expected),
          original.inputs.filter(([at]) => at < expected)
        );
        const isNew = ([at, , cmd]) => at >= expected && cmd?.c === 'move' && cmd.x === command.x && cmd.y === command.y;
        assert(branch.inputs.some(isNew) && !original.inputs.some(isNew));
        assert.equal(branch.forkStep, expected);
        if (process.env.EW_COMPARE_BRANCHES) {
          const other = { ...branch, inputs: branch.inputs.filter(e => !isNew(e)) };
          await frame.evaluate(async () => {
            const { replayComparePanel } = await import('/js/game/replay-compare.js');
            const { readReplayFile } = await import('/js/game/replay.js');
            replayComparePanel(document.body, readReplayFile);
          });
          const dialog = ui.getByRole('dialog', { name: 'Compare replay branches' });
          for (const [i, v] of [branch, other].entries()) await dialog.locator('input[type=file]').nth(i).setInputFiles({ name: `branch-${i}.swrreplay`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v)) });
          await dialog.getByText(/Same takeover at tick/).waitFor();
          const sums = await dialog.locator('section p:first-of-type').allTextContents();
          assert.equal(Number(sums[0].split(' ')[0]) - Number(sums[1].split(' ')[0]), 1);
          await dialog.getByRole('button', { name: 'Close comparison' }).click();
          console.log('PASS Replay Compare: exported branch versus a same-fork control without its added move');
        }
        const until = await frame.evaluate(async data => {
          const { readReplayFile, startReplay } = await import('/js/game/replay.js');
          const replay = await readReplayFile(new File([JSON.stringify(data)], 'battle-branch.swrreplay'));
          setTimeout(() => startReplay(replay), 0);
          return replay.until;
        }, branch);
        await frame.waitForFunction(
          t => window.game?.setup?.replay?.until === t && game.paused && !game.replayTakeoverWaiting && game.world.time >= (t - 12) / 30,
          until,
          { timeout: 75000 }
        );
        const status = await frame.locator('#messages').innerText();
        assert.match(status, /all matched the recording/);
        assert.doesNotMatch(status, /drifted/);
      }
      assert.deepEqual(errors, []);
      console.log(
        fork
          ? `PASS ${key}: separate replay branch at tick ${expected}, live order recorded, branch playback matched`
          : `PASS ${key}: recorded worker battle reopened and paused at tick ${cut.until} with fog retained`
      );
      return;
    }
    await frame.evaluate(async () => ((await import('/js/game/viewpreferences.js')).viewOptions.spaceCommandAids = false));
    await orders.waitFor({ state: 'detached' });
    assert(await ui.locator('#cmdbar').isVisible(), 'Disabling command aids preserves native HUD');
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${key}: live queue, group recall, replacement and native fallback (${receipt.ship}; ${receipt.worker ? 'worker' : 'page'})`
    );
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const keys = process.argv.slice(2).filter(arg => arg !== '--checkout');
    for (const key of keys.length ? keys : Object.keys(cases)) {
      try {
        await check(browser, key);
      } catch (e) {
        console.error(`NOT PASSED ${key}:`, e);
        process.exitCode = 1;
      }
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
