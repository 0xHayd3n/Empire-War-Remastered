import assert from 'node:assert/strict';
import test from 'node:test';
import { db } from '../public/js/gamedata.js';
import { formationSlots } from '../public/js/game/orders.js';

db.constants = { num: (_, fallback) => fallback };
const makeFleet = (n, world) => Array.from({ length:n }, (_, i) => ({ layer: 'iv', x: i * 35, y: 0, radius: 75, turnRate: 0, world }));
const checkSpacing = slots => {
  for (let i = 0; i < slots.length; i++) for (let j = 0; j < i; j++) {
    const a = slots[i], b = slots[j];
    assert(Math.hypot(a.x - b.x, a.y - b.y) >= 180 - 1e-6, `ships ${i} and ${j} share an occupied destination`);
  }
};
test('a crowded space column does not get sent back to one shared point', () => {
  checkSpacing(formationSlots(makeFleet(25), 2500, 1000));
});
test('a crowded order near an edge fits on the map without collapsing onto the border', () => {
  const world = { min:{x:0,y:0}, max:{x:5000,y:5000} };
  const slots = formationSlots(makeFleet(25, world), 4900, 200);
  checkSpacing(slots);
  assert(slots.every(s => s.x >= 0 && s.x <= 5000 && s.y >= 0 && s.y <= 5000));
});
test('the normal two-hull formation and the single-ship order stay unchanged', () => {
  assert.deepEqual(formationSlots(makeFleet(1), 2500, 1000), [{ x:2500,y:1000 }]);
  assert.deepEqual(formationSlots(makeFleet(2), 2500, 1000), [{ x:2410,y:1000 }, { x:2600,y:1000 }]);
});
