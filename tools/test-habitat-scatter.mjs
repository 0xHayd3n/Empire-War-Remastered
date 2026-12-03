import assert from 'node:assert/strict';
import {planHabitat} from '../public/js/game/habitat-scatter.js';

// --- Synthetic Dantooine probe -------------------------------------------------
// One flat-ish fern plateau (broad spacing) plus a narrow, low-grade reed basin cut
// by a lane strip and a build margin. Everything here is analytic so the test never
// depends on a decoded TED.
const height = (x, y) =>
  5.6 +
  1.4 * Math.sin(x * 0.021) +
  0.9 * Math.cos(y * 0.017) -
  2.2 * Math.exp(-(((x - 255) / 55) ** 2 + ((y - 70) / 42) ** 2));
const grade = (x, y) => 0.12 + 0.5 * Math.abs(Math.sin(x * 0.017)) * Math.abs(Math.cos(y * 0.019));
const lane = (x, y) => x > 92 && x < 104;
const build = (x, y) => Math.hypot(x - 40, y - 36) < 24;
const sample = (x, y) => {
  if (lane(x, y) || build(x, y)) return null;
  return {z: height(x, y), grade: grade(x, y), fit: 0.4 + 0.6 * Math.abs(Math.sin(x * 0.004 + y * 0.006))};
};

const fern = {
  id: 'plateau-fern',
  kind: 'fern',
  rect: [0, 0, 200, 140],
  step: 20,
  radius: 2.5,
  attempts: 8,
  fill: 0.8,
  minHeight: 1,
  maxHeight: 9,
  maxGrade: 0.7,
  scale: [0.8, 1.4]
};
const reed = {
  id: 'basin-reed',
  kind: 'reed',
  rect: [210, 0, 300, 140],
  step: 12,
  radius: 1.2,
  attempts: 8,
  fill: 0.9,
  minHeight: 2.8,
  maxHeight: 3.9,
  maxGrade: 0.2,
  scale: [0.6, 1.1]
};
const zones = [fern, reed];

const within = (v, lo, hi) => v >= lo && v <= hi;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function checkPins(pins, list = zones) {
  const byId = new Map(list.map((z) => [z.id, z]));
  assert.ok(Array.isArray(pins), 'planHabitat returns an array');
  assert.ok(pins.length > 0, 'recipe produced pins');
  const ids = new Set();
  for (const pin of pins) {
    assert.deepEqual(Object.keys(pin).sort(), ['angle', 'id', 'kind', 'scale', 'tint', 'x', 'y', 'z']);
    assert.ok(!ids.has(pin.id), `duplicate instance id ${pin.id}`);
    ids.add(pin.id);
    const zone = byId.get(pin.id.slice(0, pin.id.lastIndexOf(':')));
    assert.ok(zone, `unknown zone for ${pin.id}`);
    assert.match(pin.id, new RegExp(`^${zone.id}:\\d+$`));
    assert.equal(pin.kind, zone.kind);
    const [x0, y0, x1, y1] = zone.rect;
    assert.ok(within(pin.x, x0, x1) && within(pin.y, y0, y1), `${pin.id} escaped its rect`);
    assert.ok(within(pin.z, zone.minHeight, zone.maxHeight), `${pin.id} outside its height band`);
    assert.ok(Math.abs(grade(pin.x, pin.y)) <= zone.maxGrade, `${pin.id} exceeds max grade`);
    assert.ok(Math.abs(sample(pin.x, pin.y).z - pin.z) < 1e-9, `${pin.id} z does not match the surface`);
    assert.ok(!lane(pin.x, pin.y), `${pin.id} grew in the lane strip`);
    assert.ok(!build(pin.x, pin.y), `${pin.id} grew in the build margin`);
    assert.ok(pin.angle >= 0 && pin.angle < Math.PI * 2, `${pin.id} angle out of turn`);
    assert.ok(within(pin.scale, zone.scale[0], zone.scale[1]), `${pin.id} scale out of range`);
    assert.ok(within(pin.tint, 0, 1), `${pin.id} tint out of range`);
  }
  for (const zone of list) {
    const own = pins.filter((p) => byId.get(p.id.slice(0, p.id.lastIndexOf(':'))) === zone);
    for (let i = 0; i < own.length; i++) {
      for (let j = i + 1; j < own.length; j++) {
        assert.ok(
          distance(own[i], own[j]) >= zone.radius * 2 - 1e-9,
          `${own[i].id} and ${own[j].id} overlap (${distance(own[i], own[j]).toFixed(3)})`
        );
      }
    }
  }
}

// --- Main composition ----------------------------------------------------------
const frozenZones = JSON.stringify(zones);
const pins = planHabitat({seed: 424242, zones}, sample);
checkPins(pins);
assert.deepEqual(JSON.stringify(zones), frozenZones, 'zones are not mutated');

const own = (list, id) => list.filter((p) => p.id.startsWith(`${id}:`));
const ferns = own(pins, fern.id);
const reeds = own(pins, reed.id);
assert.ok(ferns.length > 30, `broad fern plateau produced ${ferns.length} pins`);
assert.ok(reeds.length >= 8, `narrow reed basin produced ${reeds.length} pins`);
assert.ok(reeds.every((p) => p.z < 4), 'reeds stay in the wet shelf');
// The broad plateau must actually straddle the exclusion strip: pins on both sides.
assert.ok(ferns.some((p) => p.x < 92) && ferns.some((p) => p.x > 104), 'plateau pins sit either side of the lane');

// --- Repeatability -------------------------------------------------------------
assert.deepEqual(planHabitat({seed: 424242, zones}, sample), pins, 'repeat plan is identical');

