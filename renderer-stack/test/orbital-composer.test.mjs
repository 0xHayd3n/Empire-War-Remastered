// Focused regression for the orbital postprocessing resolution contract.
//
// The game's Renderer.resize() sets the pixel ratio from gfx.pixelRatio() (the
// resolution scale and SSAA adjustment) and only then calls setSize(cssW, cssH,
// false). CSS size therefore stays put while the WebGL drawing buffer changes.
// EffectComposer.setSize() derives its buffers and pass resolutions from
// renderer.getDrawingBufferSize(), so the orbital composer has to treat a
// drawing-buffer change as a resize, not just a CSS size change.
//
// This runs the real bundled orbital module (build.mjs + the browser fixture
// entry) on a real Fiber WebGL2 renderer in system Chrome, holds the CSS size
// fixed, and traces what the composer actually binds each frame: render-target
// sizes, the input buffer's depth texture, the effect resolution uniforms and
// the GL storage allocations. Node-side assertions compare them with the real
// drawing buffer.
//
// Run with: node renderer-stack/test/orbital-composer.test.mjs
// Skips (exit 0) when system Chrome is unavailable; the mounted Universal check
// remains the authoritative acceptance test.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRendererStack } from '../build.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STACK = path.resolve(HERE, '..');
const REPO = path.resolve(STACK, '..');
const FIXTURE_ENTRY = path.join(HERE, 'fixtures', 'orbital-browser-entry.js');
const requireFromRepo = createRequire(path.join(REPO, 'package.json'));
const { chromium } = requireFromRepo('playwright-core');

// 320x200 CSS, held fixed for the whole run; only the pixel ratio moves.
const CSS = [320, 200];
const HARNESS = `<!doctype html>
<meta charset="utf-8">
<title>Orbital composer resolution</title>
<style>html,body{margin:0;background:#000}#game{display:block}</style>
<canvas id="game" width="320" height="200" style="width:${CSS[0]}px;height:${CSS[1]}px"></canvas>
<script type="module">
import { THREE, createSpaceAtmosphere } from '/orbital.js';
import { createFiberRenderer } from '/runtime.js';
window.THREE = THREE;
window.createSpaceAtmosphere = createSpaceAtmosphere;
window.createFiberRenderer = createFiberRenderer;
window.harnessReady = true;
</script>`;

function serve(buildDir) {
  const files = new Map();
  files.set('/test.html', { body: HARNESS, type: 'text/html' });
  const emit = (urlPath, file) => {
    const ext = path.extname(file);
    files.set(urlPath, {
      body: readFileSync(file, ext === '.bin' ? undefined : 'utf8'),
      type: ext === '.bin' ? 'application/octet-stream' : 'text/javascript'
    });
  };
  for (const name of ['three.module.js', 'three.core.js'])
    emit(`/${name}`, path.join(STACK, 'node_modules', 'three', 'build', name));
  // Every emitted artefact: entries, shared chunks and tables/*.bin.
  const walk = dir => {
    for (const entry of readdirSync(dir)) {
      const file = path.join(dir, entry);
      if (statSync(file).isDirectory()) walk(file);
      else emit(`/${path.relative(buildDir, file).split(path.sep).join('/')}`, file);
    }
  };
  walk(buildDir);
  return async route => {
    const url = new URL(route.request().url());
    const file = files.get(url.pathname);
    if (!file) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ status: 200, body: file.body, contentType: file.type });
  };
}

