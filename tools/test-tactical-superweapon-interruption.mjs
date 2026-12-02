import assert from 'node:assert/strict';
import { ObjType } from '../public/js/gamedata.js';
import { TacticalSuperweapons } from '../public/js/game/tacticalsuperweapon.js';
import { TacticalVictory } from '../public/js/game/tacticalvictory.js';

const weapon = new ObjType('SpaceUnit', 'Weapon');
weapon.props.set('behavior', ['TACTICAL_SUPER_WEAPON']);
weapon.props.set('tsw_power_up_countdown_seconds', ['1']);
const marker = new ObjType('SpaceUnit', 'Target');
marker.props.set('behavior', ['DUMMY_TACTICAL_SUPER_WEAPON_TARGET']);
const player = { factionName: 'Empire', team: { id: 0 } };
const unit = (type, x) => ({ x, y: 0, z: 0, type, ...(type === weapon ? { player } : { owner: 'Rebel' }) });

for (const cause of ['weapon', 'target']) {
  const a = unit(weapon, 0), b = unit(weapon, 1000), ta = unit(marker, 10), tb = unit(marker, 990);
  const manager = new TacticalSuperweapons({}, { planet: { type: new ObjType('Planet', 'World') }, defender: player.team });
  manager.add(a);
  manager.add(b);
  manager.addTarget(ta);
  manager.addTarget(tb);
  manager.update();
  assert(manager.fire(a) && manager.fire(b), 'both shots must begin charging');
  assert.equal(manager.disableDepth, 2);

  const victory = new TacticalVictory();
  victory.request(player.team, 16, 1, manager.disableDepth);
  (cause === 'weapon' ? a : ta).dead = true;
  manager.update();
  assert.equal(manager.disableDepth, 1, `${cause} interruption releases just its own lock`);
  assert.equal(manager.record(a).state, 0);
  assert.equal(victory.update(manager.disableDepth, () => {}), null);
  manager.update();
  assert.equal(manager.disableDepth, 1, 'an aborted shot cannot release another lock on the next tick');
  (cause === 'weapon' ? b : tb).dead = true;
  manager.update();
  assert.equal(manager.disableDepth, 0);
  assert.equal(victory.update(manager.disableDepth, () => {})?.type, 16, 'the pending result can finish');
}
console.log('Interrupted weapon and target shots release only their own victory locks.');
