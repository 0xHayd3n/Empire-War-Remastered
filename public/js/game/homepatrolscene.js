// Opt-in Endor vignette. It owns a renderer and a choreography clock, not a game.
import * as T from 'three';
import { db } from '../gamedata.js';
import { loadMap } from '../ted.js';
import { loadModel, lighting, updateBillboards } from '../model.js';
import { prepareSceneTextures } from '../dds.js';
import { AnimState, animName, loadALA, loopTime } from '../ala.js';
import { buildTerrain, heightAt } from './terrain.js';

const field = '_MP_LAND_ENDOR.TED';
const center = [2860, 3370];
const radius = 106;
const ring = 29;
const stopAt = 7.5;
const stopFor = 2.6;
const spread = [0, 0.92, -0.49, -0.69];

function sample(clock) {
  const t = ((clock % ring) + ring) % ring;
  const hold = Math.min(stopFor, Math.max(0, t - stopAt));
  const moved = (t - hold) / (ring - stopFor);
  const theta = moved * 2 * Math.PI + 0.2;
  const stopped = t >= stopAt && t <= stopAt + stopFor;
  return { theta, stopped, scan: stopped ? Math.sin((t - stopAt) / stopFor * Math.PI * 2) * 0.28 : 0 };
}

async function character(scene, type, trailer, phase) {
  const file = type?.str('Land_Model_Name');
  if (!file) throw Error('Patrol character is not installed');
  const [model, walk, idle] = await Promise.all([
    loadModel(file, { fresh: true }),
    loadALA(animName(file, 'WALKMOVE')),
    loadALA(animName(file, 'IDLE'))
  ]);
  if (!model || !walk || !idle) throw Error('Patrol model or native animation unavailable');
  const body = new T.Group();
  const scale = type.num('Scale_Factor', 1);
  body.scale.setScalar(scale);
  body.add(model.root);
  scene.add(body);
  const clips = [new AnimState(model, walk, { loop: true }), new AnimState(model, idle, { loop: true })];
  if (clips.some(c => !c.bound.some(({ t }) => t.trans || t.rot))) throw Error('Patrol clips did not bind to this character');
  return { body, model, clips, trailer, phase, tall: (model.drawBox.max.z - model.drawBox.min.z) * scale || 34 };
}

async function scenery(scene, map) {
  const interesting = map.objects.filter(o => /^props?(?:_|$)/i.test(o.type.tag) && o.type.str('Land_Model_Name') &&
    Math.hypot(o.pos[0] - center[0], o.pos[1] - center[1]) < 970 && /tree|rock|log|fern/i.test(o.type.name));
  const cost = o => Math.hypot(o.pos[0] - center[0], o.pos[1] - center[1]);
  interesting.sort((a, b) => cost(a) - cost(b));
  const files = [...new Set(interesting.map(o => o.type.str('Land_Model_Name')))].slice(0, 10);
  const models = new Map(await Promise.all(files.map(async file => [file, await loadModel(file).catch(() => null)])));
  for (const o of interesting.slice(0, 70)) {
    const model = models.get(o.type.str('Land_Model_Name'));
    if (!model) continue;
    const holder = new T.Group();
    holder.add(model.root.clone());
    holder.position.fromArray(o.pos);
    holder.rotation.set(...o.rot.map(a => T.MathUtils.degToRad(a)), 'ZYX');
    holder.rotateZ(Math.PI / 2);
    holder.scale.setScalar(o.scale * o.type.num('Scale_Factor', 1));
    scene.add(holder);
  }
}

