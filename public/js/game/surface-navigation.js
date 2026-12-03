// One wheel gesture chooses a stage. Momentum from that gesture must never
// carry through to ground magnification or back out to the galaxy.
export class SurfaceNavigation {
  constructor(surface) {
    this.s = surface;
    this.reset();
  }
  reset() {
    this.endPan();
    this.last = -Infinity;
    this.latched = false;
    this.direction = 0;
  }
  wheel(e) {
    const s = this.s,
      d = Math.sign(e.deltaY);
    if (!d || s.drag || this.pan) return;
    const now = performance.now(),
      fresh = now - this.last > 220 || d !== this.direction;
    this.last = now;
    this.direction = d;
    if (fresh) this.latched = false;
    if (this.latched) return;
    if (s.game.view.dir) {
      if (d === 1 && s.game.view.dir > 0) s.game.zoomOut();
      else if (d === -1 && s.game.view.dir < 0) s.game.zoomIn(s.planet.index);
      this.latched = true;
      return;
    }
    const z = s.zoomTarget || 0;
    if (!z) {
      if (d < 0) s.setGround(true);
      else s.game.zoomOut();
      this.latched = true;
      return;
    }
    if (d > 0 && z <= 1.001) {
      s.setGround(false);
      this.latched = true;
      return;
    }
    const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    const next = Math.max(1, z - Math.max(-220, Math.min(220, pixels)) / 400);
    s.setZoom(next);
    if (next === 1) this.latched = true;
  }
  beginPan(e) {
    const s = this.s;
    if (
      this.pan ||
      e.button !== 0 ||
      e.pointerType !== 'mouse' ||
      !s.ground ||
      !s.field ||
      s.decisionMode ||
      s.drag ||
      e.target.closest('button,a,select,input,.sc-fleets,.sc-brief,.sc-tray,.sc-roster,.sc-encounter,.sc-callouts span')
    )
      return false;
    this.pan = { id: e.pointerId, x: e.clientX, y: e.clientY };
    s.root.setPointerCapture(e.pointerId);
    s.root.classList.add('sc-panning');
    e.preventDefault();
    return true;
  }
  movePan(e) {
    const p = this.pan;
    if (!p || p.id !== e.pointerId) return false;
    this.s.field?.panBy(e.clientX - p.x, e.clientY - p.y);
    p.x = e.clientX;
    p.y = e.clientY;
    return true;
  }
  endPan(id) {
    const p = this.pan;
    if (!p || (id != null && id !== p.id)) return false;
    this.pan = null;
    const root = this.s.root;
    if (root.hasPointerCapture(p.id)) root.releasePointerCapture(p.id);
    root.classList.remove('sc-panning');
    return true;
  }
}
