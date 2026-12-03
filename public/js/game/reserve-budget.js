import { reserveCards, reserveSignature } from './reservecards.js';
import { reinforcePop } from './sim.js';
import { db } from '../gamedata.js';
export function reserveBudget(cards, amounts, room) {
  const used = cards.reduce((n, c, i) => n + reinforcePop(c.type) * Math.min(c.count, Math.max(0, Math.trunc(Number(amounts[i]) || 0))), 0);
  return { used, room, fits: used <= room };
}
export class ReserveBudget {
  constructor(ui, parent) {
    this.ui = ui;
    this.node = document.createElement('details');
    this.node.className = 'space-stance-panel reserve-budget';
    const title = document.createElement('summary');
    title.textContent = 'Reserve capacity planner';
    this.status = document.createElement('p');
    this.status.setAttribute('role', 'status');
    this.form = document.createElement('div');
    this.node.append(title, this.status, this.form);
    parent.append(this.node);
  }
  update() {
    const { ui } = this;
    const cards = reserveCards(ui.player);
    this.node.hidden = !cards.length;
    if (!cards.length || !this.node.open) return;
    const sig = reserveSignature(cards);
    if (sig !== this.sig) {
      this.sig = sig;
      this.form.replaceChildren();
      this.counts = cards.map(({ type, count }) => {
        const name = db.t(type.str('Text_ID')) || type.name,
          label = document.createElement('label'),
          number = document.createElement('input');
        label.textContent = `${name} · ${reinforcePop(type)} pop `;
        number.type = 'number';
        number.min = 0;
        number.max = count;
        number.value = 0;
        number.setAttribute('aria-label', `${name} reserve quantity (0–${count})`);
        number.onkeydown = e => e.stopPropagation();
        label.append(number);
        this.form.append(label);
        return number;
      });
    }
    const b = reserveBudget(
      cards,
      this.counts.map(e => e.value),
      ui.world.popRoom(ui.player)
    );
    const text = `${b.used} / ${b.room} population · ${b.fits ? 'fits' : 'over capacity'} · preview only`;
    if (this.status.textContent !== text) this.status.textContent = text;
  }
}
