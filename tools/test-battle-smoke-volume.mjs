// Focused checks for the blast smoke volume. Everything here is arithmetic on the
// module's own output (world matrices, card colours, pool bookkeeping), because the
// visible result depends on a real GPU pass the caller verifies in the Universal
// window. What is asserted is the part that can be wrong silently: bounds, seeding,
// explicit world matrices under a batched scene, per-card lighting, fog guard and
// the fact that no gameplay state is read or written.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { BattleSmokeVolume } from '../public/js/game/battle-smoke-volume.js';

function harness(land = true) {
  const scene = new T.Scene();
  const world = { viewFogged: () => false };
  const camera = new T.PerspectiveCamera(55, 16 / 9, 1, 20000);
  const up = new T.Vector3(0, 0, 1);
  camera.up.copy(up);
  if (land) camera.position.set(0, -320, 90);
  else camera.position.set(0, 90, -320);
  camera.lookAt(0, 0, 50);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  return { scene, world, camera, up, smoke: new BattleSmokeVolume(scene, land) };
}

// A Z-up space camera parked above the field and looking down: every plume in
// the eviction cases below starts inside the frustum, so "retained" and
// "renderable" are the same question.
function levelCamera() {
  const camera = new T.PerspectiveCamera(55, 16 / 9, 1, 20000);
  camera.up.set(0, 1, 0);
  camera.position.set(0, 0, 200);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  return camera;
}

const cards = smoke => smoke.plumes.filter(p => p.active).flatMap(p => p.cards);
const slotX = smoke => smoke.plumes.map(p => (p.active ? p.x : null));
const liveX = smoke =>
  slotX(smoke)
    .filter(x => x !== null)
    .sort((a, b) => a - b);
const translation = card => new T.Vector3().setFromMatrixPosition(card.mesh.matrixWorld);
const lum = c => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
// The module clamps a step to 0.1 s so a hitch cannot restart a plume, so tests
// advance presentation time the same way the renderers do.
const advance = (smoke, camera, world, sunDir, seconds) => {
  let drawn = 0;
  for (let t = 0; t < seconds - 1e-9; t += 0.1) drawn = smoke.frame(0.1, camera, world, sunDir);
  return drawn;
};

test('nothing is allocated until a blast needs it', () => {
  const { scene, camera, smoke } = harness();
  assert.equal(smoke.group, null);
  assert.equal(scene.children.length, 0);
  assert.equal(smoke.frame(0.016, camera, null, null), 0);
  assert.equal(smoke.group, null, 'framing an unused volume must not build the pool');
});

test('radius, position and life inputs are validated instead of clamped into a cloud', () => {
  const { smoke, camera, world } = harness();
  for (const bad of [NaN, Infinity, -Infinity]) assert.equal(smoke.emit(bad, 0, 0, 60), false);
  assert.equal(smoke.emit(0, 0, 0, NaN), false);
  assert.equal(smoke.emit(0, 0, 0, -10), false);
  assert.equal(smoke.emit(0, 0, 0, 0), false);
  assert.equal(smoke.emit(0, 0, Infinity, 60), false);
  assert.equal(smoke.stats().plumes, 0);
  assert.equal(smoke.emit(0, 0, 0, 60), true);
  // A modded 1e9 radius cannot fill the frame with one blast.
  smoke.emit(0, 0, 0, 1e9);
  assert.equal(smoke.plumes[1].radius, 520);
  smoke.frame(0.016, camera, world, new T.Vector3(0, 0, 1));
  assert.ok(smoke.stats().drawn > 0, 'a valid blast inside the frustum is drawn');
});

test('the pool is capped and exhausts by recycling, never by refusing the newest blast', () => {
  const { smoke, scene, camera, world } = harness();
  for (let i = 0; i < 40; i++) smoke.emit(i * 70, 0, 40, 60);
  const stats = smoke.stats();
  assert.equal(stats.plumes, stats.maxPlumes, 'six plumes, no more');
  assert.equal(stats.maxCards, 18);
  assert.equal(scene.children.length, 1, 'one scene node for the whole volume');
  assert.equal(smoke.group.children.length, 18, 'three cards per plume, fixed');
  assert.equal(smoke.group.children.length, stats.maxCards);
  // The last emission (i === 39) must be alive; older ones were recycled.
  const lastX = 39 * 70;
  assert.ok(
    smoke.plumes.some(p => p.active && p.x === lastX),
    'the newest blast always gets a plume'
  );
  smoke.frame(0.016, camera, world, new T.Vector3(0, 0, 1));
  assert.ok(smoke.stats().drawn <= 18);
});

