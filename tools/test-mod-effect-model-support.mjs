// A mod's own compiled effect on model surfaces (public/js/d3d9/material.js + fixedfunction.js + model.js): a stage
// the mod leaves without a shader runs D3D9's fixed function, the pass states decide blend and depth write, an
// effect's further drawing passes come back as extraPasses, and the WebGPU light block matches the struct the
// translated shader declares. The effect is built here as a synthetic fx_2.0 file, so this needs no retail data and
// no GPU. The mounted half of the check — that a mod's real effect compiles and draws — is tools/modshaders.mjs
// against an installed mod, run on the nightly player route.
import assert from 'node:assert/strict';
import * as THREE from 'three';

globalThis.fetch = async () => new Response(null, { status: 404 });

const { compileEffectBytes, effectInterface, effectUniforms } = await import('../public/js/d3d9/material.js');
const { MAX_REGISTERS } = await import('../public/js/d3d9/limits.js');
const { objectString, readEffect, stateInfo } = await import('../public/js/d3d9/effect.js');
const { families } = await import('../public/js/gpu/programs.js');
const { lighting, resetLighting } = await import('../public/js/model.js');

// --- a synthetic fx_2.0 effect, as readEffect() reads one ------------------------------------
const PARAMETER_CLASS = { scalar: 0, object: 4 };
const PARAMETER_TYPE = { int: 2, string: 4, pixelShader: 15, vertexShader: 16 };
const STATE_OF = { vertex: 0x92, pixel: 0x93 };
// D3DRENDERSTATETYPE
const RENDER = { zEnable: 7, zWriteEnable: 14, srcBlend: 19, destBlend: 20, alphaBlendEnable: 27 };
const BLEND = { one: 2, srcAlpha: 5, invSrcAlpha: 6 };
// (a minimal vs_3_0: the version token and END, as an effect may carry for the stage it does write)
const EMPTY_VS = Uint32Array.from([0xfffe0300, 0x0000ffff]);

// An effect's states are numbered by operation, not by D3D state: the operation that sets render state `number`.
const operationOf = number => {
  for (let operation = 0; operation < 0x67; operation++) {
    const info = stateInfo(operation);
    if (info.kind === 'render' && info.number === number) return operation;
  }
  throw new Error('no operation sets render state ' + number);
};

// A growable body; `at` always follows the 4-byte alignment a word read needs.
class Body {
  bytes = new Uint8Array(4096);
  at = 0;
  room(size) {
    if (this.at + size <= this.bytes.length) return;
    const next = new Uint8Array(Math.max(4096, (this.at + size) * 2));
    next.set(this.bytes.subarray(0, this.at));
    this.bytes = next;
  }
  align() {
    while (this.at % 4) {
      this.room(1);
      this.bytes[this.at++] = 0;
    }
  }
  write(data) {
    this.align();
    this.room(data.length);
    this.bytes.set(data, this.at);
    this.at += data.length;
    return this.at - data.length;
  }
  words(values) {
    const run = new Uint8Array(values.length * 4),
      view = new DataView(run.buffer);
    values.forEach((value, i) => view.setUint32(i * 4, value >>> 0, true));
    return this.write(run);
  }
  result() {
    return this.bytes.slice(0, this.at);
  }
}

