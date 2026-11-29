import { liveGeometry } from './elementgeometry.js';
import { keyOf } from './elementtargets.js';
import { drawMesh } from './hud.js';

// Native panels choose their own layers/terrain variant. Only extract a mesh when
// its renderer actually draws it. Keep opacity, and discard stale variant canvases.
export function panelArt(panel, id) {
  let repaint;
  const root = panel.root,
    parts = new Map(),
    names = (root.layoutArtNames = new Set());
  root.dataset.layoutPanel = id;
  root.addEventListener('swr-panel-geometry', () => {
    panel.paintKey = '';
    repaint?.();
  });
  return {
    parts,
    begin(again) {
      repaint = again;
      names.clear();
      for (const n of parts.values()) n.remove();
      parts.clear();
    },
    draw(ctx, name, img, mesh, k) {
      const b = panel.bounds,
        cv = ctx.canvas;
      names.add(name);
      if (!liveGeometry()?.has(keyOf('panel-art', id, name))) {
        drawMesh(ctx, img, mesh, (x, y) => [(x - b.x) * k, (b.y - y) * k]);
        return;
      }
      const r = mesh.rect,
        layer = document.createElement('canvas');
      parts.set(name, layer);
      layer.dataset.panelArt = name;
      layer.width = Math.max(1, Math.ceil(r.w * k));
      layer.height = Math.max(1, Math.ceil(r.h * k));
      Object.assign(layer.style, {
        position: 'absolute',
        left: r.x + 'px',
        top: -r.y - r.h + 'px',
        width: r.w + 'px',
        height: r.h + 'px',
        pointerEvents: 'none',
        mixBlendMode: getComputedStyle(cv).mixBlendMode
      });
      cv.after(layer);
      const g = layer.getContext('2d');
      g.globalAlpha = ctx.globalAlpha;
      drawMesh(g, img, mesh, (x, y) => [(x - r.x) * k, (r.h + r.y - y) * k]);
    }
  };
}
