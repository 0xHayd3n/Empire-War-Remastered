import * as T from 'three';
import { prepareSceneTextures } from '../dds.js';

// The exposure, site art and shader warmup run together behind the globe. A
// ticket belongs to one field and live set of sites. A cancelled approach can
// finish warming its own field, never open it on top of a different planet.
export function landingReady(f, renderer, style) {
  if (style === 'terrain') return true;
  if (f.landing?.style === style && f.landing.version === f.artVersion) return f.landing.ready;
  const ticket = (f.landing = { style, version: f.artVersion, ready: false });
  const current = () => !f.dead && f.landing === ticket && f.artVersion === ticket.version;
  const figures = [...f.figures.values()];
  const drawables = Promise.all(figures.map(a => a.prepared)).then(async () => {
    if (!current()) return;
    const samples = new T.Scene(),
      seen = new Set();
    function add(mesh, material = mesh.material) {
      if (!material?.visible || seen.has(material)) return;
      seen.add(material);
      samples.add(new T.Mesh(mesh.geometry, material));
    }
    f.tablet?.mesh.traverse(m => {
      if (m.isMesh) add(m);
    });
    add(f.globe.plate, f.optics.surface);
    if (f.optics.water) add(f.optics.water);
    for (const a of figures) {
      a.root.traverse(m => {
        if (m.isMesh) add(m, a.signal?.materialFor(m.material) || m.material);
      });
      if (a.shadow) add(a.shadow);
    }
    try {
      // Submit WebGPU pipelines and WebGL parallel shader links behind the
      // globe. A synchronous WebGL compile can still block on the first draw.
      const linked = renderer.compileAsync(samples, f.plan);
      await Promise.all([linked, prepareSceneTextures(samples)]);
    } finally {
      samples.clear();
    }
  });
  Promise.allSettled([f.prepareDetail(), drawables])
    .then(() => {
      if (!current()) return;
      f.prepareTablet();
      f.optics.surface.uniforms.printMap.value = f.globe.projection;
      renderer.initTexture?.(f.globe.projection);
      ticket.ready = true;
    })
    .catch(() => {
      if (current()) ticket.ready = true;
    });
  return false;
}

// Keep the last, fully drawn globe over the first fully drawn table. A CSS
// compositor fade has a fixed duration, independent of the tactical/game clock.
export function orbitCover(renderer, draw) {
  const source = renderer.domElement,
    c = document.createElement('canvas');
  try {
    draw();
    renderer.endFrame?.();
    c.width = source.width;
    c.height = source.height;
    c.className = 'sc-orbit-cover';
    c.setAttribute('aria-hidden', 'true');
    c.style.transform = source.style.transform;
    c.style.filter = source.style.filter;
    c.getContext('2d', { alpha: false }).drawImage(source, 0, 0);
    source.after(c);
    const anim = c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' });
    anim.onfinish = anim.oncancel = () => c.remove();
    return c;
  } catch {
    c.remove();
    return null;
  }
}