async function probe(page) {
  return page.evaluate(async ({ width, height }) => {
    const THREE = window.THREE;
    const canvas = document.getElementById('game');
    const renderer = await window.createFiberRenderer({
      canvas,
      antialias: false,
      stencil: true,
      alpha: false,
      preserveDrawingBuffer: true,
      size: { width, height, top: 0, left: 0 },
      dpr: 1,
      timeout: 20000
    });

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101820);
    const disk = new THREE.Mesh(new THREE.SphereGeometry(120, 24, 12), new THREE.MeshBasicMaterial({ color: 0x8899aa }));
    disk.position.set(0, 0, -600);
    scene.add(disk);

    const camera = new THREE.PerspectiveCamera(42, width / height, 20, 90000);
    camera.position.set(0, 0, 900);
    camera.updateMatrixWorld(true);

    const lighting = {
      sunDir: { value: new THREE.Vector3(1, 0, 0) },
      sunColor: { value: new THREE.Color(0xfff0dd) }
    };
    const post = { begin: () => true, flare: true, r: null };
    const view = {
      renderer,
      scene,
      bgScene: new THREE.Scene(),
      camera,
      post,
      width,
      height,
      rig: { spec: {}, bounds: { minX: -1200, maxX: 1200, minY: -800, maxY: 800 } },
      updateShadows() {}
    };

    // The real production constructor: atmosphere tables, tone mapping and FXAA.
    const orbital = await window.createSpaceAtmosphere(view, {
      dominantDisk: () => null,
      lighting,
      incidentTargetsGL: () => {},
      neighborhood: () => ({ map: 'orbital-composer-fixture' })
    });

    // Trace what the composer actually binds/allocates while one frame renders.
    const trace = { on: false, targets: [], uniforms: [], allocations: [] };
    const setRenderTarget = renderer.setRenderTarget;
    renderer.setRenderTarget = function (target, ...rest) {
      if (trace.on) {
        // three sizes a render target's colour buffer and its depth attachment
        // (renderbuffer or depth texture) from target.width/height, so the one
        // traced size covers both.
        trace.targets.push(
          target
            ? {
                color: [target.width, target.height],
                depthBuffer: target.depthBuffer === true,
                depthTexture: !!(target.depthTexture && target.depthTexture.isDepthTexture)
              }
            : 'screen'
        );
      }
      return setRenderTarget.call(this, target, ...rest);
    };
    const nativeRender = renderer.render;
    renderer.render = function (target, targetCamera) {
      if (trace.on) {
        const material = target && target.children && target.children[0] && target.children[0].material;
        const resolution = material && material.uniforms && material.uniforms.resolution && material.uniforms.resolution.value;
        if (resolution && Number.isFinite(resolution.x)) trace.uniforms.push([Math.round(resolution.x), Math.round(resolution.y)]);
      }
      return nativeRender.call(this, target, targetCamera);
    };
    const gl = renderer.getContext();
    const texStorage2D = gl.texStorage2D.bind(gl);
    gl.texStorage2D = function (target, levels, format, w, h) {
      if (trace.on) trace.allocations.push([w, h]);
      return texStorage2D(target, levels, format, w, h);
    };
    const texImage2D = gl.texImage2D.bind(gl);
    gl.texImage2D = function (...args) {
      if (trace.on && args.length >= 9) trace.allocations.push([args[3], args[4]]);
      return texImage2D(...args);
    };

    // The game's own contract: the native draw starts by asking post.begin() for
    // its target, which the orbital module redirects into the composer input buffer.
    const drawNative = () => {
      post.begin();
      renderer.render(scene, camera);
    };
    const world = { time: 12 };
    const steps = [];
    function frame(label) {
      trace.targets.length = 0;
      trace.uniforms.length = 0;
      trace.allocations.length = 0;
      trace.on = true;
      try {
        // The production shape: the whole composer draw inside one Fiber frame
        // (public/js/game/render.js draw()).
        renderer.fiberFrame(() => orbital.render(world, 1 / 60, drawNative));
      } finally {
        trace.on = false;
      }
      const rect = canvas.getBoundingClientRect();
      steps.push({
        label,
        pixelRatio: renderer.getPixelRatio(),
        drawingBuffer: [canvas.width, canvas.height],
        cssPx: [canvas.style.width, canvas.style.height],
        cssRect: [Math.round(rect.width), Math.round(rect.height)],
        targets: trace.targets.slice(),
        uniforms: trace.uniforms.slice(),
        allocations: trace.allocations.slice(),
        frames: orbital.frames,
        sample: orbital.sample()
      });
    }
    const resize = ratio => {
      // The game's own order: pixel ratio first, then setSize with updateStyle=false.
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
    };

    resize(1);
    frame('initial');
    // A resolution/SSAA drop: identical CSS box, smaller drawing buffer.
    resize(0.5);
    frame('lower-ratio');
    resize(1);
    frame('restored');
    // A supersample-style raise: identical CSS box, larger drawing buffer.
    resize(2);
    frame('raised-ratio');
    // Nothing changed since the previous frame, so nothing may be reallocated.
    frame('raised-ratio-repeat');

    const gl2 = renderer.getContext();
    const centre = new Uint8Array(4);
    gl2.readPixels(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1, gl2.RGBA, gl2.UNSIGNED_BYTE, centre);

    const result = {
      floating: renderer.extensions.has('EXT_color_buffer_float'),
      webgl2: renderer.getContext() instanceof WebGL2RenderingContext,
      revision: renderer.fiberThreeRevision,
      steps,
      centrePixel: [...centre],
      draw: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles },
      canvasStyle: canvas.style.cssText
    };
    orbital.dispose();
    await renderer.dispose();
    return result;
  }, { width: CSS[0], height: CSS[1] });
}

