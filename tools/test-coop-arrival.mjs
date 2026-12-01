import assert from 'node:assert/strict';
import { arrivalSeat, coopArrivalMap, splitArrivalSeats } from '../public/js/game/coop-arrival.js';
import { Lockstep } from '../public/js/game/netgame.js';
import { execute } from '../public/js/game/commands.js';

const seats = [
  { human: true, peer: 0, team: 0 },
  { human: true, peer: 2, team: 0 },
  { human: false, team: 1 }
];
assert.equal(
  splitArrivalSeats(
    seats.map((s, i) => (i === 1 ? { ...s, team: 1 } : s)),
    ['Empire', 'Rebel']
  ),
  null
);
const setup = { mode: 'space', mapFile: coopArrivalMap, ...splitArrivalSeats(seats, ['Empire', 'Rebel']) };
assert.deepEqual(setup.players[0].peers, [0, 2]);
assert.equal(arrivalSeat({ ...setup, mode: 'land' }), null);
const sent = [];
const session = { on: () => () => {}, send: (...args) => sent.push(args) };
const host = new Lockstep({ setup }, { me: 0, session });
const support = new Lockstep({ setup }, { me: 2, session });
try {
  const reserve = { name: 'Reserve' },
    player = { id: 0, team: {}, reinforcements: [reserve] };
  const guard = { id: 1, player, isMobile: true };
  const world = { coopArrival: true, units: [guard], squads: [], min: { x: 0, y: 0 }, max: { x: 100, y: 100 } };
  const delivered = [];
  world.deployReinforcement = (...a) => {
    delivered.push(a);
    player.reinforcements.shift();
    return null;
  };
  const deploy = { c: 'reinforce', type: 'Reserve', x: 30, y: 50, escort: guard.id };
  assert(!host.command(deploy), 'Commander cannot spend support reserve');
  assert(!support.command({ c: 'move', u: [1], x: 30, y: 50 }));
  host.receive(2, { k: 'cmd', cmd: { c: 'move', u: [1], x: 30, y: 50 } });
  assert.deepEqual(host.collected, [], 'The host also rejects an unsupported role command');
  assert(support.command(deploy));
  const [to, msg] = sent.at(-1);
  assert.equal(to, 0);
  host.receive(2, msg);
  const [pid, cmd] = host.collected.shift();
  assert.equal(pid, 0, 'Support reserve uses the Commander army slot');
  execute(world, player, cmd);
  assert.deepEqual(delivered, [[player, reserve, 30, 50, 0, undefined, guard]]);
  assert.equal(player.reinforcements.length, 0);
  assert(host.command({ c: 'move', u: [1], x: 90, y: 50 }));
  host.dropped(2);
  assert(host.command(deploy), 'Commander can deploy after Support disconnects');
} finally {
  host.close();
  support.close();
}
console.log('PASS co-op handoff: shared army, exclusive reserve role, host validation, first guard order and disconnect fallback');
