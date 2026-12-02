// Planet bounce is a single Lambert sphere: the disk's linear irradiance times 2/3 albedo times
// the phase function. Distance is deliberately absent here; the shader multiplies radius^2/d^2.
import assert from 'node:assert/strict';
import { planetBounceRadiance, diskBounce } from '../public/js/planetshine.js';

const EPS = 1e-6;
const near = (got, want, label, eps = EPS) => assert.ok(Math.abs(got - want) <= eps, `${label}: ${got} != ${want}`);
const vecNear = (got, want, label, eps = EPS) => {
  assert.ok(Array.isArray(got) || ArrayBuffer.isView(got), `${label}: not a vector (${got})`);
  assert.equal(got.length, 3, `${label}: expected 3 channels`);
  for (let c = 0; c < 3; c++) near(got[c], want[c], `${label}[${c}]`, eps);
};
const black = (got, label) => vecNear(got, [0, 0, 0], label, 1e-12);

// The agreed phase function and the agreed coefficient.
const phase = a => (Math.sin(a) + (Math.PI - a) * Math.cos(a)) / Math.PI;
const PHASE_MAX = 2 / 3,
  DEFAULT_ALBEDO = 0.34;

// Build a sun direction and a planet centre whose phase angle is exactly `a`.
// The observer sits at the origin, so cos(a) = -dot(sunDir, centreDir).
const geometry = (a, distance = 10) => ({
  sun: [0, 0, 1],
  center: [-Math.sin(a) * distance, 0, -Math.cos(a) * distance]
});
const neutral = [1, 1, 1];

// ---- full, quarter and new ----
{
  const { sun, center } = geometry(0); // planet opposite the sun: fully lit face toward us
  vecNear(
    planetBounceRadiance(sun, center, neutral),
    [DEFAULT_ALBEDO * PHASE_MAX, DEFAULT_ALBEDO * PHASE_MAX, DEFAULT_ALBEDO * PHASE_MAX],
    'full phase'
  );
}
{
  const { sun, center } = geometry(Math.PI / 2); // half-lit disk: Lambert gives 1/pi
  const want = (DEFAULT_ALBEDO * PHASE_MAX) / Math.PI;
  vecNear(planetBounceRadiance(sun, center, neutral), [want, want, want], 'quarter phase');
}
{
  const { sun, center } = geometry(Math.PI); // planet between observer and sun: night side
  black(planetBounceRadiance(sun, center, neutral), 'new phase');
}
// A couple of generic angles must follow the same closed form, not a fitted curve.
for (const a of [0.35, 1.1, 2.0, 2.8]) {
  const { sun, center } = geometry(a);
  const want = DEFAULT_ALBEDO * PHASE_MAX * phase(a);
  vecNear(planetBounceRadiance(sun, center, neutral), [want, want, want], `phase at ${a}`);
}

// ---- neutral and tint, tinted irradiance stays channel-wise ----
{
  const { sun, center } = geometry(1.1);
  const color = [0.8, 0.4, 0.2],
    albedo = [0.5, 0.5, 0.5],
    k = PHASE_MAX * phase(1.1);
  vecNear(
    planetBounceRadiance(sun, center, color, albedo),
    color.map(c => c * 0.5 * k),
    'tinted irradiance'
  );
  vecNear(
    planetBounceRadiance(sun, center, color),
    color.map(c => c * DEFAULT_ALBEDO * k),
    'default albedo'
  );
  vecNear(
    planetBounceRadiance(sun, center, color, [0.34, 0.34, 0.34]),
    color.map(c => c * DEFAULT_ALBEDO * k),
    'explicit default albedo'
  );
}
// Per-channel albedo, including a black channel, is not collapsed to one luminance.
{
  const { sun, center } = geometry(0.35),
    color = [0.9, 0.6, 0.3],
    albedo = [0.9, 0, 0.15],
    k = PHASE_MAX * phase(0.35);
  vecNear(
    planetBounceRadiance(sun, center, color, albedo),
    color.map((c, i) => c * albedo[i] * k),
    'per-channel albedo'
  );
}