async function main() {
  const buildDir = mkdtempSync(path.join(tmpdir(), 'ewr-orbital-composer-'));
  let browser = null;
  try {
    await buildRendererStack({ outputDir: buildDir, orbitalEntry: FIXTURE_ENTRY, log: () => {} });
    try {
      browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
    } catch (error) {
      console.log(`SKIP renderer-stack orbital composer: system Chrome unavailable (${error.message.split('\n')[0]})`);
      return;
    }
    const page = await browser.newPage({ viewport: { width: 480, height: 320 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (/Shader Error|GL_INVALID|WebGL: INVALID_|three\.WebGLRenderer: Error|Takram/i.test(message.text()))
        errors.push(message.text().slice(0, 800));
    });
    await page.route('http://fiber.test/**', serve(buildDir));
    await page.goto('http://fiber.test/test.html');
    await page.waitForFunction(() => window.harnessReady === true, null, { timeout: 30000 });
    const result = await probe(page);
    console.log(JSON.stringify(result, null, 2));
    assert.deepEqual(errors, [], 'No WebGL, shader or atmosphere errors while compositing');
    assert.equal(result.webgl2, true, 'the orbital composer must run on a real WebGL2 context');
    assert.equal(result.revision, '182');
    assert.match(result.canvasStyle, /width:\s*320px/, 'CSS size stays caller-owned');

    const step = label => {
      const found = result.steps.find(entry => entry.label === label);
      assert.ok(found, `missing step ${label}`);
      return found;
    };
    const initial = step('initial');
    const lower = step('lower-ratio');
    const restored = step('restored');
    const raised = step('raised-ratio');
    const repeat = step('raised-ratio-repeat');

    // Sanity: the real production composer drew and the ratio really moved.
    assert.deepEqual(initial.drawingBuffer, [320, 200], 'initial drawing buffer');
    assert.deepEqual(lower.drawingBuffer, [160, 100], 'the lower ratio shrinks the real drawing buffer');
    assert.deepEqual(restored.drawingBuffer, [320, 200]);
    assert.deepEqual(raised.drawingBuffer, [640, 400], 'the raised ratio grows the real drawing buffer');
    assert.equal(initial.frames > 0, true, 'the composer really rendered');
    assert.equal(initial.sample.mode, 'planet', 'the fixture poses a real orbital body');
    assert.notDeepEqual(result.centrePixel, [0, 0, 0, 0], 'the composite reached the canvas');
    assert.equal(
      result.centrePixel.slice(0, 3).some(channel => channel > 8),
      true,
      `the composite carries real orbital colour, not a cleared canvas (${result.centrePixel.join(',')})`
    );
    assert.equal(result.draw.triangles > 0, true, 'the composited passes reached the GPU');
    for (const entry of result.steps) {
      assert.deepEqual(entry.cssRect, [320, 200], `${entry.label} must not resize the CSS box`);
      assert.deepEqual(entry.cssPx, ['320px', '200px'], `${entry.label} canvas CSS stays caller-owned`);
    }
    if (result.floating) assert.equal(initial.sample.atmosphere, true, 'the atmosphere effect is composited on this device');
    else assert.equal(initial.sample.atmosphere, false, 'without float colour buffers the composer still runs tone mapping + FXAA');
    const composerTargets = entry => entry.targets.filter(target => target !== 'screen');
    assert.equal(composerTargets(initial).length > 0, true, 'the composer binds its own targets');
    assert.equal(
      composerTargets(initial).every(target => target.depthBuffer),
      true,
      'the composer input buffer keeps its depth attachment'
    );
    assert.equal(
      composerTargets(initial).some(target => target.depthTexture),
      result.floating && initial.sample.atmosphere,
      'the depth texture attached by the atmosphere effect exists exactly when it composites'
    );

    // Every frame the composer's real targets follow the drawing buffer, not the CSS box.
    for (const entry of result.steps) {
      const expected = entry.drawingBuffer;
      const targets = composerTargets(entry);
      assert.notEqual(targets.length, 0, `${entry.label}: the composer bound no targets`);
      for (const target of targets)
        assert.deepEqual(
          target.color,
          expected,
          `${entry.label}: composer colour/depth target must match the ${expected.join('x')} drawing buffer`
        );
      assert.notEqual(entry.uniforms.length, 0, `${entry.label}: no effect resolution uniforms were traced`);
      for (const resolution of entry.uniforms)
        assert.deepEqual(resolution, expected, `${entry.label}: effect resolution uniforms must match the ${expected.join('x')} drawing buffer`);
    }

    // The change of ratio is the only resizing, and it really reallocates.
    assert.equal(
      lower.allocations.some(([w, h]) => w === 160 && h === 100),
      true,
      'the lowered ratio really reallocates GL storage at the new drawing-buffer size'
    );
    assert.equal(
      composerTargets(lower).every(target => target.color[0] !== 320 || target.color[1] !== 200),
      true,
      'no composer target may keep the previous logical size after a ratio change'
    );
    assert.deepEqual(repeat.allocations, [], 'a frame with no size or ratio change must not reallocate buffers');
    console.log('PASS renderer-stack orbital composer: buffers and effect resolutions follow the drawing buffer, CSS untouched, no redundant resizes.');
  } finally {
    if (browser) await browser.close();
    rmSync(buildDir, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
