// Mounted Universal Playwright check for the two opt-in tactical image features:
// Steady battle image (single-frame density resolve, no history) and Linear land lighting
// (the land scene's incident-light path). Real #game frame, isolated browser profile and a
// frozen battle camera. Every capture is written to the system TEMP directory; nothing here
// writes the archive, stores a preference or changes a map.
const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict'),
  path = require('node:path'),
  os = require('node:os'),
  fs = require('node:fs');
const land = process.env.LOOK_DOMAIN !== 'space',
  gl = process.env.LOOK_BACKEND === 'webgl',
  base = process.env.BASE_URL || 'http://127.0.0.1:8590/',
  world = land ? 'Endor' : 'Abregado_Rae',
  domain = land ? 'land' : 'space',
  // Stock Endor can differ by a few hundred pixels around its pre-existing flat-blue
  // terrain; that is reported, not hidden, and space keeps a tight budget.
  resetBudget = land ? 900 : 60;
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] }),
    out = path.join(os.tmpdir(), 'universal-tactical-image', domain, gl ? 'webgl' : 'webgpu');
  fs.mkdirSync(out, { recursive: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'block' }),
      bad = [];
    p.setDefaultTimeout(60000);
    p.on('pageerror', e => bad.push(e.message));
    p.on('console', m => {
      if (
        /GPUValidationError|Error while parsing WGSL|Error while validating|invalid.*pipeline|THREE.WebGLProgram: Shader Error|INVALID_(OPERATION|FRAMEBUFFER_OPERATION)/i.test(
          m.text()
        )
      )
        bad.push(m.text().slice(0, 1200));
    });
    if (gl) await p.addInitScript(() => sessionStorage.setItem('swr-webgpu-dropped', '1'));
    await p.goto(base);
    const f = p.frameLocator('#game'),
      s = f.getByRole('dialog', { name: 'Settings', exact: true }),
      steady = s.getByRole('checkbox', { name: 'Steady battle image', exact: true }),
      linear = s.getByRole('checkbox', { name: 'Linear land lighting', exact: true }),
      body = f.locator('body');
    async function settings() {
      await f.getByRole('button', { name: 'System menu' }).click();
      await f.getByRole('button', { name: 'Settings', exact: true }).click();
      await s.getByRole('tab', { name: 'Graphics Quality', exact: true }).click();
    }
    // Settings: both rows live on Graphics Quality, start off, and a keyboard user can reach
    // and toggle them. The labels are the accessible names; no aria override is expected.
    await settings();
    for (const [name, box] of [
      ['Steady battle image', steady],
      ['Linear land lighting', linear]
    ]) {
      await box.waitFor({ state: 'visible' });
      assert.equal(await box.isChecked(), false, name + ' is not off by default');
      await box.focus();
      assert(await box.evaluate(e => document.activeElement === e), name + ' does not take keyboard focus');
      await box.press('Space');
      assert.equal(await box.isChecked(), true, name + ' does not toggle on from the keyboard');
      await box.press('Space');
      assert.equal(await box.isChecked(), false, name + ' does not toggle back off from the keyboard');
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await s.evaluate(e => (e.style.backgroundImage = 'none'));
    await steady.focus();
    assert(await s.evaluate(e => e.scrollWidth <= e.clientWidth), 'Graphics Quality overflows at 390 px with the new rows');
    await p.screenshot({ path: path.join(out, 'settings-narrow.png') });
    await p.setViewportSize({ width: 1280, height: 720 });
    const defaults = await body.evaluate(async () => {
      const { gfx, gfxDefaults } = await import('/js/gfx.js');
      return { defaults: [gfxDefaults.battleSteady, gfxDefaults.landSceneLight], live: [gfx.battleSteady, gfx.landSceneLight] };
    });
    assert.deepEqual(defaults.defaults, [false, false], 'gfxDefaults must keep both features off');
    assert.deepEqual(defaults.live, [false, false], 'both features must start off');
    await steady.check();
    await p.reload();
    await settings();
    const persisted = [await steady.isChecked(), await linear.isChecked()];
    if (!persisted[0]) console.warn('Steady battle image did not survive reload; persistence is optional for this check.');
    for (const box of [steady, linear]) if (await box.isChecked()) await box.uncheck();
    await s.getByRole('button', { name: 'Back', exact: true }).click();
    if (!land) await require('./mounted-space-roster.cjs')(f);
    else {
      for (const id of ['TITLE_PLAY', 'IDC_INSTANT_BATTLE_BUTTON']) await f.locator(`[data-id="${id}"]:visible`).click();
      const board = f.locator('.op-setup');
      await board.getByRole('searchbox').fill(world);
      await board.locator('[data-world="Endor"][data-domain="land"][data-source="stock"]').first().click();
      await f.locator('.op-setup[data-profile="stock"] .op-go:enabled').click();
      await f.locator('#loading.hidden').waitFor({ state: 'attached' });
    }
    await body.evaluate(async land => {
      const deadline = performance.now() + 60000;
      while (!(window.game?.world?.time > 4 && (!land || game.ground))) {
        if (performance.now() > deadline) throw Error('Battle did not start');
        await new Promise(requestAnimationFrame);
      }
    }, land);
    const captured = await body.evaluate(
      async (_, { gl, land }) => {
        const tick = () => new Promise(requestAnimationFrame),
          THREE = await import('three'),
          { gfx } = await import('/js/gfx.js'),
          g = window.game,
          w = g.world,
          R = land ? (g.gpuOn ? g.gpu : g.renderer) : g.renderer.renderer;
        if (gl !== !!R.isWebGLRenderer) throw Error('LOOK_BACKEND does not match the live renderer');
        if (land && !g.ground) throw Error('Land battlefield is not mounted');
        const W = R.domElement.width,
          H = R.domElement.height,
          limit = R.capabilities.maxTextureSize;
        // Frame the live battle at its normal command camera, then freeze simulation time so
        // every comparison sees the same instance matrices and the same terrain LOD.
        if (land) {
          const mine = w.units.filter(u => !u.dead && u.holder?.visible && u.side === g.me),
            anchor = mine.find(u => u.structure) || mine[0];
          if (!anchor) throw Error('No friendly land units to frame');
          g.modeSuspended = false;
          if (g.cine?.on) g.cine.stop();
          Object.assign(g.view, { x: anchor.x + 40, y: anchor.y + 35 });
          for (let i = 0; i < 45; i++) await tick();
          await (await import('/js/dds.js')).texturesReady();
          g.modeSuspended = true;
          await tick();
        } else {
          const r = g.renderer;
          if (g.cine?.on) g.cine.stop();
          g.modeSuspended = true;
          await tick();
          await (await import('/js/dds.js')).texturesReady();
          if (r.cameraOverride) r.cameraOverride = null;
          if (r.chase) r.chase.active = false;
          r.post.flare = false;
          const fleet = w.units.filter(u => u.obj?.visible && !u.dead && (u.player || u.side === g.me));
          if (!fleet.length) throw Error('No live fleet to frame');
          const cx = fleet.reduce((s, u) => s + u.x, 0) / fleet.length,
            cy = fleet.reduce((s, u) => s + u.y, 0) / fleet.length;
          Object.assign(r.rig, { x: cx, y: cy, z: 0, free: false, shake: 0 });
          r.rig.apply(0);
          r.camera.updateMatrixWorld();
          for (const sky of r.skydomes || []) sky.root.position.copy(r.camera.position);
        }
        const saved = { ...gfx },
          savedExtra = globalThis.extraFx,
          postOf = () => (land ? g.extraFx : g.renderer.post);
        // Cinematic lighting and battle realism are separate features: hold them off so the
        // comparison isolates the two opt-in switches instead of a preset bundle.
        globalThis.extraFx = false;
        Object.assign(gfx, {
          battleRealism: 'custom',
          postAA: 'off',
          battleScale: 1,
          nativeSharpen: false,
          battleSteady: false,
          landSceneLight: false
        });
        if (!land) Object.assign(g.renderer.post, { bloom: false, heat: false, glare: 0, contact: 0, flare: false, finish: null });
        const state = () => {
          const P = postOf();
          if (!P) return null;
          const t = P.targets,
            size = k => (t?.[k] ? [t[k].width, t[k].height, t[k].texture.type] : null);
          return {
            active: !!P.active,
            incident: !!P.incident,
            steadyBattle: P.steadyBattle === true,
            steadyDensity: typeof P.steadyDensity === 'number' ? P.steadyDensity : null,
            linearLand: P.linearLand === true,
            targets: t ? Object.keys(t).sort() : null,
            scene: size('scene'),
            a1: size('a1'),
            a2: size('a2'),
            resolved: size('resolved'),
            upInput: size('upInput'),
            incidentScene: !!t?.scene.texture.userData.incidentScene,
            halfFloat: !!t && t.scene.texture.type === THREE.HalfFloatType,
            displayLight: P.mCombine?.uniforms.displayLight.value ?? null,
            inputScale: P.inputScale
          };
        };
        const now = g.last,
          clock = w.time,
          draw = land
            ? () => {
                g.warming = true;
                g.modeSuspended = false;
                try {
                  g.frame(now);
                } finally {
                  g.warming = false;
                  g.modeSuspended = true;
                }
              }
            : () => g.renderer.draw(w, R, 0);
        const readPixels = async () => {
          draw();
          // First land post use loads the WebGPU programs (or warms WebGL variants)
          // asynchronously. Do not treat its temporary direct draw as the result.
          if (land && (gfx.battleSteady || gfx.landSceneLight && !gl || gfx.battleScale < 1)) {
            for (let i = 0; i < 90 && !postOf()?.targets; i++) {
              await tick();
              draw();
            }
          }
          await R.settle?.();
          const next = R.readNext?.();
          draw();
          if (next) {
            let timer;
            try {
              const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Timed out waiting for a battle frame')), 10000); });
              return (await Promise.race([next, timeout])).data;
            } finally { clearTimeout(timer); }
          }
          const ctx = R.getContext(),
            raw = new Uint8Array(W * H * 4),
            px = new Uint8Array(raw.length);
          ctx.readPixels(0, 0, W, H, ctx.RGBA, ctx.UNSIGNED_BYTE, raw);
          for (let y = 0; y < H; y++) px.set(raw.subarray((H - y - 1) * W * 4, (H - y) * W * 4), y * W * 4);
          return px;
        };
        const diff = (a, b) => {
          let n = 0;
          for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
          return n;
        };
        const stats = a => {
          let lum = 0,
            green = 0,
            blown = 0,
            dark = 0;
          for (let i = 0; i < a.length; i += 4) {
            const r = a[i],
              gg = a[i + 1],
              b = a[i + 2],
              l = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
            lum += l;
            if (l < 6) dark++;
            if (Math.min(r, gg, b) >= 240) blown++;
            if (gg > r * 1.08 && gg > b * 1.08) green++;
          }
          const n = a.length / 4;
          return { mean: lum / n, dark: dark / n, green: green / n, blown: blown / n };
        };
        // A channel-order or palette guard, not a brightness claim: pixels that were foliage
        // green must stay green (or clip) after the linear path.
        const greenAgree = (off, on) => {
          let seen = 0,
            agree = 0;
          for (let i = 0; i < off.length; i += 16) {
            const r0 = off[i],
              g0 = off[i + 1],
              b0 = off[i + 2];
            if (!(g0 > r0 * 1.05 && g0 > b0 * 1.05)) continue;
            seen++;
            const r = on[i],
              gg = on[i + 1],
              b = on[i + 2];
            if ((gg > r * 1.05 && gg > b * 1.05) || Math.min(r, gg, b) >= 240) agree++;
          }
          return { seen, agree };
        };
        const jpeg = a => {
          const c = document.createElement('canvas');
          c.width = W;
          c.height = H;
          c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(a), W, H), 0, 0);
          return c.toDataURL('image/jpeg', 0.9).split(',')[1];
        };
        const hud = [...document.querySelectorAll('#hud #topbar, #hud #minimap, #hud #cmdbar, #sidebar, .classic-command-bar')].find(
            e => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().height > 0
          ),
          hudState = () => {
            if (!hud) return null;
            const b = hud.getBoundingClientRect(),
              s = getComputedStyle(hud);
            // Geometry, visibility and colour are the guarded part; text is reported because a
            // battle countdown may tick independently of the render path.
            return { frame: [b.width, b.height, s.visibility, s.color, s.opacity], text: hud.textContent };
          },
          hudBefore = hudState();
        const images = {},
          report = {
            backend: gl ? 'webgl' : 'webgpu',
            map: g.setup.mapFile,
            domain: land ? 'land' : 'space',
            resolution: [W, H],
            maxTextureSize: limit,
            halfType: THREE.HalfFloatType,
            zoom: land ? { dist: g.view.dist, pitch: g.view.pitch } : { dist: g.renderer.rig.dist, pitch: g.renderer.rig.pitch },
            steady: {},
            linear: null,
            pan: []
          };
        // Steady battle image at native scale. With bloom, glare, contact, FXAA and upscaling
        // held off, the density resolve must be the only reason post runs at all.
        const baseFrame = await readPixels(),
          baseState = state();
        gfx.battleSteady = true;
        const steadyFrame = await readPixels(),
          steadyState = state();
        gfx.battleSteady = false;
        const resetFrame = await readPixels(),
          resetState = state();
        images.steadyOff = jpeg(baseFrame);
        images.steadyOn = jpeg(steadyFrame);
        images.steadyReset = jpeg(resetFrame);
        report.steady.native = {
          off: baseState,
          on: steadyState,
          reset: resetState,
          changed: diff(baseFrame, steadyFrame),
          restored: diff(baseFrame, resetFrame),
          expectedScene: steadyState?.steadyDensity
            ? [Math.max(W, Math.floor(W * steadyState.steadyDensity)), Math.max(H, Math.floor(H * steadyState.steadyDensity))]
            : null
        };
        // Reduced scale: the steady reserve must not compound with battle upscaling. The
        // chosen internal size and the target set stay put; only the detail filter may act.
        gfx.battleScale = 0.67;
        const smallOff = await readPixels(),
          smallOffState = state();
        gfx.battleSteady = true;
        const smallOn = await readPixels(),
          smallOnState = state();
        gfx.battleScale = 1;
        gfx.battleSteady = false;
        const smallReset = await readPixels();
        images.smallOff = jpeg(smallOff);
        images.smallOn = jpeg(smallOn);
        report.steady.small = {
          off: smallOffState,
          on: smallOnState,
          changed: diff(smallOff, smallOn),
          restored: diff(baseFrame, smallReset),
          expectedScene: [Math.round(W * 0.67), Math.round(H * 0.67)],
          history: (smallOnState?.targets || []).filter(k => /hist|prev|accum|temporal|jitter/i.test(k))
        };
        // Land only: the real scene target, not a synthetic patch, must become the half-float
        // incident scene under Linear land lighting and return to the display path on reset.
        if (land) {
          const off = await readPixels(),
            offState = state();
          gfx.landSceneLight = true;
          const on = await readPixels(),
            onState = state();
          gfx.landSceneLight = false;
          const back = await readPixels(),
            backState = state();
          images.linearOff = jpeg(off);
          images.linearOn = jpeg(on);
          images.linearReset = jpeg(back);
          const agree = greenAgree(off, on);
          report.linear = {
            off: offState,
            on: onState,
            reset: backState,
            changed: diff(off, on),
            restored: diff(off, back),
            palette: { off: stats(off), on: stats(on), greenSeen: agree.seen, greenAgree: agree.agree },
            hud: !!hudBefore && JSON.stringify(hudBefore.frame) === JSON.stringify(hudState()?.frame),
            hudText: !!hudBefore && hudBefore.text === hudState()?.text
          };
        }
        // Eight small scripted pan steps with the feature on: a visual sequence, not a
        // benchmark. readbackMs covers two draws plus a GPU readback, never a frame time.
        gfx.battleSteady = true;
        const panStart = land ? g.view.x : g.renderer.rig.x;
        let prevFrame = null;
        for (let i = 0; i < 8; i++) {
          if (land) g.view.x = panStart + (i + 1) * 6;
          else {
            const r = g.renderer;
            r.rig.x = panStart + (i + 1) * 8;
            r.rig.apply(0);
            r.camera.updateMatrixWorld();
            for (const sky of r.skydomes || []) sky.root.position.copy(r.camera.position);
          }
          const begun = performance.now(),
            px = await readPixels(),
            shot = { step: i + 1, readbackMs: Math.round(performance.now() - begun), nonEmpty: stats(px).mean > 2, changed: null };
          if (prevFrame) shot.changed = diff(prevFrame, px);
          prevFrame = px;
          images['pan' + (i + 1)] = jpeg(px);
          report.pan.push(shot);
        }
        if (land) g.view.x = panStart;
        else {
          g.renderer.rig.x = panStart;
          g.renderer.rig.apply(0);
        }
        gfx.battleSteady = false;
        report.frozen = w.time === clock;
        report.hudIntact = !!hudBefore && JSON.stringify(hudBefore.frame) === JSON.stringify(hudState()?.frame);
        report.hudText = !!hudBefore && hudBefore.text === hudState()?.text;
        report.limits = [
          'readbackMs is two draws plus a GPU readback, not a frame time: no performance claim.',
          'Steady battle image is checked as an active bounded density resolve and coverage change, not as a motion-stability (temporal) claim.',
          'HUD text equality is reported; geometry, visibility and colour are asserted.',
          'Persistence of the two switches across a reload is reported, not required.',
          land
            ? 'Linear land lighting is exercised on stock Endor only; other stock and Workshop land maps are out of scope.'
            : 'Linear land lighting is land-only and is not exercised on this space run.'
        ];
        Object.assign(gfx, saved);
        globalThis.extraFx = savedExtra;
        if (!land) Object.assign(g.renderer.post, { bloom: !!saved.bloom, heat: !!saved.heat, flare: saved.flare !== false });
        await readPixels();
        return { report, images };
      },
      { gl, land }
    );
    const r = captured.report,
      n = r.steady.native,
      m = r.steady.small;
    for (const [k, b] of Object.entries(captured.images)) fs.writeFileSync(path.join(out, k + '.jpg'), Buffer.from(b, 'base64'));
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ ...r, persisted }, null, 2));
    console.log(JSON.stringify({ ...r, persisted, out }));
    assert.deepEqual(bad, []);
    assert(land ? /endor/i.test(r.map) : /abregado/i.test(r.map), 'unexpected map ' + r.map);
    assert(land ? r.zoom.dist > 150 && r.zoom.dist < 2500 : r.zoom.dist > 200 && r.zoom.dist < 9000, 'camera is not at a command zoom');
    // Steady battle image, native scale.
    assert(!n.off || n.off.active === false, 'post was already active at native scale; steady cannot be isolated');
    assert(n.on, 'Steady battle image produced no post pipeline at native scale');
    assert.equal(n.on.steadyBattle, true, 'post.steadyBattle does not follow the setting');
    assert.equal(n.on.active, true, 'post is still idle with steady on at native scale');
    assert(n.on.steadyDensity > 1.1 && n.on.steadyDensity <= 1.51, 'steadyDensity is not a bounded >1 reserve: ' + n.on.steadyDensity);
    assert.equal(n.on.inputScale, 1, 'steady changed the battle input scale');
    assert.deepEqual(n.on.scene?.slice(0, 2), n.expectedScene, 'scene target is not the density-scaled internal size');
    assert(
      n.on.resolved && n.on.resolved[0] === r.resolution[0] && n.on.resolved[1] === r.resolution[1],
      'no output-resolution resolve target'
    );
    assert(Math.floor(r.resolution[0] * n.on.steadyDensity) <= r.maxTextureSize + 1, 'steadyDensity exceeds the texture limit');
    assert.equal(n.on.incidentScene, false, 'Steady battle image must not switch the scene to incident light');
    assert(n.changed > 500, 'steady density did not change coverage: ' + n.changed);
    assert(n.restored < resetBudget, 'steady reset did not restore the native image: ' + n.restored);
    // Space always calls begin(); a land battle legitimately skips extraPost entirely when idle,
    // so its idle state is proven by the restored pixels rather than a retained PostFX object.
    if (!land) assert(!n.reset || n.reset.active === false, 'post stayed active after steady was reset');
    // Reduced scale: no compounding, no new target, filter still available.
    assert.equal(m.on?.steadyDensity, 1, 'steady density must stay 1 at 0.67: ' + m.on?.steadyDensity);
    assert.deepEqual(m.on?.scene?.slice(0, 2), m.off?.scene?.slice(0, 2), '0.67 internal size changed with steady on');
    assert.deepEqual(m.on?.scene?.slice(0, 2), m.expectedScene, '0.67 internal size is not the chosen scale');
    assert.deepEqual(m.on?.targets, m.off?.targets, 'steady added render targets at 0.67');
    assert.deepEqual(m.history, [], 'steady added a frame-history target');
    assert(m.changed > 40, 'the steady detail filter did nothing at 0.67: ' + m.changed);
    assert(m.restored < resetBudget, '0.67 reset did not restore the native image: ' + m.restored);
    if (land && gl) {
      assert(!r.linear?.on?.incident, 'WebGL must retain legacy land lighting');
      assert(r.linear?.changed < resetBudget, 'Unsupported linear switch changed the WebGL frame');
    }
    if (land && !gl) {
      const l = r.linear;
      assert(l, 'Linear land lighting produced no post pipeline');
      assert(
        !l.off || (l.off.incident === false && l.off.incidentScene === false && l.off.halfFloat === false),
        'the land incident path was already on before the switch'
      );
      assert.equal(l.on?.incident, true, 'land incident light did not engage');
      assert.equal(l.on?.incidentScene, true, 'the real scene target is not the incident scene');
      assert.equal(l.on?.halfFloat, true, 'the land incident scene is not half-float');
      assert.equal(l.on?.a1?.[2], r.halfType, 'the glow target is not half-float in the land incident scene');
      assert.equal(l.on?.a2?.[2], r.halfType, 'the blur target is not half-float in the land incident scene');
      assert.equal(l.on?.linearLand, true, 'post.linearLand is not set for the land scene');
      assert(l.on?.displayLight > 0, 'the incident output transform was not selected');
      assert(l.changed > 5000, 'Linear land lighting barely changed the frame: ' + l.changed);
      assert(
        l.palette.on.mean > l.palette.off.mean * 0.9 && l.palette.on.mean < l.palette.off.mean * 4,
        'linear lighting moved the whole frame outside a plausible exposure'
      );
      assert(l.palette.on.blown < 0.5, 'linear land lighting washed the frame to white: ' + l.palette.on.blown);
      assert(l.palette.greenSeen > 200 && l.palette.greenAgree > l.palette.greenSeen * 0.7, 'foliage hue was not preserved');
      assert.equal(l.hud, true, 'the HUD changed with the land light path');
      // After the reset the land renderer stops calling extraPost at all, so the retained PostFX
      // object can still describe its last incident draw. The reset proof is the restored frame.
      assert(l.restored < resetBudget, 'land reset did not restore the original image: ' + l.restored);
    }
    assert.equal(r.pan.length, 8, 'expected eight scripted pan steps');
    for (const [i, step] of r.pan.entries()) {
      assert(step.nonEmpty, 'pan frame ' + (i + 1) + ' is empty');
      if (i) assert(step.changed > 150, 'pan frame ' + (i + 1) + ' did not follow the pan: ' + step.changed);
    }
    assert.equal(r.frozen, true, 'the battle advanced during the frozen captures');
    assert.equal(r.hudIntact, true, 'the HUD changed during the captures');
    console.log('OK', out);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
