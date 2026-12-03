import * as THREE from 'three';
import { db } from '../gamedata.js';
import { lighting, loadModel } from '../model.js';
import { spaceBattleType } from './invasion.js';
import { east, north, facing } from './surface-orbit.js';

// In planet radii, not UI pixels. Each manifest has a short patrol about the
// upper-left limb. A wingman, when present, is a second reported record, not
// a copy of the flagship. Nothing here issues orders or exposes extra ships.
function candidates(units) {
  const ships = [];
  for (const record of units) {
    if (!record || record.dead || record.structure) continue;
    const type = spaceBattleType(record),
      file =
        type?.str('Space_Model_Name') ||
        type
          ?.list('Squadron_Units')
          .map(n => db.type(n)?.str('Space_Model_Name'))
          .find(Boolean);
    if (file) ships.push({ file, power: type.num('AI_Combat_Power', 0) });
  }
  return ships.sort((a, b) => b.power - a.power).slice(0, 2);
}

export class SurfaceAir {
  constructor() {
    this.scene = new THREE.Scene();
    this.hulls = new Map();
    this.revision = 0;
    this.phase = 0;
    this.savedAmbient = new THREE.Color();
    this.savedSun = new THREE.Vector3();
    this.keyLight = north.clone().add(facing).normalize();
  }
  sync(rows, playerColor) {
    const live = new Set();
    for (const row of rows) {
      if (row.kind !== 'fleet') continue;
      const color = new THREE.Color(...(row.readOnly ? [0.7, 0.7, 0.7] : playerColor));
      candidates(row.units).forEach(({ file }, wing) => {
        const key = row.slot * 2 + wing,
          stamp = file + ':' + color.getHex();
        live.add(key);
        const prev = this.hulls.get(key);
        if (prev?.stamp === stamp) return;
        prev?.root.removeFromParent();
        const item = { stamp, slot: row.slot, wing, root: new THREE.Group() };
        this.hulls.set(key, item);
        this.revision++;
        loadModel(file, { teamColor: color })
          .then(inst => {
            if (!inst || this.hulls.get(key) !== item || inst.box.isEmpty()) return;
            const extent = inst.box.getSize(new THREE.Vector3()).length();
            if (!(extent > 0 && Number.isFinite(extent))) return;
            inst.root.position.sub(inst.box.getCenter(new THREE.Vector3()));
            item.root.add(inst.root);
            item.root.scale.setScalar((wing ? 0.14 : 0.21) / extent);
            this.scene.add(item.root);
            this.revision++;
          })
          .catch(() => {});
      });
    }
    for (const [key, item] of this.hulls)
      if (!live.has(key)) {
        item.root.removeFromParent();
        this.hulls.delete(key);
        this.revision++;
      }
  }
  render(renderer, camera, center, radius) {
    if (!this.scene.children.length) return;
    this.scene.position.copy(center);
    this.scene.scale.setScalar(radius);
    for (const { slot, wing, root } of this.hulls.values()) {
      const t = this.phase + slot * 1.7,
        a = THREE.MathUtils.degToRad(117 + slot * 13.5 + wing * 3 + 3.5 * Math.sin(t)),
        distance = 1.14 + wing * 0.13 + 0.016 * Math.cos(t);
      root.position
        .copy(east)
        .multiplyScalar(Math.cos(a) * distance)
        .addScaledVector(north, Math.sin(a) * distance)
        .addScaledVector(facing, 0.1 + 0.035 * Math.cos(t));
      root.rotation.set(0.08 * Math.sin(t), 0.15, a + 0.45, 'ZYX');
    }
    // Share the planet camera and depth buffer, not the rotating surface mesh.
    // Don't light these tiny silhouettes as though they were on the TED's
    // night side. Keep the mounted material and livery; lift the fill in space.
    const ambient = lighting.ambient.value,
      sun = lighting.sunDir.value;
    this.savedAmbient.copy(ambient);
    this.savedSun.copy(sun);
    try {
      ambient.setRGB(0.68, 0.68, 0.71);
      sun.copy(this.keyLight);
      renderer.render(this.scene, camera);
    } finally {
      ambient.copy(this.savedAmbient);
      sun.copy(this.savedSun);
    }
  }
  clear() {
    this.hulls.clear();
    this.scene.clear();
    this.phase = 0;
    this.revision++;
  }
}
