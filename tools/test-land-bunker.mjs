import assert from 'node:assert/strict';
import test from 'node:test';
import { db, ObjType } from '../public/js/gamedata.js';
import { hostOf, canGarrison, putInside, usedOf } from '../public/js/game/landbase.js';

const make = (name, props) => {
  const t = new ObjType('GroundUnit', name);
  for (const [k,v] of Object.entries(props)) t.props.set(k.toLowerCase(), [String(v)]);
  return t;
};
db.constants = make('Constants', {});
const soldier = make('MountedFoot', { CategoryMask: 'Infantry | AntiInfantry' });
const barred = make('HeavyFoot', { CategoryMask: 'Infantry', Garrison_Category: 'Heavy_Infantry' });
const tank = make('Tracked', { CategoryMask: 'Vehicle' });
const group = (...types) => ({ side: 0, members: types.map(type => ({ type, foot: type !== tank, path: [], baseRange: 70, holder: { visible: true } })) });
const w = { ally: (a,b) => a === b };

test('an untagged infantry squad can use an infantry bunker, without overriding explicit restrictions', () => {
  const host = { side: 0, x: 10, y: 10, z: 2, structure: true, type: make('InfantryBunker', {
    Garrison_Category: 'Infantry', Num_Garrison_Slots: 1, Num_Garrison_Guns: 1
  }) };
  hostOf(host);
  assert.equal(canGarrison(w, group(barred), host), false, 'honor explicit mod role');
  assert.equal(canGarrison(w, group(tank), host), false, 'do not accept a vehicle');
  const squad = group(soldier, soldier);
  assert(canGarrison(w, squad, host));
  assert(putInside(w, squad, host));
  assert(squad.members.every(u => u.inside === host && !u.holder.visible));
  assert.equal(usedOf(host), 1);
  assert.equal(canGarrison(w, group(soldier), host), false, 'still honor capacity');
});