test('a full pool recycles the oldest live blast, not the newest, after out-of-order expiries', () => {
  // Space, camera above the field looking down; eight blasts in emit order free
  // slots out of order, two refills reuse those slots, then the pool overfills.
  const smoke = new BattleSmokeVolume(new T.Scene());
  const camera = levelCamera();
  const world = { viewFogged: () => false };
  const sun = new T.Vector3(0, 0, -1);

  for (let x = 0; x <= 7; x++) assert.equal(smoke.emit(x, 0, 0, 10), true);
  assert.deepEqual(slotX(smoke), [6, 7, 2, 3, 4, 5], 'the pool filled, then recycled its two oldest slots');

  for (let i = 0; i < 12; i++) smoke.frame(0.1, camera, world, sun);
  const expired = slotX(smoke).filter(x => x === null).length;
  assert.equal(expired, 1, 'seeded lives retire one plume out of slot order before the refill');

  assert.equal(smoke.emit(8, 0, 0, 10), true, 'a freed slot is reused');
  assert.equal(smoke.emit(9, 0, 0, 10), true, 'the next blast recycles the oldest survivor');
  assert.deepEqual(liveX(smoke), [4, 5, 6, 7, 8, 9], 'no blast younger than an evicted one is dropped');

  // Slot order no longer carries emission order, and the surviving old blasts all
  // share one age, so only the emission ordinal can pick the victim.
  const ages = smoke.plumes.filter(p => p.active).map(p => p.age);
  assert.equal(new Set(ages.filter(a => a > 1)).size, 1, 'the old survivors are tied in age: ' + ages.join(','));

  assert.equal(smoke.emit(10, 0, 0, 10), true);
  assert.deepEqual(liveX(smoke), [5, 6, 7, 8, 9, 10], 'x=4 is the oldest live blast and the one evicted');
  assert.deepEqual(slotX(smoke), [6, 7, 9, 8, 10, 5], "the newest blast takes the oldest blast's slot");
  assert.equal(smoke.stats().plumes, 6, 'still six plumes and no more');

  // The recycle must be visible smoke, not just bookkeeping: the newest blast
  // draws (a plume fades in from age 0, so advance one presentation step) and the
  // evicted blast is no longer in the pool at all.
  assert.ok(smoke.frame(0.1, camera, world, sun) >= 3, 'the pool draws after the recycle');
  const newest = smoke.plumes.find(p => p.active && p.x === 10);
  assert.ok(
    newest.cards.every(c => c.mesh.visible && c.material.opacity > 0),
    'the recycled plume renders its three cards'
  );
  assert.equal(
    smoke.plumes.some(p => p.active && p.x === 4),
    false,
    'the evicted blast left no stale plume behind'
  );
});

test('a reused free slot does not reorder eviction: a tie breaks on emission order', () => {
  const { smoke } = harness();
  for (let x = 0; x < 6; x++) smoke.emit(x, 0, 0, 60);
  smoke.emit(6, 0, 0, 60); // full: recycles slot 0
  assert.deepEqual(slotX(smoke), [6, 1, 2, 3, 4, 5]);
  smoke.retire(smoke.plumes[1]); // x=1 expires under the pointer
  assert.equal(smoke.emit(7, 0, 0, 60), true);
  assert.deepEqual(slotX(smoke), [6, 7, 2, 3, 4, 5], 'a stale slot is refilled; slot order is now untrustworthy');

  // Every age is still tied, so the oldest emission must win: x=2 at slot 2, not
  // the fresher x=7 the stale pointer has moved onto.
  assert.equal(smoke.emit(8, 0, 0, 60), true);
  assert.deepEqual(slotX(smoke), [6, 7, 8, 3, 4, 5], 'the oldest emission at slot 2 was recycled, not fresh x=7');
  assert.deepEqual(liveX(smoke), [3, 4, 5, 6, 7, 8]);
});

