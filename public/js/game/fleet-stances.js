// Stances are named presets for native Guard orders; the simulation (including
// the worker and saves) owns every accepted order, not this panel.
const capital = u => u.sizeClass === 'CAPITAL' || u.sizeClass === 'SUPER';
const wing = u => u.isSquad || u.isFighter;
const near = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

export function stanceOf(unit) {
  const order = unit.order;
  if (order?.kind !== 'guard') {
    if (order?.guard && !order.guard.dead) return 'Direct order · escort on completion';
    if (order?.kind === 'move') return 'Direct order · Move';
    if (order?.kind === 'attackmove') return 'Direct order · Attack move';
    if (order?.kind === 'attack') return 'Direct order · Attack';
    return 'No stance active';
  }
  const target = order.target;
  if (!target) return Number.isFinite(order.x) ? 'Hold position' : 'Guard';
  if (target.dead) return 'No stance active';
  if (capital(target)) return wing(unit) ? 'Screen fleet' : 'Stay with flagship';
  return 'Guard';
}

export class FleetStances {
  constructor(stack, ui) {
    this.ui = ui;
    this.node = document.createElement('section');
    this.node.className = 'space-stance-panel';
    this.node.hidden = true;
    this.node.setAttribute('aria-label', 'Fleet stances');
    const title = document.createElement('strong');
    title.textContent = 'Fleet stances';
    this.line = document.createElement('small');
    this.row = document.createElement('div');
    this.row.className = 'space-stance-actions';
    this.node.append(title, this.row, this.line);
    this.buttons = ['Hold position', 'Stay with flagship', 'Screen fleet'].map((label, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
      });
      b.addEventListener('click', () => this.apply(i));
      this.row.append(b);
      return b;
    });
    stack.append(this.node);
  }

  read() {
    const ui = this.ui;
    const units = ui.mine().filter(u => !u.hyper && (u.isMobile || u.isSquad));
    const ships = units.filter(u => !wing(u) && !capital(u));
    const wings = units.filter(wing);
    const available =
      !!units.length &&
      !ui.placing &&
      !ui.armed &&
      !ui.direct &&
      !ui.track?.on &&
      !ui.moveDrag?.on &&
      !ui.game.over &&
      !ui.game.controlsLocked &&
      !ui.game.cine?.on &&
      !ui.game.tacticalCinematics?.on &&
      !ui.game.tacticalMovies?.active &&
      !ui.game.menus?.open;
    return { units, ships, wings, available };
  }

  flagship(list) {
    if (!list.length) return null;
    const x = list.reduce((s, u) => s + u.x, 0) / list.length;
    const y = list.reduce((s, u) => s + u.y, 0) / list.length;
    const at = { x, y };
    let nearest = null;
    for (const u of this.ui.world.units) {
      if (u.player !== this.ui.player || u.dead || u.hyper || !u.isMobile || !capital(u)) continue;
      if (!nearest || near(u, at) < near(nearest, at)) nearest = u;
    }
    return nearest;
  }

  apply(index) {
    const { units, ships, wings, available } = this.read();
    if (!available) return;
    if (index === 0) {
      for (const u of units) this.ui.game.command({ c: 'guard', u: [u.id], x: u.x, y: u.y });
      return;
    }
    const list = index === 1 ? ships : wings;
    const target = this.flagship(list);
    if (target) this.ui.game.command({ c: 'guard', u: list.map(u => u.id), t: target.id });
  }

  update() {
    const { units, ships, wings, available } = this.read();
    if (this.node.hidden !== !available) this.node.hidden = !available;
    if (!available) return;
    // Only inspect a flagship when an eligible selection changes or the battle advances.
    const time = this.ui.world.time;
    if (this.time !== time || this.selection !== this.ui.selection) {
      this.selection = this.ui.selection;
      this.time = time;
      this.buttons[1].disabled = !this.flagship(ships);
      this.buttons[2].disabled = !this.flagship(wings);
    }
    const active = new Set(units.map(stanceOf));
    const status = active.size === 1 ? [...active][0] : 'Mixed orders';
    for (const button of this.buttons) {
      const pressed = String(button.textContent === status);
      if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
    }
    const text = `Active: ${status}${this.buttons[1].disabled && this.buttons[2].disabled ? ' · Escort and screen need a flagship and eligible ships.' : ''}`;
    if (this.line.textContent !== text) this.line.textContent = text;
  }
}
