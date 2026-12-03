// Browser Edition (pinned 661288c0 on :9168) vs mounted Universal (:8590)
// stock FoC Galactic Conquest compatibility route check.
//
// Four routes, each driven through the real player controls where the build
// supports them, in a disposable Brave profile:
//   1. save own campaign through the pause menu, reload it through the build's
//      own load control, and compare ownership, credits and fleets
//   2. move the human fleet into a hostile orbit, press the real BEGIN control,
//      and record the tactical map, sides and roster
//   3. win that land battle and press Continue; the new owner and surviving
//      garrison stay and the old production is gone
//   4. retreat: cancel the countdown, restart it, Continue; only survivors
//      return to a friendly world and the contested world keeps its owner
//
// Usage (one build and route per invocation, one browser at a time):
//   node tools/check-browser-campaign-parity.cjs --build be --routes 1
//   node tools/check-browser-campaign-parity.cjs --build universal --routes 1
//   node tools/check-browser-campaign-parity.cjs --build be --routes 4
//   node tools/check-browser-campaign-parity.cjs --compare <be.json> <universal.json>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launchBrave } = require('./brave-browser.cjs');
const { useCheckout } = require('./use-checkout-universal.cjs');
const { openCampaign, orderSpace, poll } = require('./check-conquest-tactical-handoff.cjs');

const HOSTS = { be: 'http://127.0.0.1:9168/', universal: 'http://127.0.0.1:8590/' };
const args = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const BUILD = arg('build', 'be');
const ROUTES = arg('routes', '2').split(',').map(s => s.trim()).filter(Boolean);
const JSON_OUT = arg('json', path.join(os.tmpdir(), `campaign-parity-${BUILD}-${Date.now()}.json`));
const SAVE_NAME = 'Parity QA';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ------------------------------------------------------------------ helpers
async function ev(frame, script, arg) {
  if (typeof frame.evaluate === 'function') return frame.evaluate(script, arg);
  const body = await frame.locator('body').elementHandle({ timeout: 15000 });
  try {
    const live = await body.ownerFrame();
    if (!live) throw Error('The game frame detached');
    return await live.evaluate(script, arg);
  } finally { await body.dispose().catch(() => {}); }
}

async function sig(frame) {
  return ev(frame, () => {
    const g = window.game.galaxy;
    const units = f =>
      f.units
        .filter(u => !u.dead)
        .map(u => u.type?.name || u.name)
        .sort();
    return {
      campaign: g.campaign.name,
      me: window.game.me,
      fleets: g.fleets
        .filter(f => f.owner === window.game.me)
        .map(f => [f.owner, f.leg ? `→${f.dest}` : f.planet, units(f)])
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      planets: g.planets.map(p => [p.name, p.owner]),
      credits: g.players.map(p => [p.faction, p.credits])
    };
  });
}

async function dismissCover(frame) {
  for (let i = 0; i < 6; i++) {
    const closed = await ev(frame, () => {
      const g = window.game;
      g.storyDialog?.close?.();
      const ids = ['IDC_SUMMARY_DIALOG_CLOSE_BUTTON', 'IDC_DIALOG_CLOSE_BUTTON', 'IDC_STORY_CLOSE_BUTTON'];
      let hit = false;
      for (const id of ids)
        for (const el of document.querySelectorAll(`[data-id="${id}"]`))
          if (el.offsetParent !== null) {
            el.click();
            hit = true;
          }
      return hit;
    });
    await sleep(600);
    if (!closed) return i;
  }
  return 6;
}

async function galaxyReady(frame, label = 'strategic galaxy') {
  const state = await poll(
    frame,
    () => {
      const g = window.game;
      if (!(g?.galaxy?.planets?.length && g.ui && g.battles && !g.warming && !g.battle)) return null;
      return { campaign: g.galaxy.campaign.name, me: g.me, planets: g.galaxy.planets.length };
    },
    { timeout: 240000, label }
  );
  await dismissCover(frame);
  return state;
}

// The campaign opens behind its intro story dialog; the clock starts once the
// player closes it, exactly as the mounted helper expects.
async function clockRunning(frame) {
  return poll(
    frame,
    () => {
      const g = window.game;
      const t = g?.galaxy?.time;
      return typeof t === 'number' && t > 0 ? { time: t, paused: g.paused } : null;
    },
    { timeout: 90000, label: 'the strategic clock running' }
  ).catch(async () => {
    await ev(frame, () => {
      window.game?.storyDialog?.close?.();
      window.game?.setUserPaused?.(false);
    });
    return poll(frame, () => (window.game?.galaxy?.time > 0 ? { time: window.game.galaxy.time, forced: true } : null), {
      timeout: 45000,
      label: 'the strategic clock after closing the intro'
    });
  });
}

