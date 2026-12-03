// Deterministic seam test for Battlefront land crater sync.
//
// Covers the two sides of the wire that meet in the browser:
//   * LandScars is the host's crater authority and the replica's visual surface.
//   * ShooterNet carries the join baseline and ordered live `cr` records.
//
// The fixture is the same faithful node terrain used by test-terrain-craters.mjs,
// so the two "screens" below rebuild real TerrainCraters geometry, not a stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeMap, renderZ } from './craters/fixture.mjs';
import { LandScars, craterWire, readCraterWire } from '../public/js/game/land-scars.js';
import { ShooterNet } from '../public/js/game/shooternet.js';

const hit = (radius, depth) => ({ radius, depth });

// One screen. `net: false` is the solo/lockstep/replay path (walkable craters);
// `net: true` is Battlefront multiplayer (visual-only, host-authoritative).
function battle({ role = 'host', fogged = () => false, net = true } = {}) {
  const m = makeMap(25);
  const scene = new THREE.Scene();
  const world = {
    terrain: m.terrain,
    wet: new Float32Array(m.n * m.n),
    time: 0,
    points: [],
    squads: [],
    units: [],
    viewFogged: fogged
  };
  const scars = new LandScars(world, m.mesh, scene, net ? { shooterNet: { role }, restore: null } : { restore: null });
  assert.equal(scars.walkable, !net, net ? 'multiplayer keeps craters visual-only' : 'solo keeps walkable craters');
  // ShooterNet attaches both roles at construction; mirror that here.
  if (net) scars.attachNet({ host: role === 'host' });
  return { ...m, scene, world, scars, pits: scars.pits };
}

const fieldOf = (scars) =>
  scars.pits.snapshot().craters.map((c) => [c.x, c.y, c.radius, c.depth, c.lip, c.scorch, +c.seed.toFixed(9)]);

// A minimal ShooterNet host/replica that records what it sends.
function wire(side, screen) {
  const sends = [];
  const game = {
    world: screen.world,
    scars: screen.scars,
    shooter: null,
    setup: { shooterNet: { role: side } },
    players: [],
    presentLandDeath: () => {}
  };
  const session = { send: (to, m) => sends.push([to, m]), on: () => {} };
  const net = new ShooterNet(game, { role: side, session, name: side === 'host' ? 'Host' : 'Guest', me: side === 'host' ? 0 : 1 });
  net.session = session;
  return { net, sends, game };
}

test('canonical wire records round-trip and ignore absent ids', () => {
  assert.deepEqual(craterWire({ x: 214.4, y: 206.7, radius: 5.04, depth: 1.007, id: 7 }), [214, 207, 5, 1.01, 7]);
  assert.deepEqual(craterWire({ x: 214, y: 207, radius: 5, depth: 1.01 }), [214, 207, 5, 1.01]);
  assert.deepEqual(readCraterWire([214, 207, 5, 1.01, 7]), { x: 214, y: 207, radius: 5, depth: 1.01, id: 7 });
  assert.deepEqual(readCraterWire([214, 207, 5, 1.01]), { x: 214, y: 207, radius: 5, depth: 1.01 });
  assert.equal(readCraterWire([214, 207, NaN, 1]), null);
  assert.equal(readCraterWire('cr'), null);
});

test('solo, lockstep and replay battles keep their full-precision surface', () => {
  const local = battle({ net: false });
  assert.equal(local.scars.apply(214.4, 206.7, hit(5.04, 1.007), false), true);
  const rec = local.pits.craters[0];
  assert.equal(rec.x, 214.4, 'local stamps are not rounded');
  assert.equal(rec.y, 206.7);
  assert.equal(rec.radius, 5.04);
  assert.equal(rec.depth, 1.007);
  assert.deepEqual(local.scars.netList(), [], 'no wire without a ShooterNet attachment');
});

test('a replica drops stamps made before the wire opened', () => {
  const client = battle({ role: 'client', net: false });
  assert.equal(client.scars.apply(214.4, 206.7, hit(5.04, 1.007), false), true);
  assert.equal(client.pits.craters.length, 1);

  client.scars.attachNet({ host: false });
  assert.equal(client.pits.craters.length, 0, 'the host baseline, not local drift, defines a replica field');
  assert.equal(client.pits.stats.publishedQuads, 0, 'and the coarse surface is restored');
});

