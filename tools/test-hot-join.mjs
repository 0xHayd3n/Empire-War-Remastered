import assert from 'node:assert/strict';
import test from 'node:test';
import { HotJoin, battlefrontBinding, seatsFor } from '../public/js/game/hotjoin.js';
import { Lockstep } from '../public/js/game/netgame.js';

const host = { human: true, peer: 0, team: 0 }, ai = { human: false, team: 1 };
const seats = () => seatsFor([
  { kind: 'human', peer: 0, name: 'Host', team: 0 },
  { kind: 'open', team: 2 },
  { kind: 'open', team: 0 },
  { kind: 'open', team: 1 },
  { kind: 'medium', team: 1 }
], [host, ai], [0, 1]);

test('hot join advertises only eligible seats and maps each open seat to its assigned player', () => {
  assert.deepEqual(seats().map(({ player, peer }) => [player, peer]), [[0, 0], [0, null], [1, null]]);
});

test('a verified browser must explicitly choose a valid free seat, and leaving reopens it', () => {
  const sends = [], admitted = [], asked = [], claims = [], players = [{ ...host }, { ...ai }];
  const net = { game: { setup: { players } }, session: { send: (p, m) => sends.push([p, m]) }, setupFor: () => ({ players }) };
  const binding = battlefrontBinding(net), take = binding.take;
  binding.take = (...a) => { const ok = take(...a); if (ok) claims.push(a[1]); return ok; };
  const mgr = Object.assign(Object.create(HotJoin.prototype), {
    seats: seats(), version: 'same-build', data: 'same-data', password: 'fixture', open: true,
    game: net.game, browsing: new Set(), names: new Map(), binding,
    session: { ...net.session, admit: p => admitted.push(p), askPassword: p => asked.push(p) }
  });
  mgr.message(4, { k: 'take', slot: 2 });
  mgr.message(4, { k: 'hello', version: 'same-build', data: 'same-data' });
  assert.deepEqual(asked, [4]);
  assert.equal(mgr.hasSeat(4), false);
  mgr.message(4, { k: 'hello', version: 'same-build', data: 'same-data', password: 'fixture', name: 'Guest' });
  assert.deepEqual(admitted, [4]);
  mgr.message(4, { k: 'take', slot: 0 });
  mgr.message(4, { k: 'take', slot: '2' });
  assert.deepEqual(claims, []);
  mgr.message(4, { k: 'take', slot: 2 });
  mgr.message(4, { k: 'take', slot: 1 });
  assert.deepEqual(claims, [4]);
  assert.deepEqual(players[1].peers, [4]);
  assert.equal(players[1].human, false, 'Battlefront does not replace the existing AI army');
  assert(sends.some(([p, m]) => p === 4 && m.k === 'hot'));
  mgr.left(4);
  assert.equal(mgr.hasSeat(4), false);
  assert.deepEqual(players[1].peers, []);
  assert.equal(mgr.slotRows()[2].kind, 'open');
});

test('lockstep snapshots retain an active commander, replace AI, and do not increment desync recovery counts', () => {
  const lock = Object.assign(Object.create(Lockstep.prototype), {
    game: { setup: { players: [{ ...host }, { ...ai }], resyncs: 2 } }, peers: [], gone: new Set(), player: () => undefined
  });
  const actual = lock.nextSetup([{ player: 0, peer: 5, name: 'Ally' }, { player: 1, peer: 8, name: 'Opponent' }]);
  assert.deepEqual(actual.players[0].peers, [0, 5]);
  assert.deepEqual(actual.players[1], { ...ai, human: true, peer: 8, name: 'Opponent' });
  assert.equal(actual.resyncs, 2);
  assert.equal(lock.nextSetup().resyncs, 3);
});
