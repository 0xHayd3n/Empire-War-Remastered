import assert from 'node:assert/strict';
import { LandGame } from '../public/js/game/landgame.js';

const tank = { squad: {} }, soldier = { squad: {} }, stale = { squad: {}, dead: true };
const game = Object.assign(Object.create(LandGame.prototype), {
  iconHits: [ { x:100, y:100, r:14, u:tank }, { x:105, y:103, r:14, u:soldier }, { x:105, y:103, r:14, u:stale } ]
});
assert.equal(game.unitAt(105, 103), soldier, 'the marker centered under the pointer must win');
assert.equal(game.unitAt(100, 100), tank, 'a neighboring marker must not steal the tank center');
assert.equal(game.squadUnder(tank.squad, 105, 103), false, 'hover lock agrees with click');
assert.equal(game.squadUnder(soldier.squad, 105, 103), true);
game.iconHits = [ { x:100, y:100, r:14, u:tank }, { x:100, y:100, r:14, u:soldier } ];
assert.equal(game.unitAt(100, 100), soldier, 'last-painted marker wins exact ties');
console.log('Land marker picking: nearest live center and topmost ties, shared with hover.');
