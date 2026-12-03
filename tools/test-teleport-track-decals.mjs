import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene } from 'three';
import { Decals } from '../public/js/game/landdecals.js';
import { LandScripts } from '../public/js/game/landscripts.js';

// Decal textures are not needed to exercise instanced decal placement in Node.
const realFetch = globalThis.fetch;
globalThis.fetch = async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) });

function harness() {
  const world = {
    time: 0,
    n: 32,
    isOpen: () => true,
    nearestOpen: (x, y) => ({ x: x - 6, y }),
    terrain: {
      size: 32,
      width: 32,
      height: 32,
      heights: new Float32Array(1024),
      layerIndex: new Uint8Array(1024),
      layers: []
    },
    tables: {
      tracks: new Map([['TANK', { texture: 'w_tank_track_01.tga', segment: 5, width: 3, opacity: 1, rate: 10, from: 20, to: 100 }]]),
      surface: new Map([['TREAD', new Map([['dirt', { track: 'TANK' }]])]])
    }
  };
  const unit = { x: 100, y: 100, z: 0, heading: 0, type: { list: () => ['TREAD'] } };
  const squad = { members: [unit] };
  const decals = new Decals(world, new Scene());
  // The handler only needs the mounted world; skip the constructor's view/commander setup.
  const scripts = { cmd: () => LandScripts.prototype.cmd.call({ game: { world } }) };
  return { world, unit, squad, decals, scripts };
}

const centers = (decals, from) => {
  const m = new decals.m.constructor();
  const out = [];
  for (let i = from; i < decals.mesh.count; i++) {
    decals.mesh.getMatrixAt(i, m);
    out.push({ x: m.elements[12], y: m.elements[13] });
  }
  return out;
};

const markSnapshot = decals => decals.marks.map((m, i) => (m ? { i, ...m } : null)).filter(Boolean);

function layTrack({ decals, unit }) {
  decals.trail([unit]);
  unit.x += 10;
  decals.trail([unit]);
}

test('a script teleport does not fabricate tread marks along the jump', () => {
  const h = harness();
  layTrack(h);
  assert.equal(h.decals.mesh.count, 2, 'real movement lays two track marks');

  const before = h.decals.mesh.count;
  const beforeMarks = markSnapshot(h.decals);
  const odo = h.unit.tracks.S.odo;

  h.scripts.cmd().teleport(h.squad, 400, 100, 0);
  assert.equal(h.unit.x, 400, 'teleport resolves the requested position');

  h.decals.trail([h.unit]);

  assert.equal(h.decals.mesh.count, before, 'no decal instances are added by the jump');
  assert.deepEqual(markSnapshot(h.decals), beforeMarks, 'existing mark ages are kept unchanged');
  assert.equal(h.unit.tracks.S.odo, odo, 'the odometer is not advanced by the jump');
  assert.equal(h.unit.tracks.gone, 0, 'partial tread length is discarded');

  h.decals.trail([h.unit]);
  assert.equal(h.decals.mesh.count, before, 'a stationary unit after the jump lays nothing');

  h.unit.x = 410;
  h.decals.trail([h.unit]);
  assert.equal(h.decals.mesh.count, before + 2, 'genuine movement after the jump still lays marks');
  assert.ok(
    centers(h.decals, before).every(c => c.x > 400),
    'new marks are laid at the post-teleport position only'
  );
});

test('movement in the same frame as a teleport is not laid along the jump', () => {
  const h = harness();
  layTrack(h);
  const before = h.decals.mesh.count;

  // Partial tread length accumulated before the jump must not carry over.
  h.unit.x += 2;
  h.decals.trail([h.unit]);
  assert.equal(h.decals.mesh.count, before, 'a short move banks partial tread without a mark');

  h.scripts.cmd().teleport(h.squad, 400, 100, 0);
  h.unit.x = 402;
  h.decals.trail([h.unit]);

  assert.equal(h.decals.mesh.count, before, 'the rebased partial tread restarts at the landing spot');
  h.unit.x = 412;
  h.decals.trail([h.unit]);
  const added = centers(h.decals, before);
  assert.equal(h.decals.mesh.count, before + 2);
  assert.ok(
    added.every(c => c.x > 400),
    'marks follow the post-teleport movement'
  );
});

test('a blocked landing rebases to the resolved position, not the requested one', () => {
  const h = harness();
  h.world.isOpen = () => false;
  layTrack(h);
  const before = h.decals.mesh.count;

  h.scripts.cmd().teleport(h.squad, 400, 100, 0);
  assert.equal(h.unit.x, 394, 'teleport resolves through nearestOpen');

  h.decals.trail([h.unit]);
  assert.equal(h.decals.mesh.count, before, 'the blocked landing lays nothing');

  h.unit.x = 404;
  h.decals.trail([h.unit]);
  const added = centers(h.decals, before);
  assert.equal(h.decals.mesh.count, before + 2);
  assert.ok(
    added.every(c => c.x > 390 && c.x <= 404),
    'marks continue from the resolved landing spot'
  );
});

test('an uncached unit teleporting still lays no marks', () => {
  const h = harness();
  const fresh = { x: 100, y: 100, z: 0, heading: 0, type: { list: () => ['TREAD'] } };
  h.scripts.cmd().teleport({ members: [fresh] }, 400, 100, 0);
  h.decals.trail([fresh]);
  assert.equal(h.decals.mesh.count, 0, 'a jump alone never starts a trail');
});

test.after(() => {
  globalThis.fetch = realFetch;
});
