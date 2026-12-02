export function readiness(unit, kind, time) {
  const state = unit.abilityState?.(kind);
  if (!state || unit.dead || unit.hyper || unit.retreated) return null;
  const lead = unit.isSquad ? unit.fighters[0] : unit;
  if (!lead || lead.dead || lead.hyper) return null;
  if (state.active) return 'active';
  if (state.cooldown > 0) return 'cooling';
  if (
    unit.pendingAbility ||
    lead.pendingAbility ||
    lead.inNebula ||
    (lead.abilityLock || 0) > time ||
    (kind === 'DEFEND' && lead.ionUntil > time) ||
    (kind === 'INTERDICT' && lead.hardpoints?.some(h => h.kind === 'HARD_POINT_GRAVITY_WELL' && !h.alive))
  )
    return 'blocked';
  return 'ready';
}

// A ready squadron counts as one user, matching the native ability slot.
export function groupedAbilities(units, time) {
  const groups = new Map();
  for (const unit of units) {
    const states = unit.abilities || [];
    const seen = new Set();
    for (const { def } of states) {
      if (seen.has(def.kind)) continue;
      seen.add(def.kind);
      const status = readiness(unit, def.kind, time);
      if (!status) continue;
      const group = groups.get(def.kind) || { def, units: [], ready: 0, active: 0, cooling: 0, blocked: 0 };
      // If a mod uses the same category for two different targeting contracts,
      // never mix those buttons into a single ambiguous order.
      if (group.def.target !== def.target) {
        group.mixed = true;
        continue;
      }
      group.units.push(unit);
      group[status]++;
      groups.set(def.kind, group);
    }
  }
  return [...groups.values()].filter(g => !g.mixed && g.units.length > 1);
}

export class AbilityGroupPanel {
  constructor(parent, ui) {
    this.ui = ui;
    this.node = document.createElement('details');
    this.node.className = 'space-stance-panel group-ability-panel';
    this.node.hidden = true;
    const title = document.createElement('summary');
    title.textContent = 'Group abilities';
    this.body = document.createElement('div');
    this.node.append(title, this.body);
    parent.append(this.node);
  }
  available() {
    const { ui } = this,
      g = ui.game;
    return !ui.placing && !ui.direct && !ui.moveDrag?.on && !ui.track?.on && !g.over && !g.controlsLocked && !g.cine?.on && !g.menus?.open;
  }
  activate(kind) {
    const { ui } = this;
    const g = this.available() && groupedAbilities(ui.mine(), ui.world.time).find(g => g.def.kind === kind && g.ready);
    if (!g) return;
    if (g.def.target !== 'none') {
      ui.arm('ability:' + kind);
      ui.armedUsers = g.units;
      ui.groupTargeting = true;
      ui.game.message(`Fire next · ${g.def.label}. Choose a target; Escape cancels.`);
    } else ui.game.command({ c: 'ability', u: g.units.map(u => u.id), kind, on: true, one: true });
  }
  update() {
    const { ui } = this;
    const available = this.available();
    if (!available) {
      this.node.hidden = true;
      return;
    }
    if (this.time === ui.world.time && this.selection === ui.selection && !this.node.hidden) return;
    this.time = ui.world.time;
    this.selection = ui.selection;
    const groups = groupedAbilities(ui.mine(), this.time).slice(0, 8);
    this.node.hidden = !groups.length;
    const key = groups.map(g => g.def.kind).join('|');
    if (key !== this.key) {
      this.key = key;
      this.body.replaceChildren();
      this.rows = groups.map(g => {
        const row = document.createElement('div'),
          note = document.createElement('small'),
          b = document.createElement('button');
        b.type = 'button';
        b.textContent = `Fire next · ${g.def.label}`;
        b.onclick = () => this.activate(g.def.kind);
        b.onkeydown = e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
            if (e.repeat) e.preventDefault();
          }
        };
        row.append(note, b);
        this.body.append(row);
        return { note, b };
      });
    }
    groups.forEach((g, i) => {
      const { note, b } = this.rows[i];
      const text = `${g.def.label} · ${g.ready} ready · ${g.cooling} recharging · ${g.active} active${g.blocked ? ` · ${g.blocked} blocked` : ''}`;
      if (note.textContent !== text) note.textContent = text;
      b.disabled = !g.ready;
    });
  }
}