test('seeding is deterministic: same events, same card matrices, colours and textures', () => {
  const a = harness(),
    b = harness();
  for (const h of [a, b]) {
    h.smoke.emit(0, 0, 40, 80);
    h.smoke.emit(120, 60, 40, 50);
    for (let i = 0; i < 12; i++) h.smoke.frame(0.05, h.camera, h.world, new T.Vector3(0, 0, 1));
  }
  const ca = cards(a.smoke),
    cb = cards(b.smoke);
  assert.equal(ca.length, cb.length);
  for (let i = 0; i < ca.length; i++) {
    assert.deepEqual(ca[i].mesh.matrixWorld.elements, cb[i].mesh.matrixWorld.elements);
    assert.deepEqual(
      [ca[i].material.color.r, ca[i].material.color.g, ca[i].material.color.b],
      [cb[i].material.color.r, cb[i].material.color.g, cb[i].material.color.b]
    );
    assert.equal(ca[i].material.opacity, cb[i].material.opacity);
  }
  assert.deepEqual(Array.from(a.smoke.textures[0].image.data), Array.from(b.smoke.textures[0].image.data));
  // Different emissions get different seeds (a second blast is not a clone of
  // the first), while the same ordered sequence reproduces exactly.
  assert.notEqual(a.smoke.plumes[0].cards[1].phase, a.smoke.plumes[1].cards[1].phase);
});

test('world matrices are explicit, so a batched scene (auto-update frozen) still draws', () => {
  const { smoke, scene, camera, world } = harness();
  scene.matrixWorldAutoUpdate = false;
  smoke.emit(0, 0, 40, 80);
  smoke.frame(0.2, camera, world, new T.Vector3(0, 0, 1));
  const live = cards(smoke);
  assert.ok(live.length === 3);
  for (const card of live) {
    assert.equal(card.mesh.matrixAutoUpdate, false);
    assert.equal(card.mesh.matrixWorldAutoUpdate, false);
    const p = translation(card);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
    assert.ok(p.length() > 1, 'the card sits somewhere in the world, not at the origin');
    const scale = new T.Vector3().setFromMatrixScale(card.mesh.matrixWorld);
    assert.ok(scale.x > 1 && scale.y > 1, 'the billboard keeps its world size');
    // A frozen scene must not be allowed to overwrite what place() wrote.
    const before = card.mesh.matrixWorld.clone();
    scene.updateMatrixWorld(true);
    assert.deepEqual(card.mesh.matrixWorld.elements, before.elements);
  }
  assert.equal(smoke.group.matrixWorldAutoUpdate, false);
  const frozen = cards(smoke)[0].mesh.matrixWorld.clone();
  scene.matrixWorldAutoUpdate = true;
  scene.updateMatrixWorld(true);
  assert.deepEqual(cards(smoke)[0].mesh.matrixWorld.elements, frozen.elements, 'restoring the batched scene must not move the card either');
});

test('the three layers are separated in depth, in world space, so the camera gets parallax', () => {
  const { smoke, camera, world, up } = harness();
  smoke.emit(0, 0, 40, 90);
  advance(smoke, camera, world, up, 0.4);
  const live = cards(smoke);
  assert.equal(live.length, 3);
  const pts = live.map(translation);
  // Distinct world centres: no two cards share a point, and they are not coplanar
  // with the plume centre in a way that would look like one flat card.
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) assert.ok(pts[i].distanceTo(pts[j]) > 1, 'cards are apart');
  const heights = pts.map(p => p.dot(up));
  assert.ok(Math.max(...heights) - Math.min(...heights) > 8, 'layers stack along the plume axis');

  // Move the camera sideways: the centres must not shift (they live in the world,
  // not in screen space) but their projected separation must change.
  const view = cam => {
    cam.updateMatrixWorld();
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    return pts.map(p => p.clone().project(cam));
  };
  const before = view(camera);
  camera.position.set(560, -320, 150);
  camera.lookAt(0, 0, 50);
  const after = view(camera);
  assert.deepEqual(
    cards(smoke)
      .map(translation)
      .map(p => p.toArray()),
    pts.map(p => p.toArray())
  );
  const spread = ndc => Math.max(...ndc.map((p, i) => (i ? p.distanceTo(ndc[0]) : 0)));
  assert.ok(spread(before) > 0 && spread(after) > 0);
  assert.ok(Math.abs(spread(after) - spread(before)) / spread(before) > 0.03, 'projected offsets change with the viewpoint');
});

