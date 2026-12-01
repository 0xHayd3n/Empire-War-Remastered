// Sample real tactical combat in the installed Universal profiles. No Steam files
// or user profiles are changed. This is not an exhaustive per-weapon playthrough.
const assert = require('node:assert/strict');
const { mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { parseArgs } = require('node:util');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');

const { landProbe } = require('./probe-land-weapon-feedback.cjs');
const timeout = 90000;
const base = 'http://127.0.0.1:8590/';
const child = page => page.frames().find(frame => frame.parentFrame() === page.mainFrame());

async function launch(page, { id, edition, domain, playsetUrl }) {
  await page.addInitScript(({ edition, domain }) => {
    if (location.pathname !== '/play.html') return;
    if (edition === 'eaw') localStorage.setItem('swr.game', 'eaw');
    const url = new URL(location.href);
    // Land startup also settles Lua reinforcements; do not skip it. Several
    // Workshop default companies only deploy their armed members through Lua.
    if (domain === 'space') url.searchParams.set('nowarm', '');
    url.searchParams.set('preload', '96');
    history.replaceState(history.state, '', url);
  }, { edition, domain });
  if (playsetUrl) return launchPlayset(page, playsetUrl, domain);
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout });
  const ui = page.frameLocator('#game');
  const button = name => ui.locator(`[data-id="${name}"]:visible`).first();
  await button('TITLE_PLAY').waitFor({ timeout });
  if (id) {
    await child(page).evaluate(id => {
      const host = document.querySelector('meta[name="swr-universal"]').content;
      parent.postMessage({ kind: 'universal-select', id, mode: 'instant' }, host);
    }, id);
  } else {
    await button('TITLE_PLAY').click({ timeout });
    await button('IDC_INSTANT_BATTLE_BUTTON').click({ timeout });
  }
  const source = id || 'stock', board = ui.locator(`.op-setup[data-profile="${source}"]`);
  const search = board.getByRole('searchbox', { name: 'Search battlefields' });
  const remakeLand = id === '1770851727' && domain === 'land';
  const file = remakeLand ? '[data-file="L FRONTLINE MOS ALAMOS.TED" i]' : '[data-file]';
  const leaf = board.locator(`[data-source="${source}"][data-domain="${domain}"]${file}`).first();
  for (const term of [...(domain === 'land' ? ['Tatooine', 'Yavin'] : ['Kuat', 'Abregado']), domain]) {
    await search.fill(term, { timeout });
    if (await leaf.waitFor({ timeout: 3500 }).then(() => true, () => false)) break;
  }
  if (!await leaf.isVisible()) return { blocked: `No ${domain} battle found in the setup board` };
  const map = await leaf.getAttribute('data-file');
  await leaf.click({ timeout });
  const frame = child(page);
  let factions;
  if (domain === 'land') {
    await board.getByRole('tab', { name: 'Forces', exact: true }).click({ timeout });
    const fields = board.locator('.op-fields select:not([aria-label])');
    const selects = [fields.nth(0), fields.nth(1)];
    if (remakeLand) {
      // The standalone Remake path must start with its own defaults, with no
      // synthetic draft or post-launch unit injection to hide a setup bug.
      factions = [`UXF_${id}__Empire`, `UXF_${id}__Rebel`];
      assert.deepEqual(await fields.evaluateAll(nodes => nodes.map(node => node.value)), factions, 'Remake land defaults');
      for (const label of ['Your company', 'Opponent company']) {
        const company = board.getByLabel(label, { exact: true });
        await company.locator('option').nth(1).waitFor({ state: 'attached', timeout });
        assert(await company.isVisible(), `Missing ${label} selector`);
      }
    } else {
      const options = await selects[0].evaluate(select => [...select.options].map(o => o.value));
      factions = await frame.evaluate(nativeSides, { values: options, domain });
      if (!factions) return { blocked: 'This profile has no two selectable native factions with land companies', map };
      for (let i = 0; i < factions.length; i++) await selects[i].selectOption(factions[i], { timeout });
    }
  }
  const go = board.locator('.op-go:enabled');
  if (!await go.waitFor({ timeout: 12000 }).then(() => true, () => false))
    return { blocked: (await board.locator('.op-status').innerText()).trim() || 'Start Battle did not enable', map, factions };
  await go.click({ timeout });
  await waitBattle(frame, domain);
  return { frame, map, factions };
}

