// Stretched-particle tail direction on both particle renderers.
//
// The GLSL vertex shader in public/js/particles.js and the WebGPU fallback in
// public/js/gpu/programs.js both build the stretch axis from a fixed 100-unit
// endpoint in view space. Up close that endpoint falls behind the eye, so the
// clip-space w it divides by is negative and the denominator of the projected
// delta flips the axis: the stretched tail leaves the sprite on the wrong side.
//
// This test compiles the production vertex shader (only `#version`/precision/
// Three uniforms/transform-feedback plumbing are prepended, plus one `proof`
// output equal to gl_Position) in Brave's real WebGL2, draws one instance of a
// directional Batch through transform feedback and reads the tail vertex back.
// The sprite is a real Batch from public/js/particles.js; nothing is recoded.
//
//   node tools/test-particle-stretch-direction.mjs
//
// PASS prints the measured tail x/w for both depths, the far/near, orthographic
// and aspect controls, and the lateral control.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchBrave } from './brave-browser.cjs';

const ROOT = join(import.meta.dirname, '..');
const SPRITE_SIZE = 3; // center.w of the staged instance
const TAIL = [-1, 1]; // the vertex a=0, b=1 selects: the stretched tail tip

// A mini scene with no game, no Worker and no storage flag: the stock Nightly
// particle material exactly as the constructor builds it.
globalThis.Worker = class {
  postMessage() {}
  terminate() {}
};
const THREE = await import('../public/vendor/three/build/three.module.js');
globalThis.sessionStorage = { getItem: () => null };
const { Batch } = await import('../public/js/particles.js');
const { families } = await import('../public/js/gpu/programs.js');

const batch = new Batch(new THREE.Texture(), true, false, false, { value: null }, null, true);
const glsl = batch.material.vertexShader;
const family = families.find(f => f.name === 'particles');
assert(family, 'the particle program family exists');
const wgsl = family.code(batch.material);

// The GLSL and the WGSL fallback must build the axis from a homogeneous
// derivative, not from a finite endpoint that can pass behind the eye. Checked
// after the draw so a red run reports the measured tail first.
const sourceChecks = () => {
  assert.doesNotMatch(glsl, /normalize\(v\) \* 100\.0/, 'GLSL drops the fixed 100-unit endpoint');
  assert.match(
    glsl,
    /vec4 c0 = projectionMatrix \* mv, cv = projectionMatrix \* vec4\(normalize\(v\), 0\.0\);/,
    'GLSL projects the direction as a homogeneous delta'
  );
  assert.match(
    glsl,
    /vec2 d = \(cv\.xy \* c0\.w - c0\.xy \* cv\.w\) \/ vec2\(projectionMatrix\[0\]\[0\], projectionMatrix\[1\]\[1\]\);/,
    'GLSL uses the derivative numerator'
  );
  assert.doesNotMatch(wgsl, /normalize\(v\) \* 100\.0/, 'WGSL drops the fixed 100-unit endpoint');
  assert.match(
    wgsl,
    /let c0 = P\.proj \* mv; let cv = P\.proj \* vec4f\(normalize\(v\), 0\.0\);/,
    'WGSL projects the direction as a homogeneous delta'
  );
  assert.match(
    wgsl,
    /let d = \(cv\.xy \* c0\.w - c0\.xy \* cv\.w\) \/ vec2f\(P\.proj\[0\]\[0\], P\.proj\[1\]\[1\]\);/,
    'WGSL uses the derivative numerator'
  );
  // Everything the stretch owned before still owns it: size, strength, axis sign,
  // the compact/zero guard and the zero-length guard.
  for (const [label, src] of [
    ['GLSL', glsl],
    ['WGSL', wgsl]
  ]) {
    assert.match(
      src,
      /0\.5 \* \(position\.x \+ position\.y\)|0\.5 \* \(i\.position\.x \+ i\.position\.y\)/,
      `${label}: sprite corner stays a=0.5*(x+y)`
    );
    assert.match(src, /\.w \* sp \/ max\(sp, 1\.0\)/, `${label}: stretch strength keeps dir.w*sp/max(sp,1)`);
    assert.match(src, /\* center\.w|\* i\.center\.w/, `${label}: the sprite keeps its own size`);
    assert.match(src, /if \(sp > 0\.0\)/, `${label}: the zero-length guard stays`);
  }
};

