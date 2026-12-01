// Real mounted load-picker round trip in disposable Chrome storage. No server is started.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { parseArgs } = require('node:util');
const fixture = require('./campaign-continuity/fixtures/sparse-galactic-v2.json');
const host = 'http://127.0.0.1:8590/';
const prior = 'Continuity pilot: sparse v2';
const after = 'Continuity pilot: after fleet move';
const trialCampaign = 'Sandbox_Heart_Of_The_Maw_Underworld';
const slots = { [prior]: 'continuity-pilot-prior', [after]: 'continuity-pilot-after-move' };

async function main() {
  const { values } = parseArgs({ options: { offline: { type: 'boolean' }, json: { type: 'string' }, help: { type: 'boolean' } } });
  if (values.help) return console.log('Usage: node tools/check-campaign-continuity.cjs [--offline] [--json <file>]');
  const { PRIOR_SAVE, sparseGalacticSave } = await import('./campaign-continuity/galactic-prior-save.mjs');
  const report = { fixture: PRIOR_SAVE.label, offline: null, mounted: null };
  try {
    report.offline = await offline(sparseGalacticSave);
    console.log('PASS offline: sparse v2, save storage round trip, malformed and unsupported inputs.');
    if (!values.offline) report.mounted = await mounted(PRIOR_SAVE.omit);
  } finally {
    if (values.json) fs.writeFileSync(values.json, JSON.stringify(report, null, 2) + '\n');
  }
}

async function offline(sparseGalacticSave) {
  const store = new Map();
  globalThis.localStorage = {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k)
  };
  const { putSave, getSave, validate, SAVE_VERSION } = await import('../public/js/game/savegame.js');
  assert.equal(validate(fixture), null);
  const full = structuredClone(fixture);
  full.galaxy.storyFlags = { test: true };
  const { save, removed } = sparseGalacticSave(full);
  assert.equal(removed, 1);
  assert.deepEqual(save, fixture);
  assert.deepEqual(full.galaxy.storyFlags, { test: true }, 'source snapshot was not changed');
  await putSave(save, 'continuity-offline');
  assert.deepEqual(await getSave('continuity-offline'), save);
  const key = [...store.keys()].find(k => k.endsWith(':continuity-offline'));
  assert(key);
  store.set(key, '{"format":');
  assert.equal(await getSave('continuity-offline'), null);
  assert.equal(await getSave('absent'), null);
  assert.match(validate({ ...save, format: 'other' }), /not a save file/i);
  assert.match(validate({ ...save, version: SAVE_VERSION + 1 }), /newer version/i);
  assert.match(validate({ ...save, galaxy: {} }), /incomplete/i);
  return 'pass';
}

