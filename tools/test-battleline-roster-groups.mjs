// Pure checks for the Battle line roster headings: order, merging, fallback.
import assert from 'node:assert/strict';
import test from 'node:test';
import { db, ObjType } from '../public/js/gamedata.js';
import { portraitClass } from '../public/js/game/portraitclass.js';
import { rosterGroupPlan } from '../public/js/game/battleline-roster-groups.js';
import { layoutSelectionPanels, layoutSpaceStackCards, slotClickSelection } from '../public/js/game/commandbargroups.js';
import { carouselPose } from '../public/js/game/battleline-carousel.js';

test('space stacks use exact type and owner, not portrait art or ability readiness', () => {
  const player = { id: 0 },
    ally = { id: 1 },
    type = { name: 'Scout' };
  const unit = (id, owner = player, t = type, cooldown = 0) => ({
    id,
    player: owner,
    type: t,
    abilities: [{ def: { kind: 'DEFEND' }, cooldown }]
  });
  const a = unit(1),
    b = unit(2, player, type, 5),
    c = unit(3, ally),
    d = unit(4, player, { name: 'Variant' }),
    held = unit(5);
  const units = [a, c, b, d, held];
  const hosts = new Map([[held, {}]]);
  const visible = layoutSpaceStackCards([...units, { ...a, dead: true }], hosts, 1).items.filter(Boolean);
  assert.deepEqual(
    visible.map(({ unit }) => unit),
    [a, c, d, held]
  );
  assert.deepEqual(slotClickSelection(visible[0]), [a, b]);
  assert.equal(visible[3].held, hosts.get(held));
  assert.equal(layoutSelectionPanels(units, hosts, 1).items.filter(Boolean).length, 5);
});

test('the carousel puts the widest, shallowest face at the center, with mirrored tangent and recession', () => {
  const center = carouselPose(0, 60, 250),
    left = carouselPose(-0.8, 60, 250),
    right = carouselPose(0.8, 60, 250);
  assert.equal(center.yaw, 0);
  assert.equal(center.scale, 1);
  assert.equal(left.yaw, -right.yaw);
  assert.equal(left.depth, right.depth);
  assert(right.depth < center.depth && right.scale < center.scale && right.yaw > 5 && right.yaw < 12);
  assert.match(right.transform, /translate3d\(0, 0, /, 'the lower edge does not wander vertically');
  assert.match(right.transform, /^perspective\(/);
  assert.doesNotMatch(right.transform, /rotateZ/);
});

test('same-role cards become one group in slot order, empty and build slots stay loose', () => {
  const groups = rosterGroupPlan(['infantry', null, 'tank', 'infantry', 'fighter', 'tank:1', 'fighter']);
  assert.deepEqual(
    groups.map(group => [group.key, group.label, group.slots]),
    [
      ['Infantry', 'Infantry', [0, 3]],
      ['Armor', 'Armor', [2, 5]],
      ['Fighters', 'Fighters', [4, 6]]
    ]
  );
  assert.deepEqual(
    groups.flatMap(group => group.slots).sort((a, b) => a - b),
    [0, 2, 3, 4, 5, 6]
  );
});

test('one heading covers every weight and mobility of a class', () => {
  const groups = rosterGroupPlan(['tank:3', 'walker', 'tracked', 'super', 'capital', 'bomber:1']);
  assert.deepEqual(
    groups.map(group => group.label),
    ['Armor', 'Capital ships', 'Bombers']
  );
  assert.deepEqual(
    groups.map(group => group.slots),
    [[0, 1, 2], [3, 4], [5]]
  );
});

test('an unclassified unit still groups under one fallback heading', () => {
  assert.deepEqual(rosterGroupPlan(['', 'mystery', null]), [{ key: 'Selected units', label: 'Selected units', slots: [0, 1] }]);
  assert.deepEqual(rosterGroupPlan([null, null]), []);
});

test('the mounted unit type decides the heading, not its icon or name', () => {
  const object = (tag, name, fields = {}) => {
    const t = new ObjType(tag, name);
    for (const [key, value] of Object.entries(fields)) t.props.set(key.toLowerCase(), [value]);
    db.types.set(name.toUpperCase(), t);
    return t;
  };
  const trooper = object('GroundInfantry', 'GroupTrooper', { MovementClass: 'Infantry' }),
    tank = object('GroundVehicle', 'GroupTank', {
      MovementClass: 'Tracked',
      Encyclopedia_Unit_Class: 'TEXT_ENCYCLOPEDIA_CLASS_MEDIUM_TANK'
    }),
    fighter = object('SpaceUnit', 'GroupFighter', { CategoryMask: 'FIGHTER', Ship_Class: 'Class_Fighter' });
  assert.deepEqual(
    [trooper, tank, fighter].map(type => portraitClass(type)),
    ['infantry', 'tank:2', 'fighter']
  );
  assert.deepEqual(
    rosterGroupPlan([trooper, null, fighter, tank].map(type => (type ? portraitClass(type) : null))).map(group => [
      group.label,
      group.slots
    ]),
    [
      ['Infantry', [0]],
      ['Fighters', [2]],
      ['Armor', [3]]
    ]
  );
});
