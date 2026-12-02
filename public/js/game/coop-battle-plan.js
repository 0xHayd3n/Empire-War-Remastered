// Local presentation messages, not lockstep commands or a save field.
export const planKinds = ['Rally point', 'Drop lane', 'Priority target'];
export function validatePlan(message, bounds) {
  if (!planKinds.includes(message.kind) || !Number.isFinite(message.x) || !Number.isFinite(message.y)) return null;
  const clamp = (v, axis) => Math.round(Math.max(bounds.min[axis], Math.min(bounds.max[axis], v)));
  return { kind: message.kind, x: clamp(message.x, 'x'), y: clamp(message.y, 'y') };
}
export class CoopPlan {
  constructor(game, parent) {
    this.game = game;
    const root = (this.root = document.createElement('div'));
    root.className = 'coop-plan';
    const pick = document.createElement('select');
    pick.setAttribute('aria-label', 'Battle plan marker');
    for (const name of planKinds) pick.add(new Option(name, name));
    const place = (this.place = document.createElement('button'));
    place.type = 'button';
    place.textContent = 'Place marker';
    place.onclick = () => {
      this.placing = this.placing ? null : pick.value;
      place.textContent = this.placing ? 'Cancel marker' : 'Place marker';
    };
    this.line = document.createElement('span');
    this.line.setAttribute('role', 'status');
    const ack = (this.ack = document.createElement('button'));
    ack.type = 'button';
    ack.textContent = 'Acknowledge marker';
    ack.hidden = true;
    ack.onclick = () => {
      if (this.marker) game.lock?.sendPlan({ ack: this.marker.id });
    };
    root.append(pick, place, this.line, ack);
    parent.append(root);
  }
  mapClick(event) {
    if (!this.placing) return false;
    const point = this.game.renderer.pickGround(event.clientX, event.clientY);
    if (event.button === 0 && point) this.game.lock?.sendPlan({ kind: this.placing, x: point.x, y: point.y });
    this.placing = null;
    this.place.textContent = 'Place marker';
    return true;
  }
  show(marker) {
    this.marker = marker;
    const own = marker.peer === this.game.setup.net.me;
    this.line.textContent = `${marker.kind} · ${marker.ack ? 'acknowledged' : own ? 'sent to partner' : 'partner marker'}`;
    this.ack.hidden = own || !!marker.ack;
  }
  draw(ctx, view) {
    if (!this.marker) return;
    const { x, y, kind } = this.marker;
    const p = view.project(x, y, 0, {});
    if (p.behind || p.x < 0 || p.x > view.width || p.y < 0 || p.y > view.height) return;
    ctx.save();
    ctx.font = 'bold 14px system-ui';
    ctx.textAlign = 'center';
    const width = ctx.measureText(kind).width + 14;
    ctx.fillStyle = '#071322';
    ctx.fillRect(p.x - width / 2, p.y - 29, width, 21);
    ctx.fillStyle = '#a7f3ff';
    ctx.fillText(kind, p.x, p.y - 14);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
    ctx.strokeStyle = '#a7f3ff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}