async function nativeSides({ values, domain } = {}) {
  const { skirmishFactions } = await import('/js/gamedata.js');
  const { groundForces } = await import('/js/game/planetbattle.js');
  const { instantRoster } = await import('/js/game/instantbattle.js');
  const allowed = values || skirmishFactions();
  const eligible = allowed.filter(faction => domain === 'space' ? instantRoster(faction).length : groundForces(faction).length);
  const empire = eligible.find(f => /^Empire$/i.test(f)), rebel = eligible.find(f => /^Rebel$/i.test(f));
  if (empire && rebel) return [empire, rebel];
  return eligible.length >= 2 ? eligible.slice(0, 2) : null;
}

async function waitBattle(frame, domain) {
  await frame.waitForFunction(domain => {
    const g = window.game;
    return g?.setup?.mode === domain && g.world?.time > 0.8 && g.world.units?.length && !g.warming && !document.querySelector('.battle-plate');
  }, domain, { timeout });
  if (domain === 'land') await frame.waitForFunction(() => {
    const g = window.game, w = g.world;
    // Verify only after a scripted company has had a chance to deploy. Do
    // not treat its unarmed carrier or a neutral map unit as the army.
    const combat = w.units.filter(u => !u.dead && !u.structure && !u.inside && !u.flies && !u.untargetable && u.side >= 0 && u.side < w.playerSides);
    const eligible = u => u.weapon?.speed > 0 && u.range > 0 && (u.minRange || 0) < 150 &&
      ['', 'DEFAULT', 'LASER'].includes(u.weapon.proj.str('Projectile_Category').trim().toUpperCase());
    return combat.some(u => eligible(u) && combat.some(v => (v.weapon || v.guns?.length) && !w.ally(u.side, v.side))) || g.over || w.time >= 12;
  }, null, { timeout: 20000 }).catch(error => {
    if (error.name !== 'TimeoutError') throw error;
  });
}

// Ordered playsets already own their merged VFS and native title/skirmish UI.
// Use that UI; an alternate primary profile would discard the override stack.
async function launchPlayset(page, url, domain) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
  const frame = page.mainFrame();
  const button = name => page.locator(`[data-id="${name}"]:visible`).first();
  await button('TITLE_PLAY').waitFor({ timeout });
  const choice = await frame.evaluate(async domain => {
    const maps = await (await import('/js/ted.js')).skirmishMaps();
    const exact = domain === 'land' ? '_MP_LAND_TATOOINE.TED' : '_MP_SPACE_KUAT.TED';
    const named = list => list.find(name => name.toUpperCase() === exact);
    const map = named(maps[domain]) || named(maps.custom[domain]) || maps[domain][0] || maps.custom[domain][0];
    return { map, custom: maps.custom[domain].includes(map) };
  }, domain);
  const { map } = choice, factions = await frame.evaluate(nativeSides, { domain });
  if (!map || !factions) return { blocked: !map ? 'No eligible skirmish map' : `No two native factions field a ${domain} force`, map };
  if (domain === 'space') {
    await frame.evaluate(async ({ map, factions }) => {
      const { instantRoster, INSTANT_BUDGET_MAX: budget } = await import('/js/game/instantbattle.js');
      const players = factions.map((faction, team) => ({ faction, team, kind: team ? 'medium' : 'you', budget,
        army: instantRoster(faction).filter(r => !r.hero && r.cls >= 2).slice(0, 3).map(r => r.name) }));
      localStorage.setItem('swr-instant-setup', JSON.stringify({ mapFile: map, turn: 0, fog: false, budget, players }));
    }, { map, factions });
    for (const id of ['TITLE_PLAY', 'IDC_INSTANT_BATTLE_BUTTON']) await button(id).click({ timeout });
    await page.locator('.ib-go:visible').click({ timeout });
  } else {
    await frame.evaluate(({ domain, map, custom, factions }) => {
      localStorage.setItem('swr-skirmish-setup', JSON.stringify({ mode: domain, mapFile: map, custom, fog: false, teamFactions: factions,
        slots: [{ kind: 'you', team: 0, skirmishFaction: factions[0] }, { kind: 'medium', team: 1, skirmishFaction: factions[1] }] }));
    }, { domain, ...choice, factions });
    for (const id of ['TITLE_PLAY', 'IDC_MAIN_MENU_SINGLE_PLAYER_GAMES', 'IDC_SKIRMISH_GAMES_BUTTON', 'IDC_SKIRMISH_START_GAME_BUTTON'])
      await button(id).click({ timeout });
  }
  await waitBattle(frame, domain);
  return { frame, map, factions };
}

