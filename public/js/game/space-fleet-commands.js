// Presentation for the Abregado-rae command pilot. The live selection, groups,
// reserve hand and orders still belong to the tactical UI.
const roles = { fighters: 'Fighters', escorts: 'Escorts', capital: 'Capital ships', support: 'Support' };

function fleetRole(u) {
  if (!u.isMobile && !u.isSquad) return '';
  if (u.isFighter || u.sizeClass === 'FIGHTER' || u.sizeClass === 'BOMBER') return 'fighters';
  if (u.sizeClass === 'CORVETTE' || u.sizeClass === 'FRIGATE') return 'escorts';
  if (u.sizeClass === 'CAPITAL' || u.sizeClass === 'SUPER') return 'capital';
  return 'support';
}

function text(node, next) {
  if (node.textContent !== next) node.textContent = next;
}

function button(parent, label, action) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.addEventListener('keydown', e => {
    if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
  });
  b.addEventListener('click', action);
  parent.append(b);
  return b;
}

function inBattle(ui) {
  const g = ui.game;
  return (
    !g.endScreen &&
    !g.controlsLocked &&
    !g.cine?.on &&
    !g.tacticalCinematics?.on &&
    !g.tacticalMovies?.active &&
    !g.menus?.open &&
    !ui.direct &&
    !ui.track?.on &&
    !ui.r.chase?.on
  );
}

function rosterText(members) {
  const names = new Map();
  for (const u of members) names.set(u.name, (names.get(u.name) || 0) + 1);
  return [...names].map(([name, count]) => (count > 1 ? `${count} × ${name}` : name)).join(' · ');
}

export class SpaceFleetPanel {
  constructor(stack, ui) {
    this.ui = ui;
    this.node = document.createElement('section');
    this.node.className = 'space-fleet-panel';
    this.node.setAttribute('aria-label', 'Fleet selection and control groups');
    this.node.hidden = true;
    this.filters = document.createElement('div');
    this.filters.className = 'space-fleet-filters';
    this.filters.setAttribute('role', 'group');
    this.filters.setAttribute('aria-label', 'Filter current selection');
    this.filters.hidden = true;
    const filterTitle = document.createElement('strong');
    filterTitle.textContent = 'Filter selection';
    this.filters.append(filterTitle);
    this.filterButtons = Object.entries(roles).map(([role, label]) => {
      const b = button(this.filters, label, () => {
        if (!this.available()) return;
        const next = ui.mine().filter(u => fleetRole(u) === role);
        if (!next.length) return;
        ui.select(next, false);
        // Narrowing removes the filters. Return keyboard focus to the field,
        // not to a disappearing button or an unrelated command.
        if (document.activeElement === b) this.focusField();
      });
      return [role, label, b];
    });
    this.groups = document.createElement('div');
    this.groups.hidden = true;
    const heading = document.createElement('strong');
    heading.textContent = 'Control groups';
    const row = document.createElement('div');
    row.className = 'space-fleet-groups';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Recall a control group');
    this.detail = document.createElement('small');
    this.groups.append(heading, row, this.detail);
    this.groupButtons = Array.from({ length: 10 }, (_, n) => {
      const b = button(row, String(n), () => {
        if (this.available()) ui.recallGroup(n);
      });
      const enter = () => {
        this.inspect = n;
      };
      const leave = () => {
        if (this.inspect === n) this.inspect = null;
      };
      b.addEventListener('pointerenter', enter);
      b.addEventListener('pointerleave', leave);
      b.addEventListener('focus', enter);
      b.addEventListener('blur', leave);
      b.hidden = true;
      return b;
    });
    this.node.append(this.filters, this.groups);
    stack.append(this.node);
  }

  focusField() {
    const field = this.ui.r.dom;
    if (!field.hasAttribute('tabindex')) field.tabIndex = -1;
    field.focus({ preventScroll: true });
  }

  available() {
    return inBattle(this.ui) && !this.ui.armed && !this.ui.placing && !this.ui.moveDrag?.on;
  }