// Root cause, for the log: at the near depth the old 100-unit endpoint is
// behind the eye, so its clip w is negative.
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 300);
camera.updateMatrixWorld();
const dirVec = new THREE.Vector3(0.5, 0, 1).normalize();
const endpointW = z => {
  const mv = new THREE.Vector4(0, 0, z, 1).applyMatrix4(camera.matrixWorldInverse);
  const end = new THREE.Vector4(mv.x + dirVec.x * 100, mv.y, mv.z + dirVec.z * 100, 1).applyMatrix4(camera.projectionMatrix);
  return end.w;
};
assert(endpointW(-25) < 0, 'the fixed endpoint is behind the eye at z=-25 (the red condition)');
assert(endpointW(-125) > 0, 'the fixed endpoint is still in front at z=-125');

// Expected tail x/w is analytic: 9 px of corner over the view depth, scaled by
// the projection, with u=(1,0) for the reference direction. A left tail is
// negative and the lateral control flips it.
const f = 1 / Math.tan(((50 / 2) * Math.PI) / 180);
const TAIL_PX = 9; // b*k*center.w = 1 * (1 + 4*0.5) * 3
const magnitude = (z, aspect = 1) => (TAIL_PX * (f / aspect)) / -z;

const CASES = [
  { name: 'near persp', z: -25, projection: 'perspective', aspect: 1, dir: [0.5, 0, 1, 4], tail: 'left', expect: -magnitude(-25) },
  { name: 'far persp', z: -125, projection: 'perspective', aspect: 1, dir: [0.5, 0, 1, 4], tail: 'left', expect: -magnitude(-125) },
  { name: 'just inside far', z: -299, projection: 'perspective', aspect: 1, dir: [0.5, 0, 1, 4], tail: 'left', expect: -magnitude(-299) },
  { name: 'just past near', z: -5, projection: 'perspective', aspect: 1, dir: [0.5, 0, 1, 4], tail: 'left', expect: -magnitude(-5) },
  { name: 'wide lens', z: -25, projection: 'perspective', aspect: 2, dir: [0.5, 0, 1, 4], tail: 'left', expect: -magnitude(-25, 2) },
  { name: 'orthographic', z: -25, projection: 'orthographic', aspect: 1, dir: [0.5, 0, 1, 4], tail: 'left', expect: -TAIL_PX },
  { name: 'lateral control', z: -25, projection: 'perspective', aspect: 1, dir: [-0.5, 0, 1, 4], tail: 'right', expect: magnitude(-25) }
];

// Builds the same projection Three gives the mounted camera, then runs the
// production shader through transform feedback.
const run = ({ source, cases, spriteSize, tailVertex }) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4;
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false });
  if (!gl) throw new Error('No WebGL2 context');
  const marker = 'gl_Position = projectionMatrix * mv; }';
  if (source.split(marker).length !== 2) throw new Error('Expected one gl_Position assignment in the production vertex shader');
  const vs =
    '#version 300 es\n#define attribute in\n#define varying out\nprecision highp float;\n' +
    'uniform mat4 projectionMatrix;\nuniform mat4 viewMatrix;\nattribute vec3 position;\nout vec4 proof;\n' +
    source.replace(marker, 'gl_Position = projectionMatrix * mv; proof = gl_Position; }');
  const fs = '#version 300 es\nprecision highp float;\nout vec4 o;\nvoid main() { o = vec4(1.0); }';
  const shader = (type, text) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, vs));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fs));
  gl.transformFeedbackVaryings(program, ['proof'], gl.SEPARATE_ATTRIBS);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);

  // A complete dummy RGBA32F frame texture, like the mounted frames atlas. slot
  // is -1 so the vertex shader never samples it; the binding only keeps the draw
  // legal.
  const frames = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, frames);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 2, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(8));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.uniform1i(gl.getUniformLocation(program, 'frames'), 0);

  const attr = (name, size, values, divisor) => {
    const loc = gl.getAttribLocation(program, name);
    if (loc < 0) throw new Error('Missing attribute ' + name);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(loc, divisor);
  };
  const out = gl.createBuffer();
  gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, out);
  gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, 16, gl.STATIC_DRAW);
  const feedback = gl.createTransformFeedback();
  const proofOf = (projection, z, dir) => {
    gl.uniformMatrix4fv(gl.getUniformLocation(program, 'projectionMatrix'), false, projection);
    gl.uniformMatrix4fv(
      gl.getUniformLocation(program, 'viewMatrix'),
      false,
      new Float32Array(16).fill(0).map((_, i) => (i % 5 === 0 ? 1 : 0))
    );
    attr('position', 3, [tailVertex[0], tailVertex[1], 0], 0);
    attr('center', 4, [0, 0, z, spriteSize], 1);
    attr('tint', 4, [1, 1, 1, 1], 1);
    attr('cell', 4, [0, 0, 1, 0], 1);
    attr('slot', 1, [-1], 1);
    attr('dir', 4, dir, 1);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, out);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArraysInstanced(gl.POINTS, 0, 1, 1);
    gl.endTransformFeedback();
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    const clip = new Float32Array(4);
    gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, out);
    gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, clip);
    return { clip: [...clip], xw: clip[0] / clip[3] };
  };

  const results = [];
  const perspective = (aspect, z, dir) => {
    const near = 0.1,
      far = 300,
      top = near * Math.tan(((50 / 2) * Math.PI) / 180);
    const right = top * aspect;
    const m = new Float32Array(16);
    m[0] = near / right;
    m[5] = near / top;
    m[10] = -(far + near) / (far - near);
    m[11] = -1;
    m[14] = (-2 * far * near) / (far - near);
    return proofOf(m, z, dir);
  };
  const orthographic = (aspect, z, dir) => {
    const near = 0.1,
      far = 300,
      top = 1,
      right = top * aspect;
    const m = new Float32Array(16);
    m[0] = 1 / right;
    m[5] = 1 / top;
    m[10] = -2 / (far - near);
    m[14] = -(far + near) / (far - near);
    m[15] = 1;
    return proofOf(m, z, dir);
  };
  for (const c of cases) {
    const r = c.projection === 'orthographic' ? orthographic(c.aspect, c.z, c.dir) : perspective(c.aspect, c.z, c.dir);
    results.push({ name: c.name, ...r, glError: gl.getError() });
  }
  return results;
};

