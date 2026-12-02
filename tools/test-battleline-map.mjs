import assert from 'node:assert/strict';
import {
  battleLineMapName,
  diamondBezel,
  fitRadarInDiamond,
  radarFractions,
  radarPlane,
  tacticalBearing,
  tacticalViewYaw,
  TACTICAL_YAW
} from '../public/js/game/battleline-map.js';

const db = { text: new Map([['TEXT_KUAT_PORT', 'Kuat Repair Yards']]), type: () => null };
const workshop = { map: { textId: 'TEXT_KUAT_PORT' }, setup: { mapFile: '_MP_SPACE_KUAT.TED' } };
assert.equal(battleLineMapName(db, workshop, 'Kuat Station'), 'Kuat Station');
assert.equal(battleLineMapName(db, workshop, ' '), 'Kuat Repair Yards');
assert.equal(battleLineMapName(db, { setup: workshop.setup }), 'KUAT');

const normalBezel = diamondBezel(240, true), largerBezel = diamondBezel(360, true, 1.5);
assert.deepEqual(largerBezel.paths, normalBezel.paths);
for (const part of ['gutter', 'lift', 'cell', 'thickness', 'play', 'speed', 'captionLength', 'left', 'right'])
  assert.equal(largerBezel[part], normalBezel[part] * 1.5, `${part} scales with the map`);

const Q = Math.SQRT1_2;
const near = (a, b) => assert(Math.abs(a - b) < 1e-10, `${a} vs ${b}`);
for (const size of [124, 156, 260]) {
  for (const [spanX, spanY] of [
    [1, 1],
    [3, 2],
    [2, 3],
    [9, 1]
  ]) {
    const { width, height } = fitRadarInDiamond(size, spanX, spanY);
    near(width / spanX, height / spanY);
    near(Math.SQRT2 * Math.max(width, height), size - 6);
    const bound = (width + height) * Q,
      rect = { left: 45.7, top: 70.9, width: bound, height: bound };
    const cx = rect.left + bound / 2,
      cy = rect.top + bound / 2;
    const toScreen = (u, v) => {
      const x = (u - 0.5) * width,
        y = (v - 0.5) * height;
      return [cx + (x - y) * Q, cy + (x + y) * Q];
    };
    const plane = radarPlane(rect, spanX, spanY, true);
    near(plane.width, width);
    near(plane.height, height);
    assert.equal(radarPlane(rect, spanX, spanY, false), rect);
    for (const u of [0, 0.125, 0.5, 0.89, 1]) {
      for (const v of [0, 0.25, 0.5, 0.94, 1]) {
        const [sx, sy] = toScreen(u, v);
        assert(Math.abs(sx - cx) + Math.abs(sy - cy) <= (size - 6) / 2 + 1e-10, 'All map corners fit inside the diamond bezel');
        const [a, b] = radarFractions(rect, sx, sy, spanX, spanY, true);
        near(a, u);
        near(b, v);
      }
    }
    assert.equal(radarFractions(rect, rect.left, rect.top, spanX, spanY, true), null);
    const padding = toScreen(1.08, 0.5);
    assert.equal(radarFractions(rect, ...padding, spanX, spanY, true), null);
    // A camera pan toward tactical north maps to a straight vertical motion for any aspect.
    const yaw = tacticalViewYaw(-Math.PI / 2, true);
    const cameraUp = toScreen(0.5 - (Math.cos(yaw) / spanX) * 0.1, 0.5 + (Math.sin(yaw) / spanY) * 0.1);
    near(cameraUp[0], cx);
    assert(cameraUp[1] < cy);
  }
}
const verticesOf = path =>
  path
    .slice(1, -1)
    .split('L')
    .map(pair => pair.split(' ').map(Number));