test('cards are depth-tested, non-writing, normal-blended dark smoke, not an additive flash', () => {
  const { smoke, camera, world, up } = harness();
  smoke.emit(0, 0, 40, 80);
  advance(smoke, camera, world, up, 0.3);
  const live = cards(smoke);
  for (const card of live) {
    const m = card.material;
    assert.equal(m.isMeshBasicMaterial, true, 'uses the existing "basic" program family');
    assert.equal(m.transparent, true);
    assert.notEqual(m.depthTest, false, 'depth tested against terrain and hulls');
    assert.equal(m.depthWrite, false, 'never writes depth, so it cannot hide a unit');
    assert.equal(m.blending, T.NormalBlending, 'occludes/darkens instead of adding light');
    assert.ok(m.opacity > 0 && m.opacity <= 0.5, 'peak card alpha stays translucent: ' + m.opacity);
    assert.ok(m.map && m.map.isDataTexture, 'pre-integrated density texture, no canvas in a worker-safe path');
    assert.equal(m.map.image.width, 64);
  }
  const colours = live.map(c => c.material.color);
  assert.ok(Math.max(...colours.map(lum)) < 0.55, 'dark smoke, not a white flash: ' + Math.max(...colours.map(lum)));
  assert.ok(new Set(colours.map(c => c.r.toFixed(4) + c.g.toFixed(4) + c.b.toFixed(4))).size > 1, 'per-card shading, not one grade');
});

test('the sun side is warm and the far side cool, per card', () => {
  const { smoke, camera, world } = harness();
  smoke.emit(0, 0, 40, 80);
  advance(smoke, camera, world, new T.Vector3(0, 0, 1), 0.4); // sun overhead in Z-up land
  const live = cards(smoke);
  const warm = c => c.material.color.r / Math.max(1e-6, c.material.color.b);
  const core = live[0],
    top = live[live.length - 1];
  assert.ok(warm(top) > warm(core) * 1.03, `top layer faces the sun: ${warm(top)} vs ${warm(core)}`);
  // Flip the sun: the same cards must swap their warm/cool ordering.
  smoke.frame(0, camera, world, new T.Vector3(0, 0, -1));
  const warmDown = c => c.material.color.r / Math.max(1e-6, c.material.color.b);
  assert.ok(warmDown(top) < warmDown(core), 'light follows sunDir, it is not baked into the plume');
});

test('land rises and flattens, space vents wide and low', () => {
  const shape = land => {
    const { smoke, camera, world, up } = harness(land);
    const centre = new T.Vector3(0, 0, 40);
    smoke.emit(centre.x, centre.y, centre.z, 100);
    // Sample near the end of each plume's own life so the two are compared at
    // the same point in their growth, not at the same wall-clock time.
    advance(smoke, camera, world, up.clone().multiplyScalar(-1), 6 * (land ? 0.26 : 0.19));
    const pts = cards(smoke).map(translation);
    const axial = p => p.clone().sub(centre).dot(up);
    const lateral = p => {
      const d = p.clone().sub(centre);
      d.addScaledVector(up, -d.dot(up));
      return d.length();
    };
    const rise = Math.max(...pts.map(axial));
    return { rise, lateral: Math.max(...pts.map(lateral)), ratio: Math.max(...pts.map(lateral)) / Math.max(1, rise) };
  };
  const land = shape(true),
    space = shape(false);
  assert.ok(land.rise > space.rise, `land is buoyant (${land.rise} vs ${space.rise})`);
  assert.ok(space.ratio > land.ratio, `space vents wider than it rises (${space.ratio} vs ${land.ratio})`);
  // Land rises in Z; space has no imposed lift. Average six seeded plumes.
  const means = land => {
    const h = harness(land);
    const centre = new T.Vector3(0, 0, 40);
    for (let i = 0; i < 6; i++) h.smoke.emit(0, 0, 40, 100);
    advance(h.smoke, h.camera, h.world, h.up, land ? 0.6 : 0.45);
    const pts = cards(h.smoke).map(translation);
    const mean = axis => pts.reduce((s, p) => s + p.clone().sub(centre).dot(axis), 0) / pts.length;
    return { up: mean(h.up), x: mean(new T.Vector3(1, 0, 0)), y: mean(new T.Vector3(0, 1, 0)), z: mean(new T.Vector3(0, 0, 1)) };
  };
  const mz = means(true),
    my = means(false);
  assert.ok(mz.z > 10 && Math.abs(mz.y) < mz.z * 0.4, `land lifts in +Z (${mz.z.toFixed(1)}) and not in Y (${mz.y.toFixed(1)})`);
  assert.ok(Math.abs(my.z) < mz.z * 0.4, `space has no imposed lift (${my.z.toFixed(1)})`);
});

