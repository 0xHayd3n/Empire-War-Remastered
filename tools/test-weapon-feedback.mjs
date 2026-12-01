import assert from 'node:assert/strict';
import { test } from 'node:test';
import { weaponFireSound } from '../public/js/game/weaponswap.js';
import { ShotModels } from '../public/js/game/shotmodels.js';
import { World } from '../public/js/game/sim.js';

const type = (fire, projectiles = []) => ({ str: k => k === 'SFXEvent_Fire' ? fire : '', list: () => projectiles });
test('single-projectile weapons do not lose their authored sound when the holder has none', () => {
  const proj = type('Torpedo_Launch');
  assert.equal(weaponFireSound(type('', ['Torpedo']), { proj }), 'Torpedo_Launch');
  assert.equal(weaponFireSound(type('Ship_Fire'), { proj }), 'Ship_Fire');
  assert.equal(weaponFireSound(type('Ship_Fire'), { proj, fireSfx: 'Hardpoint_Fire' }), 'Hardpoint_Fire');
  assert.equal(weaponFireSound(type('Ship_Fire', ['Laser', 'Torpedo']), { proj }), 'Torpedo_Launch');
  assert.equal(weaponFireSound(type(''), { proj: type('') }), '');
});

test('an in-flight projectile can attach its authored particle model after the cold load', () => {
  const shot = { fxs: null }, look = { parts: [], proxies: [{ name: 'Missile_Exhaust' }] }, mounted = [{ release() {} }];
  const models = new ShotModels(null);
  let starts = 0;
  const start = (p, artwork) => { assert.equal(p, shot); assert.equal(artwork, look); starts++; return mounted; };
  models.attachFx(shot, null, start);
  assert.equal(shot.fxs, null, 'pending art must not permanently mark the shot as effectless');
  models.attachFx(shot, look, start);
  models.attachFx(shot, look, start);
  assert.equal(shot.fxs, mounted);
  assert.equal(starts, 1);
});

test('ordinary space strikes request the mounted impact cue once, at the actual contact', () => {
  const contact = { id: 1 }, owner = { id: 2 }, sounds = [], damage = [], splash = [];
  const w = Object.assign(Object.create(World.prototype), {
    _hitters: [contact], strikeAlong: 0.25,
    audible: () => true, audio: { play: (...args) => sounds.push(args) },
    damage: (...args) => damage.push(args), areaDamage: (...args) => splash.push(args)
  });
  const p = {
    def: { str: tag => tag === 'Projectile_SFXEvent_Detonate_Reduced_By_Armor' ? ' Detonate ' : '', bool: () => false },
    x: 8, y: 12, z: 16, damage: 5, blastRange: 4, blastDamage: 3, mult: 1, owner,
    end: 'expiry', reach: 100
  };
  w.shotStruck(p, 0, 0, 0, 0);
  assert.equal(damage.length, 1);
  assert.equal(splash.length, 1);
  assert.equal(w.shotFliesOn(p, false), false);
  assert.deepEqual(sounds, [['Detonate', 2, 3]]);
  w.audible = () => false;
  w.shotStruck(p, 0, 0, 0, 0);
  assert.equal(damage.length, 2, 'fog suppresses sound, not damage');
  assert.equal(sounds.length, 1);
});

test('ordinary space misses only request audio when the projectile actually detonates at range', () => {
  const sounds = [], effects = [];
  const w = Object.assign(Object.create(World.prototype), {
    audible: () => true,
    audio: { play: (...args) => sounds.push(args) }, fx: { hit: (...args) => effects.push(args) }
  });
  const p = { def: { str: () => 'Impact' }, x: 3, y: 8, z: 5, reach: 12 };
  assert.equal(w.shotFliesOn(p, false), false);
  assert.equal(sounds.length, 0);
  assert.equal(w.shotFliesOn({ ...p, end: 'Falloff' }, false), false);
  assert.equal(effects.length, 1);
  assert.deepEqual(sounds, [['Impact', 3, 8]]);
});