// `passes`: [{ name, states: [...] }], each state one of
//   { render: RENDER.x, value }         a plain render state
//   { vertex: true } | { pixel: true }  names object 1 (the shader code: empty for a fixed-function stage)
function effectFile({ lod = 'DX9', technique = 'Main', passes, shader = EMPTY_VS }) {
  const tableWords = 4 + 5 + passes.reduce((n, pass) => n + 3 + 4 * pass.states.length, 0) + 2;
  const body = new Body();
  body.write(new Uint8Array(tableWords * 4)); // (the table, written once its offsets are known)
  const prefixed = value => {
    const run = new TextEncoder().encode(value),
      data = new Uint8Array(4 + run.length);
    new DataView(data.buffer).setUint32(0, run.length, true);
    data.set(run, 4);
    return data;
  };
  const strings = new Map();
  const string = value => {
    if (!strings.has(value)) strings.set(value, body.write(prefixed(value)));
    return strings.get(value);
  };
  const blocks = new Map();
  const block = values => {
    const key = values.join();
    if (!blocks.has(key)) blocks.set(key, body.words(values));
    return blocks.get(key);
  };
  // The objects the states and the LOD annotation name: object 0 the LOD's string, object 1 the shader code.
  // (an object holds its own bytes: the LOD’s name as it is, a shader as its token stream)
  [new TextEncoder().encode(lod), new Uint8Array(shader.buffer, shader.byteOffset, shader.byteLength)].forEach((data, index) => {
    const head = new Uint8Array(8 + data.length),
      view = new DataView(head.buffer);
    view.setUint32(0, index, true);
    view.setUint32(4, data.length, true);
    head.set(data, 8);
    return body.write(head);
  });
  const empty = string('');
  const words = [0, 1, 0, 2]; // parameters, techniques, (unused), objects
  words.push(string(technique), 1, passes.length);
  words.push(block([PARAMETER_TYPE.string, PARAMETER_CLASS.object, string('LOD'), empty, 0]), block([0]));
  for (const pass of passes) {
    words.push(string(pass.name || 'P0'), 0, pass.states.length);
    for (const state of pass.states) {
      const stage = state.vertex ? 'vertex' : state.pixel ? 'pixel' : null;
      words.push(stage ? STATE_OF[stage] : operationOf(state.render), 0);
      if (stage) {
        words.push(block([PARAMETER_TYPE[stage + 'Shader'], PARAMETER_CLASS.object, empty, empty, 0]), block([1]));
        continue;
      }
      // (D3D9's own states are ints; a fractional value is a float)
      const floats = !Number.isInteger(state.value),
        type = floats ? 3 : PARAMETER_TYPE.int,
        value = floats ? new Uint32Array(new Float32Array([state.value]).buffer)[0] : state.value;
      words.push(block([type, PARAMETER_CLASS.scalar, empty, empty, 0, 1, 1]), block([value]));
    }
  }
  words.push(2, 0); // strings (the two objects above), resources
  assert.equal(words.length, tableWords, 'the table is exactly as long as the space kept for it');
  const table = new Uint8Array(tableWords * 4),
    view = new DataView(table.buffer);
  words.forEach((word, i) => view.setUint32(i * 4, word >>> 0, true));
  const data = body.result();
  data.set(table, 0);
  const file = new Uint8Array(8 + data.length),
    header = new DataView(file.buffer);
  header.setUint32(0, 0xfeff0901, true);
  header.setUint32(4, 0, true); // (where the table starts, from the data area's start)
  file.set(data, 8);
  return file;
}

// --- a stage without a shader runs D3D9's fixed function -------------------------------------
const translucency = [
  { render: RENDER.alphaBlendEnable, value: 1 },
  { render: RENDER.srcBlend, value: BLEND.srcAlpha },
  { render: RENDER.destBlend, value: BLEND.invSrcAlpha },
  { render: RENDER.zWriteEnable, value: 0 },
  { render: RENDER.zEnable, value: 1 }
];
const alphaBytes = effectFile({ passes: [{ name: 'P0', states: [{ vertex: true }, ...translucency] }] });
const parsed = readEffect(alphaBytes);
assert.equal(parsed.techniques[0].name, 'Main', 'the synthetic effect reads back');
assert.equal(parsed.techniques[0].annotations[0].name, 'LOD');
assert.equal(objectString(parsed, parsed.techniques[0].annotations[0].object), 'DX9');
assert.equal(parsed.techniques[0].passes[0].name, 'P0');
assert.equal(parsed.techniques[0].passes[0].states.length, 6);