const contains = (pts, x, y) => {
  const turns = pts.map(([ax, ay], i) => {
    const [bx, by] = pts[(i + 1) % pts.length];
    return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  });
  return turns.every(t => t >= -1e-8) || turns.every(t => t <= 1e-8);
};
for (const size of [119, 128.7, 165, 205, 252])
  for (const planner of [false, true]) {
    const { paths, gutter, lift, rim, captionLength, captionOffset, leftY, rightY, left, right, thickness, play, speed, cell } =
      diamondBezel(size, planner);
    const vertices = verticesOf(paths.rim);
    const cx = size / 2 + gutter,
      cy = size / 2;
    assert.equal(vertices.length, 4);
    assert(rim <= 3, 'Only a thin diamond continues around the whole map');
    for (const [x, y] of vertices) near((Math.abs(x - cx) + Math.abs(y - cy) - cy) * Q, rim);
    for (const path of Object.values(paths)) {
      for (const [x, y] of verticesOf(path)) assert(x > 0 && x < size + 2 * gutter && y < size + lift);
    }
    const halfPlay = (play + speed) / 2;
    for (const [pod, x, y, dir, before, after] of [
      ['layer-pod', left, leftY, 1, 2.5 * cell, 2.5 * cell],
      ['playback-pod', right, rightY, -1, halfPlay + (planner ? speed : 0), halfPlay]
    ]) {
      for (const u of [-before - 1.5, after + 1.5])
        for (const v of [-thickness / 2 - 1.5, thickness / 2 + 1.5]) {
          const px = x + (u - dir * v) * Q,
            py = y + (dir * u + v) * Q;
          assert(contains(verticesOf(paths[pod]), px, py), 'The local insert pads each control, including the paused planner');
          assert((Math.abs(px - cx) + Math.abs(py - cy) - cy) * Q > rim, 'Control inserts do not intrude on the chart');
        }
    }
    // Title plates are trapezoids whose two inner corners *are* the upper rim
    // vertices, so each plate ends on the diamond itself and cannot float free.
    const rimRadius = cy + rim / Q;
    const plate = name => {
      const pts = verticesOf(paths[name]);
      assert.equal(pts.length, 4, `${name} keeps four corners`);
      const standoff = pts.map(([x, y]) => Math.abs(x - cx) + Math.abs(y - cy) - rimRadius);
      const inner = standoff.filter(d => Math.abs(d) < 1e-9);
      const outer = standoff.filter(d => d > 1e-9);
      assert.equal(inner.length, 2, `${name} meets the rim at exactly two corners`);
      assert.equal(outer.length, 2, `${name} keeps exactly two raised corners`);
      near(outer[0], outer[1]);
      assert(outer[0] > 2, `${name} has a positive bevel`);
      return { pts, outer: outer[0] };
    };
    const joined = (fact, x, y) => fact.pts.some(([px, py]) => Math.hypot(px - x, py - y) < 1e-9);
    const planetPlate = plate('planet-plate');
    const eraPlate = plate('era-plate');
    assert(joined(planetPlate, cx - rimRadius, cy), 'Planet plate ends on the west rim vertex');
    assert(joined(planetPlate, cx, cy - rimRadius), 'Planet plate ends on the north rim vertex');
    assert(joined(eraPlate, cx + rimRadius, cy), 'Era plate ends on the east rim vertex');
    assert(joined(eraPlate, cx, cy - rimRadius), 'Era plate ends on the north rim vertex');
    assert(
      !joined(planetPlate, cx + rimRadius, cy) && !joined(planetPlate, cx, cy + rimRadius),
      'Planet plate leaves the far vertices to the chart'
    );
    assert(
      !joined(eraPlate, cx - rimRadius, cy) && !joined(eraPlate, cx, cy + rimRadius),
      'Era plate leaves the far vertices to the chart'
    );
    near(eraPlate.outer, planetPlate.outer);
    for (const [x, y] of planetPlate.pts)
      assert(
        eraPlate.pts.some(([ex, ey]) => Math.hypot(ex - (2 * cx - x), ey - y) < 1e-9),
        'Era plate mirrors the planet plate across the vertical axis'
      );
    // The exposed caption rides the middle of the bevel and keeps a positive run
    // that fits inside the plate's inner chord.
    const across = (-cy - 2 * captionOffset + rimRadius) / -planetPlate.outer;
    assert(across > 0 && across < 1, 'Caption line stays inside the plate bevel');
    assert(Math.abs(across - 0.5) < 0.05, 'Caption line rides the middle of the bevel');
    assert(captionLength > 0, 'Caption keeps an exposed length');
    assert(captionLength < rimRadius * Math.SQRT2, 'Caption run fits inside the plate inner chord');
  }
const authored = -2.5,
  relative = 0.23;
near(tacticalViewYaw(authored, true, authored), TACTICAL_YAW);
near(tacticalViewYaw(authored + relative, true, authored), TACTICAL_YAW + relative);
assert.equal(tacticalViewYaw(authored, false), authored);
assert.deepEqual(radarFractions({ left: 5, top: 10, width: 100, height: 200 }, 30, 90, 1, 1, false), [0.25, 0.4]);
const battleLine = { hasAttribute: name => name === 'data-diamond-radar' };
assert(tacticalBearing(battleLine, {}));
for (const state of [
  { controlsLocked: true },
  { cine: { on: true } },
  { tacticalCinematics: { on: true } },
  { shooter: { state: 'combat' } }
])
  assert(!tacticalBearing(battleLine, state));
console.log(
  'PASS Battle line map: rigid rotation, rectangular padding, exact inverse and camera-relative north without rewriting authored angles'
);
