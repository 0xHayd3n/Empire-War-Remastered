import assert from 'node:assert/strict';
import { LastKnownContacts } from '../public/js/game/last-known-contacts.js';
import { recordTurningPoint, replayMoment, TIMELINE_LIMIT } from '../public/js/game/battle-timeline.js';

const own = { id: 0, bit: 1, team: {} };
const foe = { id: 1, bit: 2, team: {} };
const victim = { id: 1, player: own, name: 'Star Destroyer', sizeClass: 'CAPITAL', x: 450, y: 700 };
const attacker = { id: 99, player: foe, name: 'Y-wing', type: {}, isMobile: true, seenBy: own.bit, x: 150, y: 250 };
const seen = u => !!(u.seenBy & own.bit);
const events = [];
recordTurningPoint(events, 'shields', victim, attacker, '', own, seen, 301);
recordTurningPoint(events, 'shields', victim, attacker, '', own, seen, 302);
recordTurningPoint(events, 'hardpoint', victim, attacker, 'Engines destroyed', own, seen, 351);
attacker.seenBy = 0;
recordTurningPoint(events, 'lost', victim, attacker, '', own, seen, 507);
recordTurningPoint(events, 'lost', { ...victim, player: foe }, attacker, '', own, seen, 508);
assert.deepEqual(
  events.map(e => [e.step, e.kind, e.source]),
  [
    [301, 'shields', 'Y-wing'],
    [351, 'hardpoint', 'Y-wing'],
    [507, 'lost', '']
  ]
);
assert.deepEqual(replayMoment({ until: 507 }, events[1]), { until: 351, x: 450, y: 700 });
assert.equal(replayMoment({ until: 506 }, events[2]), null);
assert.equal(replayMoment({ until: 600 }, { ...events[2], x: NaN }), null);
for (let i = 510; i < 800; i++) recordTurningPoint(events, 'lost', victim, attacker, '', own, seen, i);
assert.equal(events.length, TIMELINE_LIMIT);

const world = { fog: true, time: 10 },
  ui = { world, player: own, game: {} };
const intel = new LastKnownContacts();
intel.update(ui, [attacker]);
assert.equal(intel.records.size, 0, 'Never-seen ship does not produce a contact');
attacker.seenBy = own.bit;
intel.update(ui, [attacker]);
assert.deepEqual([...intel.stale(world.time, intel.visible)], [], 'Visible ship has no ghost');
attacker.seenBy = 0;
attacker.x = 4000;
world.time = 14;
intel.update(ui, [attacker]);
assert.deepEqual([...intel.stale(world.time, intel.visible)], [{ x: 150, y: 250, at: 10, age: 4 }]);
attacker.seenBy = own.bit;
intel.update(ui, [attacker]);
assert.deepEqual([...intel.stale(world.time, intel.visible)], [], 'Reacquisition hides the old position');
attacker.seenBy = 0;
world.time = 34;
intel.update(ui, [attacker]);
assert.deepEqual([...intel.stale(world.time, intel.visible)], [], 'Stale contact expires');
console.log('PASS battle review: bounded observed events, valid replay moments, and frozen fog contacts');