const alpha = compileEffectBytes(alphaBytes, 'MeshAlpha.fx', 3);
assert.ok(alpha, 'a pass whose pixel stage has no shader still translates');
assert.equal(alpha.shader, 'MeshAlpha.fx');
assert.equal(alpha.skinned, false, 'a fixed-function vertex stage has no bone palette');
assert.equal(alpha.blend.kind, 'alpha', 'source alpha over one-minus-source-alpha is alpha blending');
assert.equal(alpha.blend.source, BLEND.srcAlpha);
assert.equal(alpha.depthWrite, false, 'zWriteEnable 0 leaves depth write off');
assert.equal(alpha.renderStates.get(RENDER.alphaBlendEnable), 1);
assert.equal(alpha.vertex.fixed, null, 'the stage the mod wrote is translated');
assert.ok(alpha.pixel.fixed, 'the stage it left out is D3D9 fixed function');
assert.match(alpha.glsl.fragmentShader, /sw_ffDiffuse/, 'the fixed pixel cascade reads the interpolated diffuse colour');
assert.match(alpha.glsl.fragmentShader, /current/, 'and writes the current stage colour out');
assert.deepEqual([...effectInterface(alphaBytes, 3).parameters], [], 'it offers no material parameters');

// --- the other way round: a mod that writes the pixel stage and leaves the vertex stage ------
const EMPTY_PS = Uint32Array.from([0xffff0300, 0x0000ffff]);
const fixedVertex = compileEffectBytes(
  effectFile({
    shader: EMPTY_PS,
    passes: [{ states: [{ pixel: true }, { render: RENDER.alphaBlendEnable, value: 1 }] }]
  }),
  'MeshGlow.fx',
  3
);
assert.ok(fixedVertex, 'a pass that leaves the vertex stage to D3D9 translates');
assert.ok(fixedVertex.vertex.fixed, 'the vertex stage is fixed function');
assert.equal(fixedVertex.pixel.fixed, null, 'the pixel stage the mod wrote is translated');
assert.match(fixedVertex.glsl.vertexShader, /sw_ffWorld/, 'the fixed vertex pipeline transforms the position');
assert.match(fixedVertex.glsl.vertexShader, /oD0 = clamp/, 'and its lighting goes to the diffuse interpolator');
assert.match(fixedVertex.glsl.vertexShader, /oT0 = /, 'and the texture coordinate to the first stage');

// --- a blend the pass states call for, and one that leaves it to the shader name -------------
const additive = compileEffectBytes(
  effectFile({
    passes: [
      {
        states: [
          { vertex: true },
          { render: RENDER.alphaBlendEnable, value: 1 },
          { render: RENDER.srcBlend, value: BLEND.one },
          { render: RENDER.destBlend, value: BLEND.one }
        ]
      }
    ]
  }),
  'MeshAdditive.fx',
  3
);
assert.equal(additive.blend.kind, 'additive', 'one over one is additive');
assert.equal(additive.depthWrite, null, 'a pass that does not set zWriteEnable leaves it to our own rules');

// --- an effect of several drawing passes, and the cleanup passes between them ---------------
const twoPass = compileEffectBytes(
  effectFile({
    passes: [
      { name: 'draw', states: [{ vertex: true }, { render: RENDER.zEnable, value: 1 }] },
      { name: 'cleanup', states: [{ render: RENDER.zEnable, value: 0 }] }, // no shader: a cleanup pass, left out
      { name: 'glow', states: [{ vertex: true }, { render: RENDER.alphaBlendEnable, value: 1 }] }
    ]
  }),
  'MeshMulti.fx',
  3
);
assert.ok(twoPass, 'an effect of several passes translates');
assert.equal(twoPass.extraPasses.length, 1, 'the second drawing pass is drawn after the first, the cleanup pass is not');
assert.equal(twoPass.extraPasses[0].shader, 'MeshMulti.fx');

