// Track decals must stay anchored to what the player could actually see. A unit the
// player cannot see keeps driving, so its trail anchor has to move with it; otherwise
// the whole concealed drive is laid in one frame as a backwards burst of segments the
// moment the unit is revealed, and the tracks that were already behind it expire.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Decals } from '../public/js/game/landdecals.js';

const TEXTURE = 'Trk_Dirt.tga';

function harness() {
  const surface = new Map([
    [
      'VEHICLE_GROUND_TRACKS',
      Object.assign(
        new Map([
          ['dirt', { track: 'Trk_Dirt' }],
          ['default', { track: 'Trk_Dirt' }]
        ]),
        { bones: [] }
      )
    ]
  ]);
  const tracks = new Map([
    [
      TEXTURE.replace('.tga', '').toUpperCase(),
      { segment: 6, rate: 10, texture: TEXTURE, width: 1, opacity: 0.8, bump: 0, from: 0.2, to: 2.4 }
    ]
  ]);
  const terrain = {
    size: 8,
    width: 8,
    height: 8,
    water: null,
    heights: new Float32Array(64),
    layerIndex: new Uint8Array(64),
    layers: [{ texture: 'dirt' }]
  };
  const world = { time: 0, terrain, wet: null, tables: { tracks, surface, animEvents: new Map() } };
  const stamps = [];
  // A real Decals instance owns textures; the trail itself only needs the world, its own
  // instance bookkeeping and the stamp call it makes, so borrow the prototype.
  const decals = Object.assign(Object.create(Decals.prototype), {
    world,
    trails: [],
    stepAt: 0,
    groundWet: 0,
    put(x, y, w, h, angle, look, fade) {
      stamps.push({ x, y, angle, look, fade });
    }
  });
  return { decals, stamps, world };
}

function unit() {
  return {
    x: 0,
    y: 0,
    heading: 0,
    seen: true,
    dead: false,
    structure: false,
    inside: false,
    flies: false,
    bomber: false,
    anim: null,
    inst: { bone: () => null },
    type: { list: name => (name === 'SurfaceFX_Name' ? ['Vehicle_Ground_Tracks'] : []) }
  };
}

function step(decals, units, stamps, from) {
  Decals.prototype.trail.call(decals, units, null, null, null);
  return stamps.length - from;
}

test('a visible drive lays its track segments as it goes', () => {
  const { decals, stamps } = harness(),
    u = unit();
  let laid = 0;
  for (let i = 0; i < 8; i++) {
    u.x += 2;
    laid += step(decals, [u], stamps, stamps.length);
  }
  assert.equal(stamps.length, laid);
  assert.ok(laid >= 2, `expected a steady trail, laid ${laid}`);
  assert.ok(u.markAt[0] === u.x, 'the anchor follows a visible unit');
});

test('a concealed drive is not replayed as a burst when the unit is revealed', () => {
  const { decals, stamps } = harness(),
    u = unit();
  // Establish the trail while the player can see the unit.
  for (let i = 0; i < 5; i++) {
    u.x += 2;
    step(decals, [u], stamps, stamps.length);
  }
  const before = stamps.length,
    trail = u.tracks.S,
    odo = trail.odo;
  assert.ok(u.markAt[0] === u.x, 'anchor matches the last seen position');

  // Nine seconds of driving through ground the player cannot see.
  u.seen = false;
  for (let i = 0; i < 20; i++) {
    u.x += 10;
    step(decals, [u], stamps, stamps.length);
  }
  assert.equal(stamps.length, before, 'nothing is stamped on ground the player cannot see');
  assert.equal(trail.odo, odo, 'concealed travel does not advance the visible trail clock');
  assert.equal(u.markAt[0], u.x, 'the anchor still tracks the concealed unit');

  // Revealed: only the distance since the last frame may be laid.
  u.seen = true;
  u.x += 1;
  const added = step(decals, [u], stamps, stamps.length);
  assert.ok(added <= 1, `reveal laid ${added} segments at once`);
  if (added) {
    const tail = stamps.at(-1);
    assert.ok(tail.x > u.x - 12, `revealed segment placed at ${tail.x}, expected near the unit at ${u.x}`);
  }
  // The tracks already behind the unit keep their colour instead of being retired by a
  // trail clock that jumped forward by the concealed distance.
  assert.equal(trail.odo, odo + 1, 'only visible travel advances the trail clock');
});

test('a unit outside the drawing radius re-anchors instead of banking distance', () => {
  const { decals, stamps } = harness(),
    u = unit(),
    look = { x: 0, y: 0, r: 60 };
  for (let i = 0; i < 5; i++) {
    u.x += 2;
    step(decals, [u], stamps, stamps.length);
  }
  u.seen = true;
  for (let i = 0; i < 10; i++) {
    u.x += 30; // driven far outside the drawing radius
    Decals.prototype.trail.call(decals, [u], look, null, null);
  }
  assert.equal(u.markAt[0], u.x, 'outside the radius the anchor follows the unit');
  const before = stamps.length;
  u.x += 1;
  Decals.prototype.trail.call(decals, [u], { x: u.x, y: 0, r: 60 }, null, null);
  assert.ok(stamps.length - before <= 1, 'returning to the radius does not replay the drive');
});
