import assert from 'node:assert/strict';
import { pauseGalactic, userPauseGalactic } from '../public/js/game/galacticpause.js';
import { Menus } from '../public/js/game/menus.js';
import { arrivalPause, playSmartPause, smartPauseEvent } from '../public/js/game/smartpause.js';
import { defaultViewOption } from '../public/js/game/viewpreferences.js';

const notifications = [],
  game = { paused: false, userPaused: false, galacticPauseCount: 0, setUIPause: (...args) => notifications.push(args) };
userPauseGalactic(game, true);
assert.equal(game.galacticPauseCount, 1);
assert(game.userPaused);
pauseGalactic(game, true);
pauseGalactic(game, true);
assert.equal(game.galacticPauseCount, 3);
pauseGalactic(game, false);
pauseGalactic(game, false);
assert.equal(game.galacticPauseCount, 1);
assert(game.paused);
userPauseGalactic(game, false);
assert.equal(game.galacticPauseCount, 0);
assert(!game.paused);
assert.deepEqual(notifications, [
  ['player', true],
  ['player', false]
]);
pauseGalactic(game, false);
assert.equal(game.galacticPauseCount, 0);
pauseGalactic(game, true);
userPauseGalactic(game, true);
assert.equal(game.galacticPauseCount, 1);
assert(!game.userPaused, 'Native player control cannot acquire during a scripted pause');
pauseGalactic(game, false);
assert(!game.paused);
userPauseGalactic(game, true);
game.pauseGalactic = on => pauseGalactic(game, on);
pauseGalactic(game, true);
const menu = { game, pauseHeld: true, wasPaused: true };
Menus.prototype.releasePause.call(menu);
assert.equal(game.galacticPauseCount, 1);
assert(game.paused);
Menus.prototype.releasePause.call(menu);
assert.equal(game.galacticPauseCount, 1, 'Closing an already-closed menu cannot consume the player pause');
userPauseGalactic(game, false);
assert(!game.paused);
assert.equal(defaultViewOption('pauseFleetArrival'), false);
assert.equal(defaultViewOption('pauseFleetApproach'), false);
const f = { owner: 'Rebel', dest: 1, units: [{}] };
assert(!arrivalPause({}, f, 1, 'Rebel'));
assert(!arrivalPause({ pauseFleetArrival: true }, f, 0, 'Rebel'));
assert(!arrivalPause({ pauseFleetArrival: true }, f, 1, 'Empire'));
assert(arrivalPause({ pauseFleetArrival: true }, f, 1, 'Rebel'));
const approach = smartPauseEvent(null, 'approach', 1);
assert.equal(smartPauseEvent(approach, 'arrival', 0), approach);
const focused = [];
Object.assign(game, {
  galaxy: {
    planets: [
      { index: 0, selectable: true, name: 'Hoth' },
      { index: 1, selectable: true, name: 'Sullust' }
    ]
  },
  focusPlanet: i => focused.push(i),
  setUserPaused: on => userPauseGalactic(game, on)
});
for (const blocker of ['net', 'busy', 'paused']) {
  game[blocker] = true;
  game.smartPauseEvent = approach;
  assert(!playSmartPause(game, p => p.name));
  assert.equal(game.smartPauseEvent, null);
  game[blocker] = false;
}
assert.deepEqual(focused, []);
game.smartPauseEvent = approach;
assert(playSmartPause(game, p => p.name));
assert.deepEqual(focused, [1]);
assert(game.paused && game.userPaused);
assert.equal(game.smartPauseReason, 'Enemy fleet approaching · Sullust');
assert(!playSmartPause(game, p => p.name), 'The same event cannot interrupt twice');
console.log('PASS native nested pauses and opt-in Smart Pause priority, multiplayer exclusion, and one-shot event focus');
