import assert from 'node:assert/strict';

globalThis.Worker = class {
  postMessage() {}
  terminate() {}
};
const THREE = await import('../public/vendor/three/build/three.module.js');
globalThis.sessionStorage = { getItem: key => key === 'swr-webgpu-particle-compact-direction' ? '1' : null };
const { Batch, ParticleManager } = await import('../public/js/particles.js');
const { families } = await import('../public/js/gpu/programs.js');

const pm = new ParticleManager(new THREE.Scene());
pm.prepare({ compile() {} }, null);
const [normal, additive, heat] = pm.kept.map(b => b.material);

assert.equal(additive.blending, THREE.CustomBlending, 'additive particles blend by factors');
assert.equal(additive.blendSrc, THREE.OneFactor, 'source factor one');
assert.equal(additive.blendDst, THREE.OneFactor, 'destination factor one');
const addMain = additive.fragmentShader.slice(additive.fragmentShader.indexOf('void main'));
assert.match(addMain, /texture2D\(map, vUv\)\.rgb \* vTint\.rgb/, 'additive colour is the texture colour times the vertex colour');
assert.doesNotMatch(addMain, /\.a\b|\.w\b/, 'additive colour ignores the texture and vertex alphas');

assert.match(normal.fragmentShader, /texture2D\(map, vUv\) \* vTint/, 'alpha particles keep the texture times the vertex colour with its alpha');
assert.equal(normal.blending, THREE.NormalBlending, 'alpha particles keep the alpha blend');
assert.match(heat.fragmentShader, /t\.a \* vTint\.a/, 'heat keeps its alpha');

const fam = families.find(f => f.name === 'particles');
assert.ok(fam, 'particle program family');
for (const [m, kind] of [
  [additive, 'add'],
  [normal, 'normal'],
  [heat, 'heat']
]) {
  assert.ok(fam.match(m), 'family matches the ' + kind + ' batch');
  assert.equal(fam.key(m), 'particles|' + kind, 'WebGPU kind of the ' + kind + ' batch');
}
const wgsl = fam.code(additive);
const fs = wgsl.slice(wgsl.indexOf('@fragment'));
assert.match(fs, /let t = textureSample\(mapT, mapS, v\.vUv\)/, 'WebGPU samples the sprite');
assert.match(fs, /vec4f\(t\.rgb \* v\.vTint\.rgb \* softFade\(v\.pos, v\.vView\), 1\.0\)/, 'WebGPU additive RGB retains its soft-depth fade and does not multiply by alpha');
assert.doesNotMatch(fs, /\.a\b/, 'WebGPU additive colour ignores both alphas');

const texture = new THREE.Texture();
for (const [add, haze] of [[false, false], [true, false], [false, true]]) {
  const current = new Batch(texture, add, false, haze, pm.frames, null, false);
  const stretched = new Batch(texture, add, false, haze, pm.frames, null, true);
  for (const batch of [current, stretched]) assert(fam.match(batch.material));
  assert.equal(fam.key(current.material), fam.key(stretched.material) + '|nodir');
  assert(!fam.attributes(current.material).instance.some(([name]) => name === 'dir'));
  assert(fam.attributes(stretched.material).instance.some(([name]) => name === 'dir'));
  assert.doesNotMatch(fam.code(current.material), /@location\(5\) dir|i\.dir/);
  assert.match(fam.code(stretched.material), /if \(i\.dir\.w > 0\.0\)/);
  assert.equal(current.material.vertexShader, stretched.material.vertexShader, 'WebGL retains the original vertex shader');
  assert.equal(current.material.fragmentShader, stretched.material.fragmentShader);
  assert.equal(current.dir.array.length, stretched.dir.array.length, 'Worker/GL payload layout unchanged');
}

console.log('particle additive and direction variants: ok');