async function mounted(omit) {
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(45000);
    const ui = page.frameLocator('#game');
    const control = id => ui.locator(`[data-id="${id}"]:visible`);
    const playable = async (restored = false) => {
      const end = Date.now() + 90000;
      while (Date.now() < end) {
        const f = page.frames().find(fr => fr.parentFrame() === page.mainFrame());
        if (
          f &&
          (await f
            .evaluate(
              restore => !!(window.game?.galaxy?.planets?.length && game.ui && !game.warming && (!restore || game.setup.restore)),
              restored
            )
            .catch(() => false))
        )
          return f;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      throw Error('Mounted campaign did not become ready');
    };
    const reopen = async name => {
      await page.goto(host);
      await control('CHOOSE_CAMPAIGN').click();
      await ui
        .locator('.checkpoint-rows')
        .getByRole('button', { name: new RegExp(name) })
        .click();
      return playable(true);
    };
    await page.goto(host);
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_CUSTOM_CAMPAIGN_BUTTON']) await control(id).click();
    const board = ui.locator('.uc-atlas');
    await board.locator('.uc-map-choice[aria-pressed="true"]').waitFor();
    await board.getByRole('button', { name: 'Start campaign' }).click();
    let frame = await playable();
    const opening = await frame.evaluate(
      async ({ omit, name, slot, campaign }) => {
        if (game.galaxy.campaign.name !== campaign)
          throw Error(`Expected ${campaign}; mounted chooser launched ${game.galaxy.campaign.name}`);
        const { snapshot, putSave, validate } = await import('/js/game/savegame.js');
        game.storyDialog?.close();
        game.setUserPaused(true);
        const save = snapshot(game, name);
        let removed = 0;
        const drop = (record, keys) => {
          for (const key of keys)
            if (Object.hasOwn(record, key)) {
              removed++;
              delete record[key];
            }
        };
        drop(save.galaxy, omit.galaxy);
        for (const p of save.galaxy.planets) drop(p, omit.planets);
        for (const p of save.galaxy.players) drop(p, omit.players);
        const reason = validate(save);
        if (reason) throw Error(reason);
        await putSave(save, slot);
        return { removed, campaign: game.galaxy.campaign.name, faction: game.me };
      },
      { omit, name: prior, slot: slots[prior], campaign: trialCampaign }
    );
    assert(opening.removed > 0, 'fixture must actually omit fields');
    const start = await frame.evaluate(signature);
    frame = await reopen(prior);
    assert.deepEqual(await frame.evaluate(signature), start, 'fleets, ownership and credits must match on the live resumed campaign');
    console.log(`PASS mounted: loaded sparse v2 through Choose campaign (${opening.removed} fields absent).`);

    const move = await frame.evaluate(() => {
      const g = game.galaxy;
      const units = f =>
        f.units
          .filter(u => !u.dead)
          .map(u => u.type.name)
          .sort();
      const candidates = [];
      for (const f of g.fleets) {
        if (f.owner !== game.me || f.leg || !units(f).length) continue;
        for (const p of g.planets) {
          if (
            p.index === f.planet ||
            p.owner !== game.me ||
            p.destroyed ||
            p.background ||
            g.fleets.some(other => other.planet === p.index && other.owner !== game.me && units(other).length)
          )
            continue;
          candidates.push({ f, p, d: Math.hypot(p.pos[0] - g.planets[f.planet].pos[0], p.pos[1] - g.planets[f.planet].pos[1]) });
        }
      }
      candidates.sort((a, b) => Number(units(a.f).length < 2) - Number(units(b.f).length < 2) || a.d - b.d);
      game.storyDialog?.close();
      for (const { f, p } of candidates) {
        const from = g.planets[f.planet].name;
        if (!game.moveFleet(f, p.index)) continue;
        game.setUserPaused(false);
        game.setFastForward(true);
        window.continuityPilotFleet = f;
        return { from, to: p.name, index: p.index, owner: f.owner, units: units(f) };
      }
      throw Error('No legal move to a friendly, uncontested world');
    });
    assert.notEqual(move.from, move.to);
    await frame.waitForFunction(
      index => {
        const fleet = window.continuityPilotFleet;
        if (game.pendingBattle?.request || game.over) throw Error('Campaign interrupted the fleet move');
        if (fleet.planet !== index || fleet.leg) return false;
        game.setUserPaused(true);
        game.setFastForward(false);
        return true;
      },
      move.index,
      { timeout: 90000 }
    );
    await frame.evaluate(
      async ({ name, slot }) => {
        const { snapshot, putSave } = await import('/js/game/savegame.js');
        await putSave(snapshot(game, name), slot);
      },
      { name: after, slot: slots[after] }
    );
    const moved = await frame.evaluate(signature);
    assert(
      moved.fleets.some(
        ([owner, index, units]) => owner === move.owner && index === move.index && JSON.stringify(move.units) === JSON.stringify(units)
      )
    );
    frame = await reopen(after);
    assert.deepEqual(
      await frame.evaluate(signature),
      moved,
      'post-move fleet locations, owners, units and credits must survive the second UI load'
    );
    const credits = moved.credits.find(([faction]) => faction === move.owner)?.[1];
    assert(Number.isFinite(credits));
    console.log(`PASS mounted: ${move.from} → ${move.to}; ${move.owner} fleet and ${credits} credits persist after save/reload.`);

    const unreadable = await frame.evaluate(async () => {
      const { getSave, putSave, deleteSave, snapshot } = await import('/js/game/savegame.js');
      const { expansion } = await import('/js/edition.js');
      const id = 'continuity-pilot-unreadable',
        suffix = expansion() ? '' : '-eaw';
      await putSave(snapshot(game, id), id);
      if (!(await getSave(id))) throw Error('Corruption probe could not write an intact save');
      try {
        const root = await navigator.storage?.getDirectory?.().catch(() => null);
        const folder = await root?.getDirectoryHandle('saves' + suffix).catch(() => null);
        const file = await folder?.getFileHandle(id + '.json').catch(() => null);
        if (file) {
          const writer = await file.createWritable();
          await writer.write('{"format":');
          await writer.close();
        } else {
          const key = `swr-save${suffix}:${id}`;
          if (!localStorage.getItem(key)) throw Error('Could not identify which store holds the pilot slot');
          localStorage.setItem(key, '{"format":');
        }
        if ((await getSave(id)) !== null) throw Error('Truncated save should not be returned');
        return file ? 'OPFS' : 'localStorage';
      } finally {
        await deleteSave(id);
      }
    });
    console.log(`PASS mounted: truncated checkpoint ignored (${unreadable}).`);
    await frame.evaluate(async slots => {
      const { getSave, deleteSave } = await import('/js/game/savegame.js');
      for (const slot of slots) {
        await deleteSave(slot);
        if (await getSave(slot)) throw Error(`Pilot slot not removed: ${slot}`);
      }
    }, Object.values(slots));
    return { ...opening, move, credits, unreadable, route: 'Choose campaign (two actual reloads)', storage: 'disposable Chrome profile' };
  } finally {
    await browser.close();
  }
}

function signature() {
  const { galaxy } = game;
  return {
    fleets: galaxy.fleets
      .map(f => [
        f.owner,
        f.planet,
        f.units
          .filter(u => !u.dead)
          .map(u => u.type.name)
          .sort()
      ])
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    planets: galaxy.planets.map(p => [p.name, p.owner]),
    credits: galaxy.players.map(p => [p.faction, p.credits])
  };
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
