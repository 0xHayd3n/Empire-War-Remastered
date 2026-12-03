// Disposable Abregado Rae visual study. Loaded only by tools/abregado-graphics-demo.cjs.
import * as T from 'three';
import { gfx } from '../gfx.js';
import { lighting } from '../model.js';
import { dominantDisk } from './planetdisk.js';

const cinematic = {
  battleRealism: 'custom', battleAtmosphere: 'atmospheric', battleMaterialResponse: true,
  battleImpactFx: true, hullBlastLight: true, planetAir: 0.95, closeHullShadows: false
};
const map = '_space_planet_abregadorae_01.ted';
const wakeLimit = 64;

// Same batched, depth-tested GPU/GL quad family as the native beam sprites. The texture
// supplies a narrow, fading core rather than using another material family or draw per ship.
function wakeTexture() {
  const w = 32, h = 64, pixels = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const t = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = 2 * x / (w - 1) - 1, width = 0.27 + 0.43 * t;
      const core = Math.exp(-6 * (u / width) ** 2), fade = t ** 1.6 * Math.min(1, (1 - t) * 10);
      pixels[(y * w + x) * 4] = Math.round(255 * fade * core);
    }
  }
  const texture = new T.DataTexture(pixels, w, h);
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function wakes(batch, world, camera) {
  batch.begin();
  for (const u of world.units) {
    if (batch.count === wakeLimit) break;
    if (u.dead || u.hyper || !u.obj?.visible || !u.isMobile || u.speed <= 0 || !u.engineAlive()) continue;
    if ((u.x - camera.position.x) ** 2 + (u.y - camera.position.y) ** 2 > 6500 ** 2) continue;
    const c = Math.cos(u.heading), s = Math.sin(u.heading), z = u.z || 0;
    const thrust = Math.min(1, u.speed / Math.max(1, u.maxSpeed || u.speed));
    if (u.isFighter) {
      const rear = Math.max(6, u.visualRadius * 0.75);
      const len = 35 + thrust * 88;
      batch.add(u.x - c * (rear + len), u.y - s * (rear + len), z,
        u.x - c * rear, u.y - s * rear, z, 3.5, 0.09, 0.26, 0.62);
      continue;
    }
    const ro = u.roll || 0, cro = Math.cos(ro), sro = Math.sin(ro);
    for (let i = 0; i < Math.min(5, u.engineGlows.length); i++) {
      const engine = u.engineGlows[i];
      if (engine.hp && !engine.hp.alive) continue;
      const l = engine.local, ly = l.y * cro + l.z * sro;
      const x = u.x + c * l.x - s * ly, y = u.y + s * l.x + c * ly, zz = z + l.z * cro - l.y * sro;
      const len = Math.min(142, Math.max(32, u.visualRadius * (0.18 + 0.10 * thrust)));
      batch.add(x - c * len, y - s * len, zz, x, y, zz, Math.min(24, u.visualRadius * 0.048), 0.12, 0.36, 0.85);
    }
  }
  batch.end();
}

function planetComposition(view) {
  const disk = dominantDisk(view.scene);
  if (!disk) return null;
  const { mesh, sphere } = disk, cam = view.camera, uniforms = mesh.material.uniforms;
  const atmosphere = uniforms.atmosphere.value;
  const old = { position: mesh.position.clone(), scale: mesh.scale.clone(), atmosphere: atmosphere.clone(), sun: uniforms.sunDir };
  const sun = new T.Vector3(-0.52, 0.82, -0.37).applyQuaternion(cam.quaternion).normalize();
  // Frame a larger horizon behind the playable fleet once. It remains a world-space object
  // while panning/zooming and uses the mounted planet textures, not a painted screen overlay.
  const dist = Math.min(cam.far * 0.72, Math.max(8500, sphere.center.distanceTo(cam.position)));
  const place = new T.Vector3(0.58, -1.04, 0).unproject(cam).sub(cam.position).normalize().multiplyScalar(dist).add(cam.position);
  const size = dist * Math.tan(T.MathUtils.degToRad(cam.fov * 0.5)) * 1.13;
  const scale = old.scale.clone().multiplyScalar(T.MathUtils.clamp(size / sphere.radius, 0.55, 3.5));
  const centerOffset = mesh.geometry.boundingSphere.center.clone().multiply(scale).applyQuaternion(mesh.quaternion);
  const position = mesh.parent.worldToLocal(place).sub(centerOffset);
  return {
    sun,
    apply() {
      mesh.position.copy(position);
      mesh.scale.copy(scale);
      atmosphere.set(0.28, 0.57, 1, Math.max(0.75, old.atmosphere.w));
      uniforms.sunDir = { value: sun };
      mesh.updateWorldMatrix(true, false);
      view.planetLight = null;
    },
    restore() {
      mesh.position.copy(old.position);
      mesh.scale.copy(old.scale);
      atmosphere.copy(old.atmosphere);
      uniforms.sunDir = old.sun;
      mesh.updateWorldMatrix(true, false);
      view.planetLight = null;
    }
  };
}

