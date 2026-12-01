// Mounted Universal A/B at command zoom. Captures contain local installed art; keep them in TEMP.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');

const domain = process.env.LOOK_DOMAIN || 'land',
  look = process.env.LOOK_PASS || 'atmosphere',
  land = process.env.LOOK_WORLD === 'Tatooine' ? 'Tatooine' : 'Endor',
  choices = {
    atmosphere: ['battleAtmosphere', 'Battle lighting and atmosphere'],
    contact: ['battleContactLight', 'Contact shadows and bounce'],
    materials: ['battleMaterialResponse', 'Battlefield material response'],
    smoke: ['battleSmokeDepth', 'Layered blast smoke']
  };
assert(['land', 'space'].includes(domain) && Object.hasOwn(choices, look));
const [key, label] = choices[look];
const space = domain === 'space',
  gl = process.env.LOOK_BACKEND === 'webgl',
  backend = gl ? 'webgl' : 'webgpu',
  out = path.join(process.env.LOOK_SHOTS || path.join(os.tmpdir(), 'universal-battle-' + look), domain, backend);

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const errors = [];
    p.setDefaultTimeout(90000);
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => {
      if (/Error while (parsing|validating)|GPUValidationError|Shader Error|invalid.*pipeline|INVALID_OPERATION/i.test(m.text())) {
        if (errors.length < 8) errors.push(m.text().slice(0, 2400));
      }
    });
    if (gl)
      await p.addInitScript(() => {
        sessionStorage.setItem('swr-webgpu-dropped', '1');
        const url = new URL(location.href);
        if (url.pathname === '/play.html') {
          url.searchParams.set('shadercheck', '1');
          history.replaceState(history.state, '', url);
        }
      });
    await p.goto(process.env.BASE_URL || 'http://127.0.0.1:8590/');
    const f = p.frameLocator('#game'),
      s = f.getByRole('dialog', { name: 'Settings', exact: true }),
      field = look === 'atmosphere' ? s.getByLabel(label) : s.getByRole('checkbox', { name: label, exact: true });
    const settings = async () => {
      await f.getByRole('button', { name: 'System menu' }).click();
      await f.getByRole('button', { name: 'Settings', exact: true }).click();
      await s.getByRole('tab', { name: 'Graphics Quality' }).click();
    };
    await settings();
    const realism = s
      .locator('fieldset')
      .filter({ has: f.locator('legend').getByText('All battles', { exact: true }) })
      .locator('select')
      .first();
    assert.equal(await realism.inputValue(), 'custom');
    const checked = () => (look === 'atmosphere' ? field.inputValue().then(v => v === 'atmospheric') : field.isChecked());
    assert.equal(await checked(), false);
    await p.setViewportSize({ width: 390, height: 844 });
    await field.focus();
    await field.press(look === 'atmosphere' ? 'End' : 'Space');
    assert.equal(await checked(), true);
    assert(await s.evaluate(e => e.scrollWidth <= e.clientWidth));
    if (look === 'atmosphere') {
      await realism.selectOption('off');
      assert(await field.isDisabled());
      await realism.selectOption('custom');
    }
    await p.setViewportSize({ width: 1280, height: 720 });
    await p.reload();
    await settings();
    assert.equal(await checked(), true);
    if (look === 'atmosphere') await field.selectOption('current');
    else await field.uncheck();
    await s.getByRole('button', { name: 'Back', exact: true }).click();

    if (space) await require('./mounted-space-roster.cjs')(f);
    else {
      for (const id of ['TITLE_PLAY', 'IDC_INSTANT_BATTLE_BUTTON']) await f.locator(`[data-id="${id}"]:visible`).click();
      const board = f.locator('.op-setup');
      await board.getByRole('searchbox').fill(land);
      await board.locator(`[data-world="${land}"][data-domain="land"][data-source="stock"]`).first().click();
      await f.locator('.op-setup[data-profile="stock"] .op-go:enabled').click();
      await f.locator('#loading.hidden').waitFor({ state: 'attached' });
    }
    const { report, images } = await f.locator('body').evaluate(
      async (_, { space, gl, look, key, land }) => {
        const tick = () => new Promise(requestAnimationFrame),
          deadline = performance.now() + 90000;
        while (!(window.game?.world?.time > 4 && (space || game.ground))) {
          if (performance.now() > deadline) throw Error('Battle did not start');
          await tick();
        }
        const g = game,
          w = g.world,
          r = g.renderer,
          gpu = space ? r.gpu : g.gpuOn && g.gpu,
          R = space ? r.renderer : gpu || r,
          rig = space ? r.rig : g.view,
          { gfx } = await import('/js/gfx.js');
        const expected = space ? '_Space_Planet_AbregadoRae_01.ted' : `_MP_LAND_${land.toUpperCase()}.TED`;
        if (!!gpu === gl || R.isMirror || g.setup.mapFile.toLowerCase() !== expected.toLowerCase())
          throw Error('Wrong renderer or map: ' + JSON.stringify([!!gpu, g.setup.mapFile]));
        if (gl) R.debug.checkShaderErrors = true;
        const anchor = space
          ? w.units.find(u => !u.isFighter && u.player === g.human && !u.dead && u.obj?.visible && u.visualRadius > 150)
          : w.units.find(u => u.foot && u.holder?.visible && u.side === g.me);
        if (!anchor) throw Error('No playable subject to center the command camera');
        if (space) {
          r.cameraOverride = null;
          r.post.flare = false;
          Object.assign(rig, { x: anchor.x, y: anchor.y, z: anchor.z || 0, dist: 3750, pitch: 0.94, free: true, shake: 0 });
          r.render(w, 0);
        } else Object.assign(rig, { x: anchor.x + 36, y: anchor.y + 39, dist: 590, pitch: 0.71 });
        for (let i = 0; i < 20; i++) await tick();
        g.modeSuspended = true;
        await tick();
        await (await import('/js/dds.js')).texturesReady();
        const now = g.last,
          W = R.domElement.width,
          H = R.domElement.height;
        const draw = () => {
          if (space) return r.draw(w, R, 0);
          g.warming = true;
          g.modeSuspended = false;
          try {
            g.frame(now);
          } finally {
            g.modeSuspended = true;
            g.warming = false;
          }
        };
        const state = () => [w.time, w.units.length, rig.x, rig.y, rig.yaw, rig.pitch, rig.dist];
        const owner = space ? r : g;
        let plume = null;
        async function warm(mode) {
          const enabled = mode === 'atmospheric';
          gfx[key] = look === 'atmosphere' ? mode : enabled;
          if (plume) {
            owner.blastSmoke = enabled ? plume : null;
            if (!enabled) plume.hide();
          }
          for (let i = 0; i < 16; i++) {
            draw();
            if (space) {
              await r.planetLight?.ready;
              await r.orbitProbe?.ready;
            }
            await tick();
            if (!space && g.skyAtlasState?.left > 0) g.skyAtlasState.wait = 0;
          }
          await gpu?.settle();
        }
        async function shot() {
          const pending = gpu?.readNext();
          draw();
          if (pending) return (await pending).data;
          const ctx = R.getContext(),
            raw = new Uint8Array(W * H * 4),
            a = raw.slice();
          const pack = ctx.getParameter(ctx.PIXEL_PACK_BUFFER_BINDING);
          ctx.bindBuffer(ctx.PIXEL_PACK_BUFFER, null);
          try {
            ctx.readPixels(0, 0, W, H, ctx.RGBA, ctx.UNSIGNED_BYTE, raw);
          } finally {
            ctx.bindBuffer(ctx.PIXEL_PACK_BUFFER, pack);
          }
          for (let y = 0; y < H; y++) a.set(raw.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
          return a;
        }
        // Feed one controlled explosion through the production presentation hook, not the simulation.
        // Retain the original FX for both exposures. Only the new smoke is detached in the baseline.
        if (look === 'smoke') {
          const camera = space ? r.camera : g.camera;
          const at = camera.position.clone().lerp(camera.position.clone().set(rig.x, rig.y, space ? rig.z : 0), 0.88);
          gfx[key] = true;
          if (space) r.explosion(at.x, at.y, at.z, 112);
          else {
            const { heightAt } = await import('/js/game/terrain.js');
            const z = heightAt(g.terrain, at.x, at.y) + 16;
            w.onImpact({ w: { proj: { num: () => 0, str: () => '' }, blastR: 75 }, ax: at.x, ay: at.y, z, ground: true });
          }
          plume = owner.blastSmoke;
          if (!plume) throw Error('Explosion did not create a smoke plume');
          const { lighting } = await import('/js/model.js');
          for (let i = 0; i < 3; i++) plume.frame(0.1, camera, w, lighting.sunDir.value);
        }
        // Warm both variants before pinning the restored baseline, including any asynchronous probes.
        await warm('atmospheric');
        await warm('current');
        const before = state(),
          a = await shot(),
          repeat = await shot();
        await warm('atmospheric');
        const b = await shot();
        const post = space ? r.post : g.extraFx;
        const probes = {
          ...(space ? { disk: !!r.planetLight?.rgb, linear: post.incident } : { sky: !!g.landFinish?.daylight }),
          ...(look === 'contact' ? { shortSun: !!post?.contactSun, depth: !!post?.targets?.scene.depthTexture } : {})
        };
        let bounceOnly;
        if (look === 'contact' && probes.shortSun && probes.depth) {
          // Isolate the new ray from the ground/planet bounce by disabling it only at
          // final composition. Upstream lighting, depth, and regular shadow maps stay on.
          const end = post.end;
          post.end = function (...args) {
            const sun = this.contactSun;
            this.contactSun = null;
            try {
              return end.apply(this, args);
            } finally {
              this.contactSun = sun;
            }
          };
          try {
            bounceOnly = await shot();
          } finally {
            post.end = end;
          }
        }
        let blocked;
        if (plume) {
          const THREE = await import('three'),
            camera = space ? r.camera : g.camera;
          const eyeZ = Math.max(camera.near + 4, 30),
            scene = owner.scene;
          const wall = new THREE.Mesh(new THREE.PlaneGeometry(eyeZ * 8, eyeZ * 8), new THREE.MeshBasicMaterial({ color: 0x404040 }));
          wall.position.copy(camera.position).addScaledVector(camera.getWorldDirection(new THREE.Vector3()), eyeZ);
          wall.quaternion.copy(camera.quaternion);
          scene.add(wall);
          wall.updateMatrixWorld(true);
          try {
            await warm('atmospheric');
            const withSmoke = await shot();
            await warm('current');
            blocked = [withSmoke, await shot()];
          } finally {
            wall.removeFromParent();
            wall.geometry.dispose();
            wall.material.dispose();
          }
        }
        await warm('current');
        const c = await shot(),
          after = state();
        const diff = (a, b) => {
          let n = 0,
            sum = 0;
          for (let i = 0; i < a.length; i += 4) {
            const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
            if (d > 6) n++;
            sum += d;
          }
          return { n, sum };
        };
        const images = {};
        for (const [key, bytes] of Object.entries({ current: a, atmospheric: b, restored: c })) {
          const cv = document.createElement('canvas');
          cv.width = W;
          cv.height = H;
          cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(bytes), W, H), 0, 0);
          images[key] = cv.toDataURL().split(',')[1];
        }
        const pan = {},
          x = rig.x;
        for (const mode of ['current', 'atmospheric', 'atmospheric', 'current']) {
          await warm(mode);
          let last = await tick();
          const samples = (pan[mode] ||= []);
          for (let i = 0; i < 70; i++) {
            rig.x = x + i * 0.7;
            draw();
            const t = await tick();
            if (i >= 10) samples.push(t - last);
            last = t;
          }
          rig.x = x;
        }
        for (const [mode, a] of Object.entries(pan)) {
          a.sort((a, b) => a - b);
          pan[mode] = { samples: a.length, median: a[a.length >> 1], p95: a[Math.ceil(a.length * 0.95) - 1] };
        }
        plume?.dispose();
        return {
          images,
          report: {
            map: g.setup.mapFile,
            backend: gpu ? 'webgpu' : 'webgl',
            size: [W, H],
            probes,
            roster: g.setup.instant?.armies?.map(a => a.length),
            before,
            after,
            noise: diff(a, repeat),
            change: diff(a, b),
            ...(bounceOnly ? { directional: diff(bounceOnly, b) } : {}),
            ...(blocked ? { blockedSmoke: diff(...blocked) } : {}),
            reset: diff(a, c),
            pan
          }
        };
      },
      { space, gl, look, key, land }
    );
    fs.mkdirSync(out, { recursive: true });
    for (const [key, data] of Object.entries(images)) fs.writeFileSync(path.join(out, key + '.png'), Buffer.from(data, 'base64'));
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ ...report, errors }, null, 2));
    console.log(JSON.stringify(report), out);
    assert.deepEqual(errors, []);
    assert.deepEqual(report.before, report.after, 'The battle or command camera advanced during capture');
    if (space) assert.deepEqual(report.roster, [100, 100]);
    if (look === 'contact') {
      assert(report.probes.shortSun && report.probes.depth, 'Sun contact needs live scene depth');
      assert(report.directional?.n > 20, 'Directional trace needs to affect pixels independently of bounce');
    }
    // The material pass only touches eligible surfaces, not skies or unauthored slots.
    const fraction = look === 'atmosphere' ? 0.02 : space || look === 'smoke' ? 0.0005 : 0.005;
    const floor = report.size[0] * report.size[1] * fraction;
    if (look === 'smoke') assert(report.blockedSmoke.n < Math.max(20, report.change.n * 0.02), 'Opaque geometry failed to occlude smoke');
    assert(report.change.n > Math.max(floor, 4 * report.noise.n), 'Mode must make a visible difference above capture noise');
    assert(report.reset.n < Math.max(500, report.noise.n * 4, report.change.n * 0.01), 'Current failed to restore');
  } finally {
    await browser.close();
  }
}
run().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