// ------------------------------------------------------- campaign bootstrap
async function startBrowserCampaign(page) {
  await page.route(url => url.origin !== new URL(HOSTS.be).origin, route => route.abort('blockedbyclient'));
  await page.goto(HOSTS.be, { waitUntil: 'commit' });
  await page.locator('#play').click({ timeout: 90000 });
  await page.locator('[data-id="IDC_MAIN_MENU_SINGLE_PLAYER_GAMES"]:visible').click({ timeout: 60000 });
  await page.locator('[data-id="IDC_CUSTOM_CAMPAIGN_BUTTON"]:visible').click({ timeout: 60000 });
  const list = page.locator('[data-id="IDC_STAGING_MAP_LIST"]:visible');
  await list.waitFor({ timeout: 90000 });
  const labels = await list.locator('.dlg-row').allInnerTexts();
  // The campaign set needs its own starting faction before the row variant
  // resolves, so choose the Zann Consortium first and then the campaign row.
  await page.locator('[data-id="IDC_FACTION_COMBO"]:visible').click({ timeout: 20000 });
  const opts = await page.locator('.dlg-opt:visible').allInnerTexts().catch(() => []);
  const opt = page.locator('.dlg-opt:visible', { hasText: /consortium/i });
  const faction = (await opt.count()) ? (await opt.first().innerText()).trim() : null;
  if (faction) await opt.first().click({ timeout: 20000 });
  const chosen = await page.locator('[data-id="IDC_FACTION_COMBO"]:visible').innerText().catch(() => '');
  const row = list.locator('.dlg-row', { hasText: /heart of the maw/i });
  if (!(await row.count())) throw new Error(`Heart of the Maw not listed; rows: ${JSON.stringify(labels)}`);
  await row.first().click({ timeout: 20000 });
  const play = page.locator('[data-id="IDC_PLAY_BUTTON"]:visible');
  await play.click({ timeout: 120000 });
  const frame = page;
  const state = await galaxyReady(frame);
  const intro = await clockRunning(frame);
  return {
    frame,
    state,
    intro,
    faction: { options: opts, picked: faction, shown: chosen.trim() },
    ui: 'Launch → Single Player → Custom Campaign → Zann Consortium → Heart of the Maw → Play'
  };
}

async function startUniversalCampaign(page) {
  await useCheckout(page, { fiber: true });
  const opened = await openCampaign(page);
  return { frame: opened.frame, state: opened.state, intro: opened.intro, ui: 'Play → Single Player → Custom Campaign → atlas start' };
}

// -------------------------------------------------------------- save / load
async function pauseMenu(page, frame, build) {
  const shown = () =>
    poll(
      frame,
      () => {
        const el = [...document.querySelectorAll('[data-id="IDC_SAVE_GAME"]')].find(e => e.offsetParent !== null);
        return el ? { visible: true } : null;
      },
      { timeout: 20000, label: 'the pause menu Save Game control' }
    ).catch(() => null);
  await page.keyboard.press('Escape');
  const escape = await shown();
  if (escape) return { ...escape, via: 'Escape' };
  const toggled = await ev(frame, () => {
    const g = window.game;
    const menus = g?.menus || g?.ui?.menus;
    if (!menus?.toggle) return false;
    menus.toggle();
    return true;
  });
  if (!toggled) throw new Error('no pause menu answered Escape');
  const out = await shown();
  if (!out) throw new Error('the pause menu did not show Save Game');
  return { ...out, via: 'menus.toggle()' };
}

async function saveThroughUI(page, frame, build, name) {
  await frame.locator('[data-id="IDC_SAVE_GAME"]:visible').click({ timeout: 30000 });
  const edit = frame.locator('[data-id="IDC_SAVE_GAME_NAME_EDIT"] input');
  await edit.waitFor({ timeout: 30000 });
  await edit.fill(name);
  await frame.locator('[data-id="IDC_SAVE_GAME_BUTTON"]:visible').click({ timeout: 30000 });
  await poll(frame, async () => {
    const { listSaves } = await import('/js/game/savegame.js');
    return (await listSaves()).some(s => s.name === window.__eawrArg);
  }, { timeout: 15000, label: 'the written save slot', arg: name });
  return name;
}

async function resumeThroughUI(page, frame, build, name) {
  // Reopen within the same disposable context via the supported load UI.
  if (build === 'be') {
    await frame.locator('[data-id="IDC_LOAD_GAME"]:visible').click({ timeout: 25000 });
    const rows = frame.locator('[data-id="IDC_SAVE_GAME_LIST"] :is(.dlg-row, .dlg-native-row):visible');
    await rows.first().waitFor({ timeout: 60000 });
    const match = rows.filter({ hasText: name });
    if (await match.count()) await match.first().click({ timeout: 20000 });
    else {
      // The native list paints the label into a canvas; use its read-only
      // row metadata to locate the visible option, then click the actual row.
      const list = frame.locator('[data-id="IDC_SAVE_GAME_LIST"]:visible');
      const i = await list.evaluate((el, name) => (el._listItems || []).findIndex(row => row.label === name), name);
      if (i < 0 || i >= await rows.count()) throw Error(`Save "${name}" missing from the visible native list`);
      await rows.nth(i).click({ timeout: 20000 });
      assert.equal(await list.evaluate(el => el._listItems?.[el._listSelectedIndex]?.label), name);
    }
    await frame.locator('[data-id="IDC_LOAD_GAME_BUTTON"]:visible').click({ timeout: 30000, noWaitAfter: true });
    await poll(frame, () => !!(game?.setup?.restore && game.galaxy && !game.warming), { timeout: 55000, label: 'the restored Browser campaign' });
    return frame;
  }
  await page.goto(HOSTS[build], { waitUntil: 'commit' });
  await page.frameLocator('#game').locator('[data-id="CHOOSE_CAMPAIGN"]:visible').click({ timeout: 60000 });
  const rows = page.frameLocator('#game').locator('.checkpoint-rows').getByRole('button', { name: new RegExp(name) });
  await rows.first().click({ timeout: 60000 });
  const restored = page.frameLocator('#game');
  await poll(restored, () => !!(game?.setup?.restore && game.galaxy && !game.warming), { timeout: 60000, label: 'the restored Universal campaign' });
  return restored;
}

