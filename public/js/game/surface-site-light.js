import * as T from 'three';
import { sitePulse, surveySweep } from '../survey-signal.js';
import { siteFragment, siteVertex } from '../site-optics.js';

// A fixed tactical landmark is not necessarily a construction opportunity.
// Vacant general-purpose sockets remain destinations; they aren't landmarks.
export function siteSignal(row) {
  if (row.kind === 'capture') return row.purpose === 'Capturable build pad' ? 'build' : 'landmark';
  if (row.kind !== 'building' || !row.site?.fixed) return '';
  if (row.record) return ''; // Real installed structures use their painted model, never the vacancy hologram.
  return row.reservation?.choices.length ? 'build' : 'reserved';
}
export function reservedBody(row) {
  if (row.record || !row.site?.fixed) return '';
  const a = row.reservation?.choices,
    first = a?.[0]?.file;
  // Several alternatives on a marker do not mean the first one is built.
  return first && a.every(c => c.file.toUpperCase() === first.toUpperCase()) ? first : '';
}
// Generic survey socket when the mount describes alternatives or lacks art:
// an OPEN collar, not a guessed turret or an invented occupied destination.
export function surveySocket() {
  const geometry = new T.TorusGeometry(0.36, 0.041, 6, 24),
    material = new T.MeshBasicMaterial({ color: 0x639bb7 });
  const root = new T.Mesh(geometry, material);
  root.position.z = 0.045;
  root.name = 'Reserved survey socket';
  return {
    root,
    dispose() {
      geometry.dispose();
      material.dispose();
    }
  };
}

// Opt in individual mesh instances, never the cached ALO material, texture or
// skeleton. Keep the native shader/alpha mask/bone matrices and texture detail
// on real art. Beacon/socket fallbacks use the same transmission and cadence.
export function projectSite(root) {
  const swaps = [],
    materials = new Map();
  let active = false;
  function optical(m) {
    if (materials.has(m)) return materials.get(m);
    let h;
    if (!m.defines?.SKINNED && !m.defines?.ALPHA && !m.alphaTest && !m.transparent) {
      h = new T.ShaderMaterial({
        vertexShader: siteVertex,
        fragmentShader: siteFragment,
        uniforms: { phase: { value: new T.Vector4(0, 0.55, 0, 1) } },
        side: m.side,
        transparent: true,
        depthWrite: false
      });
    } else if (m.isShaderMaterial && m.uniforms.tint && m.uniforms.opacity) {
      h = new T.ShaderMaterial({
        vertexShader: m.vertexShader,
        fragmentShader: m.fragmentShader,
        defines: { ...m.defines },
        uniforms: { ...m.uniforms, tint: { value: new T.Vector4(0.13, 0.64, 1, 0.73) }, opacity: { value: 0.58 } },
        side: m.side,
        vertexColors: m.vertexColors,
        transparent: true,
        depthWrite: false
      });
      h.extensions = { ...m.extensions };
    } else
      h = new T.MeshBasicMaterial({
        color: new T.Color(0.13, 0.65, 1),
        map: m.map || null,
        alphaMap: m.alphaMap || null,
        alphaTest: m.alphaTest || 0,
        side: m.side,
        transparent: true,
        opacity: 0.58,
        depthWrite: false
      });
    h.forceSinglePass = true;
    h.name = 'Fixed-site projection';
    materials.set(m, h);
    return h;
  }
  // The presentation holder is hidden during orbit/preload. Its visibility is
  // not a property of the mounted model: collect its drawable children anyway.
  for (const child of root.children) child.traverseVisible(o => {
    if (!o.isMesh) return;
    const m = o.material,
      skip = !m.visible || m.userData?.additive;
    swaps.push({ o, m, h: skip ? null : optical(m), order: o.renderOrder, on: o.visible });
  });
  function set(on) {
    if (active === on) return;
    active = on;
    for (const { o, m, h, order, on: visible } of swaps) {
      o.visible = on ? visible && !!h : visible;
      o.material = on && h ? h : m;
      o.renderOrder = on ? 4 : order;
    }
  }
  return {
    set,
    materialFor: original => materials.get(original),
    illuminate(time, ring, at, build, pixel) {
      if (!active) return;
      const pulse = sitePulse(time),
        crest = surveySweep((at.x - ring.cx) / ring.radius, (at.y - ring.cy) / ring.radius, time),
        alpha = (build ? 0.39 : 0.49) + pulse * (build ? 0.31 : 0.11) + crest * 0.09;
      for (const h of materials.values()) {
        const g = 0.53 + 0.18 * pulse + 0.1 * crest,
          b = 0.91 + 0.07 * pulse;
        if (h.uniforms?.phase) h.uniforms.phase.value.set(time, alpha, crest, pixel);
        else if (h.isShaderMaterial) {
          h.uniforms.tint.value.set(0.07 + 0.09 * crest, g, b, 0.73);
          h.uniforms.opacity.value = alpha;
        } else {
          h.color.setRGB(0.1 + 0.09 * crest, g, b);
          h.opacity = alpha;
        }
      }
    },
    dispose() {
      set(false);
      for (const h of materials.values()) h.dispose();
      materials.clear();
    }
  };
}
