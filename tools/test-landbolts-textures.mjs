// Focused regression: simultaneous live bolts with distinct LightningEffectTypes
// textures must keep their own Texture_Name. The batch still owns one shared
// vertex buffer, MAX_BOLTS capacity and the ordinary single-texture draw.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Bolts } from '../public/js/game/landbolts.js';

const MAX_BOLTS = 160,
  DEFAULT = 'LIGHTNING_DEFAULT.TGA';

// One LightningEffectTypes row, as landtables.js parses it.
const def = texture => ({
  ...(texture === undefined ? {} : { texture }),
  displace: [0, 0],
  fade: [1, 1],
  width: [1, 1],
  from: [1, 1, 1, 1],
  to: [1, 1, 1, 1],
  bolts: 1,
  every: [1, 1],
  detail: 1
});

const key = texture => (texture || 'lightning_default.tga').toUpperCase();

// Subclass Bolts.material with a labeled stub so a texture name is readable
// without a GPU, a mounted asset or a texture load.
class ProbeBolts extends Bolts {
  material(texture) {
    const k = key(texture);
    if (!this.mats.has(k)) {
      const m = new THREE.ShaderMaterial({
        name: k,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      });
      m.userData.texture = k;
      this.mats.set(k, m);
    }
    return this.mats.get(k);
  }
}

function scene() {
  const s = new THREE.Scene(),
    bolts = new ProbeBolts(s),
    camera = new THREE.PerspectiveCamera(50, 1, 1, 1000);
  camera.position.set(0, 0, 100);
  camera.updateMatrixWorld(true);
  return { s, bolts, camera };
}

const strike = (bolts, def, x) => bolts.strike(def, new THREE.Vector3(x, -2, 0), new THREE.Vector3(x, 2, 0));

// Index count per texture over every visible mesh in the scene: exactly what a
// draw call would submit.
function drawn(scene) {
  const out = new Map();
  scene.traverse(o => {
    if (!o.isMesh || !o.visible) return;
    const k = o.material?.userData?.texture;
    if (!k) return;
    out.set(k, (out.get(k) || 0) + (o.geometry.drawRange.count || 0));
  });
  return out;
}

// SEGS = 1 << LEVELS = 16 quads per bolt, six indices per quad.
const INDICES = 16 * 6;

test('distinct simultaneous textures keep their own Texture_Name', () => {
  const { s, bolts, camera } = scene();
  const blue = def('blue.tga'),
    green = def('green.tga');
  strike(bolts, blue, -10);
  strike(bolts, green, 10);
  bolts.update(0, { bolts: [] }, null, camera);
  const seen = drawn(s);
  assert.deepEqual([...seen].sort(), [
    ['BLUE.TGA', INDICES],
    ['GREEN.TGA', INDICES]
  ]);
  assert.equal(
    [...seen.values()].reduce((a, b) => a + b, 0),
    INDICES * 2
  );
});

test('a homogeneous batch stays one draw and one shared buffer', () => {
  const { s, bolts, camera } = scene();
  const blue = def('blue.tga');
  strike(bolts, blue, -10);
  strike(bolts, blue, -10);
  bolts.update(0, { bolts: [] }, null, camera);
  assert.deepEqual([...drawn(s)], [['BLUE.TGA', INDICES * 2]]);
  let meshes = 0;
  s.traverse(o => {
    if (o.isMesh && o.visible) meshes++;
  });
  assert.equal(meshes, 1);
  assert.equal(bolts.bolts.length, 2);
  assert.equal(bolts.pos.length, MAX_BOLTS * 16 * 12);
});

test('a missing Texture_Name uses the default lightning texture', () => {
  const { s, bolts, camera } = scene();
  strike(bolts, def(undefined), 0);
  bolts.update(0, { bolts: [] }, null, camera);
  assert.deepEqual([...drawn(s)], [[DEFAULT, INDICES]]);
});

test('expiry hides the draw and reset leaves no stale range', () => {
  const { s, bolts, camera } = scene();
  strike(bolts, def('blue.tga'), -10);
  strike(bolts, def('green.tga'), 10);
  bolts.update(0, { bolts: [] }, null, camera);
  assert.equal(bolts.bolts.length, 2);
  bolts.update(1.5, { bolts: [] }, null, camera);
  assert.equal(bolts.bolts.length, 0);
  assert.deepEqual([...drawn(s)], []);
  s.traverse(o => {
    if (o.isMesh) assert.equal(o.visible, false);
  });
});

test('capacity stays at MAX_BOLTS with one shared geometry', () => {
  const { s, bolts, camera } = scene();
  for (let i = 0; i < MAX_BOLTS + 40; i++) strike(bolts, def(i % 2 ? 'blue.tga' : 'green.tga'), i % 2 ? 10 : -10);
  assert.equal(bolts.bolts.length, MAX_BOLTS);
  bolts.update(0, { bolts: [] }, null, camera);
  const seen = drawn(s),
    total = [...seen.values()].reduce((a, b) => a + b, 0);
  assert.equal(total, INDICES * MAX_BOLTS);
  assert.equal(bolts.pos.length, MAX_BOLTS * 16 * 12);
  const attrs = new Set();
  s.traverse(o => {
    if (o.isMesh) attrs.add(o.geometry.attributes.position);
  });
  assert.equal(attrs.size, 1);
});

test('bolts keep additive appearance and render order', () => {
  const { s, bolts, camera } = scene();
  strike(bolts, def('blue.tga'), -10);
  strike(bolts, def('green.tga'), 10);
  bolts.update(0, { bolts: [] }, null, camera);
  s.traverse(o => {
    if (!o.isMesh || !o.material) return;
    assert.equal(o.material.transparent, true);
    assert.equal(o.material.depthWrite, false);
    assert.equal(o.material.blending, THREE.AdditiveBlending);
    assert.equal(o.material.side, THREE.DoubleSide);
    assert.equal(o.renderOrder, 6);
    assert.equal(o.frustumCulled, false);
  });
});
