import assert from 'node:assert/strict';
import { calibratedOrbit, wantsFiberRenderer, wantsSpaceLook } from '../public/js/gpu/renderer-stack.js';

for (const q of [undefined, '', '?edition=eaw', '?edition=foc', '?renderer=fiber', '?renderer=unknown'])
  assert.equal(wantsFiberRenderer(q), true, `Default Fiber selection for ${q}`);
for (const q of ['?renderer=native', '?renderer=legacy', '?renderer=webgl', '?webgl=', '?worker=', '?renderer=fiber&webgl', '?renderer=fiber&worker'])
  assert.equal(wantsFiberRenderer(q), false, `Native selection for ${q}`);
const stockFoC = { stock: true, foc: true };
const abregado = { mapFile: '_Space_Planet_AbregadoRae_01.ted' };
assert(calibratedOrbit(abregado, stockFoC));
assert(!calibratedOrbit(abregado, { stock: false, foc: true }));
assert(!calibratedOrbit(abregado, { stock: true, foc: false }));
for (const mapFile of [abregado.mapFile, '_MOD_SPACE_KUAT.ted', 'space-with-no-planet.ted']) {
  assert(wantsSpaceLook({ mapFile }));
  for (const mode of ['net', 'spectate', 'replay']) assert(wantsSpaceLook({ mapFile, [mode]: true }));
  for (const mode of ['headless', 'attract']) assert(!wantsSpaceLook({ mapFile, [mode]: true }));
}
console.log('PASS default Fiber, native overrides, and all tactical space maps on the cinematic path');
