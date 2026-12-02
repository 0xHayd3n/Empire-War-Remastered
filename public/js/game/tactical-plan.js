import { lineGlyph } from './battleline-actions.js';

const PLAN_LABEL = 'Plan moves while paused';
const stopActivationKeys = e => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.stopPropagation();
    if (e.type === 'keydown' && e.repeat) e.preventDefault();
  }
};

export class TacticalPlan {
  constructor(game, parent) {
    this.game = game;
    this.orders = [];
    this.node = document.createElement('details');
    this.node.className = 'tactical-plan space-stance-panel';
    this.node.hidden = true;
    const title = document.createElement('summary');
    title.textContent = PLAN_LABEL;
    this.title = title;
    const note = document.createElement('small');
    note.textContent = 'With this panel open, move and attack-move commands are drafts. They execute in order on resume.';
    this.list = document.createElement('ol');
    this.node.append(title, note, this.list);
    // Let the disclosure and its buttons activate without triggering battle hotkeys.
    this.node.onkeydown = this.node.onkeyup = stopActivationKeys;
    parent.append(this.node);
  }
  place(map, banks) {
    if (!map || !banks) {
      if (!this.deck) return;
      this.node.append(this.list);
      this.deck.toggle.remove();
      this.deck.drafts.remove();
      this.deck.guide.remove();
      this.deck = null;
      this.node.removeAttribute('data-docked');
      return;
    }
    if (this.deck) return;
    const doc = map.ownerDocument,
      toggle = doc.createElement('button'),
      count = doc.createElement('span'),
      drafts = doc.createElement('section'),
      caption = doc.createElement('strong'),
      guide = doc.createElement('p');
    toggle.type = 'button';
    toggle.className = 'deck-plan-toggle deck-quick-tile';
    toggle.title = `${PLAN_LABEL} · draft Move and Attack Move orders for resume`;
    toggle.setAttribute('aria-label', PLAN_LABEL);
    toggle.setAttribute('aria-controls', 'deck-plan-drafts');
    count.className = 'deck-plan-count';
    count.setAttribute('aria-hidden', 'true');
    toggle.append(lineGlyph(toggle, 'deck-quick-glyph', ['M5 5h3m8 0h3v16H5V5zm3-2h8v4H8zm0 14v-4h7m-2-2 2 2-2 2']), count);
    toggle.onkeydown = toggle.onkeyup = stopActivationKeys;
    toggle.onclick = () => {
      if (!this.available()) return;
      this.node.open = !this.node.open;
      this.paintDeck();
    };
    drafts.id = drafts.className = 'deck-plan-drafts';
    drafts.setAttribute('aria-label', 'Draft moves');
    caption.setAttribute('aria-live', 'polite');
    drafts.append(caption, this.list);
    drafts.onkeydown = drafts.onkeyup = stopActivationKeys;
    this.node.setAttribute('data-docked', '');
    map.append(toggle);
    guide.className = 'deck-plan-guide';
    guide.textContent = 'Draft Move or Attack Move. Resume to send.';
    banks.after(drafts, guide);
    this.deck = { toggle, count, drafts, caption, guide };
    this.update();
  }
  available() {
    const g = this.game;
    return !!g.paused && !g.over && !g.endScreen && !g.menus?.open && !g.cine?.on;
  }
  paintDeck() {
    if (!this.deck) return;
    const { toggle, count, drafts, caption, guide } = this.deck,
      available = this.available(),
      n = this.orders.length,
      summary = `${n} draft ${n === 1 ? 'move' : 'moves'} · send on resume`;
    if (toggle.hidden === available) toggle.hidden = !available;
    if (toggle.getAttribute('aria-pressed') !== String(this.node.open)) toggle.setAttribute('aria-pressed', String(this.node.open));
    if (count.textContent !== (n ? String(n) : '')) count.textContent = n ? String(n) : '';
    if (count.hidden === !!n) count.hidden = !n;
    const showDrafts = available && n > 0;
    if (drafts.hidden === showDrafts) drafts.hidden = !showDrafts;
    const showGuide = available && this.node.open && !n;
    if (guide.hidden === showGuide) guide.hidden = !showGuide;
    if (caption.textContent !== summary) caption.textContent = summary;
  }
  update() {
    const g = this.game;
    const available = this.available();
    if (this.node.hidden === available) this.node.hidden = !available;
    if (g.over && this.orders.length) {
      this.orders.length = 0;
      this.paint();
    } else this.paintDeck();
  }
  capture(cmd) {
    if (!this.available() || !this.node.open || cmd.c !== 'move') return false;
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
      row.append(b);
    };
    this.orders.forEach((o, i) => {
      const row = document.createElement('li');
      const type = o.attack ? 'Attack move' : 'Move',
        summary = this.list.ownerDocument.createElement('span'),
        coords = this.list.ownerDocument.createElement('span');
      summary.className = 'deck-plan-move';
      summary.textContent = `${type} · ${o.u.length} selected`;
      coords.className = 'deck-plan-coords';
      coords.textContent = ` · ${Math.round(o.x)}, ${Math.round(o.y)} `;
      row.append(summary, coords);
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
          this.deck?.toggle ||
          this.title
        )?.focus();
      });
      this.list.append(row);
    });
    this.paintDeck();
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