test('a fogged blast draws nothing, an unseen plume never announces itself, world is untouched', () => {
  const { smoke, camera, world, up } = harness();
  const seen = { x: -90, y: 0 },
    hidden = { x: 90, y: 0 };
  const calls = [];
  smoke.emit(seen.x, seen.y, 40, 60);
  smoke.emit(hidden.x, hidden.y, 40, 60);
  // Both plumes are in view, so any difference below is the fog guard's doing.
  assert.equal(smoke.frame(0.2, camera, world, up), 6, 'unfogged: both plumes draw');
  const snapshot = JSON.stringify(Object.keys(world).sort());
  world.viewFogged = (x, y) => {
    calls.push([x, y]);
    return x > 0;
  };
  assert.equal(smoke.frame(0.05, camera, world, up), 3, 'fogged: only the seen plume draws');
  assert.ok(
    smoke.plumes[0].cards.every(c => c.mesh.visible === true),
    'seen blast is drawn'
  );
  assert.ok(
    smoke.plumes[1].cards.every(c => c.mesh.visible === false),
    'fogged blast is not drawn'
  );
  assert.ok(calls.length >= 2, 'the fog guard is consulted per plume, not once');
  assert.equal(JSON.stringify(Object.keys(world).sort()), snapshot, 'frame() adds nothing to the world');
  assert.equal(
    calls.every(([x, y]) => x === seen.x || x === hidden.x),
    true,
    'only ground positions are queried'
  );
  assert.equal(smoke.stats().plumes, 2, 'a fogged plume keeps aging instead of popping in later');
});

test('a world without a fog query still renders (fallback), a camera looking away does not', () => {
  const { smoke, camera, up } = harness();
  smoke.emit(0, 0, 40, 80);
  assert.ok(smoke.frame(0.2, camera, {}, up) > 0, 'no viewFogged: fall back to drawing');
  assert.ok(smoke.frame(0.2, camera, null, up) > 0, 'no world at all: fall back to drawing');
  const away = new T.PerspectiveCamera(55, 16 / 9, 1, 2000);
  away.up.copy(up);
  away.position.set(0, -300, 90);
  away.lookAt(0, -900, 90); // straight away from the plume
  away.updateMatrixWorld();
  away.updateProjectionMatrix();
  assert.equal(smoke.frame(0.2, away, null, up), 0, 'frustum-culled');
  assert.equal(smoke.group.visible, false);
});

test('hide stops drawing without dropping state, clear drops it, dispose releases the scene', () => {
  const { smoke, scene, camera, world, up } = harness();
  smoke.emit(0, 0, 40, 80);
  smoke.frame(0.2, camera, world, up);
  assert.ok(smoke.group.visible);

  const age = smoke.plumes[0].age;
  smoke.hide();
  assert.equal(smoke.group.visible, false);
  assert.ok(smoke.frame(0.2, camera, world, up) > 0, 'the main pass shows smoke again without a new blast');
  assert.ok(smoke.plumes[0].age > age);

  smoke.clear();
  assert.equal(smoke.stats().plumes, 0);
  assert.equal(smoke.group.visible, false);
  assert.ok(smoke.group.children.length === 18, 'the pool stays warm for the next blast');

  const group = smoke.group;
  smoke.dispose();
  assert.equal(group.parent, null, 'the volume leaves the scene');
  assert.equal(smoke.stats().textures, 0);
  assert.equal(smoke.stats().disposed, true);
  assert.equal(smoke.emit(0, 0, 40, 80), false, 'a disposed volume refuses new work');
  assert.equal(smoke.frame(0.2, camera, world, up), 0);
  assert.equal(scene.children.length, 0);
});
