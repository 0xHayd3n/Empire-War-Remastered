// Blast smoke volume: a presentation-only puff cluster that gives an explosion a
// three-dimensional plume instead of a flat ring on the ground.
//
// What it is
//   Up to MAX_PLUMES explosions own LAYERS depth-separated billboard quads each.
//   Every quad centre moves independently in world space (rise, lateral spread,
//   seeded sway), so a camera move produces parallax: the near card slides across
//   the far one. Each quad is one `MeshBasicMaterial` card sampling a texture that
//   already contains the ray-integrated density of a puff (see puffPixels), so the
//   runtime cost is one texture fetch per fragment and no per-pixel raymarch, no
//   render-target feedback, no extra GPU program.
//
// What it deliberately does not do
//   * No simulation input, no damage, no concealment: it never writes to `world`
//     and never affects targeting, vision or pick. Smoke is drawn with depth test
//     on and depth write off, so it is occluded by terrain and hulls but can never
//     occlude a later depth test, and it never reaches the depth buffer.
//   * No fogged reveal: a plume whose ground position the player cannot see is
//     culled by the caller's `world.viewFogged(x, y)` guard, so smoke cannot leak
//     the position of an unseen battle.
//   * No wall clock, no Math.random, no camera-dependent simulation: every puff is
//     seeded once from a counter at emit() time, so a replay of the same events
//     looks the same and pausing the battle freezes the smoke with it.
//
// Runtime limits (honest)
//   * 18 draw calls maximum (6 plumes x 3 layers), 1 shared unit quad, 4 textures
//     of 64x64 RGBA (64 KB total), 18 small materials. No mipmaps: the textures are
//     DataTextures and the custom renderer only generates mips on demand, so a
//     plume viewed from very far away can alias a little. Plumes are culled by a
//     world-space sphere, so that case is rare on a battle camera.
//   * Lighting is two fixed terms (warm key from `sunDir`, cool fill), applied per
//     card on the CPU by baking it into the card colour. It does not read sun
//     colour, exposure, hull shadow maps or planet shine, so it stays consistent
//     between land and space but cannot match a dramatic coloured key light
//     exactly. Tune the albedo/key/fill fields after construction if a map needs it.
//   * Card colours are linear light (the renderer writes material.color straight
//     into the draw uniform). They are intentionally dark smoke, not a bright puff:
//     land peaks near 0.11 linear on the sun side, space near 0.20.
//   * No self-shadowing, no scattering, no wind field, no per-pixel depth fade.
//     The density is baked, not raymarched at runtime.
//
// Integration shape (land and space renderers own their own instance):
//   const smoke = new BattleSmokeVolume(scene, /* land */ true);
//   smoke.emit(x, y, z, blastRadius);           // on a blast, never per frame
//   smoke.frame(dt, camera, world, sunDir);     // once per rendered frame
//   smoke.hide();  / smoke.clear();  / smoke.dispose();
// Both battle domains are Z-up; the land flag adds buoyancy and a slower decay.

import * as T from 'three';

const MAX_PLUMES = 6;
const LAYERS = 3;
const MAX_CARDS = MAX_PLUMES * LAYERS;
const TEX = 64;
const VARIANTS = 4;
const R_MIN = 6; // an emitted radius below this is floor clutter, not a plume
const R_MAX = 520; // ceiling keeps one absurd radius from filling the frame
const STEP_MAX = 0.1; // seconds; a hitch must not teleport or restart a plume
const SEED = 0x5eed1eaf; // fixed: smoke is seeded once, never from the clock

// Fixed warm/cool pair. Cheap substitutes for reading the lighting state, and
// identical on land and space so an explosion reads the same in both theatres.
const KEY_RGB = [1.0, 0.93, 0.84];
const FILL_RGB = [0.46, 0.58, 0.78];

