import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { Shooter } from '../public/js/game/shooter.js';
import { SoldierRig } from '../public/js/game/soldierrig.js';
import { ROLL } from '../public/js/game/infantry-roll.js';

// The procedural full-body rig, as Universal land Battlefront presents it: the player's own soldier and the
// soldiers closest to the camera walk, run, aim and roll on their own skeleton, the first-person hand kit and
// the clips keep everything else, and a dodge roll is either the rig's dive roll or the old whole-body tumble.

const root = fileURLToPath(new URL('..', import.meta.url));
const source = file => readFileSync(root + file, 'utf8');

// A clip with no tracks leaves the skeleton in its rest pose, which is all the rig measures it in.
const clip = () => ({ tracks: [], frames: 2, duration: 1, fps: 30 });

// A flat battlefield: heightAt only needs the grid it samples.
const terrain = () => ({ size: 8, width: 8, height: 8, heights: new Float32Array(64) });

// A soldier model with the bones the rig drives, standing in a scene the way the land world draws one.
function model({ skeleton = true } = {}) {
  const scene = new THREE.Object3D(),
    holder = new THREE.Object3D();
  holder.position.set(40, 20, 6);
  holder.rotation.z = Math.PI / 2;
  scene.add(holder);
  const byName = new Map(),
    bones = [],
    bone = (name, parent, x = 0, y = 0, z = 0) => {
      const b = new THREE.Bone();
      b.name = name;
      b.position.set(x, y, z);
      if (parent) parent.add(b);
      byName.set(name, b);
      bones.push(b);
      return b;
    };
  if (skeleton) {
    const root = bone('ROOT', null);
    holder.add(root);
    const pelvis = bone('B_PELVIS', root, 0, 0, 11),
      chest = bone('B_CHEST', pelvis, 0, 0, 3);
    bone('B_HEAD', chest, 0, 0, 2.4);
    bone('B_CLAV_R', chest, 1.6, 0, 1.6);
    bone('B_CLAV_L', chest, -1.6, 0, 1.6);
    const upR = bone('B_BICEP_R', chest, 2.2, 0, 1.2),
      loR = bone('B_FARM_R', upR, 0, 0, -2.6),
      handR = bone('B_HAND_R', loR, 0, 0, -2.2),
      gun = bone('GUN', handR, 0, -0.4, -0.6);
    bone('MUZZLE', gun, 0, -2.2, -0.4);
    const upL = bone('B_BICEP_L', chest, -2.2, 0, 1.2),
      loL = bone('B_FARM_L', upL, 0, 0, -2.6);
    bone('B_HAND_L', loL, 0, 0, -2.2);
    for (const [side, sx] of [
      ['R', 1.1],
      ['L', -1.1]
    ]) {
      const thigh = bone('B_THIGH_' + side, pelvis, sx, 0, 0),
        calf = bone('B_CALF_' + side, thigh, 0, 0, -4.6);
      bone('B_FOOT_' + side, calf, 0, -0.2, -4.4);
    }
  }
  const inst = {
    bones,
    bone: n => byName.get(n) || null,
    synced: 0,
    syncFromBones() {
      this.synced++;
    }
  };
  const u = { inst, holder, x: 40, y: 20, z: 6, heading: 0, type: 'Test_Soldier', weapon: null, anim: null };
  return { scene, holder, inst, u, bones, byName };
}

const step = (R, u, I = {}) => {
  u.holder.position.set(u.x, u.y, u.z);
  u.holder.updateMatrixWorld(true);
  R.solve({
    dt: 1 / 60,
    yaw: 0,
    pitch: 0,
    heading: u.heading,
    crouch: false,
    sprint: false,
    ads: false,
    ready: false,
    air: false,
    fp: false,
    cam: null,
    aimPoint: null,
    move: null,
    roll: null,
    dip: 0,
    ground: () => 0,
    fadeTo: 1,
    ...I
  });
};

const fitted = (opts = {}) => {
  const m = model(opts),
    R = SoldierRig.fit(m.u, { idle: clip(), aim: clip(), height: 18 });
  return { ...m, R };
};

const shooter = (over = {}) =>
  Object.assign(Object.create(Shooter.prototype), {
    cfg: { view: 'third' },
    P: { dodge: false, dash: null, roll: null, h: 0, crouch: false, run: false, f: 0 },
    world: { time: 10, terrain: terrain() },
    body: null,
    big: false,
    melee: false,
    rig: null,
    rigFor: null,
    rigLive: false,
    dodgeAt: -9,
    ...over
  });

