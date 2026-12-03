/**
 * Isolated React Three Fiber / Three r182 WebGL2 renderer for the Universal preview.
 *
 * The game, its workers and its save data keep using the vendored Three r169 that ships
 * in `public/vendor/three`. This module installs a second, independent Three r182 renderer
 * (the only Three instance that is allowed to own the WebGL2 context) and drives it from
 * React Three Fiber. Game code keeps calling the ordinary renderer API:
 *
 *     const gl = await createFiberRenderer({ antialias: true, stencil: true });
 *     container.appendChild(gl.domElement);
 *     gl.outputColorSpace = THREE.LinearSRGBColorSpace; // r169 constant, same string
 *     gl.setPixelRatio(1.5);
 *     gl.setSize(width, height);
 *     gl.render(scene, camera); // scene/camera built from r169 objects
 *
 * Every top-level `render(scene, camera)` is executed inside one React Three Fiber frame
 * (`useFrame` with a render priority, advanced manually through the root store), so R3F
 * subscribers run before the draw and the native WebGLRenderer performs it. Calls made
 * while a frame is already running (a composer pass, a shadow/reflection pass, a nested
 * auxiliary scene) go straight to the native renderer: this re-entrancy guard is what
 * lets an atmosphere/composer layer wrap the game's whole multi-pass draw with:
 *
 *     gl.fiberRun(() => {
 *       // any number of synchronous gl.render(...) calls here stay native
 *       orbitalComposer.render(dt); // which eventually calls the game's draw
 *     });
 *
 * All other native methods and options are untouched (`setSize` only keeps the caller's
 * CSS when the caller supplied the canvas; `dispose` also tears Fiber down; R3F's own
 * unmount context loss is muted so a partial teardown leaves the context alive). DPR,
 * output color space, tone mapping and canvas ownership stay with the caller.
 *
 * r169 -> r182 texture bridge: r182's texture uploader reads `texture.updateRanges` and
 * calls `texture.clearUpdateRanges()`, which r169 texture instances do not have. Every
 * texture that reaches a draw call - material properties, GLSL `uniforms` and the
 * scene background/environment - is upgraded with those two members (plus
 * `addUpdateRange`) before r182 uploads it. This is a compatibility shim, not a
 * migration: the game keeps creating r169 textures.
 *
 * No game simulation, save data or option state is read or written here.
 */