export async function openPatrolScene(canvas, wanted) {
  const map = await loadMap(field, { survey: true, wanted });
  if (!wanted() || !map?.terrain) throw Error('Endor terrain unavailable');
  const stage = new T.Scene(), camera = new T.PerspectiveCamera(34, 1, 1, 2300);
  camera.up.set(0, 0, 1);
  stage.background = new T.Color('#27362d');
  const terrain = { ...map.terrain, paint: null, fog: null };
  let ground, gl;
  const drop = () => {
    const u = ground?.material.uniforms;
    u?.map.value.dispose();
    u?.bump.value.dispose();
    ground?.geometry.dispose();
    ground?.material.dispose();
    terrain.fog?.dispose();
    gl?.dispose();
    gl?.forceContextLoss();
  };
  let actors;
  try {
    gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
    gl.outputColorSpace = T.LinearSRGBColorSpace;
    ground = await buildTerrain(terrain, map, { isMirror: true, surveyExposure: true });
    if (!wanted()) throw Error('Preview closed');
    stage.add(ground);
    const lead = db.type('Darth_Vader'), trooper = db.type('Stormtrooper');
    const cast = await Promise.all([
      character(stage, lead, 0, 0),
      character(stage, trooper, 1.05, 0.24),
      character(stage, trooper, 1.45, 0.53),
      character(stage, trooper, 2.35, 0.72),
      scenery(stage, map)
    ]);
    actors = cast.slice(0, 4);
    await prepareSceneTextures(stage);
    if (!wanted()) throw Error('Preview closed');
  } catch (err) {
    drop();
    throw err;
  }
  const sun = new T.Vector3(-0.52, -0.64, 0.65).normalize(),
    fill = new T.Vector3(0.4, 0.8, 0.45).normalize(),
    fog = new T.Color('#27362d'),
    target = new T.Vector3(), projection = new T.Vector3(), tall = actors[0].tall;
  let width, height;
  const light = {
    sunDir: sun, sunColor: new T.Color(0.88, 0.79, 0.65), ambient: new T.Color(0.44, 0.47, 0.44),
    fillDir: fill, fillColor: new T.Color(0.34, 0.41, 0.47), fogTint: fog, fogRange: new T.Vector2(125, 1000)
  };
  const saved = Object.fromEntries(Object.keys(light).map(k => [k, lighting[k].value.clone()]));
  function draw(w, h, seconds, { still = false } = {}) {
    const dpr = Math.min(devicePixelRatio, 1.3, 1400 / w, 920 / h);
    const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
    if (width !== W || height !== H) {
      width = W;
      height = H;
      gl.setSize(W, H, false);
      // The left rail does not move. Frame the lead on the open right side,
      // and in the upper part of the shot when the rail stacks on a phone.
      const narrow = W / H < 0.9;
      camera.setViewOffset(W, H, W * (narrow ? -0.10 : -0.15), H * (narrow ? 0.131 : 0.02), W, H);
    }
    const lead = actors[0], narrow = camera.aspect < 0.9,
      patrol = sample(seconds), stand = still || patrol.stopped, states = [];
    for (let i = 0; i < actors.length; i++) {
      const { body, clips, trailer, phase } = actors[i];
      // Followers trail along the same path instead of running delayed clocks.
      // One stop/inspect beat freezes the whole formation, without collapsing it.
      const theta = patrol.theta - trailer * 2 * Math.PI / (ring - stopFor);
      const r = radius + tall * spread[i] * (narrow ? 0.62 : 1);
      const x = center[0] + Math.cos(theta) * r, y = center[1] + Math.sin(theta) * r;
      body.position.set(x, y, heightAt(terrain, x, y, true));
      body.rotation.z = theta + Math.PI + (i === 0 ? patrol.scan : 0);
      const clip = clips[stand ? 1 : 0];
      clip.time = ((still ? 0.16 : seconds * (patrol.stopped ? 0.7 : 0.92)) + phase) % loopTime(clip.anim);
      clip.step(0);
      states.push(clip === clips[1] ? 'stand' : 'walk');
    }
    const p = lead.body.position;
    target.set(p.x, p.y, p.z + tall * (narrow ? 0.67 : 0.59));
    // Lead the patrol from the front. Follow the course, not the brief scan,
    // so the avatar can look around without swinging the background camera.
    const angle = patrol.theta + Math.PI / 2,
      range = tall * (narrow ? 3.6 : 2.55);
    const x = target.x + Math.cos(angle) * range, y = target.y + Math.sin(angle) * range;
    camera.position.set(x, y, Math.max(p.z + tall * 0.82, heightAt(terrain, x, y) + tall * 0.43));
    camera.lookAt(target);
    camera.updateMatrixWorld();
    for (const { model } of actors) if (model.billboards.length) updateBillboards(model, camera);
    try {
      for (const [k, value] of Object.entries(light)) { saved[k].copy(lighting[k].value); lighting[k].value.copy(value); }
      gl.render(stage, camera);
    } finally {
      for (const [k, value] of Object.entries(saved)) lighting[k].value.copy(value);
    }
    if (gl.getContext().isContextLost() || !gl.info.render.triangles) throw Error('Patrol renderer unavailable');
    const head = projection.set(p.x, p.y, p.z + tall).project(camera),
      headY = (1 - head.y) / 2, headX = (1 + head.x) / 2,
      footY = (1 - projection.copy(p).project(camera).y) / 2;
    return {
      x: p.x, y: p.y, yaw: angle, facing: Math.cos(angle - (lead.body.rotation.z - Math.PI / 2)),
      stopped: patrol.stopped, states, actors: actors.length, framing: [headX, headY, footY - headY]
    };
  }
  return { draw, close: drop };
}
