// Browser smoke test for the built Fiber runtime: real WebGL2 renderer, real R3F frame
// draws, native nested/auxiliary passes, the r169 texture bridge, and teardown.
// Run with: node renderer-stack/test/browser.test.mjs
// Skips (exit 0) when system Chrome is unavailable; the mounted check remains the
// authoritative acceptance test.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRendererStack } from '../build.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STACK = path.resolve(HERE, '..');
const REPO = path.resolve(STACK, '..');
const requireFromRepo = createRequire(path.join(REPO, 'package.json'));
const { chromium } = requireFromRepo('playwright-core');

const HARNESS = `<!doctype html>
<meta charset="utf-8">
<title>Fiber runtime smoke</title>
<style>html,body{margin:0;background:#000}</style>
<canvas id="game" width="320" height="200" style="width:100%;height:100%;display:block"></canvas>
<script type="module">
import * as THREE from '/three.module.js';
import { createFiberRenderer } from '/runtime.js';
window.THREE = THREE;
window.createFiberRenderer = createFiberRenderer;
// The game still vendors Three r169; load the real copy when the checkout provides it.
window.OLD = await import('/three169.module.js').catch(() => null);
window.harnessReady = true;
</script>`;

function serve(buildDir) {
  const files = new Map();
  files.set('/test.html', { body: HARNESS, type: 'text/html' });
  files.set('/runtime.js', { body: readFileSync(path.join(buildDir, 'runtime.js'), 'utf8'), type: 'text/javascript' });
  for (const name of ['three.module.js', 'three.core.js'])
    files.set(`/${name}`, {
      body: readFileSync(path.join(STACK, 'node_modules', 'three', 'build', name), 'utf8'),
      type: 'text/javascript'
    });
  // Serve every emitted runtime artefact (entries, root-level shared chunks, tables).
  for (const name of readdirSync(buildDir)) {
    const file = path.join(buildDir, name);
    if (!statSync(file).isFile()) continue;
    files.set(`/${name}`, {
      body: readFileSync(file, 'utf8'),
      type: /\.(js|mjs)$/.test(name) ? 'text/javascript' : 'application/octet-stream'
    });
  }
  // The vendored r169 build the game actually uses, for a real cross-version draw.
  const vendored = path.join(REPO, 'public', 'vendor', 'three', 'build', 'three.module.js');
  if (existsSync(vendored)) files.set('/three169.module.js', { body: readFileSync(vendored, 'utf8'), type: 'text/javascript' });
  return async route => {
    const url = new URL(route.request().url());
    const file = files.get(url.pathname);
    if (!file) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ status: 200, body: file.body, contentType: file.type });
  };
}

