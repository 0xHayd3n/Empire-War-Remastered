import { db } from '../gamedata.js';
import { orderAttack } from './orders.js';
import { refreshMods } from './abilities.js';

export const DRILL_TYPES = ['Calamari_Cruiser', 'Rebel_X-Wing_Squadron', 'TIE_Bomber_Squadron'];
const duration = 45;
// Each preset routes all three points. A one-point route is normal output.
export const powerModes = {
  balanced: ['Balanced', 1, 1, 1],
  engines: ['Engines', 2, 0.5, 0.5],
  shields: ['Shields', 0.5, 2, 0.5],
  weapons: ['Weapons', 0.5, 0.5, 2]
};
const multiplier = points => Math.round((0.6 + points * 0.4) * 100) / 100;

export function setDrillPower(unit, mode, time) {
  if (!unit || unit.dead || !Object.hasOwn(powerModes, mode) || time < (unit.drillPower?.changeAt || 0)) return false;
  const [speed, shields, weapons] = powerModes[mode].slice(1).map(multiplier);
  unit.drillPower = { mode, speed, shields, weapons, changeAt: time + 4 };
  refreshMods(unit);
  return true;
}

export function drillResult(dead, time) {
  return dead ? 'lost' : time >= duration ? 'won' : null;
}

export class FighterScreenDrill {
  constructor(game, retry) {
    this.game = game;
    this.retry = retry;
    const w = game.world;
    const rebel = game.human;
    const empire = w.players.find(p => p.id >= 0 && p.team !== rebel.team);
    w.aiSuspended = true;
    w.scenarioVictory = true;
    for (const u of w.units) if (u.isMobile) w.removeUnit(u);
    for (const q of w.squads) q.dead = true;
    this.cruiser = w.spawn(db.type(DRILL_TYPES[0]), rebel, -650, 1150, 0);
    this.escorts = [700, 1600].map(y => w.spawn(db.type(DRILL_TYPES[1]), rebel, -1050, y, 0));
    this.bombers = [890, 1410].map(y => w.spawn(db.type(DRILL_TYPES[2]), empire, 1250, y, Math.PI));
    for (const s of this.bombers) orderAttack([s], this.cruiser);
    this.started = w.time;
  }

  mount(parent) {
    this.node = document.createElement('div');
    this.node.className = 'convoy-run-readout fighter-drill-readout';
    const title = document.createElement('strong');
    title.textContent = 'Fighter Screen drill · cruiser power';
    this.line = document.createElement('span');
    this.detail = document.createElement('small');
    const row = document.createElement('div');
    row.className = 'drill-power-actions';
    row.setAttribute('aria-label', 'Cruiser power routing');
    this.buttons = Object.entries(powerModes).map(([key, [label]]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.onclick = () => {
        if (!this.outcome) setDrillPower(this.cruiser, key, this.game.world.time);
        this.paint();
      };
      row.append(b);
      return [key, b];
    });
    this.retryButton = document.createElement('button');
    this.retryButton.type = 'button';
    this.retryButton.textContent = 'Restart drill';
    this.retryButton.onclick = () => {
      this.retryButton.disabled = true;
      this.retry();
    };
    this.node.append(title, this.line, row, this.detail, this.retryButton);
    parent.append(this.node);
    this.paint();
  }

  paint() {
    if (!this.node) return;
    const time = this.game.world.time;
    const power = this.cruiser.drillPower;
    const mode = power?.mode || 'balanced';
    const line = `Keep the cruiser alive · ${Math.max(0, Math.ceil(duration - (time - this.started)))}s remaining`;
    if (this.line.textContent !== line) this.line.textContent = line;
    const [label, ...points] = powerModes[mode];
    const [speed, shields, weapons] = points.map(p => Math.round(multiplier(p) * 100));
    const detail = `${label} · ${points.join(' / ')} of 3 power · speed ${speed}%, shield recharge ${shields}%, damage ${weapons}%.`;
    if (this.detail.textContent !== detail) this.detail.textContent = detail;
    for (const [key, b] of this.buttons) {
      b.disabled = !!this.outcome || this.cruiser.dead || time < (power?.changeAt || 0);
      if (b.getAttribute('aria-pressed') !== String(key === mode)) b.setAttribute('aria-pressed', String(key === mode));
    }
  }

  step() {
    this.paint();
    if (this.outcome) return;
    this.outcome = drillResult(this.cruiser.dead, this.game.world.time - this.started);
    if (!this.outcome) return;
    const win = this.outcome === 'won';
    const w = this.game.world;
    w.winner = win ? this.game.human.team : w.teams.find(t => t !== this.game.human.team);
    this.game.gameOver(w.winner, true);
  }

  destroy() {
    this.node?.remove();
  }
}
