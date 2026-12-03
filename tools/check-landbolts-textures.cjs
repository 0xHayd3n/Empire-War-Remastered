// Mounted integration: a stock FoC land battle runs the real Fiber renderer. Two
// live bolts with different LightningEffectTypes Texture_Name rows get their own
// labeled materials, and live Fiber frames submit one indexed draw per texture from
// the shared bolt buffers. Probe meshes live in the paused battle scene only while
// the frames are recorded.
//
// Pixel readback is deliberately not asserted here: this Chromium/SwiftShader
// session returns only the cleared colour from WebGL render targets, and the paused
// battle's lighting keeps changing between canvas stills. Draw submission plus the
// per-view draw ranges are the evidence for the per-texture material split.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { useCheckout } = require('./use-checkout-universal.cjs');

const BASE = process.env.EW_BASE || 'http://127.0.0.1:8590/';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    await useCheckout(page, { fiber: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (/Shader Error|GL_INVALID|WebGL: INVALID|GPUValidationError/.test(m.text())) errors.push(m.text().slice(0, 900));
    });
    await page.goto(BASE + '#ground-offensive');
    const iframe = await page.waitForSelector('iframe#game');
    const frame = await iframe.contentFrame();
    await frame.waitForFunction(() => window.game?.world?.units?.length && window.game?.camera && !game.warming, {}, { timeout: 180000 });

    const boot = await frame.evaluate(() => {
      // Fiber hands back the live Three renderer; the mirror and native paths nest it.
      const r = game.renderer?.isFiberRenderer ? game.renderer : game.renderer?.renderer;
      return {
        backend: r?.isFiberRenderer ? 'fiber' : game.renderer?.isMirror ? 'mirror' : 'webgl',
        webgl2: !!r?.isWebGLRenderer,
        map: game.setup?.mapFile || null,
        tables: game.world?.tables?.lightning?.size || 0,
        units: game.world?.units?.length || 0
      };
    });
    console.log('boot:', boot);
    assert.equal(boot.backend, 'fiber', 'expected the Fiber renderer, got ' + boot.backend);
    assert.ok(boot.webgl2, 'Fiber renderer did not expose a WebGL2 renderer');
    assert.ok(boot.units > 0, 'no stock tactical units on the field');
    assert.ok(boot.tables > 0, 'mounted lightning tables are empty');

    // Two fixed chains in front of the paused battle camera.
    const probe = await frame.evaluate(async () => {
      const T = await import('three');
      const { Bolts } = await import('/js/game/landbolts.js');
      const g = game,
        R = g.renderer.isFiberRenderer ? g.renderer : g.renderer.renderer,
        cam = g.camera;
      g.paused = true;
      cam.updateMatrixWorld(true);
      const m = cam.matrixWorld,
        right = new T.Vector3().setFromMatrixColumn(m, 0),
        up = new T.Vector3().setFromMatrixColumn(m, 1),
        fwd = new T.Vector3().setFromMatrixColumn(m, 2).negate(),
        center = cam.position.clone().addScaledVector(fwd, 30),
        mid = side => center.clone().addScaledVector(right, side),
        half = 10,
        chain = side => [mid(side).clone().addScaledVector(up, -half), mid(side).clone().addScaledVector(up, half)];

      // One labeled material per Texture_Name; everything else is the shipping class.
      const stub = key => {
        const tint = new T.Color(key.includes('GREEN') ? 0x00ff00 : 0xff0000);
        const mat = new T.ShaderMaterial({
          uniforms: { tint: { value: tint } },
          vertexShader:
            'attribute vec4 color; varying vec4 vColor; void main() { vColor = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: 'uniform vec3 tint; varying vec4 vColor; void main() { gl_FragColor = vec4(tint * vColor.a, 1.0); }',
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
          side: T.DoubleSide
        });
        mat.name = key;
        mat.userData.texture = key;
        return mat;
      };
      class ProbeBolts extends Bolts {
        material(texture) {
          const key = (texture || 'lightning_default.tga').toUpperCase();
          if (!this.mats.has(key)) this.mats.set(key, stub(key));
          return this.mats.get(key);
        }
      }

      // Shape the probe defs like a real mounted LightningEffectTypes row.
      const real = [...(g.world.tables.lightning.values() || [])][0] || {};
      const def = texture => ({
        ...real,
        texture,
        displace: [0, 0],
        fade: [1, 1],
        width: [8, 8],
        from: [1, 1, 1, 1],
        to: [1, 1, 1, 1],
        bolts: 1,
        every: [1, 1]
      });
      const bolts = new ProbeBolts(g.scene);
      for (const [texture, side] of [
        ['probe_bolt_red.tga', -14],
        ['probe_bolt_green.tga', 14]
      ]) {
        const [a, b] = chain(side);
        bolts.strike(def(texture), a, b);
      }
      bolts.update(0, { bolts: [] }, null, cam);
      // Read back what the battle scene would draw, not the class's private state.
      const own = [...g.scene.children].filter(o => o.isMesh && String(o.material?.userData?.texture || '').startsWith('PROBE_BOLT'));
      const views = own.map(o => ({
        texture: o.material.userData.texture,
        indices: o.visible ? o.geometry.drawRange.count : 0,
        order: o.renderOrder
      }));

      // Let live Fiber frames submit the probe draws; record them on the real renderer.
      const orig = R.renderBufferDirect,
        seen = new Map();
      R.renderBufferDirect = function (camera, scene, geometry, material, object) {
        const name = material?.name || '';
        if (name.startsWith('PROBE_BOLT')) {
          const entry = seen.get(name) || { texture: name, draws: 0, indices: geometry.drawRange.count, order: object.renderOrder };
          entry.draws++;
          seen.set(name, entry);
        }
        return orig.apply(this, arguments);
      };
      const frames = R.fiberFrames;
      await new Promise(resolve => setTimeout(resolve, 400));
      R.renderBufferDirect = orig;

      for (const mesh of own) {
        g.scene.remove(mesh);
        mesh.geometry.dispose?.();
        mesh.material.dispose?.();
      }
      g.paused = false;
      return {
        views,
        submitted: [...seen.values()],
        frames: R.fiberFrames - frames,
        boltCount: bolts.bolts.length,
        buffer: bolts.pos.length,
        realTexture: real.texture || null
      };
    });

    console.log('probe:', JSON.stringify(probe));
    assert.deepEqual(
      probe.views.map(v => [v.texture, v.indices]).sort(),
      [
        ['PROBE_BOLT_GREEN.TGA', 96],
        ['PROBE_BOLT_RED.TGA', 96]
      ],
      'each Texture_Name must own its own draw range'
    );
    assert.ok(
      probe.views.every(v => v.order === 6),
      'render order changed'
    );
    assert.deepEqual(
      probe.submitted.map(d => [d.texture, d.indices]).sort(),
      [
        ['PROBE_BOLT_GREEN.TGA', 96],
        ['PROBE_BOLT_RED.TGA', 96]
      ],
      'live Fiber frames must submit one draw per Texture_Name'
    );
    assert.ok(
      probe.submitted.every(d => d.draws > 0 && d.order === 6),
      'probe draws were not submitted in order'
    );
    assert.equal(probe.realTexture, 'lightning_default.tga');
    assert.equal(probe.boltCount, 2);
    assert.equal(probe.buffer, 160 * 16 * 12);
    assert.ok(probe.frames > 0, 'the Fiber renderer did not draw during the probe');
    assert.deepEqual(errors, []);
    console.log('ok: distinct LightningEffectTypes textures draw with their own material on', boot.map, 'via', boot.backend);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