async function probe(page) {
  return page.evaluate(async () => {
    const THREE = window.THREE;
    const canvas = document.getElementById('game');
    const results = {};
    const renderer = await window.createFiberRenderer({
      canvas,
      antialias: false,
      stencil: true,
      alpha: false,
      preserveDrawingBuffer: true,
      size: { width: 320, height: 200, top: 0, left: 0 },
      dpr: 1,
      timeout: 20000
    });

    results.isFiber = renderer.isFiberRenderer === true;
    results.revision = renderer.fiberThreeRevision;
    results.webgl2 = renderer.getContext() instanceof WebGL2RenderingContext;
    results.capabilitiesWebgl2 = renderer.capabilities.isWebGL2 === true;
    results.pixelRatio = renderer.getPixelRatio();
    results.outputColorSpace = renderer.outputColorSpace;
    results.toneMapping = renderer.toneMapping;
    results.canvasStyle = canvas.style.cssText;
    results.fiberOwnsCanvas = renderer.fiberOwnsCanvas;
    results.r3fScene = !!renderer.fiberStore?.getState().scene;

    // Caller-owned output settings still apply after creation.
    renderer.setPixelRatio(2);
    results.pixelRatioAfter = renderer.getPixelRatio();
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    results.linearAfter = renderer.outputColorSpace === THREE.LinearSRGBColorSpace;
    renderer.setPixelRatio(1);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101820);
    const camera = new THREE.PerspectiveCamera(50, 320 / 200, 0.1, 100);
    camera.position.set(0, 0, 4);

    const cube = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), new THREE.MeshBasicMaterial({ color: 0xff8844 }));
    scene.add(cube);

    // Simulate a Three r169 texture: no updateRanges / clearUpdateRanges / addUpdateRange.
    const pixels = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 255]);
    const legacyMap = new THREE.DataTexture(pixels, 2, 2, THREE.RGBAFormat);
    legacyMap.magFilter = legacyMap.minFilter = THREE.NearestFilter;
    legacyMap.needsUpdate = true;
    delete legacyMap.updateRanges;
    legacyMap.addUpdateRange = undefined;
    legacyMap.clearUpdateRanges = undefined;
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(3, 2), new THREE.MeshBasicMaterial({ map: legacyMap }));
    quad.position.z = -1.5;
    scene.add(quad);

    // A GLSL uniform texture must be bridged too.
    const legacyUniform = new THREE.DataTexture(pixels, 2, 2, THREE.RGBAFormat);
    legacyUniform.needsUpdate = true;
    delete legacyUniform.updateRanges;
    legacyUniform.addUpdateRange = undefined;
    legacyUniform.clearUpdateRanges = undefined;
    const shaderQuad = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        uniforms: { map: { value: legacyUniform } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main(){ gl_FragColor = texture2D(map, vUv); }'
      })
    );
    shaderQuad.position.set(1.2, 0.8, 0.5);
    scene.add(shaderQuad);

    renderer.render(scene, camera);
    results.firstFrame = {
      frames: renderer.fiberFrames,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      textureRanges: Array.isArray(legacyMap.updateRanges),
      textureClear: typeof legacyMap.clearUpdateRanges === 'function',
      textureAdd: typeof legacyMap.addUpdateRange === 'function',
      uniformRanges: Array.isArray(legacyUniform.updateRanges),
      uniformClear: typeof legacyUniform.clearUpdateRanges === 'function'
    };

    // Exercise r182's partial DataTexture upload path.
    legacyMap.addUpdateRange(0, 4);
    legacyMap.needsUpdate = true;
    renderer.render(scene, camera);
    results.partialUpload = { rangesLeft: legacyMap.updateRanges.length, frames: renderer.fiberFrames };

    // Nested/auxiliary passes inside one Fiber frame go through the native renderer.
    const auxScene = new THREE.Scene();
    auxScene.background = new THREE.Color(0x000000);
    auxScene.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x00ff00 })));
    const beforeNested = renderer.fiberFrames;
    let nestedDraws = 0;
    renderer.fiberRun(() => {
      renderer.render(auxScene, camera);
      nestedDraws += 1;
      renderer.render(scene, camera);
      nestedDraws += 1;
    });
    results.nested = { frameDelta: renderer.fiberFrames - beforeNested, nativeDraws: nestedDraws };

    // Manual advance on an already rendered scene draws once.
    const beforeAdvance = renderer.fiberFrames;
    renderer.fiberAdvance();
    results.advanceFrameDelta = renderer.fiberFrames - beforeAdvance;

    // Optional draw hook sees the caller's scene/camera and can chain the native draw.
    let hookCalls = 0;
    renderer.fiberDraw = (targetScene, targetCamera, drawNative) => {
      hookCalls += 1;
      drawNative(targetScene, targetCamera);
    };
    const beforeHook = renderer.fiberFrames;
    renderer.render(scene, camera);
    results.hook = { calls: hookCalls, frameDelta: renderer.fiberFrames - beforeHook };
    renderer.fiberDraw = null;

    // A real r169 scene, material and render target drawn by the r182 renderer.
    const OLD = window.OLD;
    results.r169 = null;
    if (OLD) {
      const oldScene = new OLD.Scene();
      oldScene.background = new OLD.Color(0x080810);
      oldScene.add(new OLD.AmbientLight(0xffffff, 1));
      const sun = new OLD.DirectionalLight(0xffffff, 2);
      sun.position.set(2, 3, 4);
      oldScene.add(sun);
      const oldPixels = new Uint8Array(16).fill(220);
      const oldTexture = new OLD.DataTexture(oldPixels, 2, 2, OLD.RGBAFormat);
      oldTexture.needsUpdate = true;
      const beforeShim = { ranges: 'updateRanges' in oldTexture, clear: typeof oldTexture.clearUpdateRanges };
      const oldMesh = new OLD.Mesh(
        new OLD.BoxGeometry(1.2, 1.2, 1.2),
        new OLD.MeshStandardMaterial({ color: 0x99bbff, roughness: 0.35, metalness: 0.15, map: oldTexture })
      );
      oldScene.add(oldMesh);
      const target8 = new OLD.WebGLRenderTarget(64, 64, { depthBuffer: true, stencilBuffer: true });
      const targetHdr = new OLD.WebGLRenderTarget(32, 32, { depthBuffer: true, stencilBuffer: true, type: OLD.HalfFloatType });
      renderer.setRenderTarget(target8);
      renderer.render(oldScene, camera);
      renderer.setRenderTarget(targetHdr);
      renderer.render(oldScene, camera);
      renderer.setRenderTarget(null);
      renderer.render(oldScene, camera);
      const texel = new Uint8Array(4);
      renderer.readRenderTargetPixels(target8, 32, 32, 1, 1, texel);
      results.r169 = {
        revision: OLD.REVISION,
        beforeShim,
        afterShim: { ranges: Array.isArray(oldTexture.updateRanges), clear: typeof oldTexture.clearUpdateRanges === 'function' },
        targetPixel: [...texel],
        targetSize: [target8.width, target8.height, targetHdr.width, targetHdr.height],
        triangles: renderer.info.render.triangles
      };
      target8.dispose();
      targetHdr.dispose();
    }

    // The canvas really has colour in it (preserveDrawingBuffer is on for the test).
    const gl = renderer.getContext();
    const centre = new Uint8Array(4);
    gl.readPixels(160, 100, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, centre);
    results.centrePixel = [...centre];
    const settle = ms => new Promise(resolve => setTimeout(resolve, ms));
    const drawCalls = (target, targetScene = scene) => {
      target.info.autoReset = false;
      target.info.reset();
      target.render(targetScene, camera);
      const calls = target.info.render.calls;
      target.info.autoReset = true;
      return calls;
    };

    // Caller canvas survives fiberUnmount, and native renders still work.
    await renderer.fiberUnmount();
    const framesAfterUnmount = renderer.fiberFrames;
    results.unmount = {
      framesStable: renderer.fiberFrames === framesAfterUnmount,
      stillConnected: canvas.isConnected && canvas.parentElement !== null,
      unmounted: renderer.fiberUnmounted === true,
      canvas: renderer.domElement === canvas,
      // A partial teardown must leave the context alive so native rendering continues.
      contextLost: gl.isContextLost(),
      suppressed: renderer.fiberContextLossSuppressed || 0,
      nativeCalls: drawCalls(renderer)
    };
    // R3F's teardown runs after React's effect cleanups, so also observe it once the
    // browser has had a turn. The module must have made the promise mean "teardown done".
    await settle(100);
    results.unmount.contextLostSettled = gl.isContextLost();
    results.unmount.nativeCallsSettled = drawCalls(renderer);
    // Native rendering after a partial teardown is still the r182 renderer drawing the
    // game's r169 objects, so the texture bridge must survive the unmount.
    if (window.OLD) {
      const OLD = window.OLD;
      const oldScene = new OLD.Scene();
      oldScene.background = new OLD.Color(0x050510);
      const oldMap = new OLD.DataTexture(new Uint8Array(16).fill(200), 2, 2, OLD.RGBAFormat);
      oldMap.needsUpdate = true;
      delete oldMap.updateRanges;
      oldMap.addUpdateRange = undefined;
      oldMap.clearUpdateRanges = undefined;
      oldScene.add(new OLD.Mesh(new OLD.BoxGeometry(1, 1, 1), new OLD.MeshBasicMaterial({ map: oldMap })));
      let oldError = null;
      try {
        drawCalls(renderer, oldScene);
      } catch (error) {
        oldError = String(error && error.message ? error.message : error);
      }
      results.unmount.r169AfterUnmount = {
        error: oldError,
        ranges: Array.isArray(oldMap.updateRanges),
        clear: typeof oldMap.clearUpdateRanges === 'function'
      };
    }
    await renderer.dispose();
    results.dispose = {
      disposed: renderer.fiberDisposed === true,
      canvasKept: canvas.isConnected,
      // No caller context was supplied, so the module owns the context and loses it.
      contextLost: gl.isContextLost()
    };

    // A self-created canvas is removed by dispose, and its context is really lost.
    const owned = await window.createFiberRenderer({ size: { width: 64, height: 64 }, dpr: 1, timeout: 20000 });
    const ownedCanvas = owned.domElement;
    const ownedContext = owned.getContext();
    document.body.appendChild(ownedCanvas);
    owned.render(scene, camera);
    const ownedFrames = owned.fiberFrames;
    await owned.dispose();
    await settle(100);
    results.ownedCanvas = {
      owns: owned.fiberOwnsCanvas === true,
      frames: ownedFrames,
      removed: !ownedCanvas.isConnected,
      contextLost: ownedContext.isContextLost()
    };

    // A caller-provided WebGL2 context belongs to the caller. R3F's own unmount
    // unconditionally force-loses whatever renderer instance it was configured with, so
    // both the partial unmount and a dispose that did not ask for a loss must keep it.
    const callerCanvas = document.createElement('canvas');
    callerCanvas.width = 96;
    callerCanvas.height = 64;
    const callerContext = callerCanvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, stencil: true });
    const caller = await window.createFiberRenderer({
      canvas: callerCanvas,
      context: callerContext,
      size: { width: 96, height: 64, top: 0, left: 0 },
      dpr: 1,
      timeout: 20000
    });
    caller.render(scene, camera);
    await caller.fiberUnmount();
    results.callerContext = {
      sameContext: caller.getContext() === callerContext,
      suppressed: caller.fiberContextLossSuppressed || 0,
      aliveAfterUnmount: callerContext.isContextLost() === false
    };
    await settle(100);
    results.callerContext.aliveAfterUnmountSettled = callerContext.isContextLost() === false;
    results.callerContext.nativeFrameAfterUnmount = drawCalls(caller) > 0;
    await caller.dispose();
    await settle(100);
    results.callerContext.aliveAfterDispose = callerContext.isContextLost() === false;
    if (!callerContext.isContextLost()) callerContext.getExtension('WEBGL_lose_context')?.loseContext();

    // The nested renderer options are also a supported way to supply a context.
    const nestedCanvas = document.createElement('canvas');
    const nestedContext = nestedCanvas.getContext('webgl2');
    const nested = await window.createFiberRenderer({
      canvas: nestedCanvas,
      gl: { context: nestedContext },
      size: { width: 32, height: 32 }
    });
    await nested.dispose();
    results.nestedCallerContext = {
      sameContext: nested.getContext() === nestedContext,
      aliveAfterDispose: !nestedContext.isContextLost()
    };
    if (!nestedContext.isContextLost()) nestedContext.getExtension('WEBGL_lose_context')?.loseContext();

    // An explicit forceContextLoss:true is still honoured for a caller context.
    const optInCanvas = document.createElement('canvas');
    optInCanvas.width = 64;
    optInCanvas.height = 48;
    const optInContext = optInCanvas.getContext('webgl2', { antialias: false, alpha: false, stencil: true });
    const optIn = await window.createFiberRenderer({
      canvas: optInCanvas,
      context: optInContext,
      forceContextLoss: true,
      size: { width: 64, height: 48, top: 0, left: 0 },
      dpr: 1,
      timeout: 20000
    });
    optIn.render(scene, camera);
    await optIn.dispose();
    await settle(100);
    results.callerContextOptIn = { contextLost: optInContext.isContextLost() === true };
    if (!optInContext.isContextLost()) optInContext.getExtension('WEBGL_lose_context')?.loseContext();

    // A rejected context must fail cleanly instead of leaking a root.
    const broken = document.createElement('canvas');
    broken.getContext = () => null;
    try {
      await window.createFiberRenderer({ canvas: broken, timeout: 5000 });
      results.failure = 'no error';
    } catch (error) {
      results.failure = String(error && error.message ? error.message : error);
    }
    return results;
  });
}