// --- what keeps our own programs ------------------------------------------------------------
const dx9Only = effectFile({ lod: 'DX9', passes: [{ states: [{ vertex: true }] }] });
assert.equal(compileEffectBytes(dx9Only, 'Mesh.fx', 3).shader, 'Mesh.fx');
assert.equal(compileEffectBytes(dx9Only, 'Mesh.fx', 1), null, 'above our shader detail it keeps our program');
assert.equal(
  compileEffectBytes(effectFile({ passes: [{ states: [translucency[0]] }] }), 'Mesh.fx', 3),
  null,
  'an effect with no drawing pass keeps our program'
);
assert.throws(() => compileEffectBytes(new Uint8Array([1, 2, 3]), 'Mesh.fx', 3), /effect too short/);

// --- the WebGPU pass: its own light values, in the block the translated shader declares ------
const effect = families.find(family => family.name === 'd3d9Effect');
assert.ok(effect, 'the translated-effect family exists');
assert.equal(effect.light(), null, 'its lighting is not the shared light group');
assert.equal(effect.bones({ defines: { SKINNED: 1 } }), true, 'a skinned translated effect reads the bone palette');
assert.equal(effect.bones({ defines: {} }), false);
assert.deepEqual(
  effect.attributes({ defines: { SKINNED: 1 } }).vertex.slice(-2),
  [
    ['skinIndex', 4, 6],
    ['skinWeight', 4, 7]
  ],
  'its skinned attributes sit at the model program’s locations'
);
// vc, pc, LIGHT_SCALE, then the three light directions: what material.js's `struct Block` declares.
assert.equal(effect.block.size, (MAX_REGISTERS * 8 + 4 + 12) * 4, 'the block holds the registers, the fade and the lights');
const block = new Float32Array(effect.block.size / 4);
effect.block.fill(
  {
    uniforms: {
      sw_vc: { value: new Float32Array(MAX_REGISTERS * 4).fill(1) },
      sw_pc: { value: new Float32Array(MAX_REGISTERS * 4).fill(2) },
      lightScale: { value: new THREE.Vector4(0.25, 0.5, 0.75, 1) },
      sunDir: { value: new THREE.Vector3(1, 0, 0) },
      fillDir: { value: new THREE.Vector3(0, 1, 0) },
      fillDir2: { value: new THREE.Vector3(0, 0, 1) }
    }
  },
  block
);
const at = MAX_REGISTERS * 8;
assert.deepEqual(Array.from(block.subarray(at, at + 4)), [0.25, 0.5, 0.75, 1]);
assert.deepEqual(Array.from(block.subarray(at + 4, at + 8)), [1, 0, 0, 0]);
assert.deepEqual(Array.from(block.subarray(at + 8, at + 12)), [0, 1, 0, 0]);
assert.deepEqual(Array.from(block.subarray(at + 12, at + 16)), [0, 0, 1, 0]);
assert.equal(block[0], 1, 'the vertex registers still lead the block');

// --- the uniforms a translated effect is drawn with -----------------------------------------
const uniforms = effectUniforms(alpha, { BaseTexture: 'Data/Art/Textures/Hull.tga' }, null, false, lighting, 0, {
  white: () => null,
  black: () => null,
  load: () => null,
  sky: () => null,
  fow: () => lighting.fowMap.value,
  clouds: () => lighting.cloudMap.value
});
assert.ok(uniforms.sw_wgsl.value.includes('struct Block'), 'the translated WGSL declares the light block');
assert.match(uniforms.sw_wgsl.value, /lightScale: vec4f/, 'the fade is where model.js writes it');
assert.match(uniforms.sw_wgsl.value, /lightDir: array<vec4f, 3>/, 'the three light directions follow it');
assert.ok(uniforms.sw_tex0, 'the effect’s textures are bound as uniforms');

// --- our lighting keeps the cloud map the land writes --------------------------------------
assert.equal(lighting.cloudMap.value, null, 'no cloud map until a land map sets one');
assert.ok(lighting.cloudAt.value.isVector3, 'its drift is a vector');
resetLighting();
assert.equal(lighting.cloudMap.value, null, 'resetting the lighting keeps a missing cloud map missing');

console.log('mod effect model support ok');
