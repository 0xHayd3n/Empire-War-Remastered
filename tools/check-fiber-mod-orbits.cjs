// Mounted Nightly check: the plain Universal URL keeps the cinematic orbital
// composition on Kuat in both stock editions and each primary Workshop pack. The authored map
// picks the branch — a modeled body draws the planet path, a map without one
// keeps the catalog sky — and either branch must produce a visible image.
//
// The roster comes from the frame parent host's `universal-select` message with
// `mode: 'instant'`, so each case launches with that pack's own native roster
// exactly as a player would. Only the checkout client is substituted on the
// mounted server (tools/use-checkout-universal.cjs); the game, its assets and
// the Workshop packs stay the mounted ones.
//
// Everything here is read-only. Screenshots are written to a fresh OS temp
// directory; no save, profile, Steam or repository file is touched.
//
//   node tools/check-fiber-mod-orbits.cjs                 # 8590 mounted Nightly
//   FIBER_MOD_BASE_URL=http://127.0.0.1:9380/ node tools/check-fiber-mod-orbits.cjs
//   node tools/check-fiber-mod-orbits.cjs --only 1976399102
const assert = require('node:assert/strict');
const { mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { parseArgs } = require('node:util');
const { launchBrave } = require('./brave-browser.cjs');
const { PNG } = require('pngjs');
const { useCheckout } = require('./use-checkout-universal.cjs');

const FOTR_KUAT = '_mod_space_kuat_oceanforest_01_low_shipyard_ring_an.ted';
const { values: opt } = require.main === module
  ? parseArgs({ options: { only: { type: 'string' }, distant: { type: 'boolean' }, bounce: { type: 'boolean' } } })
  : { values: {} };
// A mounted server is the default. The checkout server (9380) is allowed only
// when asked for explicitly, and then no client substitution happens.
const base = process.env.FIBER_MOD_BASE_URL || process.env.FIBER_BASE_URL || '';
const plain = new URL(base || 'http://127.0.0.1:8590/');
assert(
  ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(plain.hostname),
  'FIBER_MOD_BASE_URL must point at the local mounted Nightly or a local checkout server'
);
assert.equal(plain.search + plain.hash, '', 'The plain URL carries no renderer override');
const timeout = 120000;

class Blocked extends Error {}

// The composited canvas is the only honest witness that something was drawn:
// preserveDrawingBuffer is off, so a pixel read from the page would be empty.
function imageStats(buffer) {
  const png = PNG.sync.read(buffer);
  const seen = new Set();
  let sampled = 0,
    sum = 0,
    sumSq = 0,
    sky = 0,
    greenSky = 0;
  for (let y = 0; y < png.height; y += 3)
    for (let x = 0; x < png.width; x += 3) {
      const i = (png.width * y + x) << 2,
        r = png.data[i],
        g = png.data[i + 1],
        b = png.data[i + 2],
        luma = (r * 299 + g * 587 + b * 114) / 1000;
      sampled++;
      sum += luma;
      sumSq += luma * luma;
      seen.add(((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2));
      // Left of the shipyard, above the HUD and away from the planet's limb.
      if (x >= png.width * 0.14 && x < png.width * 0.34 && y >= png.height * 0.215 && y < png.height * 0.46) {
        sky++;
        if (g > 28 && g - r > 20 && g - b > 20) greenSky++;
      }
    }
  const mean = sum / sampled,
    variance = Math.max(0, sumSq / sampled - mean * mean);
  return {
    width: png.width,
    height: png.height,
    sampled,
    colors: seen.size,
    mean: +mean.toFixed(2),
    stdDev: +Math.sqrt(variance).toFixed(2),
    greenSkyShare: +(greenSky / sky).toFixed(3)
  };
}

const childFrame = page => page.frames().find(f => f.parentFrame() === page.mainFrame());

function listen(page, log) {
  page.setDefaultTimeout(25000);
  page.on('pageerror', e => log.errors.push(String(e.message).split('\n')[0].slice(0, 300)));
  page.on('console', message => {
    const text = message.text();
    if (/Shader Error|GL_INVALID|WebGL: INVALID_|Takram draw failed/i.test(text)) log.errors.push(text.slice(0, 400));
    if (/Takram atmosphere unavailable|Fiber renderer unavailable|retaining the authored sky/i.test(text))
      log.fallbacks.push(text.slice(0, 300));
  });
  page.on('dialog', d => {
    if (d.type() === 'beforeunload') void d.accept();
    else {
      log.errors.push(d.message());
      void d.dismiss();
    }
  });
}

async function inspect(browser) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(plain.href);
    await page.frameLocator('#game').locator('[data-id="TITLE_PLAY"]:visible').waitFor({ timeout });
    return await childFrame(page).evaluate(async () => {
      const response = await fetch('/api/title-workshop/catalog');
      if (!response.ok) throw Error('Workshop catalog unavailable (' + response.status + ')');
      return response.json();
    });
  } finally {
    await context.close();
  }
}

