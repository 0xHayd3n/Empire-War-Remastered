import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene } from '../public/vendor/three/build/three.module.js';
import { db, ObjType } from '../public/js/gamedata.js';
import { World, Team, Player, resetEntityIds } from '../public/js/game/sim.js';
import { orderAttack } from '../public/js/game/orders.js';
import { BATTLE_PHYSICS_RULE, installBattlePhysics } from '../public/js/game/battle-physics.js';
import { loadWreckPhysics } from '../public/js/game/rapier-runtime.js';
import { seedSim } from '../public/js/game/simrandom.js';

function fixture(tag, name, props = {}) {
  const t = new ObjType(tag, name);
  for (const [key, value] of Object.entries(props)) t.props.set(key.toLowerCase(), [String(value)]);
  db.types.set(name.toUpperCase(), t);
  return t;
}
db.constants = fixture('Constants', 'Constants');
for (const name of ['Empire', 'Rebel', 'Neutral']) db.factions.set(name.toUpperCase(), fixture('Faction', name));
const fighter = fixture('SpaceUnit', 'FlightFixture', {
  Behavior: 'FIGHTER_LOCOMOTOR SELECTABLE', Max_Speed: 10, Min_Speed: 4, Max_Rate_Of_Turn: 3,
  Max_Lift: 3, Max_Rate_Of_Roll: 4, Bank_Turn_Angle: 40, Strafe_Distance: 480, Keep_Moving_In_Battle: 'yes',
  Tactical_Health: 50, Targeting_Max_Attack_Distance: 600, Projectile_Types: 'FixtureBolt', Fires_Forward: 'yes'
});
fixture('Projectile', 'FixtureBolt', { Max_Speed: 18, Projectile_Max_Flight_Distance: 620, Projectile_Damage: 3 });
const squad = fixture('Squadron', 'FixtureWing', { Squadron_Units: Array(4).fill(fighter.name).join(' ') });
const hull = fixture('SpaceUnit', 'FixtureHull', {
  Behavior: 'STARSHIP_LOCOMOTOR SELECTABLE', Space_Layer: 'Capital', Tactical_Health: 5000,
  Max_Speed: 2, Max_Rate_Of_Turn: 1
});
const R = await loadWreckPhysics();
assert(R, 'Rapier is required to score actual hull contact');
const noop = new Proxy({}, { get: () => () => {} });
const DT = 1 / 30;

function fly({ attack = true, fallback = false, rule = BATTLE_PHYSICS_RULE, edge = false, moving = false } = {}) {
  resetEntityIds();
  seedSim(47);
  const w = new World({ scene: new Scene(), fx: noop, audio: noop, map: { playMin: [-4000, -4000], playMax: [4000, 4000] } });
  w.modelOpts = { headless: true };
  w.artReady = () => true;
  w.fog = false;
  installBattlePhysics(w, R, 'space', rule);
  if (fallback) w.fighterDecisions.fitsKernel = () => false;
  const [empire, rebel] = ['Empire', 'Rebel'].map((name, i) => w.addPlayer(new Player(i, w.addTeam(new Team(i, name)), { human: true })));
  const wing = w.spawn(squad, empire, edge ? 2500 : -1100, 0, 0);
  const foe = attack ? w.spawn(hull, rebel, edge ? 3600 : 0, 0, Math.PI) : null;
  if (foe) {
    foe.radius = foe.hitRadius = foe.hitA = 240;
    foe.hitB = foe.hitC = 110;
    foe.hitZ = 0;
    if (moving) {
      foe.heading = Math.PI / 2;
      foe.setOrder({ kind: 'move', x: 0, y: 3000 });
    }
    assert.equal(orderAttack([wing], foe), 1);
  }
  let shots = 0, lateShots = 0;
  w.launch = () => { shots++; if (w.time > 5) lateShots++; return true; };
  const stats = wing.fighters.map(f => ({ f, start: [f.x, f.y, f.z], last: null, swept: 0, distance: Infinity, alt: [] }));
  for (let i = 0; i < 600; i++) {
    w.update(DT);
    for (const s of stats) {
      const { f } = s, dx = f.x - (foe?.x || 0), dy = f.y - (foe?.y || 0), a = Math.atan2(dy, dx);
      if (s.last !== null) s.swept += Math.atan2(Math.sin(a - s.last), Math.cos(a - s.last));
      s.last = a;
      s.distance = Math.min(s.distance, Math.hypot(dx, dy));
      if (i % 30 === 29) s.alt.push(f.z);
    }
  }
  return {
    impacts: w.ramImpacts.impacts, stops: w.ramImpacts.motionStops, health: stats.map(s => s.f.health), shots, lateShots,
    fighters: stats.map(({ f, start, swept, distance, alt }) => ({ start, swept, distance, alt, pose: [f.x, f.y, f.z, f.heading, f.roll] }))
  };
}

test('attack orders make repeated fighter passes instead of ramming the target', () => {
  const result = fly();
  assert.equal(result.impacts, 0, 'no collision damage during a normal attack');
  assert.equal(result.stops, 0, 'no collision arrests');
  assert(result.fighters.every(f => f.distance > 240), 'flight paths clear the target hull');
  assert(result.fighters.every(f => Math.abs(f.swept) > 2), 'everyone banks around the target rather than staying on one bearing');
  assert(result.lateShots > 0, 'still shooting on later passes');
  assert(fly({ rule: 6 }).impacts > 0, 'legacy saves and replays use their original flight rule');
});

test('pilot variation is repeatable and identical on packed and fallback decision paths', () => {
  const result = fly();
  assert.deepEqual(fly(), result);
  assert.deepEqual(fly({ fallback: true }), result);
  assert.equal(new Set(result.fighters.map(f => f.alt.join(','))).size, 4, 'each fighter flies a different altitude trace');
  const patrol = fly({ attack: false });
  assert(patrol.fighters.every(f => Math.hypot(f.pose[0] - f.start[0], f.pose[1] - f.start[1]) > 20), 'idle fighters keep flying');
  assert(patrol.fighters.every(f => {
    const late = f.alt.slice(-8);
    return Math.max(...late) - Math.min(...late) > 5;
  }), 'patrols keep their small individual climb and dip after settling');
});

test('moving targets still get repeated passes without contact', () => {
  const result = fly({ moving: true });
  assert.equal(result.impacts, 0);
  assert.equal(result.stops, 0);
  assert(result.fighters.every(f => f.distance > 240));
  assert(result.lateShots > 0);
});

test('a target near the map edge does not draw the attack into its hull', () => {
  const result = fly({ edge: true });
  assert.equal(result.impacts, 0);
  assert.equal(result.stops, 0);
  assert(result.fighters.every(f => f.distance > 240));
  assert(result.lateShots > 0);
});