async function main() {
  const buildDir = mkdtempSync(path.join(tmpdir(), 'ewr-fiber-runtime-'));
  let browser = null;
  try {
    await buildRendererStack({ outputDir: buildDir, log: () => {} });
    try {
      browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
    } catch (error) {
      console.log(`SKIP renderer-stack browser smoke: system Chrome unavailable (${error.message.split('\n')[0]})`);
      return;
    }
    const page = await browser.newPage({ viewport: { width: 480, height: 320 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      const text = message.text();
      // The final negative probe deliberately asks for a canvas with no WebGL2 context;
      // three logs that rejection before throwing it.
      if (/Error creating WebGL context/.test(text)) return;
      if (/Shader Error|GL_INVALID|WebGL: INVALID_|three\.WebGLRenderer: Error/i.test(text)) errors.push(text.slice(0, 800));
    });
    await page.route('http://fiber.test/**', serve(buildDir));
    await page.goto('http://fiber.test/test.html');
    await page.waitForFunction(() => window.harnessReady === true, null, { timeout: 30000 });
    const result = await probe(page);
    console.log(JSON.stringify(result, null, 2));
    assert.deepEqual(errors, [], 'No WebGL or shader errors during the smoke test');

    assert.equal(result.isFiber, true, 'renderer.isFiberRenderer must be true');
    assert.equal(result.revision, '182', 'the runtime must use Three r182');
    assert.equal(result.webgl2, true, 'the context must be a real WebGL2RenderingContext');
    assert.equal(result.capabilitiesWebgl2, true);
    assert.equal(result.pixelRatio, 1, 'caller dpr is preserved');
    assert.equal(result.pixelRatioAfter, 2, 'caller can set the pixel ratio natively');
    assert.equal(result.linearAfter, true, 'caller owns the output colour space');
    assert.equal(result.outputColorSpace, 'srgb', 'R3F must not force a colour space');
    assert.equal(result.toneMapping, 0, 'R3F must not force ACES tone mapping');
    assert.match(result.canvasStyle, /width:\s*100%/, 'caller canvas CSS is preserved');
    assert.equal(result.fiberOwnsCanvas, false);
    assert.equal(result.r3fScene, true, 'the manual root is configured');

    assert.equal(result.firstFrame.frames, 1, 'one top-level render is one Fiber frame');
    assert.equal(result.firstFrame.calls > 0, true, 'the native renderer drew');
    assert.equal(result.firstFrame.triangles > 0, true, 'real geometry reached the GPU');
    assert.equal(result.firstFrame.textureRanges, true, 'material texture got updateRanges');
    assert.equal(result.firstFrame.textureClear, true, 'material texture got clearUpdateRanges');
    assert.equal(result.firstFrame.textureAdd, true, 'material texture got addUpdateRange');
    assert.equal(result.firstFrame.uniformRanges, true, 'GLSL uniform texture got updateRanges');
    assert.equal(result.firstFrame.uniformClear, true, 'GLSL uniform texture got clearUpdateRanges');
    assert.equal(result.partialUpload.rangesLeft, 0, 'r182 clears the bridged update ranges after upload');
    assert.equal(result.partialUpload.frames, 2);

    assert.equal(result.nested.frameDelta, 1, 'nested passes share one Fiber frame');
    assert.equal(result.nested.nativeDraws, 2);
    assert.equal(result.advanceFrameDelta, 1, 'manual advance draws one Fiber frame');
    assert.equal(result.hook.calls, 1);
    assert.equal(result.hook.frameDelta, 1);
    assert.notDeepEqual(result.centrePixel, [0, 0, 0, 0], 'the canvas contains rendered colour');
    if (result.r169) {
      assert.equal(result.r169.revision, '169', 'the cross-version probe uses the vendored r169 build');
      assert.deepEqual(result.r169.beforeShim, { ranges: false, clear: 'undefined' }, 'r169 textures really lack the r182 members');
      assert.deepEqual(result.r169.afterShim, { ranges: true, clear: true }, 'r169 textures are bridged before upload');
      assert.equal(result.r169.targetPixel[3] > 0, true, 'an r169 WebGLRenderTarget receives the draw');
      assert.deepEqual(result.r169.targetSize, [64, 64, 32, 32]);
      assert.equal(result.r169.triangles > 0, true);
    }

    assert.equal(result.unmount.unmounted, true);
    assert.equal(result.unmount.framesStable, true, 'native renders after unmount do not count as Fiber frames');
    assert.equal(result.unmount.stillConnected, true, 'unmount never removes a caller canvas');
    assert.equal(result.unmount.canvas, true, 'domElement stays the caller canvas');
    assert.equal(result.unmount.contextLost, false, 'fiberUnmount must not lose the context');
    assert.equal(result.unmount.contextLostSettled, false, 'fiberUnmount waits for R3F teardown before resolving');
    assert.equal(result.unmount.suppressed >= 1, true, "R3F's own unmount context loss is intercepted");
    assert.equal(result.unmount.nativeCalls > 0, true, 'native rendering still reaches the GPU after unmount');
    assert.equal(result.unmount.nativeCallsSettled > 0, true, 'native rendering survives R3F teardown');
    if (result.unmount.r169AfterUnmount) {
      assert.equal(result.unmount.r169AfterUnmount.error, null, 'r169 textures still draw natively after unmount');
      assert.deepEqual(
        [result.unmount.r169AfterUnmount.ranges, result.unmount.r169AfterUnmount.clear],
        [true, true],
        'the r169 texture bridge survives a partial teardown'
      );
    }
    assert.equal(result.dispose.disposed, true);
    assert.equal(result.dispose.canvasKept, true, 'dispose never removes a caller canvas');
    assert.equal(result.dispose.contextLost, true, 'dispose loses a module-owned context by default');
    assert.equal(result.ownedCanvas.owns, true);
    assert.equal(result.ownedCanvas.frames >= 1, true);
    assert.equal(result.ownedCanvas.removed, true, 'dispose removes a self-created canvas');
    assert.equal(result.ownedCanvas.contextLost, true, 'dispose loses a self-created context');
    assert.equal(result.callerContext.sameContext, true, 'the caller WebGL2 context is adopted as-is');
    assert.equal(result.callerContext.suppressed >= 1, true, "R3F's unmount context loss is intercepted");
    assert.equal(result.callerContext.aliveAfterUnmount, true, 'a caller context survives fiberUnmount');
    assert.equal(result.callerContext.aliveAfterUnmountSettled, true, 'a caller context survives deferred R3F teardown');
    assert.equal(result.callerContext.nativeFrameAfterUnmount, true, 'native rendering continues on the caller context');
    assert.equal(result.callerContext.aliveAfterDispose, true, 'a caller context survives dispose without forceContextLoss');
    assert.deepEqual(result.nestedCallerContext, { sameContext: true, aliveAfterDispose: true }, 'nested gl options preserve a caller context too');
    assert.equal(result.callerContextOptIn.contextLost, true, 'forceContextLoss:true still loses a caller context');
    assert.match(result.failure, /WebGL/i, 'a missing WebGL2 context rejects cleanly');

    console.log('PASS renderer-stack runtime: WebGL2 r182, real Fiber frames, re-entrancy guard, texture bridge, teardown.');
  } finally {
    if (browser) await browser.close();
    rmSync(buildDir, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
