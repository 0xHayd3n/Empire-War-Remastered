const TTL = 20;
const MAX_CONTACTS = 96;

// Store plain observed points, not references to live entities. Lost contacts
// can neither update themselves in fog nor become valid order targets.
export class LastKnownContacts {
  constructor() {
    this.records = new Map();
  }

  observe(id, x, y, at) {
    if (!this.records.has(id) && this.records.size >= MAX_CONTACTS) this.records.delete(this.records.keys().next().value);
    this.records.set(id, { x, y, at });
  }

  *stale(time, visible) {
    for (const [id, p] of this.records) {
      const age = time - p.at;
      if (age >= TTL || age < 0) this.records.delete(id);
      else if (!visible.has(id)) yield { ...p, age };
    }
  }

  clear() {
    this.records.clear();
    this.visible?.clear();
  }

  update(ui, units) {
    const world = ui.world;
    if (!world.fog || world.reveal || ui.game.reveal) {
      this.clear();
      return;
    }
    const me = ui.player;
    const visible = (this.visible ||= new Set());
    visible.clear();
    const seen = u => !u.dead && !u.hyper && !u.cloaked && !u.scriptHidden && !u.limbo && !!(u.seenBy & me.bit);
    for (const u of units) {
      if (u.player.id < 0 || u.player.team === me.team || u.dead || u.hyper || u.isPad || (!u.isMobile && !u.isSquad)) continue;
      // One marker per squadron; only a visible member can supply the point.
      const spot = u.isSquad ? u.fighters.find(seen) : seen(u) ? u : null;
      if (!spot) continue;
      visible.add(u.id);
      this.observe(u.id, spot.x, spot.y, world.time);
    }
  }

  draw(ctx, ui) {
    if (!this.records.size) return;
    const world = ui.world;
    ctx.save();
    ctx.font = '600 12px system-ui';
    ctx.textAlign = 'center';
    let shown = 0;
    for (const p of this.stale(world.time, this.visible)) {
      if (shown >= 12 || !world.viewFogged(p.x, p.y)) continue;
      const r = ui.r.project(p.x, p.y, 0, {});
      if (r.behind || r.x < 45 || r.x > ui.r.width - 45 || r.y < 30 || r.y > ui.r.height - 70) continue;
      const text = `Last seen · ${Math.floor(p.age)}s`;
      const width = ctx.measureText(text).width + 10;
      ctx.strokeStyle = '#e8bb83';
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(r.x - 8, r.y - 8, 16, 16);
      ctx.fillStyle = '#101b28';
      ctx.fillRect(r.x - width / 2, r.y - 28, width, 16);
      ctx.fillStyle = '#ffe1bb';
      ctx.fillText(text, r.x, r.y - 16);
      shown++;
    }
    ctx.restore();
  }
}
