import { readiness } from './group-abilities.js';
import { mountQuickTools } from './battleline-quick-tools.js';
import { knownObjectives, jumpToObjective } from './tactical-map-layers.js';

export const movePoint = o => !!o && (o.kind === 'move' || o.kind === 'attackmove') && Number.isFinite(o.x) && Number.isFinite(o.y);
export const localTactical = game => !game.setup.net && !game.setup.replay && !game.observer && !game.setup.spectate;
export function filterRoles(u, mode) {
  const tags = u.type?.categories?.(),
    roles = [];
  if (u.isSquad) roles.push(u.isBomber ? 'Bombers' : 'Fighters');
  if (u.isMobile && !u.isStation && (['CAPITAL', 'SUPER'].includes(u.sizeClass) || tags?.has('CAPITAL'))) roles.push('Capital ships');
  if (u.members?.some(m => !m.dead && m.kind === 'INFANTRY')) roles.push('Infantry');
  if (u.members?.some(m => !m.dead && m.kind === 'VEHICLE')) roles.push('Armor');
  if (u.healthFrac < 0.999 || u.members?.some(m => !m.dead && m.health < m.maxHealth)) roles.push('Damaged');
  return mode ? roles.includes(mode) : roles;
}
export function canIssueMove(u, land = false) {
  return (
    !!u &&
    !u.dead &&
    !u.hyper &&
    !u.retreated &&
    (land
      ? !u.native && !u.arriving && !u.craft && u.isMobile && u.members?.some(m => !m.dead && !m.inside)
      : !u.direct && (u.isMobile || u.isSquad))
  );
}
export function editQueuedMove(u, cmd, bounds) {
  if (!u || !canIssueMove(u) || !movePoint(u.order) || !Number.isInteger(cmd.index) || cmd.index < 0 || cmd.index >= 50) return false;
  const o = u.queue?.[cmd.index];
  if (!movePoint(o) || o.kind !== cmd.expect?.kind || o.x !== cmd.expect?.x || o.y !== cmd.expect?.y) return false;
  if (cmd.remove === true) {
    u.queue.splice(cmd.index, 1);
    return true;
  }
  if (!Number.isFinite(cmd.x) || !Number.isFinite(cmd.y)) return false;
  const x = Math.max(bounds.min.x, Math.min(bounds.max.x, cmd.x)),
    y = Math.max(bounds.min.y, Math.min(bounds.max.y, cmd.y));
  u.queue[cmd.index] = { ...o, x, y };
  return true;
}
export const paceOptions = ['default', 'slowest', '75%', '50%', 'free'];
export function paceFractions(speeds, mode, original) {
  if (mode === 'free') return speeds.map(() => 1);
  if (!['slowest', '75%', '50%'].includes(mode)) return original;
  const slowest = Math.min(...speeds.filter(s => s > 0)),
    share = mode === '50%' ? 0.5 : mode === '75%' ? 0.75 : 1;
  return speeds.map(s => (s > 0 ? Math.min(1, (share * slowest) / s) : 1));
}
const tag = (type, text, parent) => {
  const e = document.createElement(type);
  if (text) e.textContent = text;
  if (parent) parent.append(e);
  return e;
};
const button = (label, fn, parent) => {
  const b = tag('button', label, parent);
  b.type = 'button';
  b.onclick = fn;
  return b;
};
const stable = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};
const nice = u => u.name || u.type.name.replace(/_/g, ' ');
const snapKeys = ['x', 'y', 'dist', 'yaw', 'pitch'];
const snapshot = rig => Object.fromEntries(snapKeys.filter(k => Number.isFinite(rig[k])).map(k => [k, rig[k]]));
export class TacticalDesk {
  constructor(ui, parent, { land = false } = {}) {
    this.ui = ui;
    this.land = land;
    this.node = tag('details', '', parent);
    this.node.className = 'tactical-desk space-stance-panel';
    tag('summary', 'Tactical tools', this.node);
    const body = tag('div', '', this.node);
    this.body = body;
    const label = tag('label', 'Narrow selection ', body);
    this.roleLabel = label;
    this.role = tag('select', '', label);
    this.role.setAttribute('aria-label', 'Selection filter');
    const filter = button(
      'Apply filter',
      () => {
        const chosen = this.units().filter(u => filterRoles(u, this.role.value));
        if (chosen.length && this.live()) ui.select(chosen);
      },
      body
    );
    this.filter = filter;
    this.eligible = tag('p', '', body);
    this.camera = tag('div', '', body);
    this.bookmarks = [];
    this.slots = [];
    for (let i = 0; i < 3; i++) {
      const line = tag('div', '', this.camera);
      button(
        `Save view ${i + 1}`,
        () => {
          if (!this.live()) return;
          this.bookmarks[i] = snapshot(this.rig());
          this.slots[i].disabled = false;
        },
        line
      );
      this.slots[i] = button(
        `Go to view ${i + 1}`,
        () => {
          if (!this.live() || !this.bookmarks[i]) return;
          const rig = this.rig();
          Object.assign(rig, this.bookmarks[i]);
          if (!this.land) this.ui.r.syncCamera?.();
        },
        line
      );
      this.slots[i].disabled = true;
    }
    if (!land) {
      const range = tag('label', '', body);
      this.showRange = tag('input', '', range);
      this.showRange.type = 'checkbox';
      range.append(' Weapon range overlay');
      const pace = tag('label', 'Next move at ', body);
      this.paceLabel = pace;
      this.pace = tag('select', '', pace);
      this.pace.setAttribute('aria-label', 'Formation pace');
      for (const [i, key] of paceOptions.entries())
        this.pace.add(new Option(['Native formation pace', 'Slowest unit', '75% of slowest', '50% of slowest', 'Free movement'][i], key));
      this.route = tag('details', '', body);
      tag('summary', 'Edit queued waypoints', this.route);
      this.routeList = tag('ol', '', this.route);
      const watches = tag('details', '', body);
      this.watches = watches;
      tag('summary', 'Ability watchlist', watches);
      this.abilityPick = tag('select', '', watches);
      this.abilityPick.setAttribute('aria-label', 'Ability to watch');
      this.abilityPin = button('Pin ability', () => this.pin(), watches);
      this.watch = tag('div', '', watches);
      this.pins = [];
    }
    if (land) {
      const fade = tag('label', '', body);
      this.canopy = tag('input', '', fade);
      this.canopy.type = 'checkbox';
      fade.append(' Clear foliage in front of selection');
    }
    this.layers = { objectives: true, orders: false, contacts: false, zones: false };
    const map = tag('details', '', body);
    this.mapLayers = map;
    this.layerToggles = [];
    tag('summary', 'Minimap layers', map);
    for (const [key, label] of [
      ['objectives', 'Objectives'],
      ['orders', 'Friendly orders'],
      ['contacts', 'Last-known contacts'],
      ['zones', 'Reinforcement points']
    ]) {
      if (land && key === 'contacts') continue;
      const line = tag('label', '', map),
        b = tag('input', '', line);
      b.type = 'checkbox';
      b.checked = this.layers[key];
      this.layerToggles.push({ key: `layer-${key}`, label, toggle: b });
      line.append(' ' + label);
      b.onchange = () => {
        this.layers[key] = b.checked;
      };
    }
    this.objectives = tag('details', '', body);
    tag('summary', 'Objective jump list', this.objectives);
    this.objectiveList = tag('div', '', this.objectives);
    this.marked = new Set();
    this.node.onkeydown = e => {
      if (e.key !== 'Escape') e.stopPropagation();
    };
  }
  setQuickRail(rail, map, utility, corner, waypointHost = utility) {
    if ((rail === this.quickRail && waypointHost === this.waypointHost) || (!rail && !this.quickRail)) return;
    this.waypointHost = waypointHost;
    this.quick?.restore();
    this.quick = null;
    this.quickRail = rail;
    if (!rail) {
      this.node.removeAttribute('data-quick-mounted');
      return;
    }
    const entries = [
      {
        key: 'camera',
        label: 'Battle camera',
        dest: corner,
        flyout: corner,
        nodes: [this.camera],
        action: {
          label: 'Cinematic view',
          run: () => {
            if (this.live()) this.ui.game.cine?.toggle();
          }
        }
      },
      ...this.layerToggles.filter(entry => entry.key !== 'layer-contacts').map(entry => ({ ...entry, dest: map })),
      { key: 'objectives', label: 'Jump to objective', nodes: [this.objectiveList], dest: map, flyout: map }
    ];
    if (this.land) entries.push({ key: 'foliage', label: 'Clear foliage in front of selection', toggle: this.canopy, dest: map });
    else entries.push({ key: 'waypoints', label: 'Edit queued waypoints', nodes: [this.routeList], dest: waypointHost });
    this.node.setAttribute('data-quick-mounted', '');
    this.quick = mountQuickTools(rail, entries, () => this.update());
    this.update();
  }
  rig() {
    return this.land ? this.ui.game.view : this.ui.r.rig;
  }
  own(u) {
    return this.land ? u.side === this.ui.me : u.player === this.ui.player;
  }
  units() {
    return this.ui.selection.filter(u => !u.dead && !u.isPad && this.own(u));
  }
  live(preview = false) {
    const g = this.ui.game;
    return (
      !g.controlsLocked &&
      !g.over &&
      (preview || !g.menus?.open) &&
      !g.cine?.on &&
      !this.ui.direct &&
      !this.ui.track?.on &&
      !this.ui.placing
    );
  }
  paceValue() {
    return this.pace?.value || 'default';
  }
  waypointEdit(unit, o, index, remove) {
    if (!this.live()) return;
    const cmd = { c: 'edit-waypoint', u: [unit.id], index, expect: { kind: o.kind, x: o.x, y: o.y } };
    if (remove) this.ui.game.command({ ...cmd, remove: true });
    else {
      this.relocate = cmd;
      this.ui.arm('relocate-waypoint');
      this.ui.game.message('Click a new point for that waypoint. Esc cancels.');
    }
  }
  relocateAt(x, y) {
    const at = this.ui.r.pickGround(x, y),
      cmd = this.relocate;
    this.relocate = null;
    if (cmd && at && this.live()) this.ui.game.command({ ...cmd, x: at.x, y: at.y });
    return true;
  }
  pin() {
    const unit = this.units()[0],
      st = unit?.abilityState?.(this.abilityPick.value);
    if (!this.live() || !st || this.pins.length >= 6 || this.pins.some(p => p.unit === unit && p.kind === st.def.kind)) return;
    const line = tag('p', '', this.watch),
      state = tag('span', '', line);
    const pin = { unit, kind: st.def.kind, label: st.def.label, state, previous: readiness(unit, st.def.kind, this.ui.world.time) };
    button(
      'Unpin',
      () => {
        line.remove();
        this.pins = this.pins.filter(p => p !== pin);
      },
      line
    ).setAttribute('aria-label', `Unpin ${pin.label} on ${nice(unit)}`);
    this.pins.push(pin);
  }
  update() {
    this.node.hidden = !this.live(!!this.ui.bar?.nativeHudLayout?.editing);
    this.quick?.show(this.live());
    if (!this.land && !this.quick)
      for (const p of this.pins) {
        const r = this.own(p.unit) ? readiness(p.unit, p.kind, this.ui.world.time) : null;
        stable(p.state, `${nice(p.unit)} · ${p.label}: ${r || 'unavailable'} `);
        if (r === 'ready' && p.previous === 'cooling' && this.live()) this.ui.game.message(`${nice(p.unit)} · ${p.label} ready`);
        p.previous = r;
      }
    if (this.node.hidden || (this.quick ? !this.quick.isOpen() : !this.node.open)) return;
    const units = this.units();
    if (!this.quick) this.updateSelectionTools(units);
    this.updateObjectives();
    if (!this.land) this.updateSpaceTools(units);
  }
  updateSelectionTools(units) {
    const roles = [...new Set(units.flatMap(u => filterRoles(u)))].sort();
    const key = roles.join('|');
    if (key !== this.rolesKey) {
      this.rolesKey = key;
      const old = this.role.value;
      this.role.replaceChildren(...roles.map(r => new Option(r, r)));
      if (roles.includes(old)) this.role.value = old;
    }
    this.filter.disabled = !roles.length;
    const valid = units.filter(u => canIssueMove(u, this.land)).length;
    const host = this.land ? this.ui.hover?.members?.find(m => !m.dead && m.slots > 0) : null;
    const boardable = host ? units.filter(u => canIssueMove(u, true) && u !== host.squad && this.ui.canBoardPreview(u, host)).length : 0;
    stable(
      this.eligible,
      units.length
        ? `Move: ${valid} eligible · ${units.length - valid} skipped${host ? ` · Board: ${boardable} eligible · ${units.length - boardable} skipped` : ''}`
        : 'Select your own units to preview a move.'
    );
  }
  updateSpaceTools(units) {
    const user = units.length === 1 ? units[0] : null;
    if (!this.quick) this.updateWatchlist(user);
    if (this.quick ? this.quick.isOpen('waypoints') : this.route.open) this.updateWaypoints(user);
  }
  updateWatchlist(user) {
    const picks = user?.abilities || [];
    const id = `${user?.id ?? '-'}:${picks.map(s => s.def.kind).join('|')}`;
    if (id !== this.watchId) {
      this.watchId = id;
      this.abilityPick.replaceChildren(...picks.map(s => new Option(s.def.label, s.def.kind)));
    }
    this.abilityPin.disabled = !picks.length || this.pins.length >= 6;
  }
  updateWaypoints(user) {
    const q = user?.queue || [],
      sig = `${user?.id}:${q.map(o => [o.kind, o.x, o.y].join(':')).join('|')}`;
    if (sig === this.routeKey) return;
    this.routeKey = sig;
    const active = this.routeList.ownerDocument.activeElement;
    const row = this.routeList.contains(active) ? active.closest('li') : null;
    const rowIndex = row ? Array.from(this.routeList.children).indexOf(row) : -1;
    const actionIndex = row ? Array.from(row.children).indexOf(active) : -1;
    this.routeList.replaceChildren();
    q.slice(0, 12).forEach((o, i) => {
      if (!movePoint(o)) return;
      const l = tag('li', `Waypoint ${i + 1} `, this.routeList);
      button('Relocate', () => this.waypointEdit(user, o, i, false), l);
      button('Remove', () => this.waypointEdit(user, o, i, true), l);
    });
    if (!this.routeList.childElementCount) tag('li', 'Select one moving unit with queued waypoints.', this.routeList);
    if (actionIndex >= 0) {
      // Keep the same action at the removed row's slot, or the previous row when it was last.
      const next = this.routeList.children[Math.min(rowIndex, this.routeList.childElementCount - 1)];
      const fallback = this.quick ? this.routeList.parentElement : this.route.firstElementChild;
      (next?.children[actionIndex] || fallback).focus();
    }
  }
  updateObjectives() {
    if (!(this.quick ? this.quick.isOpen('objectives') : this.objectives.open)) return;
    const known = knownObjectives(this.ui, this.land),
      sig = known.map(p => p.id).join('|');
    if (this.objectiveKey === sig) return;
    this.objectiveKey = sig;
    this.objectiveList.replaceChildren();
    for (const [optional, label] of [
      [false, 'Mission objectives'],
      [true, 'Support locations']
    ]) {
      const items = known.filter(p => p.optional === optional);
      if (!items.length) continue;
      tag('strong', label, this.objectiveList);
      items.sort((a, b) => Number(this.marked.has(b.id)) - Number(this.marked.has(a.id)));
      for (const p of items) {
        const line = tag('p', '', this.objectiveList);
        button(
          `Jump to ${p.label}`,
          () => {
            const current = knownObjectives(this.ui, this.land).find(v => v.id === p.id);
            if (current && this.live()) jumpToObjective(this.ui, current, this.land);
          },
          line
        );
        button(
          this.marked.has(p.id) ? 'Unpin' : 'Pin',
          () => {
            if (this.marked.has(p.id)) this.marked.delete(p.id);
            else this.marked.add(p.id);
            this.objectiveKey = null;
            this.updateObjectives();
          },
          line
        ).setAttribute('aria-label', `${this.marked.has(p.id) ? 'Unpin' : 'Pin'} ${p.label}`);
      }
    }
    if (!known.length) tag('p', 'No known objective locations on this field.', this.objectiveList);
  }
  draw(g, r) {
    if (this.quick || !this.showRange?.checked || !this.live()) return;
    const [u] = this.units();
    if (!u) return;
    const lead = u.isSquad ? u.fighters[0] : u;
    if (!lead) return;
    const longest = Math.max(lead.maxRange || 0, ...(lead.hardpoints || []).filter(h => h.isWeapon && h.alive).map(h => h.range || 0));
    const min = lead.type.num('Targeting_Min_Attack_Distance', 0);
    g.save();
    g.lineWidth = 1.5;
    g.setLineDash([6, 4]);
    for (const [range, color, text] of [
      [longest, '#a8e8ff', 'Max weapon range'],
      [min, '#fbd39e', 'Min targeting range']
    ]) {
      if (!(range > 0)) continue;
      g.strokeStyle = g.fillStyle = color;
      g.beginPath();
      let pen = false;
      for (let i = 0; i <= 48; i++) {
        const a = (i * Math.PI) / 24;
        const p = r.project(u.x + range * Math.cos(a), u.y + range * Math.sin(a), u.z || 0, {});
        if (p.behind) {
          pen = false;
          continue;
        }
        if (pen) g.lineTo(p.x, p.y);
        else g.moveTo(p.x, p.y);
        pen = true;
        if (i === 12) g.fillText(text, p.x + 7, p.y - 5);
      }
      g.stroke();
    }
    g.restore();
  }
}
