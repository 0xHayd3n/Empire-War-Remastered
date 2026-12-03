// No retail files: a scripted transport whose LAND/TAKEOFF clip is missing or
// unreadable must still finish its leg instead of waiting for an animation that
// never arrives. The fixture drives the real CinematicTransports state machine.
import assert from 'node:assert/strict';
globalThis.window ??= globalThis;
globalThis.localStorage ??= { getItem: () => null };
const { CinematicTransports } = await import('../public/js/game/cinematictransport.js');

const removed = [];
const world = {
  time: 0,
  terrain: { water: { level: 0 } },
  scene: { remove: node => removed.push(node) },
  unstamp() {},
  dynamicHints: [],
  spawning: null,
  spawn: async () => {},
  groundZ: () => 0
};
const game = { world };
const transports = new CinematicTransports(game, { loadAnimation: async () => null });
const unit = { dead: false, gone: false, holder: { name: 'holder' } };
const q = { members: [unit], dead: false, scriptDespawned: false, forming: true };
const entry = {
  request: { idle: 2, persist: false, hint: null },
  q,
  ready: true,
  mode: 1,
  anim: null,
  land: null,
  takeoff: null,
  until: 0,
  at: 0
};
transports.entries.push(entry);

// Ten seconds of script time is far longer than the two second idle window.
for (let i = 0; i < 300; i++) {
  world.time += 1 / 30;
  transports.update();
}
assert.equal(transports.entries.length, 0, 'the transport leaves the battle instead of waiting forever for its clip');
assert.equal(unit.dead, true, 'the scripted craft is despawned');
assert.equal(q.scriptDespawned, true, 'the squad is marked despawned');
assert.equal(removed.length, 1, 'the craft is removed from the scene');

// A persistent parked transport still holds its ground, exactly as before.
const held = { dead: false, gone: false, holder: { name: 'held' } };
const heldQ = { members: [held], dead: false, scriptDespawned: false };
transports.entries.push({ request: { idle: 2, persist: true, hint: null }, q: heldQ, ready: true, mode: 2, anim: null, until: 0, at: 0 });
for (let i = 0; i < 300; i++) {
  world.time += 1 / 30;
  transports.update();
}
assert.equal(transports.entries.length, 1, 'a persistent transport keeps holding its ground');
assert.equal(held.dead, false);
console.log('PASS: a transport with no readable clip still holds its idle window and departs; a persistent one stays');