// --- Zone order and zone independence -----------------------------------------
assert.deepEqual(planHabitat({seed: 424242, zones: [reed, fern]}, sample), pins, 'zone order does not matter');
assert.deepEqual(planHabitat({seed: 424242, zones: [{...fern}]}, sample), ferns, 'fern pins ignore the reed zone');
assert.deepEqual(planHabitat({seed: 424242, zones: [{...reed}]}, sample), reeds, 'reed pins ignore the fern zone');

// --- Seed and variant differences ---------------------------------------------
const otherSeed = planHabitat({seed: 424243, zones}, sample);
checkPins(otherSeed);
assert.notDeepEqual(
  otherSeed.map((p) => [p.id, p.x, p.y, p.angle]),
  pins.map((p) => [p.id, p.x, p.y, p.angle]),
  'a new seed moves the composition'
);
const wider = planHabitat({seed: 424242, zones: [{...fern, radius: 5}, reed]}, sample);
assert.ok(own(wider, fern.id).length < ferns.length, 'broader spacing thins the plateau');
const sparse = planHabitat({seed: 424242, zones: [{...fern, fill: 0.4}, reed]}, sample);
assert.ok(own(sparse, fern.id).length < ferns.length, 'lower fill thins the plateau');
assert.deepEqual(own(sparse, reed.id), reeds, 'reed pins are unchanged by a fern variant');

// --- Empty and edge recipes ----------------------------------------------------
assert.deepEqual(planHabitat({seed: 1, zones}, () => null), [], 'fully blocked sample yields no pins');
assert.deepEqual(planHabitat({seed: 1, zones: [{...fern, fill: 0}]}, sample), [], 'zero fill yields no pins');
assert.ok(planHabitat({seed: 1, zones: [{...fern, radius: 0}]}, sample).length > 0, 'radius 0 is legal');
// Deterministic across seeds for the pin shape (no random globals).
assert.equal(typeof planHabitat({seed: -9, zones}, sample)[0].id, 'string');

// --- Bounded, well-formed output across recipe variants -----------------------
for (const [seed, step, radius, fill] of [
  [5, 18, 1, 0.45],
  [11, 25, 4, 0.95],
  [99, 14, 0.5, 0.7]
]) {
  const variant = [
    {...fern, step, radius, fill},
    {...reed, attempts: 3}
  ];
  const grown = planHabitat({seed, zones: variant}, sample);
  checkPins(grown, variant);
  assert.ok(grown.length <= 400, `variant ${seed} stays bounded (${grown.length} pins)`);
}

// --- Invalid configurations fail loudly ---------------------------------------
const throws = (fn, pattern, label) =>
  assert.throws(fn, (err) => /planHabitat/.test(err.message) && pattern.test(err.message), label);
throws(() => planHabitat({seed: 1, zones}, null), /sample must be a function/, 'missing sample');
throws(() => planHabitat({seed: NaN, zones}, sample), /seed must be a finite number/, 'bad seed');
throws(() => planHabitat({seed: 1, zones: []}, sample), /zones must be a non-empty array/, 'no zones');
throws(() => planHabitat({seed: 1, zones: [{...fern, rect: [200, 0, 0, 140]}]}, sample), /x1 > x0/, 'reversed rect');
throws(() => planHabitat({seed: 1, zones: [{...fern, rect: [0, 0, 10, 10]}]}, sample), /too small for step/, 'tiny rect');
throws(() => planHabitat({seed: 1, zones: [{...fern, step: 0}]}, sample), /step must be greater than 0/, 'zero step');
throws(() => planHabitat({seed: 1, zones: [{...fern, attempts: 0}]}, sample), /attempts must be within/, 'zero attempts');
throws(() => planHabitat({seed: 1, zones: [{...fern, attempts: 65}]}, sample), /attempts must be within/, 'attempts cap');
throws(() => planHabitat({seed: 1, zones: [{...fern, fill: 1.5}]}, sample), /fill must be within 0..1/, 'bad fill');
throws(
  () => planHabitat({seed: 1, zones: [{...fern, minHeight: 9, maxHeight: 1}]}, sample),
  /maxHeight must be >= minHeight/,
  'inverted band'
);
throws(() => planHabitat({seed: 1, zones: [{...fern, scale: [2, 1]}]}, sample), /scale max must be >= scale min/, 'inverted scale');
throws(() => planHabitat({seed: 1, zones: [{...fern, kind: ''}]}, sample), /kind must be a non-empty string/, 'empty kind');
throws(() => planHabitat({seed: 1, zones: [fern, {...fern, kind: 'other'}]}, sample), /duplicate zone id/, 'duplicate ids');
throws(() => planHabitat({seed: 1, zones: [{...fern, step: 0.2}]}, sample), /exceeds 65536/, 'grid cap');
throws(() => planHabitat({seed: 1, zones: [fern]}, () => ({z: 1, grade: 0, fit: 1.5})), /fit must be within 0..1/, 'bad fit');
throws(() => planHabitat({seed: 1, zones: [fern]}, () => ({z: NaN, grade: 0, fit: 1})), /finite z, grade and fit/, 'NaN z');
throws(() => planHabitat({seed: 1, zones: [fern]}, () => 7), /null or \{z, grade, fit\}/, 'bad sample shape');

console.log(
  `PASS Dantooine habitat scatter: ${pins.length} pins (${ferns.length} fern / ${reeds.length} reed), ` +
    'lane and build margins respected, spacing held, zones/order/seed stable, invalid recipes rejected'
);