test('the host stamps canonical inputs and its baseline is the stamp order', () => {  const host = battle();
  const sent = [];
  host.scars.attachNet({ host: true, stamp: (rec) => sent.push(rec) });

  assert.equal(host.scars.apply(214.4, 206.7, hit(5.04, 1.007), false), true);
  assert.equal(host.scars.apply(166.6, 214.2, hit(7.9, 0.9), false), true);
  assert.deepEqual(sent, [
    [214, 207, 5, 1.01, 1],
    [167, 214, 7.9, 0.9, 2]
  ]);
  const rec = host.pits.craters[0];
  assert.deepEqual([rec.x, rec.y, rec.radius, rec.depth], [214, 207, 5, 1.01], 'the host digs the canonical record it sends');
  assert.deepEqual(host.scars.netList(), sent, 'a late joiner gets exactly the records already applied');

  // A hit that rounds to no depth cannot travel as a positive crater; it stays a burn.
  const before = host.pits.craters.length;
  assert.equal(host.scars.apply(400.2, 400.2, hit(2, 0.004), false), true);
  assert.equal(host.pits.craters.length, before, 'a sub-0.01 depth is scorch only');
  assert.equal(sent.length, 2, 'and is never put on the wire');
});

test('a replica rebuilds the host field and drawn surface from baseline + ordered live records', () => {
  const host = battle();
  const sent = [];
  host.scars.attachNet({ host: true, stamp: (rec) => sent.push(rec) });

  host.scars.apply(214.4, 206.7, hit(5.04, 1.007), false);
  host.scars.apply(166.6, 214.2, hit(7.9, 0.9), false);
  const baseline = host.scars.netList();
  host.scars.apply(190.2, 190.8, hit(9.02, 1.6), false);

  const client = battle({ role: 'client' });
  const local = client.pits.craters.length;
  assert.equal(client.scars.apply(300, 300, hit(6, 1), false), false, 'a replica never digs from its own simulation');
  assert.equal(client.pits.craters.length, local, 'and its field is untouched by that refusal');

  for (const rec of baseline) assert.equal(client.scars.netApply(rec), true);
  for (const rec of sent.slice(baseline.length)) assert.equal(client.scars.netApply(rec), true);

  assert.equal(client.pits.craters.length, host.pits.craters.length, 'same crater count');
  assert.deepEqual(fieldOf(client.scars), fieldOf(host.scars), 'same analytic field, seeds included');
  for (const [x, y] of [[214, 207], [167, 214], [190, 191], [210, 204], [230, 200]]) {
    const a = renderZ(client.pits.geo, x, y),
      b = renderZ(host.pits.geo, x, y);
    if (a === null || b === null) assert.equal(a, b, `same patch coverage at ${x},${y}`);
    else assert.equal(a, b, `same drawn height at ${x},${y}`);
  }
  assert.deepEqual(client.pits.stats.saturated, host.pits.stats.saturated);
});

test('a live record already covered by the join baseline is replayed once', () => {
  const host = battle();
  const sent = [];
  host.scars.attachNet({ host: true, stamp: (rec) => sent.push(rec) });
  host.scars.apply(214.4, 206.7, hit(5.04, 1.007), false);
  host.scars.apply(166.6, 214.2, hit(7.9, 0.9), false);
  const baseline = host.scars.netList();
  host.scars.apply(190.2, 190.8, hit(9.02, 1.6), false);

  const client = battle({ role: 'client' });
  for (const rec of baseline) assert.equal(client.scars.netApply(rec), true);
  const applied = client.pits.craters.length;

  assert.equal(client.scars.netApply(baseline[1]), false, 'the pre-join event is dropped, not dug twice');
  assert.equal(client.pits.craters.length, applied);
  assert.equal(client.scars.netApply(sent[baseline.length]), true, 'a genuinely new live record still applies');
  assert.equal(client.pits.craters.length, applied + 1);
});

