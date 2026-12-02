import assert from 'node:assert/strict';
import {
  availableSockets,
  battleClock,
  commandPanelMode,
  rosterBalance,
  reserveInventory,
  rosterSocketCount
} from '../public/js/game/battleline-deployment.js';

assert.equal(commandPanelMode(false, false), 'idle');
assert.equal(commandPanelMode(false, true), 'command');
assert.equal(commandPanelMode(true, false), 'build');
assert.equal(commandPanelMode(true, true), 'build');
assert.equal(availableSockets(2, 3.99), 3);
assert.equal(rosterSocketCount, 10);
assert.deepEqual(rosterBalance(3, false), { vacancies: 7, left: 3, right: 4, spacer: 1, odd: true });
assert.deepEqual(rosterBalance(4, true), { vacancies: 6, left: 3, right: 3, spacer: 0, odd: false });
for (const occupied of [0, 1, 2, 3, 4, 8, 9, 10, 11, 24])
  for (const reserve of [false, true]) {
    const b = rosterBalance(occupied, reserve);
    assert.equal(b.left + b.spacer, b.right, 'Visual space on both sides of the occupied group matches');
    assert.equal(b.odd, occupied % 2 === 1);
    assert.equal(b.left + b.right, Math.max(b.vacancies, Number(reserve)), 'A full row still has access to the reserve picker');
  }
assert.equal(availableSockets(2, 200), 8);
assert.equal(availableSockets(10, 20), 0);
assert.equal(availableSockets(0, -1), 0);
assert.equal(availableSockets(0, undefined), 0);
assert.equal(battleClock(59.999), '0:59');
assert.equal(battleClock(60), '1:00');
assert.equal(battleClock(3600), '60:00');
const ship = {},
  vessel = {},
  history = new Map();
const stocked = [
  { type: ship, key: ship, count: 3 },
  { type: ship, key: vessel, id: 'flagship', count: 1 }
];
assert.deepEqual(reserveInventory(history, stocked), stocked);
assert.deepEqual(
  reserveInventory(history, [{ ...stocked[0], count: 1 }]).map(c => [c.count, c.id]),
  [
    [1, undefined],
    [0, 'flagship']
  ]
);
assert.deepEqual(
  reserveInventory(history, []).map(c => c.count),
  [0, 0]
);
assert.deepEqual(reserveInventory(new Map(), []), []);
console.log('PASS Battle line card sockets, battle clock, and depleted reserve presentation');