  update() {
    const ui = this.ui;
    if (!this.available()) {
      this.node.hidden = true;
      return;
    }
    const counts = {};
    for (const u of ui.mine()) {
      const role = fleetRole(u);
      if (role) counts[role] = (counts[role] || 0) + 1;
    }
    const mixed = Object.keys(counts).length > 1;
    if (!mixed && !ui.groups.size) {
      this.node.hidden = true;
      return;
    }
    if (mixed) {
      for (const [role, label, b] of this.filterButtons) {
        b.hidden = !counts[role];
        if (counts[role]) text(b, `${label} · ${counts[role]}`);
      }
    }
    this.filters.hidden = !mixed;
    let first = '',
      picked = '',
      inspected = '';
    for (const [n, b] of this.groupButtons.entries()) {
      const members = ui.groupMembers(n);
      if (!members.length && document.activeElement === b) this.focusField();
      if (b.hidden !== !members.length) b.hidden = !members.length;
      if (!members.length) continue;
      text(b, `${n} · ${members.length}`);
      const current = ui.selection.length === members.length && members.every(u => ui.selection.includes(u));
      if (b.getAttribute('aria-pressed') !== String(current)) b.setAttribute('aria-pressed', String(current));
      // Names only change when that group's live member objects change.
      if (!b.members || members.length !== b.members.length || members.some((u, i) => u !== b.members[i])) {
        b.members = members;
        b.summary = `Group ${n}: ${rosterText(members)}`;
        b.setAttribute('aria-label', b.summary);
      }
      first ||= b.summary;
      if (current) picked ||= b.summary;
      if (this.inspect === n || document.activeElement === b) inspected = b.summary;
    }
    this.groups.hidden = !first;
    text(this.detail, inspected || picked || first);
    this.node.hidden = !mixed && !first;
  }
}

const dropHints = {
  'Outside the battle area': 'Move the drop marker inside the battle area.',
  'Inside an ion storm': 'Move the drop marker clear of the storm.',
  'Inside a nebula': 'Move the drop marker clear of the nebula.',
  'Inside an asteroid field': 'Move the drop marker clear of the asteroids.',
  'Something is in the way of the arrival': 'Find room for the ship and its approach.',
  'An enemy gravity well blocks hyperspace here': 'Choose a location outside the enemy gravity well.',
  'Too close to an enemy structure': 'Move the drop marker farther from the enemy structure.',
  'No line of sight to that area': 'Choose an area your fleet can see.',
  'Population cap reached': 'Free population space before calling in this ship.',
  'Not available': 'Cancel placement and check the reinforcement tray.'
};

export class SpaceCommandFeedback {
  constructor(stack) {
    const live = document.createElement('div');
    live.setAttribute('role', 'status');
    this.node = document.createElement('div');
    this.node.className = 'space-command-feedback';
    this.node.hidden = true;
    this.heading = document.createElement('strong');
    this.reason = document.createElement('span');
    this.next = document.createElement('small');
    this.node.append(this.heading, this.reason, this.next);
    live.append(this.node);
    stack.prepend(live);
  }

  reject(kind, reason, rejectedPoint = null) {
    this.kind = kind;
    this.message = reason;
    this.rejectedPoint = rejectedPoint;
  }

  clear(kind) {
    if (this.kind === kind) this.kind = null;
  }

  update(ui) {
    if (this.kind === 'drop' && !ui.placing) this.kind = null;
    if (this.kind === 'attack' && ui.armed !== 'attack') this.kind = null;
    const pending = !!ui.placing?.receipt;
    this.node.hidden = (!this.kind && !pending) || !inBattle(ui);
    if (this.node.hidden) return;
    if (pending) {
      text(this.heading, 'Reinforcement order sent');
      text(this.reason, ui.game.paused ? 'Resume the battle to confirm placement.' : 'Waiting for the battle to confirm placement.');
      text(this.next, '');
      this.node.dataset.ready = 'true';
      return;
    }
    const drop = this.kind === 'drop';
    const p = ui.placing;
    const blocked = this.message === 'Population cap reached' || this.message === 'Not available';
    const samePoint = drop && this.rejectedPoint && Math.hypot(p.x - this.rejectedPoint.x, p.y - this.rejectedPoint.y) < 20;
    const ready = drop && !blocked && p.ok && !samePoint;
    const reason = drop ? (ready ? 'Valid drop location' : blocked ? this.message : p.why || this.message) : this.message;
    text(this.heading, drop ? (ready ? 'Reinforcements ready' : 'Drop blocked') : 'Attack needs a target');
    text(this.reason, reason);
    text(
      this.next,
      drop
        ? ready
          ? 'Left-click to place, or Esc to cancel.'
          : `${dropHints[reason] || 'Choose a different location.'} Esc to cancel.`
        : 'Right-click a visible enemy ship or station. Esc to cancel.'
    );
    this.node.dataset.ready = String(ready);
  }
}