// The parent host's instant select is the supported way to enter a pack with its
// own roster, so the check never relies on a stock draft crossing a mount.
async function launch(page, c) {
  const ui = page.frameLocator('#game'),
    source = c.id || 'stock';
  await ui.locator('[data-id="TITLE_PLAY"]:visible').waitFor({ timeout });
  if (c.id) {
    await childFrame(page).evaluate(id => {
      const host = document.querySelector('meta[name="swr-universal"]').content;
      parent.postMessage({ kind: 'universal-select', id, mode: 'instant' }, host);
    }, c.id);
  } else {
    await ui.locator('[data-id="TITLE_PLAY"]:visible').first().click({ timeout });
    await ui.locator('[data-id="IDC_INSTANT_BATTLE_BUTTON"]:visible').first().click({ timeout });
  }

  await ui
    .locator(`.op-setup[data-profile="${source}"]`)
    .waitFor({ timeout: 60000 })
    .catch(() => {
      throw Error(`The setup board never mounted the ${source} native roster`);
    });
  const board = ui.locator('.op-setup');

  const world = c.world || 'Kuat';
  const search = board.getByRole('searchbox', { name: 'Search battlefields' }),
    leaf = board.locator(`[data-source="${source}"][data-domain="space"]${c.map ? `[data-file=${JSON.stringify(c.map)}]` : '[data-file]'}`).first();
  let query = `${world} space`;
  await search.fill(query);
  if (
    !(await leaf
      .waitFor({ state: 'visible', timeout: 20000 })
      .then(() => true)
      .catch(() => false))
  ) {
    query = `${c.name || 'stock'} ${world} space`;
    await search.fill(query);
    await leaf.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {
      throw Error(`No ${world} space battlefield for ${source} (query: ${query})`);
    });
  }

  const map = await leaf.getAttribute('data-file'),
    label = await leaf.getAttribute('aria-label');
  assert.ok(map && /\.ted$/i.test(map), `${world} TED for ${source}: ${map}`);
  assert.ok(label?.toLowerCase().includes(world.toLowerCase()), 'Unexpected map label: ' + label);
  await leaf.click();

  const go = board.locator('.op-go:enabled');
  await go.waitFor({ timeout });
  await go.click();
  return { map, label, query };
}

async function battleFrame(page) {
  for (let i = 0; i < 240; i++) {
    const frame = page.frames().find(f => f !== page.mainFrame() && /\/play\.html/i.test(f.url()));
    if (frame) {
      try {
        if (await frame.evaluate(() => !!window.game)) return frame;
      } catch {}
    }
    await page.waitForTimeout(500);
  }
  throw Error('The battle frame never opened');
}

async function settle(frame) {
  await frame.waitForFunction(
    () =>
      window.game?.renderer?.draw &&
      game.world?.time > 2 &&
      document.querySelector('#loading.hidden') &&
      game.world.units?.some(u => u.player?.id >= 0 && u.model),
    null,
    { timeout }
  );
  await frame.evaluate(async () => {
    if (game.cine?.on) game.cine.stop();
    for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
  });
}

async function waitOrbital(frame, log) {
  const drew = await frame
    .waitForFunction(
      () => {
        const orbital = window.game?.renderer?.fiberOrbital;
        return !!orbital && orbital.frames > 0;
      },
      null,
      { timeout: 60000 }
    )
    .then(() => true)
    .catch(() => false);
  if (!drew)
    throw Error('Orbital composition never drew' + (log.fallbacks.length ? ': ' + log.fallbacks.join(' | ') : ' (no fallback message)'));
  assert.ok(
    await frame.evaluate(() => typeof window.game.renderer.fiberOrbital.sample === 'function'),
    'fiberOrbital.sample() is the integration surface'
  );
  assert.deepEqual(
    log.fallbacks.filter(t => /Takram atmosphere unavailable|retaining the authored sky/i.test(t)),
    [],
    'The orbital composition must not fall back to the authored sky'
  );
}