test('the rig declines a model it cannot drive instead of half-posing it', () => {
  const m = model(),
    aim = clip();
  assert.equal(SoldierRig.fit({ inst: null, holder: m.holder }, { idle: clip(), aim, height: 18 }), null, 'no instance');
  assert.equal(SoldierRig.fit({ inst: { bones: [] }, holder: m.holder }, { idle: clip(), aim, height: 18 }), null, 'no bone lookup');
  assert.equal(SoldierRig.fit({ inst: { bone: m.inst.bone }, holder: m.holder }, { idle: clip(), aim, height: 18 }), null, 'no bone list');
  assert.equal(SoldierRig.fit({ inst: m.inst }, { idle: clip(), aim, height: 18 }), null, 'no holder');
  assert.equal(SoldierRig.fit(m.u, { idle: clip(), aim: null, height: 18 }), null, 'no aiming clip');
  const bare = model({ skeleton: false });
  assert.equal(SoldierRig.fit(bare.u, { idle: clip(), aim, height: 18 }), null, 'no skeleton');
  // An armless model has the bones but not the chains the rig drives.
  const armless = model(),
    handR = armless.byName.get('B_HAND_R');
  handR.removeFromParent();
  assert.equal(SoldierRig.fit(armless.u, { idle: clip(), aim, height: 18 }), null, 'broken arm chain');
});

test('a fitted rig walks the skeleton and keeps the eye on the head', () => {
  const { R, u, bones } = fitted();
  assert.ok(R, 'rig fitted');
  const feet = ['B_FOOT_R', 'B_FOOT_L'].map(n => bones.find(b => b.name === n)),
    start = feet.map(b => b.getWorldPosition(new THREE.Vector3()));
  let moved = 0;
  for (let i = 0; i < 60; i++) {
    u.x += 6 / 60; // 6 units/s, a walk for an 18-unit soldier
    step(R, u);
    moved = R.w;
  }
  assert.equal(moved, 1, 'the rig has taken the body over');
  assert.equal(R.moveW > 0.5, true, 'walking');
  const now = feet.map(b => b.getWorldPosition(new THREE.Vector3()));
  assert.ok(now[0].distanceTo(start[0]) + now[1].distanceTo(start[1]) > 2, 'the feet step');
  assert.equal(R.eyeOk, true, 'the eye was found on the head');
  for (const b of bones)
    for (const v of [b.position, b.quaternion]) assert.ok(v.toArray().every(Number.isFinite), `${b.name} stays finite`);
});

test('a dodge roll is played on the skeleton with the view tilt, and settles back', () => {
  const { R, u } = fitted();
  step(R, u);
  const roll = { k: 0.5, x: 1, y: 0 };
  step(R, u, { roll });
  assert.ok(R.rollW > 0.5, 'the roll is in');
  assert.ok(R.camTilt.pitch < -0.1, 'the view dips with the dive');
  // Diving sideways tips the view over as well.
  step(R, u, { roll: { k: 0.5, x: 0, y: 1 } });
  assert.ok(Math.abs(R.camTilt.roll) > 0.05, 'a sideways dive banks the view');
  step(R, u, { roll: { k: 1, x: 1, y: 0 } });
  assert.equal(R.rollW, 0, 'the roll is out again');
  assert.ok(R.camTilt.roll === 0 && R.camTilt.pitch === 0, 'the view is level again');
  // A model that cannot be rigged leaves the roll to the clips; nothing here holds a roll it cannot play.
  assert.equal(SoldierRig.fit(model({ skeleton: false }).u, { idle: clip(), aim: clip(), height: 18 }), null);
});

test('disposing a rig twice leaves nothing of its props behind', () => {
  const { R } = fitted();
  R.dispose();
  R.dispose();
  assert.equal(R.props.size, 0);
});

test('the rig presents the roll only when it is driving the body', () => {
  const body = { heading: 0.4 };
  const rigged = shooter({ body, rig: { w: 1 }, rigFor: body });
  rigged.P.dodge = { x: 1, y: 0, t: ROLL.duration };
  rigged.beginRoll(body);
  assert.equal(rigged.P.roll, rigged.P.dodge, 'the roll is the player roll');
  assert.equal(rigged.P.dash, null, 'the whole-body tumble stands down');
  assert.equal(rigged.P.roll.heading, 0.4);
  assert.equal(rigged.dodgeAt, 10);

  // No rig: the scene's own roll presentation keeps its marker.
  const plain = shooter({ body });
  plain.P.dodge = { x: 0, y: 1, t: ROLL.duration };
  plain.beginRoll(body);
  assert.equal(plain.P.dash, plain.P.roll, 'the tumble is presented');

  // First person and melee are the clips' and the hand kit's, so the rig does not own the roll there.
  const first = shooter({ body, rig: { w: 1 }, rigFor: body, cfg: { view: 'first' } });
  first.P.dodge = { x: 1, y: 0, t: ROLL.duration };
  first.beginRoll(body);
  assert.equal(first.P.dash, first.P.roll, 'first person keeps the tumble');
  const melee = shooter({ body, rig: { w: 1 }, rigFor: body, melee: true });
  melee.P.dodge = { x: 1, y: 0, t: ROLL.duration };
  melee.beginRoll(body);
  assert.equal(melee.P.dash, melee.P.roll, 'melee keeps the tumble');
  // A rig that is still fading in does not own it yet.
  const fading = shooter({ body, rig: { w: 0.2 }, rigFor: body });
  fading.P.dodge = { x: 1, y: 0, t: ROLL.duration };
  fading.beginRoll(body);
  assert.equal(fading.P.dash, fading.P.roll, 'a fading rig does not own the roll');
});

