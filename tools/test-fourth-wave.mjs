import assert from 'node:assert/strict';
import { recoveryManifest, safePlaysetUrl } from '../public/js/game/playset-recovery.js';
import {
  recoverSquad,
  recovering,
  deployDecoy,
  decoyInvestigation,
  fieldRepair,
  supportApplies
} from '../public/js/game/tactical-support.js';

const player = { id: 0, team: {}, human: true },
  foe = { id: 1, team: {}, human: false };
const carrier = { player, x: 0, y: 0, radius: 70 },
  fighter = { x: 1500, y: 0, health: 40, maxHealth: 100 };
const squad = {
  isSquad: true,
  x: 30,
  y: 55,
  player,
  carrier,
  fighters: [fighter],
  setOrder(o) {
    this.order = o;
  }
};
assert(!supportApplies({ mode: 'space', net: {} }, true, 'space'));
assert(!supportApplies({ mode: 'space' }, false, 'space'));
assert(!supportApplies({ mode: 'space', skirmishRosters: [42] }, true, 'space'));
assert.deepEqual(recoverSquad({}, player, [squad]), {});
assert.equal(squad.order, undefined);
const w = { carrierRecovery: true, sensorDecoys: true, time: 100, players: [player, foe] };
recoverSquad(w, player, [squad]);
assert.equal(squad.order.target, carrier);
assert(recovering(w, squad, 1));
assert.equal(fighter.health, 40);
fighter.x = 40;
recovering(w, squad, 1);
assert.equal(fighter.health, 48);
carrier.dead = true;
assert(!recovering(w, squad, 1));
assert.equal(fighter.health, 48);
assert.equal(squad.fighters.length, 1);
const patrol = { isSquad: true, isBomber: false, order: { kind: 'idle' }, x: 55, y: 420 };
deployDecoy(w, player, [squad]);
assert.equal(w.decoy.until, 125);
assert.equal(decoyInvestigation(w, foe, [patrol], [squad]), null);
assert.equal(decoyInvestigation(w, player, [patrol], []), null);
w.time = 126;
assert.equal(decoyInvestigation(w, foe, [patrol], []), null);
w.time = 105;
assert.deepEqual(decoyInvestigation(w, foe, [patrol], []), { scout: patrol, x: 30, y: 55 });
assert.equal(decoyInvestigation(w, foe, [patrol], []), null);
const foot = { kind: 'INFANTRY', x: 0, y: 0 },
  armor = { kind: 'VEHICLE', x: 145, y: 0, health: 75, maxHealth: 100 };
const ground = { viewer: 0, fieldEngineers: true, squads: [{ side: 0, members: [armor] }] },
  inf = { side: 0, members: [foot] };
assert(fieldRepair(ground, 0, [inf]).why);
armor.x = 20;
assert(fieldRepair(ground, 0, [{ ...inf, side: 1 }]).why);
assert.deepEqual(fieldRepair(ground, 0, [inf]), {});
assert.equal(armor.health, 100);
assert(fieldRepair(ground, 0, [inf]).why);
const manifest = { edition: 'foc', mods: ['22', '11'].map(workshop => ({ source: 'mounted', workshop, files: 'inv1:' + 'a'.repeat(64) })) };
assert.deepEqual(recoveryManifest(manifest), manifest);
assert.throws(() => recoveryManifest({ ...manifest, edition: 'eaw' }), /Forces of Corruption/);
assert.throws(() => recoveryManifest({ ...manifest, mods: [{ ...manifest.mods[0], source: 'added' }] }), /local overlays/);
assert.throws(() => recoveryManifest({ ...manifest, mods: [manifest.mods[0], manifest.mods[0]] }), /ambiguous/);
assert.throws(() => recoveryManifest({ ...manifest, mods: [{ ...manifest.mods[0], files: undefined }] }), /revisions/);
assert.equal(safePlaysetUrl('http://127.0.0.1:31000/play.html'), 'http://127.0.0.1:31000/play.html');
assert.throws(() => safePlaysetUrl('http://example.org/play.html'), /address/);
console.log('PASS fourth wave: tactical support ownership, range, expiry and opt-in; exact ordered Workshop manifest guards');
