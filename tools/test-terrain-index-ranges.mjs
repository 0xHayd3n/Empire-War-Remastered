import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute } from '../public/vendor/three/build/three.module.js';
import { recordTerrainIndexEdits } from '../public/js/gpu/terrain-index-ranges.js';

globalThis.GPUBufferUsage = { INDEX: 16, COPY_DST: 8 };
const { GPURenderer } = await import('../public/js/gpu/renderer.js');

function fixture(ArrayType = Uint32Array, terrainIndexRanges = true) {
  const trace = [];
  const r = Object.assign(Object.create(GPURenderer.prototype), {
    terrainIndexRanges,
    instBufs: new WeakMap(),
    device: {
      createBuffer: ({ size }) => new Uint8Array(size),
      queue: { writeBuffer(buffer, at, src, offset = 0, length = src.byteLength) {
        assert.equal(at % 4, 0);
        assert.equal(length % 4, 0);
        buffer.set(new Uint8Array(src, offset, length), at);
        trace.push([at, length]);
      } }
    }
  });
  const arr = new ArrayType(104).subarray(2);
  for (let i = 0; i < arr.length; i++) arr[i] = i;
  const index = new BufferAttribute(arr, 1);
  const draw = () => {
    const result = r.indexBuffer(index);
    assert.deepEqual(result.buffer.subarray(0, arr.byteLength), new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
    return trace.splice(0);
  };
  const retire = (...blocks) => {
    for (const start of blocks) arr.fill(start, start, start + 6);
    for (const start of blocks) index.addUpdateRange(start, 6);
    index.needsUpdate = true;
    recordTerrainIndexEdits(index, blocks);
  };
  return { index, draw, retire };
}

test('local terrain edits upload only touched aligned spans and unchanged draws do no work', () => {
  const f = fixture();
  assert.deepEqual(f.draw(), [[0, 408]]);
  f.retire(24, 18, 24, 66);
  assert.deepEqual(f.draw(), [[72, 48], [264, 24]]);
  assert.deepEqual(f.draw(), []);
});

test('a skipped or untracked edit falls back to a complete upload', () => {
  const f = fixture();
  f.draw();
  f.retire(6);
  f.retire(24);
  assert.deepEqual(f.draw(), [[0, 408]]);
  f.index.array[3] = 0;
  f.index.needsUpdate = true;
  assert.deepEqual(f.draw(), [[0, 408]]);
  f.retire(48);
  assert.deepEqual(f.draw(), [[192, 24]]);
});

test('16-bit terrain uses byte offsets and preserves a typed-array slice', () => {
  const f = fixture(Uint16Array);
  assert.deepEqual(f.draw(), [[0, 204]]);
  f.retire(12);
  // Another renderer can consume the shared Three.js ranges first.
  f.index.clearUpdateRanges();
  assert.deepEqual(f.draw(), [[24, 12]]);
});

test('opt-out and non-local updates keep the original full upload', () => {
  const f = fixture(Uint32Array, false);
  f.draw();
  f.retire(12);
  assert.deepEqual(f.draw(), [[0, 408]]);
  const prior = fixture();
  prior.draw();
  prior.retire(...Array.from({ length: 15 }, (_, i) => i * 6));
  assert.deepEqual(prior.draw(), [[0, 408]]);
});

test('first render after a mutation still initializes the complete GPU buffer', () => {
  const f = fixture();
  f.retire(12);
  assert.deepEqual(f.draw(), [[0, 408]]);
  f.retire(24);
  assert.deepEqual(f.draw(), [[96, 24]]);
});
