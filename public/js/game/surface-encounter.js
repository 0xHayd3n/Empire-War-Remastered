// Re-present an existing solo pending decision, never create a battle. ScriptUI
// retains the authoritative visibility, enabled state, localization and callbacks.
// The land arrow is a read-only manifest of the landing records this request
// already carries, so it never becomes a second "start" control: the native
// Start Battle and Auto-Resolve verbs share one housing below, and
// surface-encounter.css owns their presentation.
import { db } from '../gamedata.js';
import { fleetCard } from './surface-fleet-card.js';
import { unitVisible } from './galacticfog.js';

const controls = {
  PENDING_BATTLE_SHELL: ['CHOICE_BUTTON_LEFT', 'CHOICE_BUTTON_RIGHT'],
  STORY_PENDING_BATTLE_SHELL: ['ATTACK_BUTTON_SINGLE']
};
const typeName = type => (type && (db.t(type.str('Text_ID')) || type.name)) || '';

export class SurfaceEncounter {
  constructor(surface) {
    this.surface = surface;
    this.stamp = '';
    this.root = document.createElement('section');
    this.root.className = 'sc-encounter';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Pending battle');
    // One combined housing: the native begin command is the only filled control,
    // auto-resolve stays a quiet secondary verb inside the same plate.
    this.housing = document.createElement('div');
    this.housing.className = 'sc-encounter__housing';
    this.housing.setAttribute('role', 'group');
    this.housing.setAttribute('aria-label', 'Battle options');
    this.root.append(this.housing);
    this.invasion = document.createElement('div');
    this.invasion.className = 'sc-invasion-manifest';
    this.invasion.hidden = true;
    this.invasion.setAttribute('role', 'group');
    this.arrowLabel = document.createElement('p');
    this.arrowLabel.className = 'sc-fleet-heading';
    this.arrowLabel.id = 'sc-invasion-arrow-label';
    this.arrowLabel.textContent = 'Landing force';
    this.arrowUnits = document.createElement('div');
    this.arrowUnits.className = 'sc-cards sc-invasion-cards';
    this.arrowUnits.setAttribute('role', 'group');
    this.arrowUnits.setAttribute('aria-label', 'Attacking units');
    this.arrowUnits.tabIndex = 0;
    this.arrowUnits.hidden = true;
    this.invasion.setAttribute('aria-labelledby', this.arrowLabel.id);
    this.invasion.append(this.arrowLabel, this.arrowUnits);
    this.buttons = [0, 1].map(i => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = i ? 'sc-encounter__resolve' : 'sc-encounter__begin';
      b.dataset.action = i ? 'resolve' : 'battle';
      this.housing.append(b);
      b.onclick = e => {
        e.stopPropagation();
        const s = this.surface,
          g = s.game,
          r = this.request,
          key = controls[this.name]?.[i];
        if (!s.active || !r || !key || !s.canPresent(r) || this.match(s.planet) !== r) return;
        g.scriptUI.click(key);
        if (g.pendingBattle.request !== r) this.clear();
      };
      return b;
    });
  }
  match(p) {
    const g = this.surface.game,
      pb = g.pendingBattle,
      r = pb?.request,
      ui = g.scriptUI;
    if (!p || !r || g.net || g.battle || r.voters || p.index !== r.p || ![r.attacker, r.defender].includes(g.me)) return null;
    const keys = controls[pb.name],
      shell = ui?.shells.get(pb.name);
    if (!keys || !shell || !ui.state(pb.name).visible || (shell.root.hidden && this.shell !== shell)) return null;
    if (!keys.every(k => ui.controls.has(k)) || !keys.some(k => ui.state(k).visible && ui.state(k).enabled)) return null;
    return r;
  }
  show(request) {
    if (!request) {
      this.clear();
      return;
    }
    const g = this.surface.game,
      ui = g.scriptUI,
      name = g.pendingBattle.name,
      shell = ui.shells.get(name),
      mode = request.mode === 'land' ? 'land' : 'space';
    // A replaced or cancelled request must never repaint over a newer decision.
    if (g.pendingBattle.request !== request || !shell) {
      this.clear();
      return;
    }
    if (shell !== this.shell) this.clear();
    this.request = request;
    this.shell = shell;
    this.name = name;
    // Hide the native hit mesh and DOM together, without telling scripts their
    // control was disabled or changing the pending request/pause state.
    shell.root.hidden = true;
    this.root.hidden = false;
    if (this.root.dataset.mode !== mode) this.root.dataset.mode = mode;
    this.buttons.forEach((b, i) => {
      const k = controls[name][i],
        state = k && ui.state(k);
      if (b.dataset.command !== k) b.dataset.command = k || '';
      b.hidden = !state?.visible;
      if (!state) return;
      b.disabled = !state.enabled;
      const text = !i && /^begin$/i.test(state.text) ? 'Start Battle' : state.text;
      if (b.textContent !== text) b.textContent = text;
    });
    const land = mode === 'land';
    this.surface.frameUI.setLanding(land);
    const berth = land && this.surface.fleets.panes.get(1)?.group;
    this.invasion.hidden = !berth;
    if (berth && this.invasion.parentNode !== berth) berth.append(this.invasion);
    if (land) this.manifest(request);
    else this.stamp = '';
  }
  // Only the records the pending request already carries: no garrison, station
  // or roster read, so the plate cannot invent the other side's forces.
  manifest(request) {
    const groups = new Map(),
      g = this.surface.game,
      records = request.options?.records || [],
      p = this.surface.planet;
    const banner = `${typeName(db.faction(request.attacker)) || request.attacker} · Landing force`;
    if (this.arrowLabel.textContent !== banner) this.arrowLabel.textContent = banner;
    const lead =
      request.attacker !== g.me
        ? g.representativeType(
            records.filter(u => u && !u.dead),
            request.attacker
          )
        : null;
    let total = 0,
      concealed = false;
    for (const u of records) {
      const type = u && !u.dead && (u.carries || u.type);
      if (!type) continue;
      if (request.attacker !== g.me && !unitVisible(g.galaxy, u, g.me, p, { owner: request.attacker })) {
        concealed = true;
        continue;
      }
      total++;
      const row = groups.get(type.name);
      if (row) row.count++;
      else groups.set(type.name, { type, count: 1 });
    }
    const list = [...groups.values()],
      stamp = [banner, total, concealed, lead?.name, ...list.map(r => r.type.name + typeName(r.type) + ':' + r.count)].join('|');
    if (stamp === this.stamp) return;
    this.stamp = stamp;
    this.arrowUnits.replaceChildren(...list.map(r => fleetCard(r.type, r.count, true, { context: banner })));
    if (concealed) this.arrowUnits.append(fleetCard(lead && !groups.has(lead.name) ? lead : null, null, true, { context: banner }));
    this.arrowUnits.scrollTop = 0;
    this.arrowUnits.hidden = !total && !concealed;
  }
  clear() {
    if (!this.shell) return;
    // Apply the current native state, including a script closing or replacing
    // this shell. Never resurrect an old request or replay its opening animation.
    this.surface.game.scriptUI.apply(this.name);
    this.request = this.shell = this.name = null;
    this.root.hidden = this.invasion.hidden = true;
    delete this.root.dataset.mode;
    this.surface.frameUI.setLanding(false);
    this.stamp = '';
    this.arrowUnits.replaceChildren();
    this.arrowUnits.hidden = true;
  }
}