async function readBattle(frame) {
  return frame.evaluate(async () => {
    const { world, setup } = game,
      view = game.renderer,
      renderer = view.renderer,
      orbital = view.fiberOrbital,
      // Sample() is the integration surface: plain arrays or live three types.
      vec = v =>
        v == null ? null : Array.isArray(v) ? v.slice() : typeof v.toArray === 'function' ? v.toArray() : [v.x, v.y, v.z].map(Number),
      quat = v =>
        v == null ? null : Array.isArray(v) ? v.slice() : typeof v.toArray === 'function' ? v.toArray() : [v.x, v.y, v.z, v.w].map(Number);
    let raw = null,
      sampleError = null;
    try {
      raw = orbital.sample();
    } catch (e) {
      sampleError = String((e && e.message) || e);
    }
    const sample =
      raw &&
      Object.assign(
        { mode: raw.mode === undefined ? null : String(raw.mode) },
        {
          center: vec(raw.center),
          radius: raw.radius === undefined ? null : Number(raw.radius),
          axis: vec(raw.axis),
          atmosphere: raw.atmosphere === true,
          source: raw.source ?? null,
          neighborhood: raw.neighborhood ?? null,
          bounce: raw.bounce ?? null,
          spin: quat(raw.spin),
          spinMode: raw.spinMode ?? null,
          sun: vec(raw.sun)
        }
      );
    const box = renderer.domElement.getBoundingClientRect();
    // Where the sampled body lands on screen, as evidence, not as a gate.
    let projected = null;
    if (sample && sample.center && sample.center.length === 3) {
      try {
        const T = await import('three'),
          p = new T.Vector3(sample.center[0], sample.center[1], sample.center[2]).project(view.camera);
        projected = {
          x: +((p.x * 0.5 + 0.5) * renderer.domElement.clientWidth).toFixed(1),
          y: +((-p.y * 0.5 + 0.5) * renderer.domElement.clientHeight).toFixed(1),
          z: +p.z.toFixed(3)
        };
      } catch (e) {
        projected = String((e && e.message) || e);
      }
    }
    let mounts = null;
    try {
      mounts = (await (await import('/js/content.js')).loadContent()).mods.map(m => m.workshop);
    } catch (e) {
      mounts = String((e && e.message) || e);
    }
    let edition = null;
    try {
      edition = (await import('/js/edition.js')).edition();
    } catch {}
    return {
      canvas: [Math.round(box.width), Math.round(box.height)],
      scope: document.querySelector('meta[name="swr-still-scope"]')?.content || null,
      edition,
      mounts,
      map: setup.mapFile,
      fiber: renderer.isFiberRenderer === true,
      fiberFrames: renderer.fiberFrames || 0,
      orbitalFrames: orbital.frames || 0,
      sample,
      sampleError,
      projected,
      time: Number(world.time.toFixed(3)),
      units: world.units.filter(u => !u.dead).length,
      paused: !!game.paused
    };
  });
}

const counters = frame =>
  frame.evaluate(() => ({
    fiber: game.renderer.renderer.fiberFrames || 0,
    orbital: game.renderer.fiberOrbital?.frames || 0
  }));

