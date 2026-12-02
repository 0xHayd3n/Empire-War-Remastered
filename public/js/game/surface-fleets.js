import { fleetCard } from './surface-fleet-card.js';
import { carriedCompany } from './invasion.js';
import { overviewContents } from './planetoverview.js';

// Per-fleet manifests: a stack is a count, but each drag carries exactly one campaign record.
export class SurfaceFleets {
  constructor(surface) {
    this.surface = surface;
    this.root = document.createElement('div');
    this.root.className = 'sc-fleets';
    this.root.hidden = true;
    this.root.setAttribute('role', 'group');
    this.root.setAttribute('aria-label', 'Orbital fleets');
    this.panes = new Map();
    this.records = new WeakMap();
  }
  pane(row) {
    let pane = this.panes.get(row.slot);
    if (pane) return pane;
    const group = document.createElement('section'),
      heading = document.createElement('button'),
      cards = document.createElement('div');
    group.className = 'sc-fleet';
    group.dataset.slot = String(row.slot);
    group.setAttribute('aria-label', row.label);
    heading.type = 'button';
    heading.className = 'sc-fleet-heading';
    heading.dataset.fleetTarget = row.key;
    heading.onclick = () => this.surface.choose(row.key);
    cards.className = 'sc-cards';
    group.append(heading, cards);
    this.root.append(group);
    pane = { group, heading, cards };
    this.panes.set(row.slot, pane);
    return pane;
  }
  survey(planet) {
    const { fleets } = overviewContents(this.surface.game.galaxy, planet);
    this.sync(
      [0, 1, 2].map(slot => {
        const visible = fleets[slot]?.units || [];
        return {
          kind: 'fleet',
          key: 'fleet:' + slot,
          slot,
          label: `Fleet 0${slot + 1}`,
          units: visible.filter(Boolean),
          undisclosed: visible.filter(u => !u).length,
          readOnly: true
        };
      })
    );
  }
  sync(rows) {
    const s = this.surface;
    if (s.flybys) s.air.sync(rows, s.game.factionColor(s.game.me));
    for (const row of rows.filter(r => r.kind === 'fleet')) {
      const p = this.pane(row),
        groups = new Map();
      for (const u of row.units) {
        const t = u.carries || u.type,
          key = t.name + ':' + !!u.structure;
        if (!groups.has(key)) groups.set(key, { type: t, units: [] });
        groups.get(key).units.push(u);
      }
      const receives = !row.readOnly && s.accepts(row);
      p.heading.textContent = row.readOnly ? row.label : `${row.label} · ${row.units.length}`;
      p.heading.disabled = row.readOnly || (!row.units.length && !receives);
      p.group.dataset.target = String(receives);
      p.group.dataset.current = String((s.selection?.key || s.fleetKey) === row.key);
      p.heading.setAttribute('aria-label', (receives ? 'Move to ' : '') + row.label);
      const stamp =
        `${!!row.readOnly}:${row.undisclosed || 0}|` +
        row.units.map(u => s.id(u) + ':' + (u.carries || u.type).name + ':' + !!u.structure).join('|');
      if (p.stamp !== stamp) {
        p.stamp = stamp;
        s.build.portraits.reset(p.cards);
        p.cards.replaceChildren();
        if (!groups.size || row.undisclosed) {
          const empty = document.createElement('span');
          empty.className = 'sc-empty';
          empty.textContent = row.undisclosed ? `${row.undisclosed} unidentified` : row.readOnly ? 'No reported contact' : 'Empty';
          p.cards.append(empty);
        }
        for (const { type, units } of groups.values()) {
          const record = units[0],
            b = fleetCard(type, units.length, !!carriedCompany(record), {
              interactive: !record.structure && !row.readOnly,
              context: row.label
            });
          this.records.set(b, { key: row.key, record });
          b.onclick = e => {
            if (!s.ignoreClick || e.detail === 0) s.selectCargo(row.key, record);
          };
          p.cards.append(b);
          // Survey rows already exclude unidentified records. Known contacts use
          // their own owner's render; read-only still means no fleet orders.
          s.build.portrait(b, type, carriedCompany(record) ? 'unit' : 'space', record.owner);
        }
      }
      for (const b of p.cards.querySelectorAll('.sc-card'))
        b.setAttribute('aria-pressed', String(this.records.get(b)?.record === s.selection?.record));
    }
  }
  cargo(target) {
    const b = target.closest('.sc-card');
    return b && !b.disabled ? this.records.get(b) : null;
  }
  target(target) {
    const pane = target.closest('.sc-fleet');
    return pane?.querySelector('.sc-fleet-heading')?.dataset.fleetTarget;
  }
}
