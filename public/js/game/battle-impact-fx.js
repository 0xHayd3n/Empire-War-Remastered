// Blast presentation shared by the land and space backends: a short shock ring plus a brief
// local light. Both are world-space, so nothing here depends on bloom, an HDR buffer, tone
// mapping or a renderer pass: the ring is ordinary additive geometry (the `basic` material
// family already draws it on the GPU path) and the light reuses the existing BlastField slots,
// which are already range-budgeted, fogged and cooled per frame.
//
// Cost is bounded twice: a fixed mesh pool caps how many rings can exist, and each frame spends
// the pool on the nearest, most visible blasts only. Nothing is allocated per blast after the
// pool has warmed up.
import {
  AdditiveBlending,
  Color,
  DataTexture,
  DoubleSide,
  Frustum,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NoColorSpace,
  RGBAFormat,
  RingGeometry,
  Sphere,
  UnsignedByteType
} from 'three';

// The setting is owned by gfx.js; this module only reads it.
export const impactFxOn = gfx => gfx?.battleImpactFx === true;

export const IMPACT_FX = {
  slots: 10, // pooled meshes: the hard ceiling on rings drawn in one frame
  events: 20, // queued blasts before the weakest one loses its place
  life: 0.46, // seconds of presentation time, so pausing the battle freezes the ring
  minRadius: 28, // a blast smaller than this is a puff, not a shock wave
  maxRadius: 1100,
  reach: 6000, // camera-relative budget: further away is not worth a slot
  near: 24, // the eye inside the blast sees no ring
  birth: 0.34, // ring radius at t=0, as a fraction of the blast radius
  peak: 0.62, // additive strength at t=0
  light: 0.33 // BlastField size per world unit of ring radius (it multiplies by 4.5 itself)
};

// Warm, never white: the ring adds light in a ratio the eye still reads as fire, so it cannot
// wash a hull to grey when several blasts overlap.
const TINT = [1, 0.62, 0.3];

// Planar falloff for the annulus: the geometry covers 0.62-1.0 of the radius, so the profile is
// centred at 0.81 and dies at both edges. No canvas, so the module also runs headless.
function ringTexture(size = 96) {
  const data = new Uint8Array(size * size * 4),
    centre = 0.81,
    half = 0.19;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1,
        v = ((y + 0.5) / size) * 2 - 1,
        t = Math.max(0, 1 - Math.abs(Math.hypot(u, v) - centre) / half),
        i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * t * t * (3 - 2 * t));
    }
  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class BattleImpactFx {
  events = [];
  pool = [];
  shown = 0;
  geometry = null;
  texture = null;
  frustum = new Frustum();
  clip = new Matrix4();
  sphere = new Sphere();
  visible = [];

  constructor(scene, opts = {}) {
    this.scene = scene || null;
    this.cfg = { ...IMPACT_FX, ...opts };
  }

  // One qualifying blast. `radius` is the wanted ring radius in world units, so each backend
  // passes its own authored reach. `field` is the shared BlastField, and is passed only when the
  // caller has no light of its own for this blast, so a single blast never lights twice.
  blast(x, y, z, radius, { big = false, field = null } = {}) {
    if (![x, y, z, radius].every(Number.isFinite)) return false;
    const c = this.cfg,
      r = Math.min(c.maxRadius, radius);
    if (!(r >= c.minRadius)) return false;
    if (this.events.length >= c.events && !this.makeRoom(r)) return false;
    this.events.push({ x, y, z, r, age: 0, life: c.life, power: 1, score: 0 });
    if (field) field.emit(x, y, z, r * c.light, big);
    return true;
  }

  // Full queue: the strongest remaining blast keeps its place, the weakest loses it.
  makeRoom(radius) {
    const ev = this.events;
    let weak = 0,
      weakest = Infinity;
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i],
        left = e.r * (1 - e.age / e.life);
      if (left < weakest) {
        weakest = left;
        weak = i;
      }
    }
    if (weakest >= radius) return false;
    ev.splice(weak, 1);
    return true;
  }

  // Presentation step: age, drop, then spend the pool on what the camera can actually see.
  // `world.viewFogged` is the same concealment the blast light already honours.
  frame(dt, camera, world) {
    const c = this.cfg,
      ev = this.events;
    let n = 0;
    for (const e of ev) {
      e.age += dt;
      if (e.age < e.life) ev[n++] = e;
    }
    ev.length = n;
    if (!camera || !ev.length) {
      this.hide(0);
      return 0;
    }
    const out = this.visible,
      eye = camera.position;
    out.length = 0;
    this.frustum.setFromProjectionMatrix(this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const reach2 = c.reach * c.reach,
      near2 = c.near * c.near;
    for (const e of ev) {
      const d2 = this.sphere.center.set(e.x, e.y, e.z).distanceToSquared(eye);
      if (d2 > reach2 || d2 < near2) continue;
      if (world?.viewFogged?.(e.x, e.y)) continue;
      this.sphere.radius = e.r;
      if (!this.frustum.intersectsSphere(this.sphere)) continue;
      e.power = 1 - e.age / e.life;
      e.score = (e.power * e.r * e.r) / Math.max(1, d2);
      out.push(e);
    }
    out.sort((a, b) => b.score - a.score);
    const shown = Math.min(out.length, c.slots);
    this.place(out, shown);
    this.hide(shown);
    return shown;
  }

  place(list, count) {
    const c = this.cfg;
    for (let i = 0; i < count; i++) {
      const e = list[i],
        m = this.pool[i] || this.mesh(),
        k = e.age / e.life,
        grow = c.birth + (1 - c.birth) * (1 - (1 - k) * (1 - k));
      m.visible = true;
      m.position.set(e.x, e.y, e.z);
      m.scale.setScalar(e.r * grow);
      // Land batches freeze the scene world matrices before the main draw.
      m.updateMatrixWorld(true);
      m.material.opacity = c.peak * e.power * (0.4 + 0.6 * e.power);
    }
  }

  hide(from = 0) {
    for (let i = from; i < this.pool.length; i++) this.pool[i].visible = false;
    this.shown = from;
  }

  mesh() {
    this.geometry ||= new RingGeometry(0.62, 1, 48, 1);
    this.texture ||= ringTexture();
    const material = new MeshBasicMaterial({
      map: this.texture,
      color: new Color(TINT[0], TINT[1], TINT[2]),
      transparent: true,
      blending: AdditiveBlending,
      depthTest: true,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false
    });
    const m = new Mesh(this.geometry, material);
    // The event already passed a world-space sphere test this frame, so a second cull on the
    // (shared, unscaled) geometry would only cost time.
    m.frustumCulled = false;
    m.visible = false;
    m.matrixAutoUpdate = true;
    m.name = 'battle-impact-ring';
    this.scene?.add(m);
    this.pool.push(m);
    return m;
  }

  // Back to a pristine pool: nothing attached, nothing queued, nothing uploaded.
  clear() {
    for (const m of this.pool) {
      m.visible = false;
      this.scene?.remove(m);
      m.material?.dispose();
    }
    this.pool.length = 0;
    this.geometry?.dispose();
    this.texture?.dispose();
    this.geometry = this.texture = null;
    this.events.length = 0;
    this.visible.length = 0;
    this.shown = 0;
  }
}
