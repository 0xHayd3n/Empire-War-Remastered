import { orderMove } from './orders.js';

const radius = 320;
export const relayGoal = 60;

export function occupiedRelays(relays, units, teams) {
  return relays.map(r => {
    let held = null;
    for (const u of units) {
      if (u.dead || u.hyper || u.retreated || !teams.includes(u.player.team) || (u.x - r.x) ** 2 + (u.y - r.y) ** 2 > radius ** 2) continue;
      if (held && held !== u.player.team) return 'contested';
      held = u.player.team;
    }
    return held;
  });
}

export class SpaceRelays {
  constructor(game) {
    this.game = game;
    const w = game.world;
    this.teams = w.players.filter(p => p.id >= 0).map(p => p.team);
    this.bot = w.players.find(p => p.id >= 0 && p !== game.human);
    const x = (w.min.x + w.max.x) / 2,
      y = (w.min.y + w.max.y) / 2;
    this.relays = [-1, 0, 1].map(i => ({ x: x + (i === 0 ? 250 : -250), y: y + i * Math.min(980, (w.max.y - w.min.y) * 0.26) }));
    this.scores = new Map(this.teams.map(t => [t, 0]));
    this.held = [null, null, null];
    this.last = w.time;
    this.orderAt = w.time + 2;
    w.scenarioVictory = true;
  }
  mount(parent) {
    const node = (this.node = document.createElement('div'));
    node.className = 'convoy-run-readout';
    const title = document.createElement('strong');
    title.textContent = 'Space Relay Control';
    this.line = document.createElement('span');
    node.append(title, this.line);
    parent.append(node);
    this.paint();
  }
  paint() {
    if (!this.line) return;
    const mine = this.game.human.team;
    const str =
      `Hold two relays · You ${Math.floor(this.scores.get(mine))} / ${relayGoal} · Rival ${Math.floor(this.scores.get(this.bot.team))} / ${relayGoal} · ` +
      this.held.map((t, i) => `${'ABC'[i]} ${t === 'contested' ? 'contested' : t === mine ? 'yours' : t ? 'rival' : 'open'}`).join(' · ');
    if (this.line.textContent !== str) this.line.textContent = str;
  }
  step() {
    const g = this.game,
      w = g.world;
    if (w.time - this.last < 0.2) return;
    const dt = Math.min(0.5, w.time - this.last);
    this.last = w.time;
    const units = [...w.selectables()].filter(u => u.isSquad || u.isMobile);
    this.held = occupiedRelays(this.relays, units, this.teams);
    for (const t of this.teams)
      if (this.held.filter(h => h === t).length >= 2) {
        const score = this.scores.get(t) + dt;
        this.scores.set(t, Math.min(score, relayGoal));
        if (score >= relayGoal) {
          w.winner = t;
          g.gameOver(t, true);
          break;
        }
      }
    if (!g.over && w.time >= this.orderAt) {
      this.orderAt = w.time + 7;
      const force = units.filter(u => u.player === this.bot && !u.dead && !u.hyper && !u.retreated);
      // Give authentic existing builds a strategic destination; no extra ships or hidden targeting.
      for (let i = 0; i < 3; i++) {
        const { x, y } = this.relays[i],
          group = force.filter((_, n) => n % 3 === i);
        if (group.length) orderMove(group, x, y, true);
      }
    }
    this.paint();
  }
  draw(ctx, view) {
    const p = {};
    ctx.save();
    ctx.font = 'bold 14px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) {
      view.project(this.relays[i].x, this.relays[i].y, 0, p);
      if (p.behind || p.x < 0 || p.x > view.width || p.y < 0 || p.y > view.height) continue;
      const owner = this.held[i];
      ctx.fillStyle = '#152330';
      ctx.strokeStyle = owner === this.game.human.team ? '#83efff' : owner === this.bot.team ? '#ffad8a' : '#ffeea0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 14, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillText('ABC'[i], p.x, p.y);
    }
    ctx.restore();
  }
  destroy() {
    this.node?.remove();
  }
}
