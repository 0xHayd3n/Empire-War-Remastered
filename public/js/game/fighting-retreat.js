export class FightingRetreatPanel {
  constructor(game, parent) {
    this.game = game;
    const node = (this.node = document.createElement('details'));
    node.className = 'convoy-run-readout fighting-retreat';
    const title = document.createElement('summary');
    title.textContent = 'Fighting retreat';
    this.status = document.createElement('small');
    this.go = document.createElement('button');
    this.go.type = 'button';
    this.go.textContent = 'Withdraw selected ships';
    this.go.onclick = () => {
      const { leaving, issue } = this.read();
      if (!issue) game.command({ c: 'withdraw', u: leaving.map(u => u.id) });
    };
    node.append(title, this.status, this.go);
    parent.append(node);
    this.update();
  }
  read() {
    const g = this.game,
      r = g.retreat;
    const ready = r.a.units(g.human).filter(u => !u.isFighter);
    const selected = g.ui.mine();
    const leaving = ready.filter(u => selected.includes(u));
    const { time } = g.world;
    const remaining = Math.ceil(r.allowedAfter() - (time - r.start));
    const issue = g.over
      ? 'Battle ended'
      : r.active || r.flight
        ? 'Withdrawal in progress'
        : remaining > 0
          ? `Retreat opens in ${remaining}s`
          : r.canRetreat(g.human)
            ? 'Native retreat is blocked'
            : !leaving.length
              ? 'Select one or more jump-capable ships'
              : leaving.length === ready.length
                ? 'Leave at least one eligible escort on the field'
                : '';
    return { remaining, ready, selected, leaving, issue };
  }
  update() {
    if (!this.node.open) return;
    const { ready, selected, leaving, issue } = this.read();
    const status = `${ready.length} jump-capable · ${leaving.length} selected to leave · ${selected.length - leaving.length} selected ineligible${issue ? ' · ' + issue : ''}`;
    if (this.status.textContent !== status) this.status.textContent = status;
    this.go.disabled = !!issue || this.game.controlsLocked || this.game.menus?.open;
  }
  destroy() {
    this.node.remove();
  }
}