// Returns the branch the mounted map actually took.
function verifyOrbital(ev) {
  assert.equal(ev.fiber, true, 'The plain URL must use the Fiber renderer');
  assert.ok(ev.fiberFrames > 0, 'Genuine Fiber draws: ' + ev.fiberFrames);
  assert.ok(ev.orbitalFrames > 0, 'The Takram orbital composition drew: ' + ev.orbitalFrames);
  assert.ok(ev.sample, 'fiberOrbital.sample() answered' + (ev.sampleError ? ': ' + ev.sampleError : ''));
  const s = ev.sample,
    unit = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) && Math.abs(Math.hypot(...v) - 1) < 5e-3;
  assert.ok(['planet', 'sky'].includes(s.mode), 'Orbital branch is planet or sky, got ' + JSON.stringify(s.mode));
  if (s.mode === 'planet') {
    assert.ok(
      Array.isArray(s.center) && s.center.length === 3 && s.center.every(Number.isFinite),
      'Planet center: ' + JSON.stringify(s.center)
    );
    assert.ok(Number.isFinite(s.radius) && s.radius > 0, 'Planet radius: ' + s.radius);
    assert.ok(unit(s.axis), 'Unit spin axis: ' + JSON.stringify(s.axis));
    assert.ok(Array.isArray(s.spin) && s.spin.length === 4 && s.spin.every(Number.isFinite), 'Body pose: ' + JSON.stringify(s.spin));
  }
  if (s.sun != null) assert.ok(unit(s.sun), 'Unit sun key: ' + JSON.stringify(s.sun));
  return s.mode;
}