// ---- night is exactly black, never a dim outline ----
{
  const { sun, center } = geometry(Math.PI);
  black(planetBounceRadiance(sun, center, [4, 3, 2], [1, 1, 1]), 'night with bright irradiance');
  const nightish = geometry(Math.PI - 0.02);
  const got = planetBounceRadiance(nightish.sun, nightish.center, neutral);
  near(got[0], DEFAULT_ALBEDO * PHASE_MAX * phase(Math.PI - 0.02), 'night limb stays on the phase curve');
  assert.ok(got[0] < 0.003, 'night limb is nearly black');
}

// ---- coefficient bounds: 0 <= phase <= 1, so any channel <= 2/3 * albedo ----
{
  const color = [1, 1, 1];
  for (let i = 0; i <= 64; i++) {
    const a = (Math.PI * i) / 64,
      { sun, center } = geometry(a),
      got = planetBounceRadiance(sun, center, color, [1, 1, 1]);
    for (let c = 0; c < 3; c++) {
      assert.ok(got[c] >= 0, `a=${a}: negative bounce`);
      assert.ok(got[c] <= PHASE_MAX + 1e-9, `a=${a}: bounce ${got[c]} above 2/3`);
    }
    near(got[0], phase(a) * PHASE_MAX, `a=${a}: inward 2/3 bound`);
  }
  // Bounded for a brighter-than-unit albedo too: the bound is albedo-scaled, not absolute.
  const { sun, center } = geometry(1.1),
    albedo = [0.7, 0.7, 0.7];
  const got = planetBounceRadiance(sun, center, color, albedo);
  for (let c = 0; c < 3; c++) assert.ok(got[c] <= PHASE_MAX * albedo[c] + 1e-9, 'albedo-scaled bound');
}

// ---- length invariance: only directions matter, the shader owns radius^2/d^2 ----
{
  const color = [0.7, 0.55, 0.4],
    albedo = [0.34, 0.34, 0.34],
    a = 0.9,
    base = geometry(a, 10);
  const reference = planetBounceRadiance(base.sun, base.center, color, albedo);
  const cases = [
    geometry(a, 1e-3),
    geometry(a, 1),
    geometry(a, 5),
    geometry(a, 5000),
    { sun: base.sun.map(v => v * 7), center: base.center.map(v => v * 7) },
    { sun: base.sun.map(v => v * 1e6), center: base.center.map(v => v * 0.01) }
  ];
  for (const [i, g] of cases.entries())
    vecNear(planetBounceRadiance(g.sun, g.center, color, albedo), reference, `length invariance case ${i}`);
}

// ---- invalid vectors are safe black, never NaN ----
{
  const bad = [undefined, null, [], [0, 0, 0], [1, 0], [NaN, 0, 1], [1, Infinity, 0], {}];
  const { sun, center } = geometry(0.4);
  for (const value of bad) {
    const label = JSON.stringify(value);
    for (const got of [
      planetBounceRadiance(value, center, neutral),
      planetBounceRadiance(sun, value, neutral),
      planetBounceRadiance(value, value, neutral)
    ])
      black(got, `invalid sun/centre ${label}`);
  }
  black(planetBounceRadiance(sun, center, undefined), 'missing irradiance');
  black(planetBounceRadiance(sun, center, [0, 0, 0]), 'zero irradiance');
  black(planetBounceRadiance(sun, center, [NaN, 0, 1]), 'non-finite irradiance');
}

// ---- the disk shader still owns inverse-square falloff and world-position facing ----
for (const wg of [false, true]) {
  const source = diskBounce(wg, 'paint');
  assert.match(source, /1\.0\/|inverseSqrt|inversesqrt/, `wg=${wg}: inverse distance term`);
  assert.match(source, /dot\(\s*delta\s*,\s*delta\s*\)/, `wg=${wg}: squared distance`);
  assert.match(source, wg ? /v\.vWorldPos/ : /vWorldPos/, `wg=${wg}: world position`);
  assert.match(source, /planetDisk\.xyz\s*-\s*(?:v\.)?vWorldPos/, `wg=${wg}: facing vector from world position to planet`);
  assert.match(source, /facing/, `wg=${wg}: facing term`);
  assert.match(source, /radius\s*\*\s*radius/, `wg=${wg}: projected solid angle radius squared`);
}

console.log('Planet bounce Lambert phase, tint, night black, bounds, length and disk shader terms: ok');