// Inventory every mounted projectile definition and declared event name. A
// registered event is not proof of a decodable clip. No empty field is an
// error: effects can deliberately be absent, or specified by the weapon.
async function catalog() {
  const { db } = await import('/js/gamedata.js');
  const { loadContent } = await import('/js/content.js');
  const { edition } = await import('/js/edition.js');
  const { findFiles } = await import('/js/vfs.js');
  const content = await loadContent();
  const paths = await findFiles('\\.(?:alo|wav|mp3|ogg)$');
  const full = new Set(paths.map(name => name.replaceAll('\\', '/').toUpperCase()));
  const leaf = new Set([...full].map(name => name.split('/').pop()));
  const effects = ['Projectile_Object_Creation_Particle', 'Projectile_Object_Detonation_Particle', 'Projectile_Ground_Detonation_Particle', 'Projectile_Lifetime_Detonation_Particle', 'Projectile_Absorbed_By_Shields_Particle'];
  const cues = ['SFXEvent_Fire', 'Projectile_SFXEvent_Detonate', 'Projectile_SFXEvent_Detonate_Reduced_By_Armor'];
  const unresolved = [], categories = {}, projectiles = new Set(), missingSamples = new Map();
  const model = (p, field, file) => {
    if (!file || /^(none|null|notset)$/i.test(file)) return;
    const name = file.replaceAll('\\', '/').toUpperCase().split('/').pop();
    if (!leaf.has(/\.ALO$/i.test(name) ? name : name + '.ALO')) unresolved.push([p, field, file]);
  };
  const audio = (p, field, string) => {
    if (!string || /^(none|null|notset)$/i.test(string)) return;
    const event = db.sfx.get(string.toUpperCase());
    if (!event) unresolved.push([p, field, string]);
    else if (!event.bool('Localize')) for (const sample of event.list('Samples')) {
      const path = sample.replaceAll('\\', '/').toUpperCase();
      if (!full.has(path) && !leaf.has(path.split('/').pop())) missingSamples.set(sample, event.name);
    }
  };
  for (const t of db.types.values()) {
    if (t.tag.toUpperCase() === 'PROJECTILE' || t.has('Projectile_Category') || t.has('Projectile_Damage')) projectiles.add(t);
    for (const name of t.list('Projectile_Types')) {
      const p = db.type(name);
      if (p) projectiles.add(p);
      else unresolved.push([t.name, 'Projectile_Types', name]);
    }
  }
  for (const h of db.hardpoints.values()) {
    const name = h.str('Fire_Projectile_Type').trim();
    if (!name || /^(none|null|notset)$/i.test(name)) continue;
    const p = db.type(name);
    if (p) projectiles.add(p);
    else unresolved.push([h.name, 'Fire_Projectile_Type', name]);
    audio(h.name, 'Fire_SFXEvent', h.str('Fire_SFXEvent').trim());
  }
  for (const p of projectiles) {
    const category = p.str('Projectile_Category').trim().toUpperCase() || 'DEFAULT';
    categories[category] = (categories[category] || 0) + 1;
    for (const field of ['Land_Model_Name', 'Space_Model_Name']) model(p.name, field, p.str(field).trim());
    for (const field of effects) {
      const name = p.str(field).trim(), type = db.type(name);
      model(p.name, field, type ? type.str('Land_Model_Name') || type.str('Space_Model_Name') : name);
    }
    for (const field of cues) audio(p.name, field, p.str(field).trim());
  }
  return { edition: edition(), order: content.mods.map(m => m.workshop).reverse(), revisions: content.mods.map(m => [m.workshop, m.packRevision || m.version || null]),
    map: game.setup.mapFile, categories, projectileDefinitions: projectiles.size, unresolved, missingSamples: [...missingSamples] };
}