test('the roll travels the same distance as before the rig', () => {
  const roll = source('/public/js/game/infantry-roll.js');
  assert.match(roll, /export const ROLL = \{ duration: 0\.5, distance: 0\.832, cooldown: 1\.4 \}/);
  const code = source('/public/js/game/shooter.js');
  assert.match(code, /const v = u\.speed \* ROLL\.distance \* Math\.min\(dt, P\.roll\.t\) \/ ROLL\.duration;/, 'travel unchanged');
  assert.match(code, /if \(\(P\.roll\.t -= dt\) <= 0\) P\.roll = P\.dash = null;/, 'the roll ends on its own clock');
});

test('the rig plays the throw, the rocket reload and a cell swap for the gun cooling', () => {
  const s = shooter({ gun: { kind: 'heat', heat: 0, hot: false, lastShot: -9, reloadAt: 0 }, throwAt: -9, rigM: null });
  assert.equal(s.rigMove(), null, 'nothing to play');
  s.throwAt = 10;
  assert.equal(s.rigMove().kind, 'throw');
  s.throwAt = -9;
  s.gun = { kind: 'ammo', reloadAt: 11, lastShot: -9 };
  const rocket = s.rigMove();
  assert.equal(rocket.kind, 'rocket');
  assert.ok(rocket.k >= 0 && rocket.k < 1, 'the reload starts from its first frame');
  s.gun = { kind: 'heat', heat: 1, hot: true, lastShot: 9 };
  s.rigM = null;
  assert.equal(s.rigMove().kind, 'cell');
});

test('the rig declines the bodies the clips and the hand kit own, and fades out of first person', () => {
  const body = model().u,
    idleRig = () => ({ w: 0, hideProps() {} });
  const fp = shooter({ body, rig: idleRig(), rigFor: body });
  assert.equal(fp.rigPose(body, true), false, 'first person');
  assert.equal(fp.rigLive, false);
  const off = shooter({ body, rig: idleRig(), rigFor: body, cfg: { view: 'third', rig: false } });
  assert.equal(off.rigPose(body, false), false, 'rig turned off');
  const mel = shooter({ body, rig: idleRig(), rigFor: body, melee: true });
  assert.equal(mel.rigPose(body, false), false, 'melee');
  const inside = shooter({ body });
  inside.body.inside = {};
  assert.equal(inside.rigPose(inside.body, false), false, 'inside a transport');
  const big = shooter({ body, big: true });
  assert.equal(big.rigPose(body, false), false, 'not on foot');
  const other = shooter({ body });
  assert.equal(other.rigPose(model().u, false), false, 'another soldier');

  // A rig still on the body when the view goes first person hands it back over a fade, then stays off.
  const live = fitted();
  for (let i = 0; i < 20; i++) step(live.R, live.u);
  assert.equal(live.R.w, 1, 'the rig has the body');
  const R = live.R,
    fading = shooter({
      body: live.u,
      rig: R,
      rigFor: live.u,
      eye: 18,
      yaw: 0,
      pitch: 0,
      dip: 0,
      realDt: 1 / 60,
      fire: false,
      zoom: false,
      nadeHeld: false,
      aim: { x: 0, y: 0, z: 0 },
      throwAt: -9,
      rigM: null,
      gun: { kind: 'heat', heat: 0, hot: false, lastShot: -9, reloadAt: 0 }
    });
  assert.equal(fading.rigPose(live.u, true), true, 'the rig plays its last frames');
  assert.ok(R.w > 0 && R.w < 1, 'on its way out');
  assert.equal(fading.rigLive, false, 'the camera never rides a rig in first person');
  for (let i = 0; i < 20; i++) fading.rigPose(live.u, true);
  assert.equal(R.w, 0, 'and then the clips have the body');
  assert.equal(fading.rigPose(live.u, true), false);
});