export function installAbregadoDemo(game) {
  const view = game.renderer, world = game.world;
  if (game.setup.mapFile.toLowerCase() !== map || game.mirror || !view.bolts) throw Error('Expected a direct stock Abregado Rae battle');
  const texture = wakeTexture(), wake = new view.bolts.constructor(wakeLimit, texture);
  wake.mesh.visible = false;
  wake.mesh.renderOrder = 5.5;
  view.scene.add(wake.mesh);
  let enabled = false, planet = null, disposed = false, active = false;
  const shouldUse = () => enabled && game.world === world && !world.attract;
  const previous = Object.keys(cinematic).map(k => [k, gfx[k]]);
  const colors = [lighting.sunColor.value, lighting.sunSpecular.value, lighting.fillColor.value, lighting.ambient.value, lighting.sunDir.value];
  const saved = colors.map(c => c.clone());
  const warmth = new T.Color(1.44, 1.25, 1.11), gloss = new T.Color(1.25, 1.14, 1.00);
  const scoped = fn => {
    if (active) return fn();
    active = true;
    for (const row of previous) row[1] = gfx[row[0]];
    const fx = globalThis.extraFx;
    Object.assign(gfx, cinematic);
    globalThis.extraFx = true;
    try { return fn(); }
    finally {
      for (const [key, value] of previous) gfx[key] = value;
      globalThis.extraFx = fx;
      active = false;
    }
  };
  const render = view.render, draw = view.draw, explosion = view.explosion;
  view.render = function (w, ...args) {
    return w === world && shouldUse() ? scoped(() => render.call(this, w, ...args)) : render.call(this, w, ...args);
  };
  view.draw = function (w, target, dt) {
    if (w !== world || !shouldUse()) return draw.call(this, w, target, dt);
    return scoped(() => {
      wakes(wake, w, this.camera);
      wake.mesh.visible = true;
      colors.forEach((c, i) => saved[i].copy(c));
      // The same sun rakes the hulls and lights the planetary limb. Cool fill keeps the
      // opposite side legible; mounted markings and team colors are left alone.
      colors[0].multiply(warmth);
      colors[1].multiply(gloss);
      colors[2].setRGB(0.17, 0.27, 0.49);
      colors[3].setRGB(0.20, 0.25, 0.38);
      if (planet) colors[4].copy(planet.sun);
      try { return draw.call(this, w, target, dt); }
      finally {
        colors.forEach((c, i) => c.copy(saved[i]));
        wake.mesh.visible = false;
      }
    });
  };
  view.explosion = function (...args) {
    return shouldUse() ? scoped(() => explosion.apply(this, args)) : explosion.apply(this, args);
  };
  return {
    get enabled() { return enabled; },
    setEnabled(on) {
      on = !!on;
      if (enabled === on) return;
      if (on && disposed) throw Error('Abregado comparison has been disposed');
      if (on) {
        planet ||= planetComposition(view);
        planet?.apply();
      } else {
        planet?.restore();
        if (!gfx.battleImpactFx) view.impactFx?.clear();
      }
      enabled = on;
    },
    dispose() {
      if (disposed) return;
      this.setEnabled(false);
      disposed = true;
      view.render = render;
      view.draw = draw;
      view.explosion = explosion;
      wake.mesh.removeFromParent();
      wake.mesh.material.dispose();
      wake.mesh.geometry.dispose();
      texture.dispose();
    }
  };
}
