import { liveGeometry } from './elementgeometry.js';
import { keyOf } from './elementtargets.js';

// Keep the authored (including animated) plate unless a player edits one of its
// meshes. Extract just those meshes; never save textures or reconstruct buttons.
export function faceplateParts(bar, { pick, images, paintMesh, scrolling, detached, k, cv, g }) {
  const names = new Map([...bar.shell].map(([name, m]) => [m, name]));
  bar.faceplateNames = new Set(pick.filter(m => images.get(m)).map(m => names.get(m)));
  const S = bar.solid;
  function sync() {
    const layout = liveGeometry(),
      wanted = pick.filter(m => images.get(m) && layout?.has(keyOf('art', names.get(m))));
    if (wanted.length === detached.size && wanted.every(m => detached.has(m))) return;
    for (const part of detached.values()) part.canvas.remove();
    detached.clear();
    // Raster order remains authored among the extracted layers; interaction lives
    // on the original DOM controls, never on these decorative canvases.
    let after = bar.plateTop || bar.scrollLayer || cv;
    for (const mesh of wanted) {
      const r = mesh.rect,
        canvas = document.createElement('canvas'),
        ctx = canvas.getContext('2d');
      const density = Math.min(k, Math.sqrt(12e6 / (Math.max(1, r.w) * Math.max(1, r.h))));
      canvas.width = Math.max(1, Math.ceil(r.w * density));
      canvas.height = Math.max(1, Math.ceil(r.h * density));
      canvas.className = 'layout-art-piece' + (bar.plateTop && mesh.origin.y >= S.splitY ? ' htop' : '');
      canvas.dataset.layoutArt = names.get(mesh);
      canvas.setAttribute('aria-hidden', 'true');
      Object.assign(canvas.style, {
        position: 'absolute',
        left: r.x + 'px',
        bottom: r.y + 'px',
        width: r.w + 'px',
        height: r.h + 'px',
        pointerEvents: 'none'
      });
      after.after(canvas);
      after = canvas;
      const draw = shift => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        paintMesh(ctx, mesh, shift, (x, y) => [(x - r.x) * density, (r.h + r.y - y) * density]);
      };
      draw(null);
      detached.set(mesh, { canvas, draw });
    }
    const redraw = withScroll => {
      g.clearRect(0, 0, cv.width, cv.height);
      for (const m of pick) if (!detached.has(m) && (withScroll || !scrolling.includes(m))) paintMesh(g, m);
    };
    redraw(true);
    // Remove the old invisible blocker when a decorative part is moved away.
    const pixels = g.getImageData(0, 0, cv.width, cv.height).data;
    for (let y = 0; y < S.mh; y++)
      for (let x = 0; x < S.mw; x++) {
        const ix = Math.min(cv.width - 1, Math.floor((x + 0.5) * S.C * k)),
          iy = Math.min(cv.height - 1, Math.floor((y + 0.5) * S.C * k));
        S.mask[y * S.mw + x] = pixels[(iy * cv.width + ix) * 4 + 3] > 24 ? 1 : 0;
      }
    if (scrolling.length) redraw(false);
    const top = bar.plateTop;
    if (top) {
      const t = top.getContext('2d');
      t.clearRect(0, 0, top.width, top.height);
      t.drawImage(cv, 0, 0, top.width, top.height, 0, 0, top.width, top.height);
      g.clearRect(0, 0, top.width, top.height);
    }
    bar.nativeHudLayout?.art?.repaint();
    bar.nativeHudLayout?.invalidate();
  }
  window.addEventListener('swr-element-geometry', sync);
  sync();
  return () => {
    window.removeEventListener('swr-element-geometry', sync);
    for (const p of detached.values()) p.canvas.remove();
    detached.clear();
  };
}