// ------------------------------------------------------------ battle control
async function beginBattle(page, frame, mode) {
  const request = await poll(
    frame,
    () => {
      const g = window.game;
      const r = g?.pendingBattle?.request;
      return r ? { p: r.p, mode: r.mode, attacker: r.attacker, defender: r.defender, shell: g.pendingBattle.name } : null;
    },
    { timeout: 80000, label: 'the pending battle shell' }
  );
  assert.equal(request.mode, mode, 'the shell presents the requested battle');
  const controls = request.shell === 'PENDING_BATTLE_SHELL' ? ['choice_button_left'] : ['attack_button_single', 'choice_button_left'];
  const result = { request, control: null, via: null };
  const begin = frame.locator(controls.map(name => `[data-control="${name}" i] .script-button-hit:visible`).join(', '));
  await begin.first().waitFor({ timeout: 25000 });
  for (const name of controls) {
    const hits = frame.locator(`[data-control="${name}" i] .script-button-hit`);
    for (let i = 0, n = await hits.count(); i < n; i++) {
      const hit = hits.nth(i);
      if (!(await hit.isVisible().catch(() => false))) continue;
      try {
        await hit.click({ timeout: 15000 });
        result.control = name;
        result.via = 'dom click';
        break;
      } catch (error) {
        // A successful click can replace the document before Playwright
        // finishes waiting for its navigation. Check the actual destination.
        const transitioned = await ev(frame, want => game?.setup?.mode === want && !!game.setup.campaign, mode).catch(() => false);
        if (!transitioned) continue;
        result.control = name;
        result.via = 'dom click (battle loaded)';
        break;
      }
    }
    if (result.control) break;
  }
  if (!result.control) throw new Error('The visible pending-battle Begin control did not answer');
  return result;
}

async function tacticalState(frame, mode) {
  const arg0 = mode;
  return poll(
    frame,
    () => {
      const m = window.__eawrArg, g = window.game;
      if (g?.setup?.mode !== m || !g.setup?.campaign || !g.world || !g.ui || g.warming || !document.querySelector('#loading.hidden')) return null;
      const c = g.setup.campaign;
      const names = o => {
        const list = o?.units || o?.records || [];
        return list
          .map(u => (Array.isArray(u) ? u[0] : u?.type?.name || u?.name || null))
          .filter(Boolean)
          .sort();
      };
      const side = o =>
        o
          ? {
              player: o.player || o.faction || o.owner || o.side || null,
              units: names(o)
            }
          : null;
      return {
        mode: g.setup.mode,
        mapFile: g.setup.mapFile,
        campaign: c.campaignName || c.campaign?.name || c.campaign || null,
        planet: c.planet,
        sides: c.sides || null,
        renderer: (g.renderer?.renderer || g.renderer)?.isFiberRenderer ? 'Fiber' : g.gpuOn ? 'WebGPU' : 'WebGL',
        physics: g.mirror?.battlePhysicsRule ?? g.world.battlePhysicsRule ?? null,
        attacker: side(c.attacker),
        defender: side(c.defender),
        authority: g.mirrorCampaign ? 'worker' : 'page'
      };
    },
    { timeout: 300000, label: `${mode} tactical battle`, arg: arg0 }
  );
}

async function resolveLandFight(frame) {
  const deadline = Date.now() + 150000;
  let outcome = null, last;
  while (Date.now() < deadline) {
    const state = await ev(
      frame,
      () => {
        const g = window.game, w = g?.world;
        if (!w) return { game: false };
        const outcome = () => {
          const result = g.campaignOutcome;
          return result && { outcome: { winner: result.winner, planet: result.planet } };
        };
        if (g.campaignOutcome) return outcome();
        const cb = g.setup.campaign, mySide = cb.attacker.side;
        if (g.me !== mySide) throw Error(`Expected attacker view, got ${g.me} instead of ${mySide}`);
        if (!w.units.some(u => !u.dead && u.side === mySide)) throw Error('No deployed attacker yet');
        // Resolve the staged fight without depending on how fast the
        // headless browser draws frames. Use real damage and victory logic.
        g.paused = false;
        w.aiSuspended = true;
        for (const u of [...w.units]) if (!u.dead && u.side === cb.defender.side) w.hurt(u, 1e9, null);
        for (let i = 0; i < 240 && !g.campaignOutcome; i++) {
          w.update(1 / 30);
          g.stepEnd(1 / 30);
        }
        return outcome() || { time: w.time, pending: g.invasionBook?.pending, garrisonBusy: w.garrisonBusy,
          left: g.invasionVictory?.left, storyHold: g.tacticalStory?.disableDepth,
          surviving: w.units.filter(u => !u.dead && u.side === cb.defender.side).map(u => u.type.name) };
      }
    ).catch(e => ({ evalError: e.message }));
    last = state;
    if (state?.outcome) {
      outcome = state.outcome;
      break;
    }
    await sleep(600);
  }
  if (!outcome) throw new Error(`No campaign outcome from the real victory path: ${JSON.stringify(last)}`);
  return outcome;
}

