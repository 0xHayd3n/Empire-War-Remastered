// Additive presentation. The mounted profile still owns units, orders, art, and rules.
export function spaceShowcaseEnabled(setup, { skirmish, universal }) {
  return !!(universal && skirmish && setup.mode === 'space' && !setup.net && !setup.replay && !setup.spectate);
}

const titles = {
  arrival: 'Hyperspace arrival',
  disabled: 'Enemy hardpoint down',
  lost: 'Our hardpoint lost'
};
const pulseTime = 0.65;

export class SpaceShowcase {
  constructor(hud) {
    this.node = document.createElement('div');
    this.node.className = 'space-showcase';
    const live = document.createElement('div');
    live.setAttribute('role', 'status');
    this.readout = document.createElement('div');
    this.readout.className = 'space-showcase-readout';
    this.readout.hidden = true;
    this.title = document.createElement('strong');
    this.detail = document.createElement('span');
    this.readout.append(this.title, this.detail);
    live.append(this.readout);
    this.node.append(live);
    hud.append(this.node);
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.pulses = [];
    this.left = 0;
    this.p = {};
    this.q = {};
  }

  push({ kind, unit, part, x, y, z, heading, span }) {
    if (!titles[kind]) return;
    // When several ships jump together, keep the effect bounded. An arrival
    // cannot erase a hardpoint result that is still being read.
    if (this.pulses.length === 4) this.pulses.shift();
    this.pulses.push({ kind, x, y, z, heading, span, age: 0 });
    if (kind === 'arrival' && this.left > 0 && this.readout.dataset.kind !== 'arrival') return;
    this.left = 4;
    this.readout.dataset.kind = kind;
    this.title.textContent = titles[kind];
    this.detail.textContent = part ? `${unit} · ${part}` : unit;
  }

  update(dt, visible) {
    this.visible = visible;
    if (this.left > 0 && (this.left -= dt) <= 0) {
      this.title.textContent = '';
      this.detail.textContent = '';
    }
    const hidden = !visible || this.left <= 0;
    if (this.readout.hidden !== hidden) this.readout.hidden = hidden;
    let n = 0;
    for (const p of this.pulses) if ((p.age += dt) < pulseTime) this.pulses[n++] = p;
    this.pulses.length = n;
  }

  avoidReserveTray(open) {
    const tray = open && document.getElementById('reinforceWin');
    const rect = tray && !tray.classList.contains('hidden') && tray.getBoundingClientRect();
    const narrow = innerWidth <= 800;
    const defaultTop = narrow ? 110 : 48;
    const overlaps = rect && rect.width > 0 && rect.left < 302 && rect.bottom > defaultTop && rect.top < defaultTop + 215;
    const beside = overlaps && innerWidth >= 1180 && rect.right + 300 <= innerWidth / 2 - 40;
    const left = beside ? `${Math.ceil(rect.right) + 8}px` : '';
    const top = overlaps && !beside ? `${Math.ceil(rect.bottom) + 8}px` : '';
    if (this.trayLeft !== left || this.trayTop !== top) {
      this.trayLeft = left;
      this.trayTop = top;
      this.node.style.setProperty('--showcase-left', left);
      this.node.style.setProperty('--showcase-top', top);
      this.node.dispatchEvent(new Event('swr-hud-anchor', { bubbles: true }));
    }
  }

  destroy() {
    this.node.remove();
  }

  draw(g, renderer) {
    if (!this.visible || !this.pulses.length || this.motion.matches) return;
    const p = this.p,
      q = this.q;
    g.save();
    for (const fx of this.pulses) {
      renderer.project(fx.x, fx.y, fx.z, p);
      if (p.behind || p.x < -40 || p.y < -40 || p.x > renderer.width + 40 || p.y > renderer.height + 40) continue;
      const fade = 1 - fx.age / pulseTime;
      if (fx.kind === 'arrival') {
        renderer.project(fx.x - fx.span * Math.cos(fx.heading), fx.y - fx.span * Math.sin(fx.heading), fx.z, q);
        const dx = q.x - p.x,
          dy = q.y - p.y,
          length = Math.hypot(dx, dy);
        if (q.behind || !Number.isFinite(length) || length < 2) continue;
        const k = Math.min(1, 180 / length) * (0.4 + 0.6 * fade);
        const x = p.x + dx * k,
          y = p.y + dy * k;
        const trail = g.createLinearGradient(x, y, p.x, p.y);
        trail.addColorStop(0, 'rgba(103,171,255,0)');
        trail.addColorStop(0.7, '#67abff');
        trail.addColorStop(1, '#e3fbff');
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(p.x, p.y);
        g.strokeStyle = trail;
        g.globalAlpha = fade * 0.34;
        g.lineWidth = 11 * fade + 3;
        g.stroke();
        g.globalAlpha = fade * 0.85;
        g.lineWidth = 2 + fade * 2;
        g.stroke();
      } else {
        g.globalAlpha = fade;
        g.strokeStyle = fx.kind === 'lost' ? '#ffad9e' : '#ffd691';
        g.lineWidth = 2;
        const r = 13 + (1 - fade) * 9;
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          g.beginPath();
          g.arc(p.x, p.y, r, a + 0.24, a + Math.PI / 2 - 0.24);
          g.stroke();
        }
      }
    }
    g.restore();
  }
}
