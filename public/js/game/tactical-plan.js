export class TacticalPlan {
  constructor(game, parent) {
    this.game = game;
    this.orders = [];
    this.node = document.createElement('details');
    this.node.className = 'tactical-plan space-stance-panel';
    this.node.hidden = true;
    const title = document.createElement('summary');
    title.textContent = 'Plan moves while paused';
    const note = document.createElement('small');
    note.textContent = 'With this panel open, move and attack-move commands are drafts. They execute in order on resume.';
    this.list = document.createElement('ol');
    this.node.append(title, note, this.list);
    parent.append(this.node);
  }
  update() {
    const g = this.game;
    this.node.hidden = !g.paused || !!g.over || !!g.endScreen || !!g.menus?.open || !!g.cine?.on;
    if (g.over) this.orders.length = 0;
  }
  capture(cmd) {
    if (!this.game.paused || !this.node.open || this.node.hidden || cmd.c !== 'move') return false;
    if (!Array.isArray(cmd.u) || !cmd.u.length || !Number.isFinite(cmd.x) || !Number.isFinite(cmd.y)) return false;
    if (this.orders.length === 12) {
      this.game.message('Plan is full · remove one draft move first.', 'bad');
      return true;
    }
    this.orders.push(structuredClone(cmd));
    this.paint();
    return true;
  }
  paint() {
    this.list.replaceChildren();
    const button = (row, label, run, disabled = false) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.disabled = disabled;
      b.onclick = run;
      b.onkeydown = e => {
        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
      };
      row.append(b);
    };
    this.orders.forEach((o, i) => {
      const row = document.createElement('li');
      row.textContent = `${o.attack ? 'Attack move' : 'Move'} · ${o.u.length} selected · ${Math.round(o.x)}, ${Math.round(o.y)} `;
      button(
        row,
        'Earlier',
        () => {
          [this.orders[i - 1], this.orders[i]] = [this.orders[i], this.orders[i - 1]];
          this.paint();
          this.list.children[i - 1]?.querySelector('button:not(:disabled)')?.focus();
        },
        !i
      );
      button(row, 'Remove', () => {
        this.orders.splice(i, 1);
        this.paint();
        (
          this.list.children[Math.min(i, this.orders.length - 1)]?.querySelector('button:not(:disabled)') ||
          this.node.querySelector('summary')
        )?.focus();
      });
      this.list.append(row);
    });
  }
  draw(ctx, renderer) {
    if (!this.game.paused || this.node.hidden || !this.orders.length) return;
    const p = {};
    ctx.save();
    ctx.font = '600 14px system-ui';
    ctx.textAlign = 'center';
    this.orders.forEach((o, i) => {
      renderer.project(o.x, o.y, 0, p);
      if (p.behind || p.x < 12 || p.x > renderer.width - 12 || p.y < 12 || p.y > renderer.height - 12) return;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 12, 0, 2 * Math.PI);
      ctx.fillStyle = '#0b1b28';
      ctx.fill();
      ctx.strokeStyle = '#9feaff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillText(String(i + 1), p.x, p.y + 5);
    });
    ctx.restore();
  }
  commit() {
    if (this.game.paused || !this.orders.length) return;
    const orders = this.orders.splice(0),
      seen = new Set();
    for (const o of orders) {
      const solo = o.u.filter(id => !seen.has(id)),
        repeat = o.u.filter(id => seen.has(id));
      if (solo.length) this.game.command({ ...o, u: solo });
      if (repeat.length) this.game.command({ ...o, u: repeat, waypoint: true });
      for (const id of o.u) seen.add(id);
    }
    this.paint();
  }
}
