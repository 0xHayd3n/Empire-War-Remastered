import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { loadWreckPhysics } from '../public/js/game/rapier-runtime.js';
import { SpaceWrecks } from '../public/js/game/space-wrecks.js';

const R = await loadWreckPhysics();

// The rendered battle clamps a real frame to 0.1 s, then multiplies by the tactical speed
// (0.5-2x), so SpaceWrecks.step can legitimately see up to 0.2 s of game time per frame.
const MAX_GAME_FRAME = 0.2;

function sceneWithHull() {
  const scene = new T.Scene(),
    root = new T.Group(),
    mat = new T.MeshBasicMaterial();
  // Two sibling hull islands: no monolithic cut, deterministic spawn order.
  for (const [x, sx] of [
    [0, 9],
    [22, 5]
  ]) {
    const g = new T.Group(),
      mesh = new T.Mesh(new T.BoxGeometry(sx, 3, 4), mat);
    g.position.set(x, 0, 0);
    g.add(mesh);
    root.add(g);
  }
  scene.add(root);
  root.updateWorldMatrix(true, true);
  return { scene, root, mat };
}

// Same copied velocities on both clocks: two crews of render-only debris.
function copies() {
  const a = sceneWithHull(),
    b = sceneWithHull(),
    one = new SpaceWrecks(R, a.scene),
    two = new SpaceWrecks(R, b.scene);
  for (const w of [one, two]) {
    assert.equal(w.spawn(a.root, { x: 6, y: -2, z: 0.5 }, 100), 2);
    assert(w.residue.emit({ x: 0, y: 0, z: 0, heading: 0.7, visualRadius: 20 }, { x: 8, y: 4, z: -2 }));
  }
  return {
    one,
    two,
    linvel: one.pieces.map(p => ({ ...p.body.linvel() })),
    ejectaVel: one.residue.pieces.map(p => ({ ...p.body.linvel() }))
  };
}

const starts = list => list.map(p => p.obj.position.clone());
const travel = (list, origin) => list.map((p, i) => p.obj.position.distanceTo(origin[i]));

function run(layer, frames) {
  for (const dt of frames) layer.step(dt, null);
}

function clockPair() {
  const { one, two, linvel, ejectaVel } = copies();
  return {
    one,
    two,
    linvel,
    ejectaVel,
    hull: [starts(one.pieces), starts(two.pieces)],
    ejecta: [starts(one.residue.pieces), starts(two.residue.pieces)],
    dispose() {
      one.dispose();
      two.dispose();
    }
  };
}

test('space: 2 game seconds moves the hull and ejecta the same at 10x0.2 s and 40x0.05 s frames', () => {
  const pair = clockPair();
  try {
    assert.deepEqual(
      pair.one.pieces.map(p => p.body.linvel()),
      pair.two.pieces.map(p => p.body.linvel()),
      'both clocks start from the same copied hull velocities'
    );
    assert.deepEqual(
      pair.one.residue.pieces.map(p => p.body.linvel()),
      pair.two.residue.pieces.map(p => p.body.linvel()),
      'both clocks start from the same copied ejecta velocities'
    );
    // The slow-cadence clock still plays at 2x: real 0.1 s frames become 0.2 s of game time.
    run(pair.one, Array(10).fill(MAX_GAME_FRAME));
    run(pair.two, Array(40).fill(0.05));

    const aged = pair.one.pieces.map(p => p.age),
      agedB = pair.two.pieces.map(p => p.age);
    for (const a of [...aged, ...agedB]) assert(Math.abs(a - 2) < 1e-9, `age ${a} must be 2 game seconds`);
    assert.equal(pair.one.residue.pieces.length, 1, 'ejecta still alight at 2 game seconds');
    for (const p of pair.one.residue.pieces) assert(Math.abs(p.age - 2) < 1e-9);

    const slow = travel(pair.one.pieces, pair.hull[0]),
      fast = travel(pair.two.pieces, pair.hull[1]),
      ejSlow = travel(pair.one.residue.pieces, pair.ejecta[0]),
      ejFast = travel(pair.two.residue.pieces, pair.ejecta[1]);

    for (const [i, d] of slow.entries()) {
      // Identical copied velocities for identical game time: motion may not depend on frame cadence.
      assert(Math.abs(d - fast[i]) <= Math.max(0.5, fast[i] * 0.01), `hull ${i}: ${d.toFixed(2)} vs ${fast[i].toFixed(2)}`);
      assert(d > 1);
    }
    for (const [i, d] of ejSlow.entries()) {
      assert(Math.abs(d - ejFast[i]) <= Math.max(0.5, ejFast[i] * 0.01), `ejecta ${i}: ${d.toFixed(2)} vs ${ejFast[i].toFixed(2)}`);
      assert(d > 1);
    }
  } finally {
    pair.dispose();
  }
});

test('space: a stalled frame beyond the catch-up cap advances motion and age by the same accepted time', () => {
  const pair = clockPair();
  try {
    // Tab resume, GC pause or a hitch: far past any valid game frame.
    const stall = 4;
    run(pair.one, [stall]);
    run(pair.two, [MAX_GAME_FRAME]);

    for (const [i, p] of pair.one.pieces.entries()) {
      assert.equal(p.age, MAX_GAME_FRAME, 'age accepts only the capped delta');
      assert(
        p.obj.position.distanceTo(pair.two.pieces[i].obj.position) < 1e-4,
        `stalled frame must travel the capped distance, not ${stall}s worth`
      );
    }
    for (const [i, p] of pair.one.residue.pieces.entries()) {
      assert.equal(p.age, MAX_GAME_FRAME);
      assert(p.obj.position.distanceTo(pair.two.residue.pieces[i].obj.position) < 1e-4);
    }
    // Nothing is banked for later: the cap is a ceiling, not a backlog.
    assert(pair.one.owed < 1 / 60);
    run(pair.one, [1 / 60]);
    assert(pair.one.pieces.every((p, i) => p.obj.position.distanceTo(pair.two.pieces[i].obj.position) < 2));
  } finally {
    pair.dispose();
  }
});
