import { db } from '../gamedata.js';
import { orderAttack, orderGuard, orderMove } from './orders.js';

export const CONVOY_MAP = '_SPACE_PLANET_ABREGADORAE_01.TED';
export const CONVOY_TRANSPORT = 'Gallofree_Transport';
const duration = 150;
const gate = { x: 2050, y: 1030, radius: 240 };
const arrived = u => (u.x - gate.x) ** 2 + (u.y - gate.y) ** 2 <= gate.radius ** 2;

export function convoyEligible(setup, { stock, foc }) {
  const { players = [], teamFactions = [] } = setup;
  return (
    stock &&
    foc &&
    setup.mode === 'space' &&
    setup.mapFile?.toUpperCase() === CONVOY_MAP &&
    !setup.net &&
    !setup.instant &&
    !setup.campaign &&
    !setup.spectate &&
    !setup.replay &&
    !setup.restore &&
    !setup.skirmishRosters?.length &&
    players.length === 2 &&
    players.filter(p => p.human).length === 1 &&
    new Set(players.map(p => p.team)).size === 2 &&
    players
      .map(p => (p.skirmishFaction || teamFactions[p.team] || '').toUpperCase())
      .sort()
      .join(',') === 'EMPIRE,REBEL'
  );
}

export function convoyResult(ships, time) {
  const escaped = ships.filter(s => s.escaped).length;
  const remaining = ships.filter(s => !s.escaped && !s.unit.dead).length;
  return escaped >= 2 ? 'escort' : escaped + remaining < 2 || time >= duration ? 'intercept' : null;
}

export class ConvoyRun {
  constructor(game) {
    this.game = game;
    const w = game.world;
    this.escort = w.players.find(p => p.factionName.toUpperCase() === 'REBEL');
    this.intercept = w.players.find(p => p.factionName.toUpperCase() === 'EMPIRE');
    this.start = w.time;
    const type = db.type(CONVOY_TRANSPORT);
    if (!this.escort || !this.intercept || !type) throw Error('Convoy Run requires the stock Empire, Rebellion, and Gallofree transport.');
    this.ships = [780, 1030, 1280].map(y => {
      const unit = w.spawn(type, this.escort, -1650, y, 0);
      const goal = { x: gate.x, y: y === 1030 ? y : gate.y + (y - gate.y) * 0.48 };
      orderMove([unit], goal.x, goal.y);
      return { unit, goal, escaped: false };
    });
    this.nextPatrol = 0;
  }

  mount(hud) {
    this.node = document.createElement('div');
    this.node.className = 'convoy-run-readout';
    this.node.setAttribute('aria-label', 'Convoy Run objective');
    const title = document.createElement('strong');
    title.textContent = this.game.human.team === this.escort.team ? 'Convoy Run · Escort' : 'Convoy Run · Intercept';
    this.line = document.createElement('span');
    this.node.append(title, this.line);
    hud.append(this.node);
    this.readout(0);
  }

  readout(time) {
    const escort = this.game.human.team === this.escort.team;
    const escaped = this.ships.filter(s => s.escaped).length;
    const text = `${escort ? 'Get 2 transports to extraction.' : 'Stop 2 transports from escaping.'} ${escaped}/2 escaped · ${Math.max(0, Math.ceil(duration - time))}s`;
    if (this.line && this.line.textContent !== text) this.line.textContent = text;
  }

  step() {
    const g = this.game,
      w = g.world;
    if (this.winner) return;
    const time = w.time - this.start;
    for (const ship of this.ships) {
      if (ship.escaped || ship.unit.dead || !arrived(ship.unit)) continue;
      ship.escaped = true;
      w.removeUnit(ship.unit);
      w.recountPop();
    }
    this.readout(time);
    const result = convoyResult(this.ships, time);
    if (result) {
      const winner = this[result].team;
      w.winner = this.winner = winner;
      if (this.line)
        this.line.textContent = result === 'escort' ? 'Extraction complete · Two transports escaped' : 'Extraction denied · Convoy stopped';
      g.gameOver(winner, true);
      return;
    }
    if (time < this.nextPatrol) return;
    this.nextPatrol = time + 3;
    const cargo = this.ships.filter(s => !s.escaped && !s.unit.dead);
    if (!cargo.length) return;
    for (const s of cargo) if (!this.escort.human && s.unit.order.kind === 'idle') orderMove([s.unit], s.goal.x, s.goal.y);
    const bot = this.escort.human ? this.intercept : this.escort;
    const fleet = w
      .selectablesInto((this.botFleet ||= []))
      .filter(u => u.player === bot && !u.hyper && !u.isStation && (u.isMobile || u.isSquad) && !cargo.some(s => s.unit === u));
    for (const u of fleet) {
      const nearest = cargo.reduce((a, b) =>
        (a.unit.x - u.x) ** 2 + (a.unit.y - u.y) ** 2 < (b.unit.x - u.x) ** 2 + (b.unit.y - u.y) ** 2 ? a : b
      ).unit;
      if (bot === this.escort) {
        if (u.order.kind !== 'guard' || u.order.target !== nearest) orderGuard([u], nearest, nearest.x, nearest.y);
      } else if (w.canSee(bot, nearest)) {
        if (u.order.kind !== 'attack' || u.order.target !== nearest) orderAttack([u], nearest);
      } else if (u.order.kind !== 'attackmove') orderMove([u], gate.x - 680, gate.y, true);
    }
  }

  draw(g, r) {
    const p = r.project(gate.x, gate.y, 0, {});
    if (p.behind || p.x < 44 || p.x > r.width - 44 || p.y < 34 || p.y > r.height - 30) return;
    g.save();
    g.strokeStyle = '#9feaff';
    g.lineWidth = 2;
    g.strokeRect(p.x - 12, p.y - 12, 24, 24);
    g.fillStyle = '#101b28';
    g.fillRect(p.x - 43, p.y - 35, 86, 17);
    g.font = 'bold 12px system-ui';
    g.textAlign = 'center';
    g.fillStyle = '#e8f9ff';
    g.fillText('Extraction', p.x, p.y - 22);
    g.restore();
  }

  destroy() {
    this.node?.remove();
  }
}