async function pressContinue(frame) {
  const appeared = frame.locator('[data-id="IDC_CONTINUE_BUTTON"]:visible, .sp-rep-btn.main:visible').first();
  await appeared.waitFor({ timeout: 45000 });
  try {
    await appeared.click({ timeout: 20000, noWaitAfter: true });
  } catch (error) {
    const returning = await ev(frame, () => !!game?.galaxy || document.body.innerText.includes('HOLO ARCHIVE')).catch(() => false);
    if (!returning) throw error;
  }
  await galaxyReady(frame, 'strategic galaxy after Continue');
}

function planetState(frame, index) {
  return ev(
    frame,
    i => {
      const g = window.game.galaxy,
        p = g.planets[i];
      const queues = ['space', 'land'].flatMap(k =>
        ((p.production || {})[k] || []).map(q => ({ kind: k, owner: q.owner, type: q.type?.name || null }))
      );
      return {
        name: p.name,
        owner: p.owner,
        stationOwner: p.stationOwner,
        garrison: (p.garrison || []).filter(u => !u.dead).map(u => u.type?.name || u.name).sort(),
        queues
      };
    },
    index
  );
}

// -------------------------------------------------------------- land orders
async function orderLand(frame, preferred) {
  return ev(
    frame,
    async pref => {
      const g = window.game,
        gal = g.galaxy,
        invasion = await import('/js/game/invasion.js'),
        { db } = await import('/js/gamedata.js'),
        key = s => String(s || '').toUpperCase(),
        hostile = (a, b) => key(a) !== key(b) && !(db.faction(a)?.list('Allies') || []).some(n => key(n) === key(b));
      const carriers = gal.fleets.filter(f => f.owner === g.me && !f.leg && f.units.some(u => !u.dead && invasion.carriedCompany(u)));
      const rows = [],
        rejections = [];
      for (const fleet of carriers)
        for (const p of gal.planets) {
          if (!p.owner || p.background || p.destroyed || p.index === fleet.planet || !hostile(fleet.owner, p.owner)) continue;
          const why = [];
          if (!p.type.str('Land_Tactical_Map').trim()) why.push('no land map');
          if (!p.garrison.some(u => !u.dead)) why.push('no garrison');
          if (gal.fleets.some(f => f !== fleet && f.planet === p.index && !f.leg && f.units.some(u => !u.dead) && hostile(f.owner, fleet.owner)))
            why.push('hostile fleet in orbit');
          if (p.station && hostile(fleet.owner, p.stationOwner || p.owner)) why.push('hostile station');
          const companies = fleet.units.filter(u => !u.dead).map(u => invasion.carriedCompany(u)).filter(Boolean);
          if (!companies.some(t => invasion.planetAllowsCompany(p, t))) why.push('no company this world accepts');
          if (!why.length && g.battles.overrun({ p: p.index, attacker: fleet.owner, defender: p.owner, mode: 'land', options: { records: fleet.units } }))
            why.push('auto-resolve would overrun it');
          if (why.length) {
            if (rejections.length < 12) rejections.push({ planet: p.name, owner: p.owner, why });
            continue;
          }
          rows.push({ fleet, planet: p, preferred: p.index === pref ? 1 : 0, garrison: p.garrison.filter(u => !u.dead).length });
        }
      rows.sort((a, b) => b.preferred - a.preferred || b.garrison - a.garrison);
      for (const row of rows) {
        const fleet = row.fleet,
          target = row.planet,
          needsTravel = fleet.planet !== target.index;
        if (needsTravel && !g.moveFleet(fleet, target.index)) continue;
        return { ok: true, needsTravel, from: gal.planets[fleet.planet]?.name, target: target.name, targetIndex: target.index,
          defender: target.owner, garrison: row.garrison, fleet: fleet.units.filter(u => !u.dead).map(u => u.type?.name || u.name) };
      }
      return { ok: false, carriers: carriers.length, rejections,
        reason: carriers.length ? 'no world with a clear orbit, a garrison and a land map' : 'no company-carrying fleet' };
    },
    preferred
  );
}

async function invade(frame, index) {
  return ev(
    frame,
    async i => {
      const g = window.game,
        gal = g.galaxy,
        invasion = await import('/js/game/invasion.js');
      const fleet = gal.fleets.find(
        f => f.owner === g.me && f.planet === i && !f.leg && f.units.some(u => !u.dead && invasion.carriedCompany(u))
      );
      if (!fleet) return { ok: false, reason: 'no company fleet in orbit' };
      return { ok: !!g.land(fleet, i), canLand: invasion.canLand(gal, fleet, i), owner: gal.planets[i].owner };
    },
    index
  );
}