// Each layer is a fraction of the emitted radius R. `tone` makes the dense core
// darker than the thin outer shell, which is what sells depth without a shader.
const LAYERS_SPEC = [
  { rise: 0.2, spread: 0.1, start: 0.58, grow: 0.72, alpha: 0.5, tone: 0.85 },
  { rise: 0.55, spread: 0.4, start: 1.0, grow: 1.0, alpha: 0.4, tone: 1.0 },
  { rise: 1.0, spread: 0.85, start: 1.55, grow: 1.45, alpha: 0.26, tone: 1.14 }
];

// Land: dense air, buoyant column, flattened puffs, slow to break up.
// Space: no buoyancy. The gas vents radially and the cloud breaks up sooner.
const LAND = {
  up: [0, 0, 1],
  life: [1.55, 2.15],
  rise: 1.05,
  spread: 0.62,
  flatten: 0.86,
  albedo: 0.105,
  keyGain: 1.0,
  fillGain: 0.85
};
const SPACE = {
  up: [0, 0, 1],
  life: [1.05, 1.45],
  rise: 0,
  spread: 1.05,
  flatten: 1.0,
  albedo: 0.155,
  keyGain: 1.25,
  fillGain: 0.34
};

const finite = v => Number.isFinite(v);
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

// Deterministic integer hash and 2D value noise. Both are pure, so the baked
// textures and the per-plume seeds are reproducible on every run.
function hash32(n) {
  n = Math.imul(n ^ (n >>> 16), 0x21f0aaad);
  n = Math.imul(n ^ (n >>> 15), 0x735a2d97);
  return (n ^ (n >>> 15)) >>> 0;
}
function bit(x, y, seed) {
  return hash32(seed ^ Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1)) / 4294967296;
}
function noise2(x, y, seed) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi,
    sx = xf * xf * (3 - 2 * xf),
    sy = yf * yf * (3 - 2 * yf);
  const a = bit(xi, yi, seed),
    b = bit(xi + 1, yi, seed),
    c = bit(xi, yi + 1, seed),
    d = bit(xi + 1, yi + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

// One 64x64 RGBA card texture: a puff whose alpha is the density integrated along
// the view ray. For a sphere of unit radius with density (1 - r^2) the integral at
// impact parameter b is proportional to (1 - b^2)^1.6, which is the smooth,
// steep-shouldered profile below instead of a flat disc. The impact parameter is
// warped by two angular harmonics and multiplied by two slices of value noise, so
// the silhouette is ragged and the interior has mass. The profile lives inside
// 74% of the quad, so the quad border is always fully transparent and a card can
// never show a straight edge.
function puffPixels(variant) {
  const out = new Uint8Array(TEX * TEX * 4);
  const ph1 = variant * 1.913 + 0.4,
    ph2 = variant * 2.711 + 1.7,
    ph3 = variant * 3.377 + 2.9,
    seedA = 0x51f3 + variant * 977,
    seedB = 0x9e37 + variant * 131;
  for (let y = 0; y < TEX; y++) {
    for (let x = 0; x < TEX; x++) {
      const u = (2 * x + 1) / TEX - 1,
        v = (2 * y + 1) / TEX - 1,
        b0 = Math.hypot(u, v);
      const th = Math.atan2(v, u);
      const b = (b0 / 0.74) * (1 + 0.11 * Math.sin(3 * th + ph1) + 0.07 * Math.sin(5 * th + ph2));
      const density = b >= 1 ? 0 : Math.pow(1 - b * b, 1.6);
      const mottle = 0.62 + 0.38 * noise2(u * 3.1 + ph3, v * 3.1 + ph1, seedA);
      const grain = 0.78 + 0.22 * noise2(u * 7.4, v * 7.4, seedB);
      const alpha = Math.min(0.94, density * mottle * grain);
      const k = 4 * (y * TEX + x);
      // RGB stays white: the card's material.color carries the shaded smoke tone.
      out[k] = 255;
      out[k + 1] = 255;
      out[k + 2] = 255;
      out[k + 3] = Math.round(255 * alpha);
    }
  }
  return out;
}

export class BattleSmokeVolume {
  // The host owns lifetime; land rises while space vents radially.
  constructor(scene, land = false) {
    this.scene = scene || null;
    this.land = land === true;
    this.profile = this.land ? LAND : SPACE;
    this.group = null;
    this.plumes = [];
    this.textures = [];
    this.geometry = null;
    // Monotone per-emission ordinal. Not a slot index: expiry retires plumes out
    // of slot order and a freed slot is refilled by a later blast, so only this
    // number survives as emission order.
    this.ordinal = 0;
    this.seeded = 0;
    this.drawn = 0;
    this.disposed = false;

    // Tuning knobs, honoured every frame. Linear light, so they are small numbers.
    this.albedo = this.profile.albedo;
    this.keyGain = this.profile.keyGain;
    this.fillGain = this.profile.fillGain;
    this.rise = this.profile.rise;
    this.spread = this.profile.spread;

    // Scratch, allocated once. Nothing in frame() allocates.
    this.clip = new T.Matrix4();
    this.inv = new T.Matrix4();
    this.frustum = new T.Frustum();
    this.sphere = new T.Sphere();
    this.parentMatrix = new T.Matrix4();
    this.basis = new T.Matrix4();
    this.right = [1, 0, 0];
    this.camUp = [0, 1, 0];
    this.back = [0, 0, -1];
    this.sun = [0.32, 0.24, 0.91];
  }

  // Build the pool on first use so a battle that never blasts pays nothing: one
  // unit quad, four baked textures and 18 tiny materials. All cards are children
  // of one group so the whole volume costs one scene-graph node to hide.
  ensure() {
    if (this.group || this.disposed) return !!this.group;
    const scene = this.scene;
    if (!scene) return false;

    for (let i = 0; i < VARIANTS; i++) {
      const tex = new T.DataTexture(puffPixels(i), TEX, TEX);
      tex.name = 'Battle smoke puff ' + i;
      // Linear filtering only: the textures are small and the custom renderer
      // generates mips lazily, so mipmapping would cost more than it saves here.
      tex.minFilter = T.LinearFilter;
      tex.magFilter = T.LinearFilter;
      tex.wrapS = T.ClampToEdgeWrapping;
      tex.wrapT = T.ClampToEdgeWrapping;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      this.textures.push(tex);
    }

    this.geometry = new T.PlaneGeometry(1, 1);
    this.geometry.name = 'Battle smoke card';

    this.group = new T.Group();
    this.group.name = 'Battle blast smoke';
    // The volume owns its world matrices (see place()); never let a batched scene
    // traverse into it, and never let three overwrite what place() wrote.
    this.group.matrixAutoUpdate = false;
    this.group.matrixWorldAutoUpdate = false;
    this.group.matrixWorldNeedsUpdate = false;
    this.group.frustumCulled = false;
    this.group.renderOrder = 3;
    this.group.visible = false;
    scene.add(this.group);

    for (let i = 0; i < MAX_PLUMES; i++) {
      const cards = [];
      for (let j = 0; j < LAYERS; j++) {
        const material = new T.MeshBasicMaterial({
          map: this.textures[(i * LAYERS + j) % VARIANTS],
          transparent: true,
          opacity: 0,
          depthTest: true,
          depthWrite: false,
          blending: T.NormalBlending,
          // Double sided so the card survives mirror/reflection passes, and
          // single pass so the renderer does not draw it twice.
          side: T.DoubleSide,
          forceSinglePass: true,
          fog: false,
          toneMapped: false
        });
        material.name = 'Battle smoke card ' + i + '.' + j;
        const mesh = new T.Mesh(this.geometry, material);
        mesh.name = 'Battle smoke card';
        mesh.matrixAutoUpdate = false;
        mesh.matrixWorldAutoUpdate = false;
        mesh.matrixWorldNeedsUpdate = false;
        mesh.frustumCulled = false;
        mesh.renderOrder = 3;
        mesh.visible = false;
        this.group.add(mesh);
        cards.push({ mesh, material, layer: j });
      }
      this.plumes.push({ active: false, x: 0, y: 0, z: 0, radius: 1, age: 0, life: 1, ordinal: 0, cards });
    }
    return true;
  }

  // Start a plume. `radius` is the blast radius the caller already has (land
  // Projectile_Blast_Area_Range and its space equivalent are both world units).
  // Returns true when the plume was accepted; a non-finite or tiny radius is
  // ignored rather than clamped into a giant cloud.
  emit(x, y, z, radius) {
    if (this.disposed || !finite(x) || !finite(y) || !finite(z) || !finite(radius)) return false;
    if (radius < R_MIN) return false;
    if (!this.ensure()) return false;

    const R = Math.min(radius, R_MAX);
    let plume = this.plumes.find(p => !p.active);
    if (!plume) {
      // Never refuse a new visible blast: recycle the oldest live plume by
      // emission order, not slot index or remaining lifetime. The ordinal also
      // orders blasts emitted in the same frame (all are age 0).
      plume = this.plumes[0];
      for (const p of this.plumes) if (p.ordinal < plume.ordinal) plume = p;
    }

    // Seeded once per emission from a counter, so replaying the same events looks
    // identical without touching the clock or Math.random.
    const seed = hash32(SEED ^ Math.imul(++this.seeded, 0x9e3779b1));
    let s = seed;
    const rnd = () => {
      s = hash32(s + 0x9e3779b9);
      return s / 4294967296;
    };
    const P = this.profile;

    plume.active = true;
    plume.ordinal = ++this.ordinal;
    plume.x = x;
    plume.y = y;
    plume.z = z;
    plume.radius = R;
    plume.age = 0;
    plume.life = P.life[0] + (P.life[1] - P.life[0]) * rnd();
    for (const card of plume.cards) {
      // Spread direction: land spreads mostly across the ground with a little
      // vertical wander; space vents in any direction. These fixed directions are
      // what give the three layers different parallax as the camera moves.
      const a = rnd() * Math.PI * 2;
      if (this.land) {
        card.dx = Math.cos(a);
        card.dy = Math.sin(a);
        card.dz = (rnd() - 0.5) * 0.5;
      } else {
        const c = rnd() * 2 - 1,
          t = Math.sqrt(1 - c * c);
        card.dx = Math.cos(a) * t;
        card.dy = c;
        card.dz = Math.sin(a) * t;
      }
      const ta = a + Math.PI * 0.5;
      card.tx = Math.cos(ta);
      card.ty = this.land ? Math.sin(ta) : 0;
      card.tz = this.land ? 0 : Math.sin(ta);
      card.riseMul = 0.85 + 0.3 * rnd();
      card.spreadMul = 0.78 + 0.44 * rnd();
      card.scaleMul = 0.9 + 0.22 * rnd();
      card.alphaMul = 0.82 + 0.3 * rnd();
      card.phase = rnd() * Math.PI * 2;
      card.mesh.visible = false;
    }
    this.group.visible = true;
    return true;
  }

  // Advance and draw. `dt` is seconds of presentation time, `camera` the active
  // camera, `world` only mined for viewFogged(x, y), `sunDir` the light direction
  // the renderer already lit the scene with. Returns the number of cards drawn.
  frame(dt, camera, world, sunDir) {
    if (this.disposed || !this.group) return 0;

    // Presentation time only. Hitches cannot teleport a plume.
    const step = finite(dt) ? Math.min(STEP_MAX, dt < 0 ? 0 : dt) : 0;
    let live = 0;
    for (const plume of this.plumes) {
      if (!plume.active) continue;
      plume.age += step;
      if (plume.age >= plume.life) this.retire(plume);
      else live++;
    }
    this.drawn = 0;
    if (!live || !camera || !camera.matrixWorld || !camera.projectionMatrix) {
      this.group.visible = false;
      return 0;
    }

    // Mirror the renderer's own camera refresh, then build the view-projection we
    // need. The inverse is computed here rather than trusting the caller to have
    // refreshed camera.matrixWorldInverse before this ran.
    if (camera.parent === null && camera.matrixWorldAutoUpdate === true) camera.updateMatrixWorld();
    this.clip.multiplyMatrices(camera.projectionMatrix, this.inv.copy(camera.matrixWorld).invert());
    this.frustum.setFromProjectionMatrix(this.clip);

    // Billboard basis: the camera's own right/up/back axes. The quad's local +Z
    // faces the camera, which is why the card needs no per-axis lookAt.
    const e = camera.matrixWorld.elements;
    const right = this.right,
      camUp = this.camUp,
      camBack = this.back;
    right[0] = e[0];
    right[1] = e[1];
    right[2] = e[2];
    camUp[0] = e[4];
    camUp[1] = e[5];
    camUp[2] = e[6];
    camBack[0] = e[8];
    camBack[1] = e[9];
    camBack[2] = e[10];

    const sunDot = this.readSun(sunDir);
    const P = this.profile;
    const upAxis = P.up;
    const rise = this.rise;
    const parent = this.group.parent;
    if (parent) this.parentMatrix.copy(parent.matrixWorld);
    else this.parentMatrix.identity();

    // Fog of war: an unseen battle must not announce itself with smoke. `viewFogged(x, y)
    // is queried on the horizontal pair exactly as blastfield.js and space-wrecks.js
    // already do, so land and space share one convention. The plume keeps aging (so
    // it does not pop in later) but draws nothing.
    const fogged = world && typeof world.viewFogged === 'function' ? world.viewFogged : null;

    for (const plume of this.plumes) {
      if (!plume.active) continue;
      const R = plume.radius,
        A = plume.age / plume.life;
      // Fog of war: an unseen battle must not announce itself with smoke. The
      // plume keeps aging (so it does not pop in later) but draws nothing.
      if (fogged && fogged.call(world, plume.x, plume.y)) {
        for (const card of plume.cards) card.mesh.visible = false;
        continue;
      }
      const ease = 1 - (1 - A) * (1 - A),
        drift = Math.pow(A, 1.35);
      const top = rise * R * (0.6 * drift + 0.4 * ease);
      // One sphere test per plume, generous enough to cover every card plus sway.
      this.sphere.center.set(plume.x + upAxis[0] * top * 0.5, plume.y + upAxis[1] * top * 0.5, plume.z + upAxis[2] * top * 0.5);
      this.sphere.radius = R * 3.4 + top;
      if (camera.position.distanceToSquared(this.sphere.center) > 18000 * 18000 || !this.frustum.intersectsSphere(this.sphere)) {
        for (const card of plume.cards) card.mesh.visible = false;
        continue;
      }

      const fadeIn = clamp01(A / 0.12),
        fadeOut = Math.pow(1 - A, 1.35);
      for (const card of plume.cards) {
        const spec = LAYERS_SPEC[card.layer];
        const h = top * spec.rise * card.riseMul;
        const lat = this.spread * R * spec.spread * drift * card.spreadMul;
        const sway = Math.sin(plume.age * 2.35 + card.phase) * R * 0.05;
        const px = plume.x + upAxis[0] * h + card.dx * lat + card.tx * sway;
        const py = plume.y + upAxis[1] * h + card.dy * lat + card.ty * sway;
        const pz = plume.z + upAxis[2] * h + card.dz * lat + card.tz * sway;
        const alpha = spec.alpha * card.alphaMul * fadeIn * fadeOut;
        const quad = R * (spec.start + spec.grow * ease) * card.scaleMul;
        if (alpha < 0.006 || quad < 0.01) {
          card.mesh.visible = false;
          continue;
        }

        // Cheap two-term light. The hemisphere direction of this card relative to
        // the plume core stands in for a puff normal, blended with the billboard
        // normal, so the sun side stays warm and the far side stays cool. This is
        // per card, never an image-wide grade.
        let nx = ((px - plume.x) / R) * 0.9 + camBack[0] * 0.55;
        let ny = ((py - plume.y) / R) * 0.9 + camBack[1] * 0.55;
        let nz = ((pz - plume.z) / R) * 0.9 + camBack[2] * 0.55;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;
        const wrap = clamp01((nx * sunDot[0] + ny * sunDot[1] + nz * sunDot[2] + 0.45) / 1.45);
        const key = 0.35 + 0.75 * wrap;
        const fill = 0.4 + 0.6 * (1 - wrap);
        const tone = this.albedo * spec.tone;
        const r = Math.min(1, tone * (KEY_RGB[0] * this.keyGain * key + FILL_RGB[0] * this.fillGain * fill));
        const g = Math.min(1, tone * (KEY_RGB[1] * this.keyGain * key + FILL_RGB[1] * this.fillGain * fill));
        const b = Math.min(1, tone * (KEY_RGB[2] * this.keyGain * key + FILL_RGB[2] * this.fillGain * fill));

        card.material.color.setRGB(r, g, b);
        card.material.opacity = alpha;
        card.mesh.visible = true;
        this.place(card.mesh, px, py, pz, right, camUp, camBack, quad, quad * P.flatten);
        this.drawn++;
      }
    }
    this.group.visible = this.drawn > 0;
    return this.drawn;
  }

  // Write the card's world matrix directly. Batched land scenes set
  // scene.matrixWorldAutoUpdate = false and only update the children they know
  // about, so a card cannot rely on automatic traversal: the billboard basis is
  // composed here, premultiplied by the group's parent matrix (identity in a
  // normal battle), and both auto-update flags stay off so nothing overwrites it.
  place(mesh, px, py, pz, right, up, back, sx, sy) {
    const m = this.basis.set(
      right[0] * sx,
      up[0] * sy,
      back[0],
      px,
      right[1] * sx,
      up[1] * sy,
      back[1],
      py,
      right[2] * sx,
      up[2] * sy,
      back[2],
      pz,
      0,
      0,
      0,
      1
    );
    mesh.matrix.copy(m);
    mesh.matrixWorld.multiplyMatrices(this.parentMatrix, m);
    mesh.matrixWorldNeedsUpdate = false;
  }

  // Normalise the caller's sun direction into this.sun without allocating.
  readSun(sunDir) {
    const s = sunDir;
    if (s && finite(s.x) && finite(s.y) && finite(s.z)) {
      const l = Math.hypot(s.x, s.y, s.z);
      if (l > 1e-6) {
        this.sun[0] = s.x / l;
        this.sun[1] = s.y / l;
        this.sun[2] = s.z / l;
        return this.sun;
      }
    }
    return this.sun;
  }

  retire(plume) {
    plume.active = false;
    for (const card of plume.cards) card.mesh.visible = false;
  }

  // Suppress a secondary pass without consuming the plume. frame() shows it again.
  hide() {
    this.drawn = 0;
    for (const plume of this.plumes) for (const card of plume.cards) card.mesh.visible = false;
    if (this.group) this.group.visible = false;
  }

  // Drop every live plume now, keep the pool for the next blast.
  clear() {
    for (const plume of this.plumes) this.retire(plume);
    this.drawn = 0;
    if (this.group) this.group.visible = false;
    return this;
  }

  // Release the GPU side. Land and space renderers must call this when the battle
  // scene goes away; afterwards emit()/frame() are no-ops.
  dispose() {
    if (this.disposed) return;
    this.clear();
    if (this.group && this.group.parent) this.group.parent.remove(this.group);
    for (const plume of this.plumes)
      for (const card of plume.cards) {
        card.material.map = null;
        card.material.dispose();
      }
    for (const tex of this.textures) tex.dispose();
    this.geometry?.dispose();
    this.textures.length = 0;
    this.plumes.length = 0;
    this.group = null;
    this.geometry = null;
    this.scene = null;
    this.disposed = true;
  }

  stats() {
    let plumes = 0;
    for (const p of this.plumes) if (p.active) plumes++;
    return {
      plumes,
      maxPlumes: MAX_PLUMES,
      cardsPerPlume: LAYERS,
      maxCards: MAX_CARDS,
      drawn: this.drawn,
      textures: this.textures.length,
      disposed: this.disposed
    };
  }
}
