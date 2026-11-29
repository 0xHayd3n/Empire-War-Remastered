// A common optical frame for the first frame and the finished field. All sizes
// here refer to the physical body, not a TED extent, atmosphere, ring or orbit.
import * as T from 'three';

export const facing = new T.Vector3(0.24, -0.92, 0.77).normalize();
export const east = new T.Vector3(-facing.y, facing.x, 0).normalize();
export const north = new T.Vector3().crossVectors(facing, east);
// Keep this breakpoint with the orbital wings in surface-command.css.
export const hasOrbitWings = (w, h) => w >= 850 || (w >= 620 && w / h >= 1.3);
export function orbitRadius(w, h) {
  return Math.min(0.38 * h, (hasOrbitWings(w, h) ? 0.255 : 0.45) * w);
}
export function aimOrbit(eye, center, radius, width, height) {
  eye.aspect = width / height;
  const half = Math.tan(T.MathUtils.degToRad(eye.fov / 2));
  const size = (2 * orbitRadius(width, height)) / height; // diameter, as a fraction of viewport height
  const distance = radius * Math.hypot(1, 1 / (size * half));
  eye.near = Math.max(radius * 0.002, distance - radius * 3);
  eye.far = distance + radius * 8;
  eye.up.set(0, 0, 1);
  eye.position.copy(center).addScaledVector(facing, distance);
  eye.lookAt(center);
  eye.updateProjectionMatrix();
  eye.updateMatrixWorld();
  return distance;
}

export function orbitalBody(inst) {
  const root = inst.root.clone(true);
  root.visible = true;
  root.position.set(0, 0, 0);
  root.scale.setScalar(1);
  root.updateMatrix();
  root.updateMatrixWorld(true);
  let shell = null,
    best = -1;
  const sphere = new T.Sphere(),
    size = new T.Vector3();
  root.traverseVisible(m => {
    if (!m.isMesh || m.material.userData.additive || !m.material.visible) return;
    if (!m.material.userData.planet && (m.material.transparent || m.material.depthWrite === false)) return;
    const g = m.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    g.boundingBox.getSize(size);
    const largest = Math.max(size.x, size.y, size.z);
    if (!largest || Math.min(size.x, size.y, size.z) < largest * 0.08) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const s = g.boundingSphere.clone().applyMatrix4(m.matrixWorld),
      priority = m.material.userData.planet ? 2 : 1;
    if (priority > best || (priority === best && s.radius > sphere.radius)) {
      shell = m;
      best = priority;
      sphere.copy(s);
    }
  });
  if (!shell) {
    sphere.center.copy(inst.box.getCenter(size)).applyQuaternion(root.quaternion);
    sphere.radius = Math.max(...inst.box.getSize(size).toArray()) * 0.5;
  }
  const radius = Math.max(1e-5, sphere.radius);
  root.scale.setScalar(1 / radius);
  root.position.copy(sphere.center).multiplyScalar(-1 / radius);
  root.updateMatrix();
  root.updateMatrixWorld(true);
  return { root, shell, center: sphere.center, radius };
}

export function distantSky(renderer, galaxy, eye) {
  const s = galaxy.surfaceCommand;
  eye.copy(s?.active ? s.opening.approach(galaxy, 1) : galaxy.camera, false);
  eye.near = 10;
  eye.far = 100000;
  eye.updateProjectionMatrix();
  eye.updateMatrixWorld();
  for (const layer of [galaxy.backgroundScene, galaxy.midgroundScene])
    if (layer?.children.length) {
      renderer.render(layer, eye);
      renderer.clearDepth();
    }
}

// No placeholder texture, private asset copy or replacement renderer: the
// campaign has already mounted this world's model before it accepts input.
export class OpeningOrbit {
  constructor() {
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(48);
    this.sky = new T.PerspectiveCamera();
    this.center = new T.Vector3();
    this.world = new T.Vector3();
    this.destination = new T.PerspectiveCamera(48);
    this.flight = new T.PerspectiveCamera();
  }
  prepare(game) {
    const inst = game.planetViews[game.view.planet]?.inst;
    if (inst !== this.source) {
      this.clear();
      this.source = inst;
      if (inst) {
        this.model = orbitalBody(inst);
        this.scene.add(this.model.root);
      }
    }
  }
  // Keep the game's zoom clock, pan, orientation and the surrounding galaxy on
  // the approach. Ease its optical endpoint onto the *solid* selected model,
  // so the last flight frame and the first isolated orbit have the same disk.
  approach(game, progress) {
    this.prepare(game);
    const eye = this.flight.copy(game.camera, false),
      m = this.model;
    if (!m) return eye;
    const scale = this.source.root.scale.x;
    this.world.copy(m.center).multiplyScalar(scale).add(this.source.root.position);
    aimOrbit(this.destination, this.world, m.radius * scale, innerWidth, innerHeight);
    // On departure the native mesh has not been spun. Orbit its camera by the
    // inverse display angle instead of snapping its continents back to start.
    const angle = game.surfaceCommand?.turn || 0;
    if (angle) {
      this.destination.position.sub(this.world).applyAxisAngle(this.destination.up, -angle).add(this.world);
      this.destination.lookAt(this.world);
    }
    const t = T.MathUtils.smoothstep(progress, 0.12, 1);
    eye.position.lerp(this.destination.position, t);
    eye.quaternion.slerp(this.destination.quaternion, t);
    eye.fov = T.MathUtils.lerp(game.camera.fov, this.destination.fov, t);
    eye.near = Math.min(eye.near, this.destination.near);
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld();
    return eye;
  }
  render(renderer, game, angle = 0, air = null) {
    this.prepare(game);
    this.scene.rotation.z = angle;
    aimOrbit(this.camera, this.center, 1, innerWidth, innerHeight);
    const auto = renderer.autoClear;
    try {
      renderer.autoClear = false;
      renderer.clear();
      distantSky(renderer, game, this.sky);
      renderer.render(this.scene, this.camera);
      if (this.model) air?.render(renderer, this.camera, this.center, 1);
    } finally {
      renderer.autoClear = auto;
    }
  }
  clear() {
    this.source = null;
    this.model = null;
    this.scene.clear();
  }
}