async function spaceProbe() {
  const { execute } = await import('/js/game/commands.js');
  const { seedSim } = await import('/js/game/simrandom.js');
  const { db } = await import('/js/gamedata.js');
  const { edition } = await import('/js/edition.js');
  const g = game, w = g.world, view = g.renderer, audio = g.audio;
  if (g.cine.on) g.cine.stop();
  g.paused = true;
  g.settle();
  g.midStep = false;
  w.aiSuspended = true;
  w.fog = false;
  const sides = [g.human, w.players.find(p => p.id >= 0 && p.team !== g.human.team)];
  const picked = sides.map(player => w.units.find(u => !u.dead && !u.isFighter && u.isMobile && u.hasWeapons && u.targetableUnit && u.player === player));
  if (!picked.every(Boolean)) return { blocked: 'Opening roster does not contain two armed mobile ships' };
  const types = edition() === 'eaw' ? ['Star_Destroyer', 'Calamari_Cruiser'].map(n => db.type(n)) : picked.map(u => u.type);
  if (types.some(t => !t)) return { blocked: 'Pinned EaW ship is unavailable' };
  const gap = Math.max(950, Math.ceil((picked[0].visualRadius + picked[1].visualRadius) * 1.45));
  for (const u of [...w.units]) w.removeUnit(u);
  for (const q of w.squads) q.dead = true;
  w.units.length = w.squads.length = w.projectiles.length = w.respawns.length = 0;
  for (const team of w.teams) team.station = null;
  const x = (w.min.x + w.max.x) * .5, y = (w.min.y + w.max.y) * .5;
  const seed = 20261201;
  seedSim(seed);
  w.time = 10;
  const ships = types.map((type, i) => w.spawn(type, sides[i], x + (i ? gap : -gap) * .5, y, i ? Math.PI : 0));
  Object.assign(view.rig, { x, y, dist: Math.max(1400, gap * 2.5), yaw: 0 });
  await new Promise(requestAnimationFrame);
  const shots = new Map(), hits = new Map(), cues = new Set(), decoded = new Set(), rendered = new Set();
  const launch = w.launch, strike = w.shotStruck, play = audio.play;
  let weapon = false, impact = null;
  w.launch = function (p, ...args) {
    const accepted = launch.call(this, p, ...args);
    if (accepted === true) shots.set(p.name, p.str('Projectile_Category') || 'DEFAULT');
    return accepted;
  };
  w.shotStruck = function (p, ...args) {
    const cue = (p.def.str('Projectile_SFXEvent_Detonate').trim() || p.def.str('Projectile_SFXEvent_Detonate_Reduced_By_Armor').trim()).toUpperCase();
    const data = hits.get(p.def.name) || { count: 0, fx: [], declaredCue: cue, registered: db.sfx.has(cue), requested: false };
    hits.set(p.def.name, data);
    data.count++;
    impact = data;
    try { return strike.call(this, p, ...args); }
    finally { impact = null; }
  };
  // Count actual weapon/impact playback, not an unrelated engine loop or VO.
  const originals = new Map();
  for (const method of ['fireHardpoint', 'updateTurret', 'fireFighter']) if (typeof w[method] === 'function') {
    const original = w[method];
    originals.set(method, original);
    w[method] = function (...args) {
      weapon = true;
      try { return original.apply(this, args); } finally { weapon = false; }
    };
  }
  const impactDecoded = new Set();
  audio.play = function (name, x, ...args) {
    if ((weapon || impact) && x !== undefined && name?.trim()) {
      const key = name.trim().toUpperCase();
      if (weapon) cues.add(key);
      if (impact?.declaredCue === key) impact.requested = true;
    }
    return play.call(this, name, x, ...args);
  };
  const fxRestore = [];
  for (const key of ['shieldHit', 'hit']) {
    const orig = w.fx[key];
    if (!orig) continue;
    w.fx[key] = function (...args) {
      if (impact) {
        const file = args[4] || key;
        if (!impact.fx.includes(file)) impact.fx.push(file);
      }
      return orig.apply(this, args);
    };
    fxRestore.push(() => { w.fx[key] = orig; });
  }
  const pool = u => (u.health || 0) + (u.shield || 0) + u.hardpoints.reduce((sum, h) => sum + Math.max(0, h.health || 0), 0);
  const initial = ships.map(u => ({ type: u.type.name, x: u.x, y: u.y, heading: u.heading, health: pool(u) }));
  try {
    for (const [i, ship] of ships.entries()) execute(w, sides[i], { c: 'attack', u: [ship.id], t: ships[1 - i].id });
    for (let j = 0; j < 30; j++) {
      for (let i = 0; i < 10; i++) w.update(1 / 30);
      await new Promise(requestAnimationFrame);
      for (const [key, label] of [['pills', 'bolt'], ['kites', 'kite'], ['missileHeads', 'missile head']])
        if (view[key]?.mesh.geometry.instanceCount > 0) rendered.add(label);
      if (view.shotModels.pools.some(p => p.im.visible && p.im.count > 0)) rendered.add('model');
      if (w.projectiles.some(p => p.fxs?.length)) rendered.add('attached effect');
      for (const [key, instances] of audio.instances) {
        if (![...instances].some(s => s.source?.buffer && s.gain?.gain.value > 0)) continue;
        const name = key.toUpperCase();
        if (cues.has(name)) decoded.add(key);
        if ([...hits.values()].some(h => h.requested && h.declaredCue === name)) impactDecoded.add(key);
      }
    }
  } finally {
    w.launch = launch; w.shotStruck = strike; audio.play = play;
    for (const [k, f] of originals) w[k] = f;
    for (const restore of fxRestore) restore();
  }
  return { seed, initial, renderer: view.renderer.isFiberRenderer ? 'fiber' : view.gpu ? 'webgpu' : 'webgl', damage: ships.map((u, i) => Math.max(0, initial[i].health - pool(u))),
    shots: [...shots], hits: [...hits], visualBatches: [...rendered], weaponCues: [...cues], decoded: [...decoded], impactDecoded: [...impactDecoded], audioState: audio.ctx?.state };
}