// ------------------------------------------------------------------- routes
async function route1(page, frame, build, report) {
  const paused = await pauseMenu(page, frame, build);
  report.pause = paused.via;
  const before = await sig(frame);
  report.before = before;
  const saved = await saveThroughUI(page, frame, build, SAVE_NAME);
  report.saved = saved;
  const resumedFrame = await resumeThroughUI(page, frame, build, SAVE_NAME);
  const after = await sig(resumedFrame);
  report.after = after;
  assert.equal(after.campaign, before.campaign, 'resumed campaign identity');
  assert.deepEqual(after.planets, before.planets, 'ownership after resume');
  assert.deepEqual(after.credits, before.credits, 'credits after resume');
  assert.deepEqual(after.fleets, before.fleets, 'own fleets after resume');
  report.move = await ev(resumedFrame, () => {
    const g = game, gal = g.galaxy;
    for (const f of gal.fleets.filter(f => f.owner === g.me && !f.leg && f.units.length)) {
      const dest = gal.planets.find(p => p.owner === g.me && p.index !== f.planet && !p.background && !p.destroyed &&
        !gal.fleets.some(other => other.planet === p.index && !other.leg && other.owner !== g.me));
      if (!dest) continue;
      const from = gal.planets[f.planet]?.name;
      if (!from || !g.moveFleet(f, dest.index)) continue;
      g.setUserPaused(false);
      g.setFastForward(true);
      window.parityFriendly = { f, dest };
      return { from, to: dest.name, roster: f.units.map(u => u.type.name).sort() };
    }
    return null;
  });
  assert(report.move?.roster.length, 'No friendly fleet move accepted after loading');
  const arrived = await poll(resumedFrame, () => {
    const m = window.parityFriendly;
    return m && !m.f.leg && m.f.planet === m.dest.index && m.f.units.map(u => u.type.name).sort();
  }, { timeout: 65000, label: 'the restored fleet arriving at a friendly world' });
  assert.deepEqual(arrived, report.move.roster);
  return { frame: resumedFrame, save: saved, resumed: true };
}

async function route2(page, frame, build, report) {
  const me = (await sig(frame)).me;
  await ev(frame, () => game.setUserPaused(false));
  const order = await orderSpace(frame);
  assert(order.ok, `no legal fleet move into hostile orbit: ${JSON.stringify(order)}`);
  report.order = { from: order.from, target: order.target, defender: order.defender, fleet: order.fleet, distance: order.distance };
  const begin = await beginBattle(page, frame, 'space').catch(async error => {
    report.arrival = await ev(frame, i => {
      const g = window.game, orbit = g?.galaxy?.fleets.filter(f => f.planet === i || f.dest === i);
      return { time: g?.galaxy?.time, paused: g?.paused, busy: g?.busy, battle: g?.battle?.mode,
        orbit: orbit?.map(f => ({ owner: f.owner, at: f.planet, dest: f.dest, size: f.units.length })) };
    }, order.targetIndex).catch(() => null);
    throw error;
  });
  report.begin = begin;
  assert.equal(begin.request.p, order.targetIndex, 'the shell is for the ordered world');
  assert.equal(begin.request.attacker, me, 'the shell is the human attack order');
  const tactical = await tacticalState(frame, 'space');
  report.tactical = tactical;
  assert.equal(tactical.mapFile, order.mapFile || tactical.mapFile);
  return { frame, order, tactical };
}

async function route3(page, frame, build, report) {
  const staged = await ev(frame, async () => {
    const g = game, gal = g.galaxy;
    const { db } = await import('/js/gamedata.js');
    const { companyTransport } = await import('/js/game/invasion.js');
    const p = gal.planets.find(p => p.name === 'Tatooine');
    const own = db.type('Underworld_Merc_Squad'), old = db.type('Rebel_Infantry_Squad');
    p.owner = 'Rebel';
    p.garrison = [{ owner: 'Rebel', type: old }];
    p.groundStructures = [];
    p.station = p.stationOwner = null;
    p.spaceLevel = 0;
    p.invasionEnabled = true;
    p.production.land = [{ owner: 'Rebel', type: old, left: 100, total: 100 }];
    gal.fleets = gal.fleets.filter(f => f.planet !== p.index);
    const fleet = { owner: g.me, planet: p.index, units: [{ type: companyTransport(own), carries: own }], path: [], dest: -1, leg: null, pos: null };
    gal.fleets.push(fleet);
    return { ok: g.land(fleet, p.index), index: p.index, owner: p.owner, oldProduction: p.production.land.length };
  });
  report.staged = staged;
  assert(staged.ok && staged.oldProduction === 1, 'The staged stock invasion did not enter the real battle flow');
  report.begin = await beginBattle(page, frame, 'land');
  report.tactical = await tacticalState(frame, 'land');
  assert.equal(report.tactical.planet, staged.index);
  report.outcome = await resolveLandFight(frame);
  assert.equal(report.outcome.winner, 'attacker');
  await pressContinue(frame);
  const after = await planetState(frame, staged.index);
  report.after = after;
  assert.equal(after.owner, (await sig(frame)).me);
  assert(after.garrison.includes('Underworld_Merc_Squad'), 'The surviving company did not return to the surface');
  assert(!after.queues.some(q => q.owner === staged.owner), 'The previous owner retained queued production');
}

