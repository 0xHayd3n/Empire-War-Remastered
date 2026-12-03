import assert from 'node:assert/strict';
import {
  CHART_TURN,
  anchorCentre,
  openingAim,
  openingFacing,
  openingView,
  openingYaw
} from '../public/js/game/opening-camera.js';
import { tacticalViewYaw } from '../public/js/game/battleline-map.js';

const TAU = Math.PI * 2;
const wrap = a => {
  const r = a % TAU;
  return r <= -Math.PI ? r + TAU : r > Math.PI ? r - TAU : r;
};
const near = (a, b, why = '') =>
  assert(Math.abs(wrap(a) - wrap(b)) < 1e-9, `${why} ${a} vs ${b}`);
const bearing = (from, to) => Math.atan2(to.y - from.y, to.x - from.x);
const eye = (own, yaw, dist = 1000) => ({ x: own.x + Math.cos(yaw) * dist, y: own.y + Math.sin(yaw) * dist });

// The authored default looks along world +Y; the diamond chart turns the drawn
// map clockwise by a quarter turn, so the shared display rule adds +π/4.
assert(Math.abs(CHART_TURN - Math.PI / 4) < 1e-12, 'chart turn is +45°');

const own = { x: -900, y: 250 },
  foe = { x: 1200, y: -400 },
  aimBearing = bearing(own, foe);

// Facing the opposition in both chart layouts. The authored yaw is what is
// stored, so the displayed yaw is the frame the player actually sees.
for (const chartTurned of [false, true]) {
  const yaw = openingYaw(own, foe, chartTurned);
  assert.notEqual(yaw, null);
  // Forward is -(cos yaw, sin yaw), i.e. yaw + π, and north stays coherent:
  // the same turn that the renderer adds is the one the opening removed.
  near(yaw + Math.PI, aimBearing - (chartTurned ? CHART_TURN : 0), `authored forward (${chartTurned})`);
  const shown = tacticalViewYaw(yaw, chartTurned);
  near(shown + Math.PI, aimBearing, `displayed forward (${chartTurned})`);
  const shownEye = eye(own, shown);
  assert((shownEye.x - own.x) * (foe.x - own.x) + (shownEye.y - own.y) * (foe.y - own.y) < 0, 'eye sits behind the spawn');
  near(openingFacing(own, [foe], null, chartTurned) + Math.PI, aimBearing, `openingFacing (${chartTurned})`);
}
// Removing the turn and adding it back is the identity the renderer relies on.
near(
  tacticalViewYaw(openingYaw(own, foe, true), true),
  tacticalViewYaw(openingView(own, [foe], null, false), false),
  'both layouts face the same world bearing'
);
// Straight to the right (+X) and straight up (+Y) are exact, not approximate.
near(openingYaw({ x: 0, y: 0 }, { x: 1, y: 0 }), Math.PI, '+X aim');
near(openingYaw({ x: 0, y: 0 }, { x: 0, y: 1 }), -Math.PI / 2, '+Y aim');
near(openingYaw({ x: 0, y: 0 }, { x: 0, y: -1 }), Math.PI / 2, '-Y aim');
near(openingYaw({ x: 4, y: 4 }, { x: 4, y: 4 + 1e-6 }), null, 'a target on the spawn has no bearing');

// Several enemy sides open toward their common centre.
const centre = anchorCentre([{ x: 100, y: 0 }, { x: 300, y: 100 }, null, { x: NaN, y: 4 }]);
assert.deepEqual(centre, { x: 200, y: 50 });
assert.equal(anchorCentre([]), null);
assert.equal(anchorCentre(null), null);
const multi = openingAim({ x: 0, y: 0 }, [{ x: 100, y: 0 }, { x: 300, y: 100 }]);
assert.deepEqual(multi, { x: 200, y: 50 });

// The battlefield centre is the fallback when the enemy anchors say nothing.
assert.deepEqual(openingAim({ x: 0, y: 0 }, [], { x: -400, y: 600 }), { x: -400, y: 600 });
assert.deepEqual(openingAim({ x: 0, y: 0 }, [null], { x: 0, y: 900 }), { x: 0, y: 900 });
// Anchors that sit on the player's own start are not a direction, and neither is
// a battlefield centre on the spawn: keep the authored heading in both cases.
assert.equal(openingAim({ x: 50, y: 50 }, [{ x: 50, y: 50 }], { x: 50, y: 50 }), null);
assert.equal(openingView({ x: 50, y: 50 }, [{ x: 50, y: 50 }], { x: 50, y: 50 }, true), null);
// A real anchor still wins over the fallback.
assert.deepEqual(openingAim({ x: 0, y: 0 }, [{ x: 0, y: 10 }], { x: 900, y: 0 }), { x: 0, y: 10 });

// Missing or broken inputs return null instead of writing a NaN heading.
assert.equal(openingYaw(null, foe), null);
assert.equal(openingYaw(own, { x: Infinity, y: 0 }), null);
assert.equal(openingYaw({ x: 'a', y: 0 }, foe), null);

console.log('opening camera: ok');
