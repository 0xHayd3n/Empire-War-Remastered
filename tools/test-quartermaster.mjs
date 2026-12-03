import assert from 'node:assert/strict';
import {
  crossesFloor,
  noteYardCapture,
  readQuartermaster,
  readRecon,
  safeCallsign,
  yardHeld
} from '../public/js/game/quartermaster-rules.js';
import { victoryRows } from '../public/js/game/quartermaster-desk.js';

const g = {
  universalPath: 1,
  active: 'Rebel',
  planets: [{ index: 0, owner: 'Rebel' }],
  players: [{ faction: 'Rebel', credits: 400 }],
  time: 5
};
g.quartermaster = readQuartermaster(g, { floor: 100, repeat: { planet: 0, type: 'Ship', left: 3 }, capture: true, depot: 0, depotAt: 13 });
assert.deepEqual(g.quartermaster.repeat, { planet: 0, type: 'Ship', left: 3 });
assert(crossesFloor(g, 'Rebel', 301));
assert(!crossesFloor(g, 'Rebel', 300));
assert(!crossesFloor(g, 'Empire', 750));
assert(!crossesFloor({ ...g, humans: ['REBEL'] }, 'Rebel', 305));
assert.equal(readQuartermaster(g, { repeat: { planet: 0, type: 'Ship', left: 999 } }).repeat, null);
assert.equal(readQuartermaster(g, { depot: 50 }).depot, null);
assert.equal(readRecon(g, { from: 0, to: 0, phase: 'back', at: 1 }), null);
assert.equal(readRecon(g, { from: 0, to: 2, phase: 'observe', at: 7 }), null);
assert.equal(readQuartermaster({ ...g, humans: ['REBEL'] }, g.quartermaster), null);
assert.equal(safeCallsign('  Rim\u202e Survey\x1b '), 'Rim Survey');
noteYardCapture(g, g.planets[0], 'Rebel');
assert(!yardHeld(g, g.planets[0], 'Rebel'));
noteYardCapture(g, g.planets[0], 'Empire');
assert(yardHeld(g, g.planets[0], 'Rebel'));
g.time += 30;
assert(!yardHeld(g, g.planets[0], 'Rebel'));
const victory = {
  records: [
    { type: 2, player: 'Rebel', value: 700 },
    { type: 10, player: 'Empire', value: 1 }
  ],
  winner: null
};
const rows = victoryRows({ galaxy: g, victory });
assert(rows.some(r => r.text.includes('400/700 credits')));
assert(!rows.some(r => r.text.includes('cycle')));
console.log('PASS Quartermaster: exact reserve boundary, bounded restore, callsign sanitization, capture expiry and native victory rows');
