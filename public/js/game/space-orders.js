// A read-only view of the selected ship's accepted orders, not of its steering path.
const moveName = { move: 'Move', attackmove: 'Attack move' };
const isMove = order => order && Object.hasOwn(moveName, order.kind) && Number.isFinite(order.x) && Number.isFinite(order.y);
const maxWaypoints = 8;

export class SpaceOrders {
  constructor(stack) {
    this.node = document.createElement('section');
    this.node.className = 'space-order-readout';
    this.node.setAttribute('aria-label', 'Movement orders');
    this.node.hidden = true;
    this.heading = document.createElement('strong');
    this.status = document.createElement('span');
    this.status.setAttribute('role', 'status');
    this.hint = document.createElement('small');
    this.node.append(this.heading, this.status, this.hint);
    stack.append(this.node);
    this.destinations = [];
    this.points = Array.from({ length: maxWaypoints + 2 }, () => ({}));
  }

  update(ui) {
    const g = ui.game;
    const ship = ui.selection.length === 1 ? ui.selection[0] : null;
    const moving = isMove(ship?.order);
    const armed = ui.armed === 'waypoint';
    const visible =
      ship &&
      ship.player === ui.player &&
      (ship.isMobile || ship.isSquad) &&
      !ship.dead &&
      !ship.hyper &&
      (moving || armed) &&
      !g.endScreen &&
      !g.cine?.on &&
      !g.tacticalCinematics?.on &&
      !g.controlsLocked &&
      !g.tacticalMovies?.active &&
      !g.menus?.open &&
      !ui.placing &&
      !ui.direct &&
      !ui.track?.on &&
      !ui.r.chase?.on;
    this.ship = visible ? ship : null;
    if (this.node.hidden !== !visible) this.node.hidden = !visible;
    this.destinations.length = 0;
    if (!visible) return;
    let count = 0;
    if (moving) {
      this.destinations.push(ship.order);
      for (const waypoint of ship.queue || []) {
        if (!isMove(waypoint)) continue;
        if (++count <= maxWaypoints) this.destinations.push(waypoint);
      }
    }
    const title = ship.name;
    const status = moving ? `Now: ${moveName[ship.order.kind]} · ${count} queued` : 'No move in progress';
    const append =
      armed ||
      (moving && !ui.armed && (ui.keys.has('ShiftLeft') || ui.keys.has('ShiftRight') || ui.keys.has('AltLeft') || ui.keys.has('AltRight')));
    const hint = armed
      ? moving
        ? 'Waypoint mode: left-click to add. Esc to exit.'
        : 'Waypoint mode: left-click to start a route. Esc to exit.'
      : append
        ? 'Right-click empty space to add a waypoint.'
        : ui.armed === 'move' || ui.armed === 'attackmove'
          ? 'Right-click empty space to replace the route.'
          : ui.armed
            ? 'Esc to exit the armed command.'
            : 'Shift + right-click to add. Right-click to replace.';
    if (this.heading.textContent !== title) this.heading.textContent = title;
    if (this.status.textContent !== status) this.status.textContent = status;
    if (this.hint.textContent !== hint) this.hint.textContent = hint;
    const intent = append ? 'append' : 'default';
    if (this.node.dataset.intent !== intent) this.node.dataset.intent = intent;
  }

  draw(ctx, r) {
    if (!this.ship || !this.destinations.length) return;
    const p = this.points;
    r.project(this.ship.x, this.ship.y, this.ship.z ?? this.ship.fighters?.[0]?.z ?? 0, p[0]);
    for (let i = 0; i < this.destinations.length; i++) {
      const order = this.destinations[i];
      r.project(order.x, order.y, 0, p[i + 1]);
    }
    ctx.save();
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 1; i <= this.destinations.length; i++) {
      const from = p[i - 1],
        to = p[i],
        now = i === 1;
      const ink = now ? '#9feaff' : '#c1d0e2';
      if (!from.behind && !to.behind) {
        ctx.setLineDash(now ? [] : [5, 5]);
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.strokeStyle = '#101b28';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    // Paint labels after every leg, so the next leg never crosses a numeral.
    ctx.setLineDash([]);
    for (let i = this.destinations.length; i > 0; i--) {
      const to = p[i], now = i === 1;
      if (to.behind || to.x < 22 || to.y < 14 || to.x > r.width - 22 || to.y > r.height - 14) continue;
      const half = now ? 21 : 11;
      const ink = now ? '#9feaff' : '#c1d0e2';
      ctx.fillStyle = '#101b28';
      ctx.fillRect(to.x - half, to.y - 10, half * 2, 20);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1;
      ctx.strokeRect(to.x - half, to.y - 10, half * 2, 20);
      ctx.fillStyle = ink;
      ctx.fillText(now ? 'NOW' : String(i - 1), to.x, to.y);
    }
    ctx.restore();
  }
}
