// A mounted faceplate is often one textured mesh for the entire dashboard.
// Carving holes in it leaves broken seams, because the old frame connects the
// modules. Keep it intact until a section is detached. Then compose complete
// backings around the existing semantic groups, using the original paint only
// inside each group's own window. No detached piece is also left on the shell.
const detachable = ['radar', 'orders', 'utilities', 'resources', 'selection'];
const rectOf = entries => entries.length ? {
  left: Math.min(...entries.map(r => r.left)), top: Math.min(...entries.map(r => r.top)),
  right: Math.max(...entries.map(r => r.right)), bottom: Math.max(...entries.map(r => r.bottom))
} : null;
const pad = (r, n) => ({ left: r.left - n, top: r.top - n, right: r.right + n, bottom: r.bottom + n });
const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
function subtract(a, b) {
  if (!overlaps(a, b)) return [a];
  const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
  const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
  return [
    { ...a, bottom: top }, { ...a, top: bottom },
    { ...a, right: left, top, bottom }, { ...a, left: right, top, bottom }
  ].filter(r => r.left < r.right && r.top < r.bottom);
}

// Some mounts scatter command banks or readouts across the viewport. Keep their
// controls in the same draggable module without stretching a panel through the
// battlefield (or drawing a frame around another group's controls).
function banks(boxes, gap) {
  const result = [];
  for (const box of boxes) {
    let merged = box;
    for (let i = result.length - 1; i >= 0;) {
      if (overlaps(pad(merged, gap), result[i])) {
        merged = rectOf([merged, ...result.splice(i, 1)]);
        i = result.length - 1;
      } else i--;
    }
    result.push(merged);
  }
  return result;
}

export class HudFaceplates {
  constructor(bar) {
    this.bar = bar;
    this.sources = [];
    this.parts = [];
  }
  clear() {
    for (const source of this.sources) delete source.dataset.hudReplacedPlate;
    for (const { canvas } of this.parts) canvas.remove();
    this.sources = [];
    this.parts = [];
    this.signature = '';
  }
  sync(groups, positions, root, scale, add) {
    const sources = [this.bar.plate, this.bar.scrollLayer].filter(node => node?.isConnected);
    if (!root?.width || !sources.length || !detachable.some(id => positions[id] && groups[id].box)) {
      if (this.parts.length || this.sources.length) this.clear();
      return;
    }
    const ids = ['command', ...detachable];
    const controls = new Map(ids.map(id => [id, groups[id].entries.filter(({ node, box, art }) =>
      box && !art && (id !== 'command' || (node.matches('.hb,.ht') && node.getClientRects().length)))
      .map(({ box }) => box)]));
    const regions = ids.flatMap(id => {
      const entries = controls.get(id);
      const boxes = ['selection', 'radar', 'orders'].includes(id) ? [rectOf(entries)].filter(Boolean) : banks(entries, 8 * scale);
      return boxes.map(box => {
        const others = ids.filter(other => other !== id).flatMap(other => controls.get(other));
        const exterior = pad(box, 5 * scale);
        // Crop out adjacent controls from the source artwork, not the outer
        // backing. This keeps the perimeter closed even on interleaved skins.
        const art = others.reduce((pieces, other) => pieces.flatMap(piece => subtract(piece, pad(other, 3 * scale))), [exterior]);
        return { id, box: exterior, art };
      });
    });
    const frames = sources.map(node => node.getBoundingClientRect());
    const signature = JSON.stringify([root.left, root.bottom, scale, regions, frames]);
    if (signature !== this.signature || sources.some((node, i) => this.sources[i] !== node)) {
      this.clear();
      this.signature = signature;
      this.sources = sources;
      for (const source of sources) source.dataset.hudReplacedPlate = '';
      let after = this.bar.plate;
      for (const { id, box, art } of regions) {
        const canvas = document.createElement('canvas');
        canvas.className = 'hud-faceplate-slice';
        canvas.dataset.hudArtFor = id;
        canvas.setAttribute('aria-hidden', 'true');
        const w = (box.right - box.left) / scale, h = (box.bottom - box.top) / scale;
        const density = Math.min(2, Math.max(1, devicePixelRatio || 1));
        canvas.width = Math.max(1, Math.ceil(w * density));
        canvas.height = Math.max(1, Math.ceil(h * density));
        Object.assign(canvas.style, {
          left: `${(box.left - root.left) / scale}px`, bottom: `${(root.bottom - box.bottom) / scale}px`,
          width: `${w}px`, height: `${h}px`
        });
        after.after(canvas);
        after = canvas;
        this.parts.push({ id, canvas, box, art, ctx: canvas.getContext('2d'), frames });
      }
      this.repaint();
    }
    for (const { id, canvas } of this.parts) add(id, canvas, { nested: true, art: true, extent: false });
  }
  paint(source) {
    if (this.sources.includes(source)) this.repaint();
  }
  repaint() {
    for (const { canvas, ctx, box, art, frames } of this.parts) {
      if (!ctx) continue;
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);
      if (!art.length) continue;
      const w = box.right - box.left, h = box.bottom - box.top;
      ctx.save();
      ctx.beginPath();
      for (const r of art) ctx.rect((r.left - box.left) * width / w, (r.top - box.top) * height / h,
        (r.right - r.left) * width / w, (r.bottom - r.top) * height / h);
      ctx.clip();
      this.sources.forEach((source, i) => {
        const r = frames[i];
        if (!source.width || !source.height || !r.width || !r.height || !overlaps(box, r)) return;
        ctx.drawImage(source, (r.left - box.left) * width / w, (r.top - box.top) * height / h, r.width * width / w, r.height * height / h);
      });
      ctx.restore();
    }
  }
}
