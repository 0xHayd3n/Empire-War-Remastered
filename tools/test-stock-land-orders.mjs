import assert from 'node:assert/strict';
import test from 'node:test';
import { db, loadGameData } from '../public/js/gamedata.js';
import { LandWorld, LandSquad, landUnit } from '../public/js/game/land.js';
import { executeLand } from '../public/js/game/landcommands.js';
import { hostOf, putInside, canExit } from '../public/js/game/landbase.js';
import { landAbilities } from '../public/js/game/landabilities.js';
import { openGame } from './megfs.mjs';
import { readLibrary } from './workshop-library.mjs';

const archive = openGame(process.env.SWR_GAME || readLibrary().game);
globalThis.fetch = async input => {
  const key = archive.resolve(decodeURIComponent(String(input).replace(/^\/?asset\//, '').split('?')[0]));
  const bytes = key && archive.read(key);
  return new Response(bytes || null, { status: bytes ? 200 : 404 });
};
await loadGameData();
const company = db.type('Imperial_Stormtrooper_Squad'), trooper = db.type('Squad_Stormtrooper');
const world = () => Object.assign(Object.create(LandWorld.prototype), {
  time: 60, team: [0, 1], factions: ['Empire', 'Rebel'], wild: 2,
  units: [], squads: [], sites: [], points: [], orders: [], popLimit: 10, captureWait: 0,
  campaignGarrison: new Set(), ready: [[], []], fowOn: false,
  order(q, x, y) {
    this.orders.push({ q: q.id, x, y });
    for (const u of q.members) u.path = [{ x, y }];
    return true;
  },
  attack(q, foe) { q.foe = foe; },
  nearestOpen(x, y) { return { x, y }; },
  showOwner() {}, paintPoint() {}
});
function squad(w, side, x, y, speed = 20) {
  const q = new LandSquad(w, company, side);
  const u = landUnit({ type: trooper, squad: q, side, x, y, z: 0, heading: 0, speed, need: 1, foot: true, captures: true,
    dead: false, path: [], health: 100, maxHealth: 100, shield: 0, baseRange: 70, scanAt: Infinity, antiAir: true,
    abilityKinds: new Set(landAbilities(trooper).map(a => a.kind)), holder: { visible: true } });
  q.members = [u];
  w.squads.push(q);
  w.units.push(u);
  return q;
}

test('an enemy takeover closes the old landing zone without spending its reserve', () => {
  const w = world(), type = db.type('Reinforcement_Point');
  const point = { type, x: 0, y: 0, side: 0, radius: 100, seconds: 3, taker: -1, progress: 0,
    reinforce: true, cap: 10, enable: type.num('Reinforcement_Enabling_Radius', 0) };
  w.points = [point, { ...point, x: 1000, cap: 3 }]; // Keep enough capacity to isolate the location gate.
  w.ready[0] = [company];
  assert.equal(w.cantReinforce(0, company.name, 2, 0), null);
  squad(w, 1, 0, 0);
  w.updatePoints(point.seconds);
  assert.equal(point.side, -1, 'old owner loses the point first');
  w.updatePoints(point.seconds);
  assert.equal(point.side, 1);
  const order = { c: 'reinforce', type: company.name, x: 2, y: 0 };
  assert.match(executeLand({ world: w }, 0, order).why, /Not near a reinforcement point you hold/);
  assert.deepEqual(w.ready[0], [company]);
  assert.equal(w.cantReinforce(1, company.name, 2, 0), null);
});

test('guard acquires near its post, then returns to the original order after a long pursuit', () => {
  const w = world(), q = squad(w, 0, 0, 0), foe = squad(w, 1, 40, 0);
  w.places = (list, x, y) => new Map(list.map(q => [q, { x, y }]));
  const g = { world: w };
  executeLand(g, 0, { c: 'move', mode: 'guard', u: [q.id], x: 0, y: 0 });
  assert.deepEqual(q.post, { x: 0, y: 0 });
  w.tickOrders(0.2);
  assert.equal(q.foe, foe, 'the clean target is acquired by guard');
  q.members[0].x = 1000;
  w.tickOrders(0.2);
  assert.equal(q.foe, null);
  assert.deepEqual(w.orders.at(-1), { q: q.id, x: 0, y: 0 });
  assert.deepEqual(q.post, { x: 0, y: 0 });
});

test('stock Take Cover applies the authored speed and damage multipliers, then restores both', () => {
  const w = world(), q = squad(w, 0, 0, 0), u = q.members[0];
  const def = landAbilities(company).find(a => a.kind === 'SPREAD_OUT');
  q.abilities = [{ def, active: false }];
  w.wxOf = () => ({ speed: 1 });
  w.trackDamage = () => {};
  const ability = { c: 'ability', kind: 'SPREAD_OUT', u: [q.id] };
  executeLand({ world: w }, 0, { ...ability, on: true });
  assert(q.abilityState('SPREAD_OUT').active);
  assert.equal(w.paceOf(u), 0.5);
  w.hurt(u, 20, null);
  assert.equal(u.health, 90);
  executeLand({ world: w }, 0, { ...ability, on: false });
  assert(!q.abilityState('SPREAD_OUT').active);
  assert.equal(w.paceOf(u), 1);
  w.hurt(u, 20, null);
  assert.equal(u.health, 70);
});

test('a bunker assigns infantry to gun ports and an exit order restores the squad', () => {
  const w = world(), q = squad(w, 0, 0, 0), u = q.members[0];
  const type = [...db.types.values()].find(t => /BUNKER/.test(t.name.toUpperCase()) && t.num('Num_Garrison_Guns', 0) > 0 && t.list('Garrison_Category').some(x => /infantry/i.test(x)));
  assert(type, 'missing stock infantry bunker');
  const hostSquad = new LandSquad(w, type, 0, { structure: true });
  const host = { type, squad: hostSquad, side: 0, structure: true, x: 0, y: 0, z: 0, heading: 0, hitRadius: 30 };
  hostSquad.members = [host];
  w.squads.push(hostSquad);
  hostOf(host);
  q.box = { path: [{ x: 12, y: 3 }], speed: 8 };
  assert(putInside(w, q, host));
  assert.deepEqual(q.box.path, [], 'the completed entry route must not suppress fire from the bunker');
  assert.equal(q.box.speed, 0);
  assert(u.inside === host && u.gunner && !u.holder.visible);
  assert(u.range > 70);
  assert(canExit(w, host, q));
  executeLand({ world: w }, 0, { c: 'ungarrison', u: [hostSquad.id], q: q.id, x: 70, y: 0 });
  assert(!u.inside && !u.gunner && u.holder.visible);
  assert.equal(u.range, 70);
  assert.deepEqual(w.orders.at(-1), { q: q.id, x: 70, y: 0 });
});