async function main() {
  const out = mkdtempSync(join(tmpdir(), 'ew-fiber-mod-orbits-'));
  const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
  const version = browser.version();
  const { primaries } = await import('./universal-library.mjs');
  const distantCases = [
    { key: 'stock', name: 'Forces of Corruption — Bespin', id: '', edition: 'foc', world: 'Bespin', map: '_MP_SPACE_BESPIN.TED' },
    { key: '1770851727', name: 'Empire at War: Remake — Kuat', id: '1770851727', edition: 'foc' }
  ];
  const cases = (opt.distant ? distantCases : [
    { key: 'stock', name: 'Forces of Corruption — Kuat', id: '', edition: 'foc' },
    { key: 'stock-eaw', name: 'Empire at War — Kuat', id: '', edition: 'eaw' },
    ...Array.from(primaries, ([id, name]) => ({ key: id, id, name: `${name} — Kuat`, edition: 'foc' }))
  ]).filter(c => !opt.only || opt.only === c.key);
  assert(cases.length, 'No cases selected: use --only stock, stock-eaw, or a Workshop ID');
  const rows = [];
  try {
    const catalog = await inspect(browser);
    for (const c of cases) {
      const log = { errors: [], fallbacks: [] },
        row = { key: c.key, name: c.name, status: 'NOT RUN' };
      rows.push(row);
      let stage = 'preflight',
        context = null;
      try {
        if (!catalog.gameAvailable) throw new Blocked('Game installation unavailable');
        if (c.id) {
          const mod = catalog.mods.find(m => m.id === c.id);
          if (!mod) throw new Blocked('Workshop item not catalogued: ' + c.id);
          if (!mod.installed) throw new Blocked(`Workshop item not installed: ${mod.name} (${c.id})`);
          if (mod.duplicate) throw new Blocked(`Workshop item ambiguous: ${mod.name} (${c.id})`);
        }
        stage = 'launch';
        context = await browser.newContext({ viewport: { width: 1200, height: 800 }, serviceWorkers: 'block' });
        if (c.edition === 'eaw') await context.addInitScript(() => {
          if (location.pathname === '/play.html') localStorage.setItem('swr.game', 'eaw');
        });
        if (!base) await useCheckout(context, { fiber: true });
        const page = await context.newPage();
        listen(page, log);
        await page.goto(plain.href);
        const chosen = await launch(page, c);
        const frame = await battleFrame(page);
        stage = 'battle';
        await settle(frame);
        await waitOrbital(frame, log);
        const before = await counters(frame),
          ev = await readBattle(frame),
          branch = verifyOrbital(ev);
        await frame.evaluate(async () => {
          for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
        });
        const after = await counters(frame);
        assert.ok(
          after.orbital > before.orbital && after.fiber > before.fiber,
          `Orbital and Fiber frames keep advancing: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`
        );
        assert.equal(ev.map.toLowerCase(), chosen.map.toLowerCase(), 'Battlefield matches the selected TED');
        assert.equal(ev.edition, c.edition, 'Correct stock or Workshop edition');
        if (opt.distant) {
          assert.equal(ev.sample.source, 'distant');
          assert(ev.sample.atmosphere, 'Former sky-only map must draw Takram atmosphere');
          assert.equal(ev.sample.neighborhood?.relation, 'neighbor');
          assert.notEqual(ev.sample.neighborhood.siteId, ev.sample.neighborhood.worldId);
        }
        if (c.id)
          assert.ok(
            Array.isArray(ev.mounts) && ev.mounts.includes(c.id),
            `Workshop pack is mounted: ${c.id} in ${JSON.stringify(ev.mounts)}`
          );

        if (opt.bounce) {
          const probe = await frame.evaluate(async () => {
            const { lighting } = await import('/js/model.js');
            const view = game.renderer, renderer = view.renderer, render = renderer.render;
            let sampled = null;
            renderer.render = function (scene, camera) {
              if (scene === view.scene) sampled = { disk: lighting.planetDisk.value.toArray(), rgb: lighting.planetRadiance.value.toArray() };
              return render.call(this, scene, camera);
            };
            try {
              for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
              return { ...sampled, clean: lighting.planetDisk.value.w === 0 };
            } finally { renderer.render = render; }
          });
          assert(Math.abs(probe.disk?.[3] / ev.sample.radius - 1) < 1e-6, 'The planet receiver got the backdrop radius');
          assert(probe.rgb?.some(v => v > 0) && probe.rgb.every(Number.isFinite), 'Live Workshop draw receives positive planet light');
          assert(probe.clean, 'Shared lighting restored after the frame');
          if (opt.distant) assert.equal(ev.sample.bounce.source, 'procedural');
          row.bounce = probe;
        }
        stage = 'image';
        const checkNebula = c.id === '1976399102' && ev.map.toLowerCase() === FOTR_KUAT;
        if (checkNebula) await frame.evaluate(async () => {
          game.paused = true;
          game.settle();
          const rig = game.renderer.rig;
          Object.assign(rig, { x: 0, y: 0, z: 0, pitch: 0.95, yaw: 0, dist: 1400, shake: 0, free: true });
          rig.apply(0);
          await (await import('/js/dds.js')).texturesReady();
          for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
        });
        const shot = join(out, `${c.key}-${(c.world || 'Kuat').toLowerCase()}.png`);
        await frame.locator('canvas:not(.overlay)').first().screenshot({ path: shot });
        const stats = imageStats(readFileSync(shot));
        assert.ok(
          stats.sampled > 1000 && stats.colors >= 500 && stats.stdDev >= 2,
          'The orbital image must be visible, not a blank canvas: ' + JSON.stringify(stats)
        );
        if (checkNebula) assert.ok(stats.greenSkyShare > 0.05, `Authored Kuat nebula missing from the composited sky: ${stats.greenSkyShare}; ${shot}`);
        assert.deepEqual(log.errors, [], 'Unexpected browser error');

        Object.assign(row, {
          status: 'PASS',
          branch,
          map: ev.map,
          label: chosen.label,
          query: chosen.query,
          edition: ev.edition,
          mounts: ev.mounts,
          fiberFrames: ev.fiberFrames,
          orbitalFrames: ev.orbitalFrames,
          framesDuringCheck: { before, after },
          sample: ev.sample,
          projected: ev.projected,
          time: ev.time,
          units: ev.units,
          image: { path: shot, ...stats },
          fallbacks: log.fallbacks
        });
      } catch (e) {
        row.status = stage === 'preflight' || e instanceof Blocked ? 'BLOCKED' : 'FAIL';
        row.stage = stage;
        row.reason = (e instanceof Blocked ? e.message : String(e.message).split('Call log:')[0].trim()).slice(0, 500);
        if (log.errors.length) row.browserErrors = log.errors.slice(0, 4);
        if (log.fallbacks.length) row.fallbacks = log.fallbacks.slice(0, 4);
      } finally {
        if (context) await context.close();
      }
      console.log(
        row.status,
        row.name,
        row.branch ? `branch=${row.branch}` : '',
        row.fiberFrames ? `fiber=${row.fiberFrames}` : '',
        row.orbitalFrames ? `orbital=${row.orbitalFrames}` : '',
        row.map || '',
        row.reason || ''
      );
    }
  } finally {
    await browser.close();
  }
  const report = JSON.stringify({ host: plain.origin, browser: version, screenshots: out, cases: rows }, null, 2);
  writeFileSync(join(out, 'report.json'), report + '\n');
  console.log(report);
  if (rows.some(r => r.status !== 'PASS')) process.exitCode = 1;
}

module.exports = { imageStats, listen, readBattle, settle, verifyOrbital, waitOrbital };
if (require.main === module) main().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
