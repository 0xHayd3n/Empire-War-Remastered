import test from 'node:test';
import assert from 'node:assert/strict';
import { Shooter } from '../public/js/game/shooter.js';
import { SkyBattle } from '../public/js/game/skybattle.js';
import { seedSim, simRandom, simRandomState } from '../public/js/game/simrandom.js';

test('overhead combat has its own random stream and resumes the ground stream for impacts', () => {
  const sky = Object.create(SkyBattle.prototype);
  seedSim(11);
  const first = simRandom();
  seedSim(22);
  const second = simRandom();
  seedSim(11);
  sky.isolated(() => {
    seedSim(22);
    sky.outside(() => assert.equal(simRandom(), first));
    assert.equal(simRandom(), second);
  });
  const nextGround = simRandomState();
  seedSim(11);
  simRandom();
  assert.deepEqual(simRandomState(), nextGround);
});

test('only the land authority applies an overhead strike and draws its crater', () => {
  const damage = [], craters = [];
  const shooter = Object.assign(Object.create(Shooter.prototype), {
    world: { hurt: (...args) => damage.push(args), viewFogged: () => false },
    game: { scars: { apply: (...args) => (craters.push(args), true) } },
    feed: []
  });
  const unit = {};
  shooter.netClient = true;
  shooter.airHurt(unit, 12, 1, 'Fighter', null);
  assert.equal(shooter.digCrater(10, 12, 18, 4), false);
  assert.deepEqual([damage, craters], [[], []]);
  shooter.netClient = false;
  shooter.airHurt({ structure: true }, 12, 1, 'Fighter', null);
  shooter.airHurt({ flies: true }, 12, 1, 'Fighter', null);
  shooter.airHurt(unit, 12, 1, 'Fighter', null);
  assert.deepEqual(damage, [[unit, 12, null, '', null]]);
  assert.equal(shooter.digCrater(10, 12, 18, 4), true);
  assert.deepEqual(craters, [[10, 12, { radius: 18, depth: 4 }, false]]);
});
