import assert from 'node:assert/strict';
import { AdditiveBlending, PerspectiveCamera, Scene } from 'three';
import { BattleImpactFx, IMPACT_FX, impactFxOn } from '../public/js/game/battle-impact-fx.js';

const camera = new PerspectiveCamera(60, 1.5, 1, 20000);
camera.position.set(0, 0, 2400);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();
const lit = () => {
  const calls = [];
  return { calls, emit: (...args) => calls.push(args) };
};
const visible = fx => fx.pool.filter(m => m.visible).length;

// The setting is only read here, never defined: gfx.js owns the default.
assert.equal(impactFxOn({}), false);
assert.equal(impactFxOn({ battleImpactFx: false }), false);
assert.equal(impactFxOn({ battleImpactFx: true }), true);

// A blast is only taken when it is a real shock wave, and its light stays a fraction of its reach.
{
  const scene = new Scene(),
    fx = new BattleImpactFx(scene),
    field = lit();
  assert.equal(fx.blast(0, NaN, 0, 200), false);
  assert.equal(fx.blast(0, 0, 0, IMPACT_FX.minRadius - 1), false);
  assert.equal(fx.blast(0, 0, 0, 0), false);
  assert.equal(fx.events.length, 0);
  assert.equal(field.calls.length, 0);
  assert.equal(fx.blast(0, 0, 0, 120, { field }), true);
  assert.equal(field.calls.length, 1);
  assert.equal(field.calls[0].length, 5);
  assert.equal(field.calls[0][3], 120 * IMPACT_FX.light); // brief local light, not a second sun
  assert.equal(field.calls[0][4], false);
  // A caller that already lit this blast passes no field, so one blast never lights twice.
  assert.equal(fx.blast(60, 0, 0, 120), true);
  assert.equal(field.calls.length, 1);
  assert.equal(fx.blast(0, 0, 0, 1e6), true);
  assert.equal(fx.events.at(-1).r, IMPACT_FX.maxRadius);
  // The pooled mesh is one shared annulus plus a soft profile, so the ring has no hard edges
  // and needs no post pass to look like a shock front.
  assert.equal(fx.frame(0, camera, {}), 3);
  const tex = fx.texture.image,
    at = (u, v) =>
      tex.data[
        (Math.min(tex.height - 1, Math.round(((v + 1) / 2) * tex.height)) * tex.width +
          Math.min(tex.width - 1, Math.round(((u + 1) / 2) * tex.width))) *
          4 +
          3
      ];
  assert.equal(at(0, 0), 0); // hollow centre
  const band = at(0.81, 0);
  assert(band > 200); // the band itself
  assert(at(0.62, 0) < band && at(0.97, 0) < band / 8); // soft on both edges
  assert(at(0.573, 0.573) > band / 4); // radial: the diagonal at the same radius is lit too
  // A scene-less instance still tracks state, so a caller can inspect it before it is mounted.
  const bare = new BattleImpactFx();
  assert.equal(bare.blast(0, 0, 0, 100), true);
  assert.equal(bare.frame(0, camera, {}), 1);
  assert.equal(bare.pool.length, 1);
}

// The queue and the mesh pool are both capped, and meshes are reused rather than grown.
{
  const scene = new Scene(),
    fx = new BattleImpactFx(scene);
  for (let i = 0; i < 40; i++) fx.blast(i * 3, 0, 0, 100);
  assert.equal(fx.events.length, IMPACT_FX.events);
  assert.equal(fx.frame(0.016, camera, {}), IMPACT_FX.slots);
  assert.equal(fx.pool.length, IMPACT_FX.slots);
  assert.equal(scene.children.length, IMPACT_FX.slots);
  assert.equal(visible(fx), IMPACT_FX.slots);
  for (let i = 0; i < 40; i++) fx.blast(-i * 3, 0, 0, 100);
  assert.equal(fx.frame(0.016, camera, {}), IMPACT_FX.slots);
  assert.equal(fx.pool.length, IMPACT_FX.slots);
  assert.equal(scene.children.length, IMPACT_FX.slots);
}

// Lifetime: the ring expands and cools on presentation time, then the pool goes dark.
{
  const scene = new Scene(),
    fx = new BattleImpactFx(scene);
  fx.blast(0, 0, 0, 200);
  assert.equal(fx.frame(0, camera, {}), 1);
  const m = fx.pool[0],
    birth = m.scale.x,
    hot = m.material.opacity;
  assert.equal(m.visible, true);
  assert(Math.abs(birth - 200 * IMPACT_FX.birth) < 1e-6);
  fx.frame(0.15, camera, {});
  assert(m.scale.x > birth && m.scale.x <= 200.0001);
  assert(m.material.opacity < hot);
  assert.equal(fx.frame(IMPACT_FX.life, camera, {}), 0);
  assert.equal(fx.events.length, 0);
  assert.equal(visible(fx), 0);
  // Frozen presentation time freezes the ring: no wall clock anywhere in here.
  fx.blast(0, 0, 0, 200);
  fx.frame(0.05, camera, {});
  const frozen = fx.pool[0].scale.x;
  fx.frame(0, camera, {});
  assert.equal(fx.pool[0].scale.x, frozen);
}

// The pool is spent on what the camera can see: reach, concealment and the frustum all cull.
{
  const scene = new Scene(),
    fx = new BattleImpactFx(scene),
    world = { viewFogged: x => x === 40 };
  fx.blast(0, 0, 0, 120); // in view
  fx.blast(40, 0, 0, 120); // fogged
  fx.blast(0, 0, 5000, 120); // behind the eye
  fx.blast(0, 0, -IMPACT_FX.reach * 3, 120); // beyond the budget
  assert.equal(fx.frame(0.016, camera, world), 1);
  assert.deepEqual([fx.pool[0].position.x, fx.pool[0].position.y, fx.pool[0].position.z], [0, 0, 0]);
  assert.equal(fx.pool[1], undefined);
  // No camera (menu, teardown): nothing is drawn, nothing is thrown.
  assert.equal(fx.frame(0.016, null, world), 0);
  assert.equal(visible(fx), 0);
}

// Clear restores the pool completely, and the same object works again afterwards.
{
  const scene = new Scene(),
    fx = new BattleImpactFx(scene);
  fx.blast(0, 0, 0, 120);
  fx.frame(0.016, camera, {});
  assert.equal(scene.children.length, 1);
  assert.equal(fx.pool[0].material.blending, AdditiveBlending);
  assert.equal(fx.pool[0].material.depthWrite, false);
  assert.equal(fx.pool[0].material.toneMapped, false); // no HDR or tone-map dependence
  fx.clear();
  assert.equal(scene.children.length, 0);
  assert.equal(fx.events.length, 0);
  assert.equal(fx.pool.length, 0);
  assert.equal(fx.geometry, null);
  assert.equal(fx.texture, null);
  assert.equal(fx.frame(0.016, camera, {}), 0);
  assert.equal(fx.blast(0, 0, 0, 120), true);
  assert.equal(fx.frame(0.016, camera, {}), 1);
  assert.equal(scene.children.length, 1);
  assert.equal(visible(fx), 1);
}

console.log('Battle impact FX: qualification, light reuse, caps, lifetime, budget and restore passed.');
