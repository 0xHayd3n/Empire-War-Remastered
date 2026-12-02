import assert from 'node:assert/strict';
import { InstancedBufferGeometry, InstancedBufferAttribute } from '../public/vendor/three/build/three.module.js';
import { GPURenderer } from '../public/js/gpu/renderer.js';

// Exercise the vertex binding path; no device or mounted art needed.
globalThis.GPUBufferUsage ??= { VERTEX: 32, COPY_DST: 8 };
const writes = [],
  retired = [],
  streamed = [],
  gl = Object.create(GPURenderer.prototype);
gl.residentInstances = new WeakMap();
gl.device = { createBuffer: d => ({ size: d.size }), queue: { writeBuffer: (b, offset, a) => writes.push(a) } };
gl.later = b => retired.push(b);
gl.geometryOf = () => 'vertices';
gl.framed = a => {
  streamed.push(a);
  return { a: { buffer: 'frame' }, at: 24 };
};
const geometry = new InstancedBufferGeometry();
const bind = () => {
  const r = { vb: [], vo: [] };
  gl.vertexBuffers(r, { instance: [['source']] }, geometry, {}, 1);
  return r;
};
const points = new InstancedBufferAttribute(new Float32Array([1, 2, 3, 4]), 4);
geometry.setAttribute('source', points);
geometry.userData.staticInstanceAttributes = true;
const first = bind();
assert.deepEqual(bind(), first);
assert.equal(writes.length, 1);
points.needsUpdate = true;
assert.deepEqual(bind(), first);
assert.equal(writes.length, 2);
geometry.setAttribute('source', new InstancedBufferAttribute(new Float32Array(8), 4));
const larger = bind();
assert.notEqual(larger.vb[1], first.vb[1]);
assert.deepEqual(retired, [first.vb[1]]);
geometry.dispose();
assert.deepEqual(retired, [first.vb[1], larger.vb[1]]);
geometry.userData.staticInstanceAttributes = false;
assert.deepEqual(bind().vo, [0, 24]);
assert.equal(streamed.length, 1);
console.log('PASS: immutable star attributes upload once, invalidate, grow, and retire; dynamic instances still stream.');