if (process.argv.includes('--source-only')) {
  sourceChecks();
  console.log('PASS particle derivative source assertions (no browser draw)');
  process.exit(0);
}
const browser = await launchBrave({ args: ['--enable-unsafe-swiftshader'] });
const evidence = mkdtempSync(join(tmpdir(), 'swr-particle-stretch-'));
console.log('Evidence:', evidence);
const page = await browser.newPage();
const errors = [];
try {
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('about:blank');
  const measured = await page.evaluate(run, {
    source: glsl,
    cases: CASES.map(({ name, z, projection, aspect, dir }) => ({ name, z, projection, aspect, dir })),
    spriteSize: SPRITE_SIZE,
    tailVertex: TAIL
  });
  const pin = Object.fromEntries(
    ['public/js/particles.js', 'public/js/gpu/programs.js'].map(file => [
      file,
      createHash('sha256')
        .update(readFileSync(join(ROOT, file)))
        .digest('hex')
    ])
  );
  writeFileSync(
    join(evidence, 'report.json'),
    JSON.stringify({ browser: browser.version(), webgl2: true, pin, measured, cases: CASES, errors }, null, 2) + '\n'
  );
  assert.deepEqual(errors, [], 'the staged draw raises no page error');
  assert.equal(measured.length, CASES.length, 'every case ran');
  for (const [i, c] of CASES.entries()) {
    const m = measured[i];
    assert.equal(m.glError, 0, `${c.name}: GL_NO_ERROR`);
    assert.equal(m.name, c.name);
    assert.ok(m.clip[3] > 0, `${c.name}: the tail vertex is in front of the eye (w=${m.clip[3]})`);
    assert.ok(Math.abs(m.xw - c.expect) < 1e-5, `${c.name}: tail x/w ${m.xw} should be ${c.expect}`);
    if (c.tail === 'left') assert.ok(m.xw < 0, `${c.name}: the tail points left (${m.xw})`);
    else assert.ok(m.xw > 0, `${c.name}: the lateral control points right (${m.xw})`);
  }
  sourceChecks();
  console.log(
    'PASS particle stretch axis: ' +
      CASES.map((c, i) => `${c.name} ${measured[i].xw.toFixed(7)}`).join(', ') +
      ` (old endpoint w: z=-25 ${endpointW(-25).toFixed(4)}, z=-125 ${endpointW(-125).toFixed(4)}); ` +
      'GLSL and WGSL take the homogeneous derivative.'
  );
} finally {
  await page.close();
  await browser.close();
}