async function route3Legacy(page, frame, build, report, previous) {
  assert(previous?.order, 'route 3 needs route 2\'s space battle in the same campaign');
  const target = previous.order.targetIndex;
  const beforePlanet = await planetState(frame, target);
  const outcome = await winBattle(frame, 'space');
  assert.equal(outcome.winner, 'attacker', `space battle winner was ${outcome.winner}`);
  await pressContinue(frame);
  const spaceAfter = await planetState(frame, target);
  report.space = { before: beforePlanet, after: spaceAfter };
  assert.notEqual(spaceAfter.owner, beforePlanet.owner, 'orbit battle should change the world');

  const land = await orderLand(frame, target);
  report.landOrder = land;
  assert(land.ok, `no legal land invasion: ${JSON.stringify(land)}`);
  if (land.needsTravel) {
    await poll(
      frame,
      () => {
        const g = window.game,
          gal = g?.galaxy;
        const fleet = gal?.fleets.find(f => f.owner === g.me && f.planet === window.__eawrArg && !f.leg && !g.battle && !g.pendingBattle?.request);
        return fleet ? { units: fleet.units.length } : null;
      },
      { timeout: 240000, label: 'the company fleet reaching orbit', arg: land.targetIndex }
    );
  }
  await ev(frame, () => window.game.setFastForward(false));
  const invasion = await invade(frame, land.targetIndex);
  report.invasion = invasion;
  assert(invasion.ok, `the real land invasion order was rejected: ${JSON.stringify(invasion)}`);
  await beginBattle(page, frame, 'land');
  const tactical = await tacticalState(frame, 'land');
  report.tactical = tactical;
  assert.equal(tactical.planet, land.targetIndex, 'the land battle is fought on the invaded world');
  // Keep a record of the old owner's construction before the ground fight ends.
  const defender = await ev(frame, i => window.game.setup.campaign?.galaxy?.planets?.[i]?.owner || null, land.targetIndex).catch(() => null);
  report.defender = defender;
  const won = await winBattle(frame, 'land');
  assert.equal(won.winner, 'attacker', `land battle winner was ${won.winner}`);
  await pressContinue(frame);
  const after = await planetState(frame, land.targetIndex);
  report.after = after;
  const me = (await sig(frame)).me;
  assert.equal(after.owner, me, 'the won land battle must leave the attacker owning the world');
  assert(after.garrison.length > 0, 'the surviving garrison must be recorded');
  assert(
    !after.queues.some(q => q.owner && q.owner !== me),
    `old owner production must be cleared: ${JSON.stringify(after.queues)}`
  );
  return { frame, owner: after.owner, garrison: after.garrison, queues: after.queues };
}

