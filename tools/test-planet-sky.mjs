// No GPU, timers or installed art needed. Exercise the same camera gain on
// arrival, a mid-flight reversal, a preference switch in orbit and departure.
import assert from 'node:assert/strict';
import { Group, Scene } from '../public/vendor/three/build/three.module.js';
import { GalaxyExposure } from '../public/js/game/galaxy-exposure.js';
import { registeredSpiral } from '../public/js/game/spiral-registration.js';
import { spiralFrame } from '../public/js/game/spiral-field.js';

for (const id of ['stock','1125571106','1976399102','3417277973','1397421866','3387971722','1770851727','unknown']) {
  const frame = registeredSpiral(id, ['', '', 20, -180, -10, 'w_galaxy00.alo', 2]) || spiralFrame([]);
  const e = new GalaxyExposure(new Scene(), frame);
  e.registerBackdrop(new Group());
  const glow = {visible:true,userData:{planetGlowSprite:true}}, ring = {visible:true,userData:{}},
    aurora = {visible:true,userData:{}};
  const group = (name,material) => ({name,children:[{material}]});
  e.trackGlows({meshByName:new Map([['GLOW_ALT1',group('Glow_ALT1',glow)],['RINGS',group('Rings',ring)],['GLOW',group('Glow',aurora)]])});
  const sample = (cinematic, t, expected) => {
    e.use(cinematic, t);
    const {medium,stars} = e.spiral;
    assert.equal(glow.visible, !cinematic);
    assert(ring.visible && aurora.visible, 'keep real rings and unrelated glow effects');
    assert.equal(e.chartLight.value, expected);
    assert.equal(e.nativeLayers[0].visible, !cinematic && expected > 0);
    assert.equal(medium.visible, cinematic && expected > 0);
    assert.deepEqual(stars.material.uniforms.stellarLight.value.toArray(), [cinematic ? expected : 0, cinematic ? 1 : 1 - expected]);
  };
  sample(true, 0, 1);
  sample(true, 0.4, 0.5);
  sample(true, 0, 1);
  sample(true, 1, 0);
  sample(false, 1, 0);
  sample(false, 0.4, 0.5);
  sample(false, 0, 1);
  assert.equal(e.spiral.root.visible, false);
  e.dispose();
}
console.log('PASS: reversible planet-sky exposure in both modes across stock, six mod registrations and the unknown-map fallback.');