async function main() {
  const { values: opt } = parseArgs({ options: { only: { type: 'string' }, domain: { type: 'string' }, jobs: { type: 'string', default: '2' }, 'saved-stacks': { type: 'boolean' } } });
  const selections = opt.only?.split(',');
  assert(!opt.domain || ['land', 'space'].includes(opt.domain));
  const { primaries } = await import('./universal-library.mjs');
  const response = await fetch('http://127.0.0.1:8591/api/title-workshop/catalog');
  assert(response.ok, 'Mounted Workshop catalog is unavailable');
  const installed = await response.json();
  const mounts = [
    { key: 'foc', name: 'Forces of Corruption', edition: 'foc' }, { key: 'eaw', name: 'Empire at War', edition: 'eaw' },
    ...[...primaries].filter(([id]) => installed.mods.some(m => m.id === id && m.installed && !m.duplicate)).map(([id, name]) => ({ key: id, id, name, edition: 'foc', order: [id] })),
    ...(opt['saved-stacks'] ? installed.collections.filter(c => c.order.length > 1).map(c => ({ key: `stack-${c.primary}`, name: c.name, stack: true, edition: 'foc', order: c.order, problem: c.problem })) : [])
  ].filter(m => !selections || selections.includes(m.key));
  if (selections) for (const key of selections) assert(mounts.some(m => m.key === key), `Unavailable requested profile: ${key}`);
  const stackOptions = opt['saved-stacks'] ? {
    startGame: (await import('../server.mjs')).startGame,
    library: (await import('./workshop-library.mjs')).readLibrary()
  } : null;
  assert(mounts.length > 0, 'No selected mounted profiles');
  const domains = opt.domain ? [opt.domain] : ['space', 'land'];
  const rows = mounts.flatMap(m => domains.map(domain => ({ ...m, domain, status: 'NOT RUN' })));
  const output = join(mkdtempSync(join(tmpdir(), 'ew-projectiles-')), 'report.json');
  const save = () => writeFileSync(output, JSON.stringify({ renderer: 'fiber', rows }, null, 2) + '\n');
  save();
  console.log('Report:', output);
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
  try {
    let next = 0;
    const jobs = Number(opt.jobs);
    assert(Number.isInteger(jobs) && jobs >= 1 && jobs <= 4);
    await Promise.all(Array.from({ length: jobs }, async () => {
      while (next < rows.length) {
        const row = rows[next++];
        let context, server;
        try {
          row.route = row.stack ? `isolated ordered playset / ${row.domain === 'land' ? 'Skirmish' : 'Instant Battle'}` : 'mounted Universal / Instant Battle';
          if (row.stack) {
            const { library, startGame } = stackOptions;
            if (row.problem || !library.game || !row.order.every(id => library.items.has(id) && !library.ambiguous.has(id))) {
              row.status = 'BLOCKED'; row.reason = row.problem || 'Missing or ambiguous installed sources'; continue;
            }
            server = await startGame(library.game, row.order.slice().reverse().map(id => library.items.get(id).folder), { port: 0, universalPlayset: true });
          }
          context = await browser.newContext({ viewport: { width: 840, height: 560 }, serviceWorkers: 'block' });
          if (!row.stack) await useCheckout(context, { fiber: true });
          const page = await context.newPage(), errors = [];
          page.on('pageerror', e => errors.push(e.message));
          page.on('console', msg => { if (/Shader Error|GL_INVALID|WebGL: INVALID_/.test(msg.text())) errors.push(msg.text().slice(0, 400)); });
          console.log('START', row.key, row.domain);
          const { frame, map, blocked, factions } = await launch(page, { ...row, playsetUrl: server?.url });
          row.map = map;
          row.factions = factions;
          if (blocked) { row.status = 'BLOCKED'; row.reason = blocked; continue; }
          await frame.evaluate(() => { game.paused = true; });
          row.catalog = await frame.evaluate(catalog);
          assert.equal(row.catalog.edition, row.edition);
          assert.deepEqual(row.catalog.order, row.order || []);
          assert.equal(row.catalog.map.toUpperCase(), map.toUpperCase());
          if (factions) assert.deepEqual(await frame.evaluate(() => game.setup.teamFactions.slice(0, 2)), factions, 'Mounted battle factions');
          if (row.id === '1770851727' && row.domain === 'land') {
            row.detachments = await frame.evaluate(() => ({
              sources: game.setup.skirmishRosters,
              companies: game.setup.instant.groundArmies,
              units: [0, 1].map(side => [...new Set(game.world.units.filter(u => u.side === side && !u.dead).map(u => u.type.name))])
            }));
            const [{ revision }] = row.detachments.sources;
            assert.match(revision, /^[a-f0-9]{64}$/);
            assert.deepEqual(row.detachments.sources, ['Empire', 'Rebel'].map(faction => ({ profile: row.id, revision, faction })));
            assert.equal(revision, row.catalog.revisions[0][1], 'Detachment and mounted host revisions differ');
            for (const [side, faction] of factions.entries()) {
              const companies = row.detachments.companies[side], units = row.detachments.units[side];
              assert(companies.length && companies.every(name => name.startsWith(faction + '__GROUP__')), `Wrong opening companies for ${faction}`);
              assert(units.length && units.every(name => name.startsWith(faction + '__')), `Wrong fielded units for ${faction}`);
            }
          }
          row.renderer = await frame.evaluate(() => {
            const g = game, r = g.setup.mode === 'land' ? g.gpuOn ? g.gpu : g.renderer : g.renderer.renderer;
            return r?.isFiberRenderer && r.fiberFrames > 0 ? 'fiber' : r?.device ? 'webgpu' : r?.isWebGLRenderer ? 'webgl' : 'unknown';
          });
          assert.equal(row.renderer, 'fiber');
          row.probe = row.domain === 'space' ? await frame.evaluate(spaceProbe) : await frame.evaluate(landProbe,
            row.id === '1770851727' ? { gap: 75 } : ['3417277973', '1397421866', '3387971722'].includes(row.id) ? { gap: 55 } : undefined);
          if (row.probe.blocked) {
            if (row.domain === 'land') row.opening = await frame.evaluate(() => {
              const w = game.world;
              return { ended: !!game.over, victorySide: w.winner ?? null, time: w.time,
                sides: game.factions.slice(0, w.playerSides).map((faction, side) => ({ faction, ordered: game.setup.instant?.groundArmies?.[side],
                  live: [...new Set(w.units.filter(u => !u.dead && !u.structure && u.side === side).map(u => `${u.type.name}:${u.weapon?.proj?.name || u.guns?.map(gun => gun.proj?.name).join('/') || 'unarmed'}`))] })) };
            });
            row.status = 'BLOCKED'; row.reason = row.probe.blocked; continue;
          }
          assert.deepEqual(errors, []);
          if (row.domain === 'space') {
            const p = row.probe;
            assert(p.renderer === 'fiber' && p.shots.length && p.hits.some(([, h]) => h.fx.length) && p.damage.some(d => d > 0), 'Missing Fiber projectiles, impact FX or damage');
            assert(p.visualBatches.length, 'No visible projectile batches');
            assert(p.audioState === 'running' && p.decoded.length, 'No decoded weapon cue with positive gain');
            const skipped = p.hits.filter(([, h]) => h.registered && !h.requested);
            assert(!skipped.length, `Registered impact cue was never requested: ${skipped.map(([name, h]) => `${name}/${h.declaredCue}`).join(', ')}`);
            if (p.hits.some(([, h]) => h.registered)) assert(p.impactDecoded.length, 'No registered space impact cue decoded');
          } else {
            const c = row.probe.checks;
            assert(c?.projectilesInFlight && c.targetDamaged && c.impactObserved, 'No projectile damage or impact through the land order path');
            assert(c.shotVisible && c.fireCueDecodedWithGain, 'No visible shot or decoded firing cue on land');
            const { peakBatchInstances, peakLiveObjects } = row.probe.visible;
            assert(peakBatchInstances || peakLiveObjects, 'No land projectile presentation batch or object');
            const impacts = row.probe.audio.calls.filter(call => call.phase === 'detonate' && call.samples > 0);
            if (impacts.length || row.id === '1770851727') assert(impacts.some(call => call.decoded), 'No registered land impact cue decoded');
          }
          row.status = 'PASS';
        } catch (e) {
          row.status = e.code === 'ERR_ASSERTION' ? 'FAIL' : 'NOT VERIFIED';
          row.reason = e.message.split('Call log:')[0].trim().slice(0, 500);
        } finally {
          await context?.close();
          await server?.close();
          console.log(row.status, row.key, row.domain, row.map || '', row.reason || '');
          save();
        }
      }
    }));
  } finally { await browser.close(); }
  if (rows.some(r => r.status !== 'PASS')) process.exitCode = 1;
}

if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
module.exports = { launch, catalog, spaceProbe };
