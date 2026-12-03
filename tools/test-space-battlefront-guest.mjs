import assert from 'node:assert/strict';
import test from 'node:test';
import { SpaceNet } from '../public/js/game/spacenet.js';
import { SpaceShooter } from '../public/js/game/spaceshooter.js';

function host() {
  const H = { slots: [{ type: { name: 'Scout' } }, { type: { name: 'Fighter' } }], yaw: 0,
    ready: i => i === 1, padWorld: i => ({ x: i * 100, y: 60, z: 40 }), handoff(i) { this.used = i; } };
  const peer = 7, p = { team: 1 }, sent = [], spawns = [];
  const spaceShooter = { director: { hangarOf: team => team === p.team ? H : null } };
  const net = Object.assign(Object.create(SpaceNet.prototype), { peers: new Set([peer, 9]), remote: new Map(), boardRequests: new Map(), names: new Map([[peer, 'Guest Pilot']]), cfg: {}, role: 'host',
    game: { setup: { players: [{ human: true, peer }] }, spaceShooter },
    world: { players: [p], spawn: (type, player, x, y) => {
      const q = { id: 42, isSquad: true, fighters: [{ id: 43 }] };
      spawns.push({ type, player, x, y, q });
      return q;
    } },
    session: { send: (to, m) => sent.push([to, m]) },
    take(id, q) { this.remote.set(id, { ent: q, me: q.fighters[0] }); },
    free(id) { this.remote.delete(id); }
  });
  return { net, H, p, peer, sent, spawns };
}

test('only the host accepts the exact still-ready pad for a seated guest', () => {
  const { net, H, peer, sent, spawns, p } = host();
  const req = { k: 'ss-board', r: 1, i: 1, type: 'Fighter' };
  net.hostMessage(9, req);
  net.hostMessage(peer, { ...req, i: 0 });
  net.hostMessage(peer, { ...req, r: 2, type: 'Scout' });
  net.hostMessage(peer, { ...req, r: 3, i: 0.5 });
  assert.equal(spawns.length, 0);
  net.hostMessage(peer, { ...req, r: 4 });
  assert.equal(H.used, req.i);
  assert.equal(spawns[0].player, p);
  assert.deepEqual(sent.at(-1), [peer, { k: 'ss-boarded', r: 4, i: 1, id: 42, ok: true }]);
  net.hostMessage(peer, { ...req, r: 4 });
  net.hostMessage(peer, { ...req, r: 5 });
  net.hostMessage(peer, { k: 'ss-board-cancel', r: 2 });
  assert.equal(spawns.length, 1);
  assert.equal(net.remote.get(peer)?.ent.id, 42);
  net.hostMessage(peer, { k: 'ss-board-cancel', r: 4 });
  assert.equal(net.remote.size, 0);
  net.hostMessage(peer, { ...req, r: 4 });
  assert.equal(spawns.length, 1, 'a delayed request cannot reserve another craft after cancellation');
});

test('a late pilot can board on their assigned side without taking away the AI army', () => {
  const { net, peer, p, spawns } = host();
  net.game.setup.players = [{ human: false, peers: [peer] }];
  assert.equal(net.playerOf(peer), p);
  net.hostMessage(peer, { k: 'ss-board', r: 1, i: 1, type: 'Fighter' });
  assert.equal(spawns.length, 1);
  assert.equal(spawns[0].player, p);
  assert.equal(net.game.setup.players[0].human, false);
});

test('a retried board ignores late replies and keeps the walk camera until the matching craft arrives', () => {
  const H = { slots: [{ type: { name: 'Fighter' }, x: 50, y: 25 }], F: 30,
    ready: i => i === 0, handoff(i) { this.used = i; } };
  const camera = { position: { clone: () => 'camera position' }, quaternion: { clone: () => 'camera angle' } };
  const s = { state: 'foot', foot: { H, near: 0 }, r: { camera }, tone() {}, say() {}, endFoot() { this.foot = null; }, take(e) { this.me = e; } };
  const sent = [];
  const net = Object.assign(Object.create(SpaceNet.prototype), { game: { spaceShooter: s }, H, mirror: { byW: new Map() }, session: { send: (_, msg) => sent.push(msg) } });
  net.requestBoard(s, 0);
  net.requestBoard(s, 0);
  assert.equal(sent.length, 1, 'repeat E is not another request');
  net.cancelBoard();
  net.requestBoard(s, 0);
  assert.deepEqual(sent.map(m => [m.k, m.r]), [['ss-board', 1], ['ss-board-cancel', 1], ['ss-board', 2]]);
  net.clientMessage({ k: 'ss-boarded', r: 1, ok: true, i: 0, id: 11 });
  net.finishBoard(s);
  assert.equal(H.used, undefined);
  net.clientMessage({ k: 'ss-boarded', r: 2, ok: true, i: 0, id: 12 });
  assert.equal(H.used, 0);
  net.finishBoard(s);
  assert.equal(s.me, undefined, 'still walking while the host craft is not in the mirror');
  const unit = { dead: false };
  net.mirror.byW.set(12, unit);
  net.finishBoard(s);
  assert.equal(s.me, unit);
  assert.equal(s.foot, null);
  assert.deepEqual(s.lift.cam0, { p: 'camera position', q: 'camera angle' });
  assert.equal(s.lift.i, 0);
});

test('claim reveals only the pilot craft and the HUD gives names only to current contacts', () => {
  const unit = { seenBy: 0, player: { id: 1, team: 0 } }, hidden = { seenBy: 0, player: { id: 2, team: 1 } };
  const viewer = { id: 1, bit: 4, team: 0 };
  const world = { viewer, fog: true, viewFogged: () => true };
  const net = Object.assign(Object.create(SpaceNet.prototype), { game: {}, role: 'client', world,
    mirror: { toW: new Map([[unit, 55], [hidden, 61]]), netOwn: new Set() }, session: { send() {} } });
  net.claim(unit);
  assert.equal(unit.seenBy, 4);
  assert.equal(hidden.seenBy, 0);
  net.clientMessage({ k: 'ss-who', w: [[55, 'Guest Pilot'], [61, 'Hidden Pilot']] });
  const s = Object.assign(Object.create(SpaceShooter.prototype), { net, world });
  assert.equal(s.pilotLabel(unit), 'Guest Pilot');
  assert.equal(s.pilotLabel(hidden), null);
  hidden.visMask = 4;
  assert.equal(s.pilotLabel(hidden), 'Hidden Pilot');
  hidden.netHidden = true;
  assert.equal(s.pilotLabel(hidden), null);
  hidden.netHidden = false;
  hidden.cloaked = true;
  assert.equal(s.pilotLabel(hidden), null);
  net.clientMessage({ k: 'ss-who', w: [] });
  assert.equal(s.pilotLabel(unit), null);
});