import { Fragment, createElement, useLayoutEffect } from 'react';
import { createRoot, unmountComponentAtNode, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { compileUntilReady } from './compile-ready.js';

// WebGLRenderer constructor parameters. Everything else on the options object is either
// this module's own configuration or a React Three Fiber root configuration prop.
const GL_PARAMS = [
  'context',
  'precision',
  'alpha',
  'premultipliedAlpha',
  'antialias',
  'stencil',
  'preserveDrawingBuffer',
  'depth',
  'powerPreference',
  'failIfMajorPerformanceCaveat',
  'logarithmicDepthBuffer'
];

// R3F reports root teardown completion promptly; this only stops a lost callback from
// hanging dispose.
const UNMOUNT_FALLBACK_MS = 5000;

function nowSeconds() {
  const now = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
  return now / 1000;
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function resolveCanvas(options) {
  const provided = options.canvas || options.dom || options.domElement || null;
  if (provided) return { canvas: provided, ownsCanvas: false };
  if (typeof document === 'undefined' || typeof document.createElement !== 'function')
    throw new Error('createFiberRenderer needs a canvas outside a browser document');
  const canvas = document.createElement('canvas');
  canvas.dataset.renderer = 'fiber';
  return { canvas, ownsCanvas: true };
}

function glProps(options) {
  const props = {};
  // Accept both the flat form used by the game (`{ antialias, ... }`) and the nested R3F
  // shape (`{ gl: { antialias, ... } }`). The renderer instance itself is always ours.
  if (isPlainObject(options.gl)) Object.assign(props, options.gl);
  for (const key of GL_PARAMS) if (options[key] !== undefined) props[key] = options[key];
  return props;
}

function rootConfig(options, renderer, dpr) {
  // Frames are always driven by this module (one `advance` per top-level render or
  // `fiberRun` block). R3F's own rAF loop would draw the last scene outside that scope.
  const config = { gl: renderer, frameloop: 'never', dpr };
  if (options.size) config.size = options.size;
  else if (Number.isFinite(options.width) && Number.isFinite(options.height))
    config.size = { width: options.width, height: options.height, top: 0, left: 0 };
  if (options.scene) config.scene = options.scene;
  if (options.camera) config.camera = options.camera;
  if (options.shadows !== undefined) config.shadows = options.shadows;
  if (typeof options.events === 'function') config.events = options.events;
  if (typeof options.onCreated === 'function') config.onCreated = options.onCreated;
  if (options.performance) config.performance = options.performance;
  if (options.onPointerMissed) config.onPointerMissed = options.onPointerMissed;
  if (options.legacy !== undefined) config.legacy = options.legacy;
  return config;
}

function withTimeout(promise, ms, label) {
  if (!(ms > 0)) return promise;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function waitForMount(ms, isMounted) {
  return new Promise((resolve, reject) => {
    if (isMounted()) return resolve();
    const deadline = Date.now() + ms;
    const tick = () => {
      if (isMounted()) return resolve();
      if (Date.now() >= deadline) return reject(new Error(`createFiberRenderer mount timed out after ${ms}ms`));
      setTimeout(tick, 16);
    };
    tick();
  });
}

// ---------------------------------------------------------------------------
// Three r169 texture compatibility
// ---------------------------------------------------------------------------

function defineMember(target, name, value) {
  // Non-enumerable so cloning/serialising a game texture does not pick up shims.
  Object.defineProperty(target, name, { value, writable: true, configurable: true, enumerable: false });
}

function compatTexture(texture) {
  if (!texture || texture.isTexture !== true) return texture;
  if (!Array.isArray(texture.updateRanges)) texture.updateRanges = [];
  if (typeof texture.addUpdateRange !== 'function')
    defineMember(texture, 'addUpdateRange', function addUpdateRange(start, count) {
      if (!Array.isArray(this.updateRanges)) this.updateRanges = [];
      this.updateRanges.push({ start, count });
    });
  if (typeof texture.clearUpdateRanges !== 'function')
    defineMember(texture, 'clearUpdateRanges', function clearUpdateRanges() {
      if (Array.isArray(this.updateRanges)) this.updateRanges.length = 0;
    });
  return texture;
}

function compatUniformValue(value, visit, depth = 0) {
  if (!value || depth > 2) return;
  if (value.isTexture === true) {
    visit(value);
    return;
  }
  if (Array.isArray(value)) for (const entry of value) compatUniformValue(entry, visit, depth + 1);
}

/**
 * Upgrade every texture a draw call can bind: material texture properties (map, normalMap,
 * envMap, any custom texture property) and GLSL uniforms. r182 reads `texture.updateRanges`
 * inside its DataTexture upload path, so a texture missed here would throw on first use.
 */
function compatMaterial(material, visit = compatTexture) {
  if (!material || material.isMaterial !== true) return;
  for (const key of Object.keys(material)) {
    const value = material[key];
    if (value && value.isTexture === true) visit(value);
  }
  const uniforms = material.uniforms;
  if (uniforms)
    for (const key of Object.keys(uniforms)) {
      const uniform = uniforms[key];
      if (uniform && typeof uniform === 'object') compatUniformValue(uniform.value, visit);
    }
}

function compatScene(scene) {
  if (!scene) return;
  if (scene.background && scene.background.isTexture === true) compatTexture(scene.background);
  if (scene.environment && scene.environment.isTexture === true) compatTexture(scene.environment);
}

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

/**
 * Create a real Three r182 WebGL2 renderer driven by a React Three Fiber manual root.
 *
 * @param {object} [options]
 * @param {HTMLCanvasElement|OffscreenCanvas} [options.canvas] Caller-owned canvas (also
 *   `dom`/`domElement`). When omitted a plain canvas is created and removed on dispose.
 * @param {THREE.Scene} [options.scene] Adopted into the R3F store. R3F disposes its own
 *   scene on unmount; pass `disposeScene: false` to keep a caller scene alive.
 * @param {THREE.Camera} [options.camera] Adopted into the R3F store.
 * @param {{width:number,height:number,top?:number,left?:number}} [options.size] Initial
 *   R3F size. Falls back to the canvas/parent size, then to the caller's setSize.
 * @param {number|number[]} [options.dpr] Initial pixel ratio. Defaults to the renderer's
 *   current ratio so R3F never changes a caller-chosen one.
 * @param {number} [options.timeout=15000] Mount timeout in milliseconds.
 * @param {number} [options.framePriority=1] `useFrame` priority that owns the draw.
 * @param {(scene,camera,drawNative)=>void} [options.draw] Optional draw replacement
 *   assigned to `renderer.fiberDraw`.
 * @param {boolean} [options.preserveCanvasStyle] Keep the caller's canvas CSS through
 *   R3F/three resizes. Defaults to true when the canvas was supplied.
 * @param {boolean} [options.disposeScene] Let R3F dispose the adopted scene on unmount.
 *   Defaults to false when the caller supplied one.
 * @param {boolean} [options.disposeCanvas=true] Remove a self-created canvas on dispose.
 * @param {boolean} [options.forceContextLoss=true] Lose the context when the renderer is
 *   disposed. A root unmount never loses it: the caller keeps a live canvas and context,
 *   and the module applies this option itself when `dispose` runs.
 * @param {string} [options.outputColorSpace] Output colour space after R3F's configure pass.
 * @param {number} [options.toneMapping] Tone mapping after R3F's configure pass.
 * @returns {Promise<THREE.WebGLRenderer>} the live renderer, with Fiber handles attached.
 */
export async function createFiberRenderer(options = {}) {
  if (!options || typeof options !== 'object') options = {};
  const { canvas, ownsCanvas } = resolveCanvas(options);
  const timeoutMs = Number.isFinite(options.timeout) ? Math.max(0, options.timeout) : 15000;
  const framePriority = Number.isFinite(options.framePriority) ? Math.max(1, options.framePriority) : 1;
  const disposeScene = options.disposeScene !== undefined ? !!options.disposeScene : !options.scene;
  const preserveCanvasStyle = options.preserveCanvasStyle !== undefined ? !!options.preserveCanvasStyle : !ownsCanvas;
  const params = glProps(options);
  // Use the same flattened options as Three so nested caller contexts are also preserved.
  const loseContext = options.forceContextLoss !== undefined ? !!options.forceContextLoss : !params.context;

  const renderer = new THREE.WebGLRenderer({ ...params, canvas });
  const nativeRender = renderer.render;
  const nativeRenderBufferDirect = renderer.renderBufferDirect;
  const nativeSetSize = renderer.setSize;
  const nativeDispose = renderer.dispose;
  const nativeForceContextLoss = renderer.forceContextLoss;

  // --- Fiber state ---------------------------------------------------------
  const root = createRoot(canvas);
  let store = null;
  let mounted = false;
  let active = true;
  let disposed = false;
  let disposal = null;
  let canvasRemoved = false;
  let inFrame = false;
  let frameBodyRan = false;
  let frameDrew = false;
  let frameBlock = null;
  let pending = null;
  let last = null;
  let fiberFrames = 0;
  // R3F's root teardown always force-loses the context of the renderer instance it was
  // configured with, caller-provided or not, and it runs after React's effect cleanups.
  // The module owns context lifetime (`loseContext`), so it is muted for the teardown.
  let unmounting = false;
  let suppressedContextLoss = 0;
  let resolveReady;
  let rejectReady;
  const ready = new Promise((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  // The rejection is delivered through `await createFiberRenderer`; avoid an unhandled
  // rejection when a caller only stores the promise.
  ready.catch(() => {});

  // A battle can be replaced before a pending material finishes compiling.
  renderer.compileAsync = (scene, camera, targetScene = null) => compileUntilReady(renderer, scene, camera, targetScene, () => disposed);

  // --- Native draw bridge --------------------------------------------------
  function drawNative(scene, camera) {
    compatScene(scene);
    frameDrew = true;
    return nativeRender.call(renderer, scene, camera);
  }

  function countFrame() {
    if (!frameDrew) return;
    fiberFrames += 1;
    renderer.fiberFrames = fiberFrames;
  }

  function runFrame(block) {
    const target = pending || last;
    try {
      if (typeof block === 'function') block(target && target.scene, target && target.camera, drawNative);
      else if (typeof renderer.fiberDraw === 'function')
        renderer.fiberDraw.call(renderer, target && target.scene, target && target.camera, drawNative);
      else if (target && target.scene && target.camera && !frameDrew) drawNative(target.scene, target.camera);
    } finally {
      countFrame();
      frameDrew = false;
    }
  }

  /**
   * Run one R3F frame. The optional block executes inside the frame; `renderer.render`
   * calls it makes are native (re-entrancy guard), so a composer can wrap the game's
   * complete multi-pass draw in a single Fiber frame. A re-entrant call just runs the
   * block inline instead of nesting another advance.
   */
  function advanceFrame(block, timestamp) {
    const frame = typeof block === 'function' ? block : null;
    if (disposed || !active || inFrame) {
      if (!frame) return undefined;
      return frame(last && last.scene, last && last.camera, drawNative);
    }
    frameDrew = false;
    frameBodyRan = false;
    frameBlock = frame;
    inFrame = true;
    try {
      if (store) store.getState().advance(timestamp === undefined ? nowSeconds() : timestamp, false);
    } finally {
      inFrame = false;
      if (!frameBodyRan) {
        // The driver is not mounted (or the root advanced without it). Still honour the
        // block once so a caller never silently loses a draw.
        const leftover = frameBlock;
        frameBlock = null;
        runFrame(leftover);
      }
      frameBlock = null;
      pending = null;
    }
    return undefined;
  }

  function fiberFrame(block) {
    return advanceFrame(block);
  }

  function fiberAdvance(timestamp, block) {
    if (typeof timestamp === 'function') {
      block = timestamp;
      timestamp = undefined;
    }
    return advanceFrame(block, typeof timestamp === 'number' ? timestamp : undefined);
  }

  function fiberRender(scene, camera) {
    if (!active || disposed) return nativeRender.call(renderer, scene, camera);
    compatScene(scene);
    renderer.fiberScene = scene;
    renderer.fiberCamera = camera;
    if (inFrame) {
      frameDrew = true;
      return nativeRender.call(renderer, scene, camera);
    }
    last = { scene, camera };
    pending = last;
    return advanceFrame(null);
  }

  // --- R3F driver ----------------------------------------------------------
  function frameBody() {
    frameBodyRan = true;
    const block = frameBlock;
    frameBlock = null;
    runFrame(block);
  }

  function notifyMounted() {
    mounted = true;
  }

  const driverProps = { priority: framePriority };
  let fiberChildren = null;

  function Driver(props) {
    useFrame(frameBody, props.priority);
    useLayoutEffect(() => notifyMounted(), []);
    return null;
  }

  function renderTree() {
    if (!store || disposed || !active) return;
    root.render(createElement(Fragment, null, createElement(Driver, driverProps), fiberChildren));
  }

  // --- Fiber handles on the native renderer --------------------------------
  renderer.isFiberRenderer = true;
  renderer.fiberFrames = 0;
  renderer.fiberThreeRevision = THREE.REVISION;
  renderer.fiberCanvas = canvas;
  renderer.fiberOwnsCanvas = ownsCanvas;
  renderer.fiberRoot = root;
  renderer.fiberReady = ready;
  renderer.fiberFrame = fiberFrame;
  renderer.fiberRun = fiberFrame;
  renderer.fiberAdvance = fiberAdvance;
  renderer.fiberRender = fiberRender;
  renderer.fiberDraw = typeof options.draw === 'function' ? options.draw : null;
  renderer.fiberStore = null;
  renderer.fiberGetStore = () => store;
  renderer.fiberState = () => (store ? store.getState() : null);
  renderer.fiberScene = null;
  renderer.fiberCamera = null;
  renderer.fiberUnmounted = false;
  renderer.fiberDisposed = false;
  renderer.fiberContextLossSuppressed = 0;
  renderer.renderNative = nativeRender;
  renderer.disposeNative = nativeDispose;
  renderer.fiberSetChildren = children => {
    fiberChildren = children;
    renderTree();
  };

  // --- Patched native surface ----------------------------------------------
  const nativeInitTexture = renderer.initTexture, uploadedSources = new WeakMap();
  function prepareTexture(texture) {
    compatTexture(texture);
    if (!texture?.source || texture.isRenderTargetTexture) return;
    const props = renderer.properties.get(texture), previous = uploadedSources.get(texture), source = texture.source;
    // Archive textures can replace their Source after a lazy re-fetch or mip cap
    // change. Release the old upload while its old Source is still addressable;
    // r182 otherwise tries to allocate immutable storage in the old GL handle.
    if (previous && previous !== source && props.__webglTexture && texture.version !== props.__version &&
      (texture.image?.data || texture.mipmaps?.[0]?.data)) {
      try { texture.source = previous; texture.dispose(); }
      finally { texture.source = source; }
    }
    if (!props.__webglTexture || texture.version !== props.__version || !previous) uploadedSources.set(texture, source);
  }
  renderer.initTexture = function initTexture(texture) {
    prepareTexture(texture);
    return nativeInitTexture.call(this, texture);
  };
  // Kept until dispose, not just until unmount: after `fiberUnmount` the caller can keep
  // drawing its r169 objects natively through the r182 renderer, and those uploads still
  // need the members r182 reads.
  renderer.renderBufferDirect = function renderBufferDirect(camera, scene, geometry, material, object, group) {
    compatMaterial(material, prepareTexture);
    compatScene(scene);
    return nativeRenderBufferDirect.call(this, camera, scene, geometry, material, object, group);
  };

  renderer.render = function render(scene, camera) {
    if (!active || disposed) return nativeRender.call(renderer, scene, camera);
    return fiberRender(scene, camera);
  };

  // React Three Fiber's root teardown force-loses the context of the renderer instance it
  // was configured with, including one the caller supplied and one created with
  // `forceContextLoss: false`. That teardown runs after React's effect cleanups. Mute only
  // that window; callers and this module's own `dispose` still reach the native method.
  renderer.forceContextLoss = function forceContextLoss() {
    if (unmounting) {
      suppressedContextLoss += 1;
      renderer.fiberContextLossSuppressed = suppressedContextLoss;
      return;
    }
    return nativeForceContextLoss.apply(this, arguments);
  };

  if (preserveCanvasStyle && canvas && canvas.style) {
    renderer.setSize = function setSize(width, height, updateStyle) {
      const css = canvas.style.cssText;
      const result = nativeSetSize.call(this, width, height, updateStyle);
      if (canvas.style.cssText !== css) canvas.style.cssText = css;
      return result;
    };
  }

  // --- Teardown -------------------------------------------------------------
  function detachAdoptedScene() {
    if (!store || disposeScene || !options.scene) return;
    const state = store.getState();
    if (state.scene !== options.scene) return;
    // R3F disposes its scene on unmount. Detach a caller-owned scene first so the game
    // keeps its materials and geometries after the Fiber renderer goes away.
    try {
      store.setState({ scene: null, camera: null });
    } catch (error) {
      console.warn('Fiber: could not detach the caller scene before unmount.', error);
    }
  }

  function removeCanvas() {
    if (canvasRemoved || !ownsCanvas || options.disposeCanvas === false) return;
    canvasRemoved = true;
    try {
      canvas.remove?.();
    } catch {}
  }

  /**
   * Unmount the React root and wait for R3F's teardown. `root.unmount()` has no completion
   * signal and tears down after React's effect cleanups, which is why the exported
   * `unmountComponentAtNode` (same pinned root map) supplies the callback. Waiting keeps
   * the context-loss mute above in place for the whole teardown instead of racing it.
   */
  function unmountRoot() {
    return new Promise(resolve => {
      let settled = false;
      let fallback = null;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (fallback) clearTimeout(fallback);
        resolve();
      };
      fallback = setTimeout(() => {
        if (settled) return;
        console.warn('Fiber: root unmount did not report completion; continuing teardown.');
        finish();
      }, UNMOUNT_FALLBACK_MS);
      try {
        unmountComponentAtNode(canvas, finish);
      } catch (error) {
        console.warn('Fiber: root unmount failed.', error);
        finish();
      }
    });
  }

  async function unmountFiber(removeCanvasNow) {
    if (!active) return;
    active = false;
    pending = null;
    frameBlock = null;
    unmounting = true;
    try {
      detachAdoptedScene();
      await unmountRoot();
    } catch (error) {
      console.warn('Fiber: root unmount failed.', error);
    } finally {
      unmounting = false;
      renderer.render = nativeRender;
      renderer.setSize = nativeSetSize;
      renderer.fiberUnmounted = true;
      store = null;
      renderer.fiberStore = null;
      if (removeCanvasNow) removeCanvas();
    }
  }

  async function disposeFiber(removeCanvasNow) {
    if (disposal) return disposal;
    disposed = true;
    disposal = (async () => {
      await unmountFiber(removeCanvasNow);
      try {
        renderer.render = nativeRender;
        renderer.renderBufferDirect = nativeRenderBufferDirect;
        renderer.initTexture = nativeInitTexture;
        renderer.setSize = nativeSetSize;
        nativeDispose.call(renderer);
      } catch (error) {
        console.warn('Fiber: renderer dispose failed.', error);
      }
      if (loseContext) {
        try {
          renderer.forceContextLoss();
        } catch {}
      }
      renderer.fiberDisposed = true;
      if (removeCanvasNow) removeCanvas();
    })();
    return disposal;
  }

  renderer.fiberUnmount = () => unmountFiber(false);
  renderer.fiberDispose = () => disposeFiber(true);
  renderer.dispose = function dispose() {
    return disposeFiber(true);
  };

  // --- Mount ----------------------------------------------------------------
  const colors = { outputColorSpace: renderer.outputColorSpace, toneMapping: renderer.toneMapping };
  const dpr = options.dpr !== undefined ? options.dpr : renderer.getPixelRatio();
  try {
    await withTimeout(root.configure(rootConfig(options, renderer, dpr)), timeoutMs, 'createFiberRenderer configure');
    // R3F's configure pass sets ACES tone mapping and sRGB output unless the caller asked
    // for them. Restore the renderer's own values so output colors stay caller-owned.
    renderer.outputColorSpace =
      options.outputColorSpace !== undefined
        ? options.outputColorSpace
        : options.linear === true
          ? THREE.LinearSRGBColorSpace
          : colors.outputColorSpace;
    renderer.toneMapping =
      options.toneMapping !== undefined ? options.toneMapping : options.flat === true ? THREE.NoToneMapping : colors.toneMapping;
    store = root.render(createElement(Fragment, null, createElement(Driver, driverProps)));
    renderer.fiberStore = store;
    if (!mounted) await waitForMount(timeoutMs, () => mounted);
    // A manual frame stores absolute elapsed time; start it at "now" so the first
    // `useFrame` delta is not the page uptime.
    try {
      const clockState = store.getState();
      clockState.clock.stop();
      clockState.clock.elapsedTime = nowSeconds();
    } catch {}
    resolveReady(renderer);
    return renderer;
  } catch (error) {
    rejectReady(error);
    disposed = true;
    await unmountFiber(true);
    try {
      nativeDispose.call(renderer);
    } catch {}
    if (loseContext) {
      try {
        renderer.forceContextLoss();
      } catch {}
    }
    removeCanvas();
    throw error;
  }
}

/** Revision/dependency facts for diagnostics and build checks. */
export const fiberRendererInfo = Object.freeze({
  three: THREE.REVISION,
  webgl2Only: true,
  renderer: 'React Three Fiber manual root + WebGLRenderer'
});

export default createFiberRenderer;