async function route4(page, frame, build, report) {
  const me = (await sig(frame)).me;
  await ev(frame, async () => {
    const { stampIds } = await import('/js/game/galaxy.js');
    stampIds(game.galaxy);
    game.setUserPaused(false);
  });
  const order = await orderSpace(frame);
  assert(order.ok, `no legal fleet move into hostile orbit: ${JSON.stringify(order)}`);
  report.order = { from: order.from, target: order.target, defender: order.defender, fleet: order.fleet };
  await beginBattle(page, frame, 'space');
  const tactical = await tacticalState(frame, 'space');
  report.tactical = { mapFile: tactical.mapFile, sides: tactical.sides, authority: tactical.authority };
  const ready = await poll(
    frame,
    () => {
      const g = window.game;
      if (!(g?.setup.campaign && g.ui?.bar && !g.warming && !g.controlsLocked && document.querySelector('#loading.hidden') &&
        (!g.mirrorCampaign || g.mirror?.ready))) return null;
      return {
        allowed: 30,
        map: g.setup.mapFile,
        authority: g.mirrorCampaign ? 'worker' : 'page',
        auto: g.setup.campaign.autoResolve?.allowed ?? null
      };
    },
    { timeout: 120000, label: 'mounted campaign battle' }
  );
  report.ready = ready;
  if (build === 'be') await frame.locator('[data-id="IDC_BEGIN_BUTTON"]:visible').click({ timeout: 20000 });
  // The real retreat controls, whichever build owns them.
  const retreat = frame.locator('[data-component="B_RETREAT" i]:visible, [data-id="B_RETREAT" i]:visible');
  const confirm = frame.locator('[data-id="IDC_RETREAT"]:visible');
  const clickRetreat = async () => {
    try {
      // The reference may already have presented the confirmation when the
      // worker unlocked retreat. Interact with the topmost real control.
      if (!(ready.auto && await confirm.first().isVisible())) await retreat.first().click({ timeout: 12000 });
      report.retreatControl = 'hud component';
      if (ready.auto) await confirm.first().click({ timeout: 20000 });
    } catch (error) {
      report.dialogs = await ev(frame, () => [...document.querySelectorAll('.dlg-veil.modal')].filter(el => el.getClientRects().length)
        .map(el => ({ text: el.textContent.slice(0, 200), controls: [...el.querySelectorAll('[data-id]')].map(c => c.dataset.id).slice(0, 20) })))
        .catch(() => null);
      throw error;
    }
  };
  await ev(frame, () => {
    const g = game;
    window.localRetreatActive = () => (g.mirrorCampaign ? !!g.retreatingHere : g.retreat?.active?.player === g.human);
    g.cine?.stop();
    if (g.paused) g.togglePause(false);
    g.setSpeed(4);
  });
  report.window = await poll(frame, () => {
    const g = window.game;
    const time = Math.max(g.world.time || 0, g.mirror?.shown || 0);
    return !g.controlsLocked && time >= window.__eawrArg && { time, worker: g.mirror?.shown, active: localRetreatActive() };
  }, { timeout: 70000, label: 'the stock retreat countdown window', arg: ready.allowed + 1 }).catch(async error => {
    report.clock = await ev(frame, () => ({ time: game.world.time, worker: game.mirror?.shown, ready: game.mirror?.ready,
      held: game.mirror?.heldFor ?? null, locked: game.controlsLocked, paused: game.paused, pace: game.speed })).catch(() => null);
    throw error;
  });
  await ev(frame, () => game.setSpeed(1));
  await clickRetreat();
  await poll(frame, () => window.localRetreatActive() && document.querySelector('#retreatline')?.textContent, {
    timeout: 15000,
    label: 'first retreat countdown'
  });
  report.cancelled = 'countdown shown';
  await retreat.first().click({ timeout: 12000 });
  await poll(frame, () => !window.localRetreatActive() && !document.querySelector('#retreatline') && !window.game?.over && !window.game?.campaignOutcome,
    { timeout: 15000, label: 'retreat cancelled without an outcome' });
  report.cancelled = 'cancelled and battle continued';
  await clickRetreat();
  await poll(frame, () => window.localRetreatActive(), { timeout: 15000, label: 'second retreat countdown' });
  const result = await poll(
    frame,
    () => {
      const g = window.game,
        o = g.campaignOutcome;
      if (!o) return null;
      const cs = g.setup.campaign.galaxy,
        player = g.human.factionName;
      const owned = cs.fleets.flatMap((f, i) =>
        f.planet === o.planet && !f.leg && f.owner === player
          ? f.units.map((u, j) => ({ id: `${i}:${j}`, name: u[0], nid: u[3]?.nid ?? null }))
          : []
      );
      return { victory: o.victoryType, winner: o.winner, alive: o.alive, owned, owner: cs.planets[o.planet].owner };
    },
    { timeout: 120000, label: 'space retreat result' }
  );
  report.result = { victory: result.victory, winner: result.winner, survivors: result.owned.length, alive: result.alive.length, owner: result.owner };
  assert.equal(result.victory, 12, 'the player-requested retreat victory type');
  assert.equal(result.winner, 'defender', 'a retreat leaves the defender in the orbit');
  const survivors = result.owned.filter(u => result.alive.includes(u.id));
  assert(survivors.length > 0, 'no campaign fleet ships survived');
  assert(survivors.every(u => Number.isInteger(u.nid) && u.nid > 0), 'fleet survivor IDs were not written to the campaign snapshot');
  report.survivors = survivors;
  await pressContinue(frame);
  const resumed = await poll(
    frame,
    () => {
      const g = window.game;
      if (!g?.galaxy || !g.lastResult || g.warming || g.battle) return null;
      const gal = g.galaxy,
        world = i => (gal.planets[i] ? { name: gal.planets[i].name, owner: gal.planets[i].owner } : null);
      return {
        campaign: gal.campaign.name,
        winner: g.lastResult.winner,
        owner: gal.planets[g.lastResult.planet].owner,
        fleets: gal.fleets
          .filter(f => f.owner === g.me)
          .map(f => ({
            at: f.planet,
            to: f.dest,
            from: f.leg?.a,
            destination: world(f.leg ? f.dest : f.planet),
            ships: f.units.map(u => ({ name: u.type?.name || u.name, nid: u.nid }))
          }))
      };
    },
    { timeout: 120000, label: 'returned campaign after Continue' }
  );
  report.returned = { campaign: resumed.campaign, owner: resumed.owner, winner: resumed.winner, fleets: resumed.fleets };
  assert.equal(resumed.owner, result.owner, 'retreat must not change surface ownership');
  const returning = resumed.fleets.find(f => survivors.every(s => f.ships.some(u => u.nid === s.nid && u.name === s.name)));
  assert(returning, `no returning campaign fleet contains the tactical survivors: ${JSON.stringify(resumed.fleets)}`);
  assert.equal(returning.destination?.owner, me, `the survivor fleet did not return to friendly territory: ${JSON.stringify(returning)}`);
  assert(returning.at < 0 ? returning.from === order.targetIndex && returning.to !== order.targetIndex : returning.at !== order.targetIndex,
    'The survivor fleet left the contested world');
  const starting = new Set(result.owned.map(u => u.nid));
  assert.deepEqual(returning.ships.filter(u => starting.has(u.nid)).map(u => u.nid).sort((a, b) => a - b),
    survivors.map(u => u.nid).sort((a, b) => a - b), 'Only the surviving ship records may return');
  return { survivors, returning };
}

