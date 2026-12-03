import assert from 'node:assert/strict';
import test from 'node:test';
import { DataTexture } from '../public/vendor/three/build/three.module.js';
import { gfx } from '../public/js/gfx.js';
import { PostFX } from '../public/js/game/post.js';
import { GPURenderer } from '../public/js/gpu/renderer.js';

function renderer(properties = {}) {
  return Object.assign(Object.create(GPURenderer.prototype), {
    lost: false, disposed: false, losses: 0, textureListeners: new Set(), textures: new WeakMap(),
    depthViews: new WeakMap(), captures: [], readbacks: new Set(), trash: [], ...properties
  });
}

test('native WebGPU toggles direct canvas samples without resizing, including HDR and pipeline identity', () => {
  const aa = gfx.aa, usage = globalThis.GPUTextureUsage;
  globalThis.GPUTextureUsage = { RENDER_ATTACHMENT: 1, TEXTURE_BINDING: 2 };
  const r = renderer({
    format: 'rgba16float', hdrPass: {}, depthFormat: 'depth24plus-stencil8', domElement: { width: 320, height: 180 },
    device: { createTexture: descriptor => ({ descriptor, createView: () => ({}) }) }
  });
  try {
    gfx.aa = true;
    const on = r.targetOf(null);
    assert.equal(on.depth.descriptor.sampleCount, 4);
    assert.equal(on.color.descriptor.sampleCount, 4);
    gfx.aa = false;
    const off = r.targetOf(null);
    assert.equal(off.depth.descriptor.sampleCount, 1);
    assert.equal(off.color, null);
    assert(off.hdrView, 'single-sample HDR retains its final tone-map source');
    assert.notEqual(off.key, on.key);
    assert(r.trash.includes(on.color));
    gfx.aa = true;
    assert.equal(r.targetOf(null).samples, 4);
  } finally { gfx.aa = aa; globalThis.GPUTextureUsage = usage; }
});

test('Fiber battle AA uses a multisampled scene target and returns to the same single-sample canvas', () => {
  const saved = { ...gfx };
  Object.assign(gfx, { aa: true, battleScale: 1, battleUpscale: 1, battleSharpen: 0, postAA: 'auto', textureCubic: false });
  const r = { isFiberRenderer: true, isWebGLRenderer: true, getPixelRatio: () => 1, setRenderTarget(t) { this.target = t; }, render() {} };
  const post = new PostFX(r);
  post.resize(64, 64);
  try {
    assert.equal(post.begin(), true);
    assert(r.target.samples > 0);
    post.end();
    assert.equal(r.target, null);
    gfx.aa = false;
    assert.equal(post.begin(), false);
    assert.equal(post.targets, null);
    gfx.aa = true;
    assert.equal(post.begin(), true);
  } finally { post.resize(1, 1); Object.assign(gfx, saved); }
});

test('disposing during WebGPU recovery destroys the late device instead of reviving the renderer', async () => {
  const open = GPURenderer.open;
  let finish, oldDestroyed = 0, newDestroyed = 0;
  GPURenderer.open = () => new Promise(resolve => { finish = resolve; });
  const r = renderer({ device: { destroy: () => oldDestroyed++ }, init: () => assert.fail('closed renderer revived') });
  try {
    const recovery = r.restore();
    r.dispose();
    r.dispose();
    finish({ destroy: () => newDestroyed++ });
    await recovery;
    assert.deepEqual([oldDestroyed, newDestroyed], [1, 1]);
  } finally { GPURenderer.open = open; }
});

test('disposing a regular Three texture retires only its upload, and it can be re-uploaded', () => {
  let destroyed = 0;
  const r = renderer({ upload(_, e) { e.view = {}; e.tex = { destroy() { destroyed++; } }; } });
  const t = new DataTexture(new Uint8Array(4), 1, 1);
  t.needsUpdate = true;
  const first = r.texture(t), resource = first.tex;
  r.encoder = {};
  t.dispose();
  t.dispose();
  assert.deepEqual(r.trash, [resource]);
  assert.equal(destroyed, 0);
  assert.notEqual(r.texture(t), first);
  r.encoder = null;
  t.dispose();
  assert.equal(destroyed, 1);
  assert.equal(r.textureListeners.size, 0);
});

function captureFrame(r, mapping = Promise.resolve()) {
  let destroyed = 0, copies = 0;
  const rgba = new Uint8Array(256);
  rgba.set([11, 22, 33, 255]);
  const device = {
    createBuffer: () => ({ mapAsync: () => mapping, getMappedRange: () => rgba.buffer, destroy: () => destroyed++ }),
    queue: { submit() {} }, destroy() {}
  };
  Object.assign(r, {
    format: 'bgra8unorm', canvasTex: { width: 1, height: 1, format: 'bgra8unorm' }, device,
    encoder: { finish() {}, copyTextureToBuffer() { copies++; } }, chunks: [], retired: [], retiredSlots: [], retiredPass: [],
    arenaObj: { used: 0 }, pslots: { used: 0 }
  });
  r.endFrame();
  return () => ({ destroyed, copies });
}

const withBufferFlags = async run => {
  const { GPUBufferUsage, GPUMapMode } = globalThis;
  Object.assign(globalThis, { GPUBufferUsage: { COPY_DST: 1, MAP_READ: 2 }, GPUMapMode: { READ: 1 } });
  try { await run(); } finally { Object.assign(globalThis, { GPUBufferUsage, GPUMapMode }); }
};

test('concurrent captures share one GPU copy with distinct transferable buffers', () => withBufferFlags(async () => {
  const r = renderer(), first = r.readNext(), second = r.readNext(), stats = captureFrame(r);
  const [a, b] = await Promise.all([first, second]);
  assert.deepEqual([...a.data], [33, 22, 11, 255]);
  assert.deepEqual(a.data, b.data);
  structuredClone(a, { transfer: [a.data.buffer] });
  assert.equal(b.data.byteLength, 4);
  assert.deepEqual(stats(), { copies: 1, destroyed: 1 });
}));

test('disposing during readback rejects queued and mapped requests and destroys the buffer once', () => withBufferFlags(async () => {
  const r = renderer(), first = assert.rejects(r.readNext(), /disposed/);
  let finish;
  const stats = captureFrame(r, new Promise(resolve => { finish = resolve; }));
  const second = assert.rejects(r.readNext(), /disposed/);
  r.dispose();
  finish();
  await Promise.all([first, second]);
  assert.deepEqual(stats(), { copies: 1, destroyed: 1 });
}));
