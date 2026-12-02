import { isUpgradeType } from './sim.js';
import { orderMove } from './orders.js';

const CAPITAL = new Set(['Star_Destroyer', 'Calamari_Cruiser']);
export const raceWinner = (state, contestants, time, p) => {
  const near = contestants.filter(u => !u.dead && !u.hyper && !u.retreated && Math.hypot(u.x - p.x, u.y - p.y) < 500);
  const eligible = near.find(u => state.built.has(u) && near.every(q => q.player.team === u.player.team));
  if (!eligible) {
    state.holding = null;
    return null;
  }
  if (state.holding !== eligible) {
    state.holding = eligible;
    state.since = time;
  }
  return time - state.since >= 8 ? eligible.player.team : null;
};
export class ShipyardRace {
  constructor(game) {
    this.game = game;
    const w = game.world;
    w.scenarioVictory = true;
    this.at = { x: (w.min.x + w.max.x) / 2, y: (w.min.y + w.max.y) / 2 };
    this.built = new Set();
    this.tickets = new Map();
    this.next = 0;
    this.bot = w.players.find(p => p.id >= 0 && p !== game.human);
  }
  completed(type, player) {
    if (CAPITAL.has(type.name)) this.tickets.set(player, (this.tickets.get(player) || 0) + 1);
  }
  deployed(entity) {
    if (!entity || !CAPITAL.has(entity.type.name) || !(this.tickets.get(entity.player) > 0)) return;
    this.tickets.set(entity.player, this.tickets.get(entity.player) - 1);
    this.built.add(entity);
  }
  mount(hud) {
    this.node = document.createElement('div');
    this.node.className = 'convoy-run-readout';
    this.node.setAttribute('role', 'status');
    this.node.textContent = 'Shipyard Race · build a capital ship and hold the jump beacon for 8 seconds';
    hud.append(this.node);
  }
  step() {
    const g = this.game,
      w = g.world;
    const contestants = [...w.selectables()].filter(u => u.player.id >= 0 && (u.isMobile || u.isSquad));
    const winner = raceWinner(this, contestants, w.time, this.at);
    if (winner) {
      w.winner = winner;
      g.gameOver(winner, true);
      return;
    }
    if (w.time >= this.next) {
      this.next = w.time + 4;
      const b = this.bot.station;
      if (b && !b.dead) {
        const options = w.buildOptions(b, this.bot).filter(t => !w.cantBuild(b, t, this.bot));
        const cap = options.find(t => CAPITAL.has(t.name));
        const upgrade = options.find(
          t => isUpgradeType(t) && t.sub('Abilities').some(ab => ab.children.some(a => /starbase_upgrade/i.test(a.tag)))
        );
        if (cap || upgrade) w.startBuild(b, cap || upgrade, this.bot);
      }
      for (const u of this.built) {
        if (u.dead) this.built.delete(u);
        else if (u.player === this.bot && !u.hyper && u.order.kind !== 'move') orderMove([u], this.at.x, this.at.y);
      }
    }
    const status =
      this.holding?.player === g.human
        ? `Shipyard Race · hold the jump beacon · ${Math.ceil(Math.max(0, 8 - w.time + this.since))}s`
        : 'Shipyard Race · build a capital ship and hold the jump beacon for 8 seconds';
    if (this.node && this.node.textContent !== status) this.node.textContent = status;
  }
  draw(g, r) {
    const p = r.project(this.at.x, this.at.y, 0, {});
    if (p.behind || p.x < 0 || p.x > r.width || p.y < 15 || p.y > r.height) return;
    g.save();
    g.strokeStyle = '#f2cf85';
    g.fillStyle = '#ffeab6';
    g.beginPath();
    g.arc(p.x, p.y, 15, 0, Math.PI * 2);
    g.stroke();
    g.font = '13px system-ui';
    g.fillText('Jump beacon', p.x + 19, p.y + 3);
    g.restore();
  }
}