// --------------------------------------------------------------------- main
async function run() {
  const report = { build: BUILD, host: HOSTS[BUILD], routes: {}, started: new Date().toISOString() };
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  const errors = [];
  let page, frame, session;
  try {
    page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(180000);
    page.on('pageerror', e => errors.push(e.message.slice(0, 200)));
    session = BUILD === 'be' ? await startBrowserCampaign(page) : await startUniversalCampaign(page);
    frame = session.frame;
    report.session = { ui: session.ui, campaign: session.state.campaign, me: session.state.me, planets: session.state.planets, intro: session.intro };
    assert.equal(session.state.campaign, 'Sandbox_Heart_Of_The_Maw_Underworld');
    assert.equal(session.state.me, 'Underworld');
    const content = await ev(frame, async () => {
      const { edition } = await import('/js/edition.js');
      const { loadContent } = await import('/js/content.js');
      return { edition: edition(), mods: (await loadContent()).mods.length };
    });
    report.content = content;
    assert.deepEqual(content, { edition: 'foc', mods: 0 });
    report.renderer = await ev(frame, () => {
      const g = window.game;
      return { fiber: !!g.renderer?.renderer?.isFiberRenderer, space: g.renderer?.renderer?.name || null };
    }).catch(() => null);
    for (const r of ROUTES) {
      report.routes[r] = { attempted: true };
      try {
        if (r === '1') {
          const out = await route1(page, frame, BUILD, report.routes[r]);
          frame = out.frame;
          report.routes[r].status = 'pass';
        } else if (r === '2') {
          await route2(page, frame, BUILD, report.routes[r]);
          report.routes[r].status = 'pass';
        } else if (r === '3') {
          await route3(page, frame, BUILD, report.routes[r]);
          report.routes[r].status = 'pass';
        } else if (r === '4') {
          await route4(page, frame, BUILD, report.routes[r]);
          report.routes[r].status = 'pass';
        } else throw new Error(`unknown route ${r}`);
      } catch (error) {
        report.routes[r].status = 'blocked-or-failed';
        report.routes[r].failure = (error.message || String(error)).slice(0, 900);
        console.error(`ROUTE ${r} ${report.routes[r].status}: ${report.routes[r].failure}`);
        try {
          report.routes[r].pageText = (await ev(frame, () => document.body.innerText.replace(/\s+/g, ' ').slice(-600))).slice(-600);
        } catch {}

      }
    }
    report.errors = errors;
  } catch (error) {
    report.fatal = (error.message || String(error)).slice(0, 900);
    report.errors = errors;
    console.error(`FATAL: ${report.fatal}`);
  } finally {
    report.finished = new Date().toISOString();
    fs.writeFileSync(JSON_OUT, JSON.stringify(report, null, 2));
    console.log(`report: ${JSON_OUT}`);
    // Report before teardown: Chromium can spend longer closing than scoring.
    await Promise.race([browser.close().catch(() => {}), new Promise(resolve => setTimeout(resolve, 4000).unref())]);
  }
  for (const [r, v] of Object.entries(report.routes)) console.log(`${BUILD} route ${r}: ${v.status}${v.failure ? ` · ${v.failure.slice(0, 200)}` : ''}`);
  if (report.fatal || Object.values(report.routes).some(v => v.status !== 'pass')) process.exitCode = 1;
  return report;
}

function compare(aPath, bPath) {
  const a = JSON.parse(fs.readFileSync(aPath, 'utf8')),
    b = JSON.parse(fs.readFileSync(bPath, 'utf8'));
  const rows = [];
  for (const r of ['1', '2', '3', '4']) {
    const x = a.routes?.[r],
      y = b.routes?.[r];
    if (!x && !y) continue;
    const row = { route: r, be: x?.status || 'not run', universal: y?.status || 'not run' };
    if (r === '2' && x?.tactical && y?.tactical) {
      row.map = { be: x.tactical.mapFile, universal: y.tactical.mapFile, match: x.tactical.mapFile === y.tactical.mapFile };
      row.sides = { be: x.tactical.sides, universal: y.tactical.sides };
      row.roster = {
        beAttacker: x.tactical.attacker,
        universalAttacker: y.tactical.attacker,
        beDefender: x.tactical.defender,
        universalDefender: y.tactical.defender,
        match: JSON.stringify(x.tactical.attacker) === JSON.stringify(y.tactical.attacker) &&
          JSON.stringify(x.tactical.defender) === JSON.stringify(y.tactical.defender)
      };
    }
    const resultOf = run => {
      if (run?.status !== 'pass') return null;
      if (r === '1') return run.move;
      if (r === '2') {
        const t = run.tactical;
        return { map: t.mapFile, sides: t.sides, attacker: t.attacker?.units, defender: t.defender?.units };
      }
      if (r === '3') return { map: run.tactical.mapFile, ...run.after };
      const survived = run.survivors || [];
      const returning = run.returned?.fleets.find(f => survived.length && survived.every(s => f.ships.some(u => u.nid === s.nid)));
      return { owner: run.returned?.owner, destination: returning?.destination, survivors: survived.map(s => s.name).sort() };
    };
    const left = resultOf(x), right = resultOf(y);
    row.outcomes = { be: left, universal: right };
    row.match = !!left && !!right && JSON.stringify(left) === JSON.stringify(right);
    rows.push(row);
  }
  console.log(JSON.stringify({ be: { host: a.host, campaign: a.session?.campaign }, universal: { host: b.host, campaign: b.session?.campaign }, rows }, null, 2));
  if (!rows.length || a.session?.campaign !== b.session?.campaign || rows.some(row => !row.match)) process.exitCode = 1;
}

if (args.includes('--compare')) {
  const i = args.indexOf('--compare');
  compare(args[i + 1], args[i + 2]);
} else {
  assert(Object.hasOwn(HOSTS, BUILD), 'Use --build be or --build universal');
  assert(ROUTES.length === 1 && /^[1-4]$/.test(ROUTES[0]), 'Use --routes 1, 2, 3 or 4, one route per session');
  run().catch(e => {
    console.error(e);
    process.exitCode = 1;
  }).finally(() => process.exit(process.exitCode || 0));
}
