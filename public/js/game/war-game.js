import { db } from '../gamedata.js';
import { orderAttack, orderMove } from './orders.js';
import { stageStart, toMainMenu } from './transit.js';
import {
  alive,
  bankSalvage,
  d2,
  salvageGoal,
  scenarioFleets,
  sectorRadius,
  seriesText,
  warCards,
  warGameSetup,
  waves,
  weekLabel
} from './war-game-rules.js';

const letter = i => String.fromCharCode(65 + i);
const seconds = t => `${Math.max(0, Math.ceil(t))}s`;
const play = (w, x, y) => ({
  x: Math.max(w.min.x + 180, Math.min(w.max.x - 180, x)),
  y: Math.max(w.min.y + 180, Math.min(w.max.y - 180, y))
});
function html(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

class WarGame {
  constructor(game, spec, hud) {
    this.game = game;
    this.spec = spec;
    this.kind = spec.kind;
    this.world = game.world;
    this.start = this.world.time;
    this.lastTick = this.start;
    this.node = html('section');
    this.node.className = 'convoy-run-readout war-game-readout';
    this.node.setAttribute('aria-label', spec.card.title);
    const subtitle =
      spec.state.id === 'weekly'
        ? ` · ${weekLabel(spec.state.week)} UTC · ${warCards.find(c => c.id === this.kind).title}`
        : spec.state.id === 'swap'
          ? ` · Leg ${spec.state.leg + 1}/2`
          : '';
    this.node.append(html('strong', spec.card.title + subtitle), (this.line = html('span', spec.card.brief)));
    this.index = 0;
    this.held = 0;
    this.total = [0, 0];
    this.botsAt = 0;
    this.result = null;
    if (['silent', 'rolling', 'rush', 'uncharted'].includes(this.kind)) {
      this.focus = html('button', 'Focus objective');
      this.focus.type = 'button';
      this.focus.onclick = () => {
        if (game.direct || game.cine?.on || game.menus?.open || this.result) return;
        const marks = this.activeMarks();
        if (!marks.length) return;
        const next = (this.focusIndex ?? -1) + 1;
        this.focusIndex = next % marks.length;
        const at = marks[this.focusIndex]?.at;
        const view = game.landBattle ? game.view : game.renderer.rig;
        if (at) {
          view.x = at.x;
          view.y = at.y;
        }
      };
      this.node.append(this.focus);
    }
    hud.append(this.node);
  }
  readout(text) {
    if (this.line.textContent !== text) this.line.textContent = text;
  }
  finish(won, reason, winner) {
    if (this.result) return;
    this.result = { won, reason };
    this.focus?.remove();
    const { game, world: w, spec } = this;
    this.readout(`${won ? 'Victory' : 'Defeat'} · ${reason}`);
    const controls = html('div');
    controls.className = 'war-game-actions';
    const button = (text, run) => {
      const el = html('button', text);
      el.type = 'button';
      el.onclick = () => {
        for (const b of controls.children) b.disabled = true;
        run();
      };
      controls.append(el);
    };
    if (spec.state.id === 'swap') {
      if (spec.state.leg === 0)
        button('Play opposite side', () => stageStart(warGameSetup('swap', { leg: 1, first: won ? 'won' : 'lost' })));
      else this.node.append(html('strong', seriesText(spec.state.first, won)));
    }
    button('Retry scenario', () => stageStart(spec.setup));
    button('Leave scenario', toMainMenu);
    this.node.append(controls);
    w.winner = winner;
    if (game.landBattle) game.end(won);
    else game.gameOver(winner, true);
  }
  activeMarks() {
    return [];
  }
  paint(g, project) {
    if (this.result) return;
    g.save();
    g.font = '600 13px system-ui';
    g.textAlign = 'center';
    for (const { at, label, radius } of this.activeMarks()) {
      const p = project(at.x, at.y);
      if (!p) continue;
      if (radius) {
        g.beginPath();
        let pen = false;
        for (let i = 0; i <= 32; i++) {
          const a = (i * Math.PI) / 16,
            q = project(at.x + Math.cos(a) * radius, at.y + Math.sin(a) * radius);
          if (!q) {
            pen = false;
            continue;
          }
          if (pen) g.lineTo(...q);
          else g.moveTo(...q);
          pen = true;
        }
        g.strokeStyle = '#a0e5ff';
        g.stroke();
      }
      g.fillStyle = '#102030';
      const width = g.measureText(label).width + 14;
      g.fillRect(p[0] - width / 2, p[1] - 23, width, 19);
      g.fillStyle = '#dbf4ff';
      g.fillText(label, p[0], p[1] - 9);
    }
    g.restore();
  }
  destroy() {
    this.node.remove();
  }
}

export class SpaceWarGame extends WarGame {
  constructor(game, spec, hud) {
    super(game, spec, hud);
    const w = this.world;
    this.players = w.players.filter(p => p.id >= 0);
    if (this.players.length !== spec.setup.players.length) throw Error('Scenario combatants do not match the card.');
    w.scenarioVictory = true;
    w.aiSuspended = true;
    for (const u of w.units) if (u.player.id >= 0) w.removeUnit(u);
    for (const s of w.squads) if (s.player.id >= 0) s.dead = true;
    for (const p of this.players) {
      p.team.station = null;
      p.credits = 0;
      p.reinforcements.length = 0;
    }
    const three = this.players.length === 3;
    this.homes = three ? [play(w, -1160, 570), play(w, 1150, 570), play(w, 0, -1550)] : [play(w, -1360, 1100), play(w, 1360, 1100)];
    this.sites = this.kind === 'rush' ? [play(w, 0, 500), play(w, 0, 1580)] : [play(w, -510, 570), play(w, 460, 1540), play(w, 950, -430)];
    this.fleets = scenarioFleets(spec).map((roster, i) => this.spawn(roster, i));
    if (this.kind === 'endurance') {
      this.wave = 0;
      this.startWave();
    }
    this.seconds = ['rush', 'uncharted'].includes(this.kind) ? 200 : 330;
    w.recountPop();
  }
  spawn(roster, team) {
    const p = this.players[team],
      home = this.homes[team];
    return roster.map((id, index) => {
      const point = play(
        this.world,
        home.x + (index % 2) * (team ? 370 : -370),
        home.y + Math.ceil(index / 2) * 410 * (index % 2 ? 1 : -1)
      );
      const u = this.world.spawn(db.type(id), p, point.x, point.y, team === 0 ? 0 : team === 1 ? Math.PI : Math.PI / 2);
      if (!u) throw Error(`The stock scenario could not deploy ${id}.`);
      if (!u.isSquad) u.noGarrison = true;
      return u;
    });
  }
  startWave() {
    this.fleets[1] = this.spawn(waves[this.wave], 1);
    this.world.recountPop();
    this.botsAt = 0;
  }
  activeMarks() {
    if (this.kind === 'rush') return this.sites.map((at, i) => ({ at, label: `Salvage ${letter(i)}`, radius: sectorRadius }));
    if (this.kind === 'uncharted' && this.sites[this.index])
      return [{ at: this.sites[this.index], label: `Survey ${letter(this.index)}`, radius: sectorRadius }];
    return [];
  }
  draw(g, r) {
    this.paint(g, (x, y) => {
      const p = r.project(x, y, 0, {});
      return p.behind ? null : [p.x, p.y];
    });
  }
  step() {
    if (this.result) return;
    const w = this.world,
      kind = this.kind;
    const fleets = this.fleets.map(f => f.filter(alive));
    const own = this.players.indexOf(this.game.human);
    const rivals = fleets.map((f, i) => (i !== own && f.length ? i : -1)).filter(i => i >= 0);
    const outcome = (i, why) => this.finish(i === own, why, this.players[i].team);
    if (!fleets[own].length) return outcome(rivals[0] ?? (own === 0 ? 1 : 0), 'Your fleet was eliminated');
    if (kind === 'endurance' && !rivals.length) {
      this.wave++;
      if (this.wave === waves.length) return outcome(own, 'All three waves defeated');
      this.startWave();
      return;
    }
    if (!rivals.length && !['rush', 'uncharted'].includes(kind)) return outcome(own, 'No opposing fleet remains');
    const dt = Math.max(0, Math.min(0.1, w.time - this.lastTick));
    this.lastTick = w.time;
    const left = this.seconds - (w.time - this.start);
    if (kind === 'rush') {
      const winner = bankSalvage(
        this.total,
        this.sites.map(at => new Set(fleets.flatMap((f, i) => (f.some(u => !u.hyper && d2(u, at) <= sectorRadius ** 2) ? [i] : [])))),
        dt
      );
      if (winner !== null) return outcome(winner, `${salvageGoal} salvage banked`);
      if (left <= 0 && this.total[own] !== this.total[1 - own])
        return outcome(this.total[own] > this.total[1 - own] ? own : 1 - own, 'Salvage lead at the deadline');
      this.readout(
        `Salvage ${Math.floor(this.total[own])} : ${Math.floor(this.total[1 - own])} · target ${salvageGoal} · ${seconds(left)}`
      );
    } else if (kind === 'uncharted') {
      if (fleets[own].some(u => !u.hyper && d2(u, this.sites[this.index]) <= sectorRadius ** 2)) this.index++;
      if (this.index === this.sites.length) return outcome(own, 'All three sectors surveyed');
      this.readout(`Survey ${letter(this.index)} · ${this.index}/${this.sites.length} surveyed · ${seconds(left)}`);
    } else if (kind === 'endurance') this.readout(`Wave ${this.wave + 1}/${waves.length} · ${seconds(left)}`);
    else this.readout(`${fleets[own].length} friendly · Defeat the rival fleets · ${seconds(left)}`);
    if (left <= 0) return outcome(rivals[0] ?? 1 - own, 'Time expired before the objective was met');
    if (w.time < this.botsAt) return;
    this.botsAt = w.time + 2.5;
    for (const i of rivals)
      for (const [j, ship] of fleets[i].entries()) {
        const seen = fleets.flatMap((other, k) => (k === i ? [] : other.filter(o => w.canSee(ship.player, o))));
        const target = seen.sort((a, b) => d2(a, ship) - d2(b, ship))[0];
        const at =
          kind === 'rush'
            ? this.sites[j % this.sites.length]
            : kind === 'uncharted'
              ? this.sites[this.index]
              : play(w, 0, i === 2 ? 460 : 920);
        if (target && (kind !== 'rush' || d2(target, at) < 620 ** 2)) {
          if (ship.order.kind !== 'attack' || ship.order.target !== target) orderAttack([ship], target);
        } else if (d2(ship, at) > 105 ** 2 && (ship.order.kind !== 'attackmove' || d2(ship.order, at) > 45 ** 2))
          orderMove([ship], at.x, at.y, true);
      }
  }
}

const foot = u => alive(u) && !u.inside && u.foot && u.captures && !u.squad?.arriving && !u.squad?.native;
export class GroundWarGame extends WarGame {
  constructor(game, spec, hud, home) {
    super(game, spec, hud);
    const w = this.world,
      me = game.me;
    this.home = w.nearestOpen(home.x, home.y, 1);
    const points = w.points
      .filter(p => !p.reinforce && !p.locked && p.side !== me && d2(p, this.home) > 190 ** 2)
      .sort((a, b) => d2(a, this.home) - d2(b, this.home));
    this.sites = this.kind === 'silent' ? points.slice(0, 1) : points.slice(0, 2);
    if (this.sites.length !== (this.kind === 'silent' ? 1 : 2))
      throw Error('The stock land scenario requires its authored capturable sectors.');
    this.seconds = this.kind === 'silent' ? 180 : 240;
    this.alarm = 0;
    this.alarmLimit = 32;
  }
  activeMarks() {
    if (this.kind === 'silent')
      return this.carrier
        ? [{ at: this.home, label: 'Extraction', radius: 72 }]
        : [{ at: this.sites[0], label: 'Intel relay', radius: 58 }];
    return [{ at: this.sites[this.index], label: `Sector ${letter(this.index)}` }];
  }
  step(dt) {
    if (this.result) return;
    const w = this.world,
      g = this.game,
      me = g.me;
    const own = w.units.filter(u => u.side === me && foot(u));
    const enemy = g.players.findIndex(p => p.team !== g.myTeam);
    const result = (ok, why) => this.finish(ok, why, ok ? g.myTeam : g.teams[enemy]);
    const left = this.seconds - (w.time - this.start);
    if (!own.length || w.beaten.has(g.myTeam)) return result(false, 'No eligible infantry remain');
    if (left <= 0) return result(false, 'Objective not met before the deadline');
    if (this.kind === 'silent') {
      const cell = w.fowCell || 15;
      const marked = u => {
        const sight = u.vis?.get(w.team[enemy]);
        return !u.cloaked && sight && w.time - sight.at < 1 && sight.cell === Math.floor(u.x / cell) * 65536 + Math.floor(u.y / cell);
      };
      const watched = this.carrier ? marked(this.carrier) : own.some(marked);
      this.alarm = Math.max(0, this.alarm + dt * (watched ? 1 : -0.6));
      if (this.alarm >= this.alarmLimit) return result(false, 'The patrol raised the alarm');
      if (this.carrier && !foot(this.carrier)) return result(false, 'The intel carrier was lost');
      if (!this.carrier) this.carrier = own.find(u => d2(u, this.sites[0]) <= 58 ** 2);
      if (this.carrier && d2(this.carrier, this.home) <= 72 ** 2) return result(true, 'Intel extracted');
      this.readout(
        `${this.carrier ? 'Return the courier to extraction' : 'Reach the intel relay'} · alarm ${Math.floor((this.alarm / this.alarmLimit) * 100)}% · ${seconds(left)}`
      );
    } else {
      const p = this.sites[this.index];
      const contested = w.units.some(u => foot(u) && u.side >= 0 && !w.ally(u.side, me) && d2(u, p) <= 90 ** 2);
      this.held = p.side === me && !contested ? this.held + dt : 0;
      if (this.held >= 8) {
        this.held = 0;
        this.index++;
      }
      if (this.index === this.sites.length) return result(true, 'Both sectors secured in sequence');
      this.readout(`Sector ${letter(this.index)} · hold ${Math.floor(this.held)}/8s · ${seconds(left)}`);
    }
  }
}