test('a replica keeps a fogged record out of sight until it can see the spot', () => {
  const host = battle();
  const sent = [];
  host.scars.attachNet({ host: true, stamp: (rec) => sent.push(rec) });
  host.scars.apply(214.4, 206.7, hit(5.04, 1.007), false);

  let hidden = true;
  const client = battle({ role: 'client', fogged: () => hidden });
  assert.equal(client.scars.netApply(sent[0]), true);
  assert.equal(client.pits.stats.concealedCraters, 1, 'the field knows the record');
  assert.equal(client.pits.stats.publishedQuads, 0, 'but no geometry is published under fog');
  assert.equal(client.pits.drawnOffsetAt(214, 207), 0, 'and nothing is drawn there yet');

  hidden = false;
  client.world.time = 0.3;
  client.scars.update();
  assert.equal(client.pits.stats.concealedCraters, 0, 'revealed when this screen can see it');
  assert.ok(client.pits.stats.publishedQuads > 0);
  assert.equal(client.pits.drawnOffsetAt(214, 207), host.pits.drawnOffsetAt(214, 207), 'the host surface, once visible');
});

test('ShooterNet relays host stamps and a join carries the baseline', () => {
  const host = battle();
  const { net, sends } = wire('host', host);

  host.scars.apply(214.4, 206.7, hit(5.04, 1.007), false);
  assert.equal(net.events.length, 0, 'no peer, no live record');

  net.peers.add(7);
  host.scars.apply(166.6, 214.2, hit(7.9, 0.9), false);
  assert.deepEqual(net.events, [['cr', 167, 214, 7.9, 0.9, 2]], 'live records keep the wire shape and order');

  sends.length = 0;
  net.hostMessage(9, { k: 'sh-ready' });
  const all = sends.find(([, m]) => m.k === 'sh-all')?.[1];
  assert.ok(all, 'a joining peer gets sh-all');
  assert.deepEqual(all.cr, host.scars.netList(), 'the baseline is the LandScars field, not the simulator');
  assert.deepEqual(all.cr.map((r) => r[4]), [1, 2]);
  assert.equal(net.peers.has(9), true);
});

test('a Universal host sends the periodic roster snapshot without Browser Edition dummy helpers', () => {
  const { net, sends, game } = wire('host', battle());
  game.me = 0;
  game.shooter = { remotes: new Map(), peerSide: () => 1, freeRideIds: () => ({}), netClassRows: () => ({ 1: [] }) };
  net.peers.add(7);
  game.world.time = 1;
  net.hostStep();
  const [peer, snapshot] = sends.find(([, m]) => m.k === 'sh-s');
  assert.equal(peer, 7);
  assert.deepEqual(snapshot.pl.map(row => row.s), [0, 1]);
  assert.deepEqual(snapshot.cl, { 1: [] });
});

test('a ShooterNet replica applies the baseline and live records, and never sends', async () => {
  const host = battle();
  const sent = [];
  host.scars.attachNet({ host: true, stamp: (rec) => sent.push(rec) });
  host.scars.apply(214.4, 206.7, hit(5.04, 1.007), false);
  host.scars.apply(166.6, 214.2, hit(7.9, 0.9), false);
  const baseline = host.scars.netList();

  const client = battle({ role: 'client' });
  const { net, sends } = wire('client', client);
  assert.equal(client.scars.apply(300, 300, hit(6, 1), false), false);

  await net.roster({ t: 0, r: [], p: [], cr: baseline });
  assert.equal(client.pits.craters.length, baseline.length, 'the join baseline is applied once');

  net.event(['cr', 190, 191, 9, 1.6, 3]);
  assert.equal(client.pits.craters.length, baseline.length + 1, 'then live records in order');
  assert.equal(sends.length, 0, 'a replica never mutates the host');

  // The old browser-edition 4-tuple (no field id) is still readable.
  const upstream = craterWire({ x: 234, y: 190, radius: 6, depth: 1 }).slice(0, 4);
  net.event(['cr', ...upstream]);
  assert.equal(client.pits.craters.length, baseline.length + 2);
});
