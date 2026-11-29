import * as T from 'three';
import { tableVertex, tableFragment } from '../table-optics.js';

// The native height samples packed once, not a duplicate tactical water world.
// Sample the same two triangles and diagonal as liquid-sheet.js. A dry, lava
// or ice battlefield gets a single dry texel and no liquid-water optics.
function bathymetry(t) {
  let w = t.width ?? t.size,
    h = t.height ?? t.size,
    lo = Infinity,
    hi = -Infinity;
  const water = t.water;
  if (water?.mode === 1)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const d = water.level - t.heights[y * t.size + x];
        lo = Math.min(lo, d);
        hi = Math.max(hi, d);
      }
  const wet = hi > 0;
  if (!wet) {
    w = h = 1;
    lo = hi = -1;
  }
  const step = Math.max(1e-6, (hi - lo) / 65535),
    data = new Uint8Array(w * h * 4);
  if (wet)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = 4 * (y * w + x),
          d = Math.round((water.level - t.heights[y * t.size + x] - lo) / step);
        data[i] = d >> 8;
        data[i + 1] = d & 255;
        data[i + 3] = 255;
      }
  const texture = new T.DataTexture(data, w, h);
  texture.needsUpdate = true;
  return { texture, info: new T.Vector4(1 / w, 1 / h, step, lo), wet };
}
export class ConsoleOptics {
  constructor(t, light, span) {
    const w = t.water,
      r = w?.ripples?.[0],
      secondary = w?.ripples?.[1],
      mask = bathymetry(t);
    this.wet = mask.wet;
    this.mask = mask.texture;
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    const uniforms = {
      printMap: { value: null },
      waterMask: { value: this.mask },
      maskInfo: { value: mask.info },
      ring: { value: new T.Vector4(0, 0, 0, 0) },
      halfMap: { value: new T.Vector2() },
      optics: { value: new T.Vector4(0, span, 0, 1) },
      lamp: { value: new T.Vector3(...light.dir) },
      ripple: {
        value: new T.Vector4(
          r?.tile > 0 ? r.tile : 150,
          (r?.heading ?? 0) + (r?.turn ?? 0),
          r ? r.speed * 6.28318 : 0.48,
          Math.min(1.8, 0.85 + Math.abs(w?.bend || 0) * 0.35)
        )
      },
      band: {
        value: new T.Vector4(
          secondary?.tile > 0 ? secondary.tile : (r?.tile || 150) * 0.68,
          secondary ? secondary.turn + secondary.heading : (r?.heading || 0) + 1.22,
          secondary ? secondary.speed * 6.28318 : 0.67,
          0
        )
      },
      shoreOptics: { value: new T.Vector2(w?.fade > 0 ? w.fade : 10, Math.min(1, Math.max(0, w?.reflect || 0))) },
      dye: { value: new T.Vector3(...(w?.tint || [0.24, 0.46, 0.49])) }
    };
    this.surface = new T.ShaderMaterial({ vertexShader: tableVertex, fragmentShader: tableFragment, uniforms });
    // Liquid has a separate optical surface. Kamino's sea is deliberately a
    // hole layer: applying a water shader only to terrain triangles loses it.
    if (mask.wet) {
      const w = ((t.width ?? t.size) - 1) * 20,
        h = ((t.height ?? t.size) - 1) * 20,
        geo = new T.PlaneGeometry(w, h);
      geo.translate(w / 2, h / 2, t.water.level + 0.15);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
      this.water = new T.Mesh(
        geo,
        new T.ShaderMaterial({
          vertexShader: tableVertex,
          fragmentShader: tableFragment,
          uniforms: { ...uniforms, optics: { value: new T.Vector4(0, span, -1, 1) } }
        })
      );
      this.water.name = 'authored-water-projection';
      this.water.renderOrder = 2;
      this.water.visible = false;
      this.water.raycast = () => {};
    }
    this.metal = new T.ShaderMaterial({
      vertexShader: tableVertex,
      fragmentShader: tableFragment,
      side: T.DoubleSide,
      uniforms: { ...uniforms, printMap: { value: null }, optics: { value: new T.Vector4(0, span, 1, 1) } }
    });
  }
  setAperture(field) {
    const u = this.surface.uniforms;
    if (field?.radius) {
      u.ring.value.set(field.cx, field.cy, field.radius, field.floor);
      u.halfMap.value.set(field.w / 2, field.h / 2);
    } else u.ring.value.z = 0;
  }
  pose(image, unitsPerPixel, paused) {
    this.surface.uniforms.printMap.value = image;
    const o = this.surface.uniforms.optics.value,
      now = performance.now();
    if (!this.motion.matches && !paused && this.last != null) o.x += Math.min(0.08, (now - this.last) / 1000);
    this.last = now;
    o.w = unitsPerPixel;
    if (this.water) {
      const wave = this.water.material.uniforms.optics.value;
      wave.x = o.x;
      wave.w = o.w;
    }
  }
  dispose() {
    this.water?.geometry.dispose();
    this.water?.material.dispose();
    this.mask.dispose();
    this.surface.dispose();
    this.metal.dispose();
  }
}