test('bot rigs are picked near the camera, driven, and dropped when the soldier dies', () => {
  const { R, u, bones } = fitted(),
    s = shooter({ body: { heading: 0 } });
  s.cfg = { view: 'third', rig: true };
  s.world.units = [u];
  s.heightOf = () => 18;
  s.meleeOf = () => false;
  s.aimOf = new Map();
  s.reloadOf = new Map();
  u.foot = true;
  u.speed = 60;
  u.z = 6;
  u.target = null;
  u.animKind = 'move';
  u.holder.visible = true;
  const cam = new THREE.PerspectiveCamera(70, 1.6, 1, 4000);
  cam.position.set(40, 20, 20);
  cam.lookAt(60, 20, 6);
  cam.updateMatrixWorld(true);
  s.botRigs = { live: new Map(), rigs: new WeakMap([[u, R]]), bad: new Set(), fired: new WeakMap(), at: 0, I: null, aim: { x: 0, y: 0, z: 0 } };

  s.pickBotRigs(cam);
  assert.equal(s.botRigs.live.get(u), R, 'in range, so the rig drives it');
  assert.equal(u.rigged, true, 'the world stops caching its clip pose');

  const foot = bones.find(b => b.name === 'B_FOOT_R'),
    was = foot.getWorldPosition(new THREE.Vector3());
  for (let i = 0; i < 40; i++) {
    u.x += 4 / 60;
    s.stepBotRigs(1 / 60, cam);
  }
  assert.ok(foot.getWorldPosition(new THREE.Vector3()).distanceTo(was) > 1, 'the bot steps');
  assert.equal(u.inst.synced > 30, true, 'its bones reach the model');

  u.dead = true;
  s.stepBotRigs(1 / 60, cam);
  assert.equal(s.botRigs.live.has(u), false, 'a dead soldier is let go');
  assert.equal(u.rigged, false);
  s.dropBotRigs();
  assert.equal(s.botRigs.live.size, 0);
});

test('a bot shoulders the rifle at its target and plays the reload move', () => {
  const { R, u } = fitted(),
    s = shooter();
  s.world.units = [u];
  s.world.time = 20;
  s.heightOf = () => 18;
  s.aimOf = new Map();
  s.reloadOf = new Map();
  s.botRigs = { live: new Map(), rigs: new WeakMap(), bad: new Set(), fired: new WeakMap(), at: 0, I: null, aim: { x: 0, y: 0, z: 0 } };
  u.animKind = 'attack';
  u.target = null;
  const I = s.botRigInput(u, R, 1 / 60);
  assert.equal(I.ready, false, 'no target, no rifle up');
  assert.equal(I.ads, false);
  assert.equal(I.aimPoint, null);
  assert.equal(I.move, null);
  assert.equal(I.fadeTo, 1);

  const target = { x: 80, y: 20, z: 6, kind: 'INFANTRY', dead: false };
  s.aimOf.set(u, { t: target, since: 0, at: 0 });
  s.botRigs.fired.set(u, 19.5);
  const aimed = s.botRigInput(u, R, 1 / 60);
  assert.equal(aimed.ready, true, 'it just fired, so the rifle is up');
  assert.equal(aimed.ads, true);
  assert.ok(Math.abs(aimed.yaw) < 1e-6, 'turned at it');
  assert.equal(Math.round(aimed.aimPoint.z * 10) / 10, 16.8, 'aimed at the body, not the feet');

  s.reloadOf.set(u, 22);
  assert.equal(s.botRigInput(u, R, 1 / 60).move.kind, 'rocket', 'a launcher reload is played');
});

test('the bot rig keeps the aim the AI decided and only turns the drawn body', () => {
  const { R, u } = fitted(),
    s = shooter();
  s.world.units = [u];
  s.meleeOf = () => false;
  u.foot = true;
  u.heading = 0;
  u.x = 40;
  u.y = 20;
  const I = { heading: 0, aimPoint: { x: 60, y: 20, z: 6 } };
  // Moving due north while facing east: the hips turn into the move, the chest keeps the aim.
  R.hipX = 40;
  R.hipY = 20 - 6;
  R.hipT = 0.15;
  u.y = 20 + 0.2;
  s.botHips(u, R, I, 0.016);
  assert.ok(Math.abs(R.hip) > 0.01, 'the hips turn into the move');
  assert.equal(u.heading, 0, 'the AI facing is untouched');
  assert.equal(I.heading, u.heading + R.hip, 'the rig is told the drawn heading');
  assert.equal(u.holder.rotation.z, u.heading + Math.PI / 2 + R.hip, 'only the drawn body turns');
});
