import { db } from '../gamedata.js';
import { reinforcePop } from './sim.js';
import { reserveCards } from './reservecards.js';
import { paintPortraitBadge } from './portraitbadge.js';

const dark = '#101b28';
const friendly = '#9feaff';
const bright = '#fcf1df';
const hostile = '#ffad9e';
const typeName = t => db.t(t.str('Text_ID')) || t.name.replaceAll('_', ' ');
const maximumRows = 8;

export function overviewActive(rig, was) {
  // Use optical scale so authored FOV zoom and distance zoom both work.
  const footprint = (dist, fov) => dist * Math.tan((fov * Math.PI) / 360);
  const home = rig.home;
  if (!home || home.dist <= 0) return false;
  const fov = rig.fovH || 60;
  const scale = footprint(rig.dist, fov) / footprint(home.dist, home.fovH || fov);
  return scale >= (was ? 2.1 : 2.35);
}

function symbol(u) {
  if (u.isStation) return 'station';
  if (u.isSquad || u.isFighter) return 'squadron';
  if (u.sizeClass === 'CAPITAL' || u.sizeClass === 'SUPER') return 'capital';
  return u.isMobile ? 'ship' : null;
}

function polygon(ctx, x, y, coords) {
  ctx.beginPath();
  ctx.moveTo(x + coords[0], y + coords[1]);
  for (let i = 2; i < coords.length; i += 2) ctx.lineTo(x + coords[i], y + coords[i + 1]);
  ctx.closePath();
}

const shapes = {
  station: [-8, -8, 8, -8, 8, 8, -8, 8],
  squadron: [0, -7, 7, 0, 0, 7, -7, 0],
  capital: [0, -10, 10, 8, -10, 8],
  ship: [-8, 0, -4, -6, 4, -6, 8, 0, 4, 6, -4, 6]
};

export class SpaceOverview {
  constructor(stack) {
    this.legend = document.createElement('div');
    this.legend.className = 'space-overview-key';
    const title = document.createElement('strong');
    title.textContent = 'Tactical overview';
    const key = document.createElement('div');
    key.className = 'space-overview-symbols';
    for (const label of ['◇ Squadron', '△ Capital', '⬡ Ship', '□ Station']) {
      const part = document.createElement('span');
      part.textContent = label;
      key.append(part);
    }
    this.legend.append(title, key);
    this.legend.hidden = true;
    stack.prepend(this.legend);
    this.groups = new Map();
  }

  update(ui) {
    const g = ui.game;
    this.active =
      !ui.direct &&
      !ui.track?.on &&
      !ui.r.chase?.on &&
      !g.cine?.on &&
      !g.tacticalCinematics?.on &&
      !g.tacticalMovies?.active &&
      !g.controlsLocked &&
      !g.menus?.open &&
      overviewActive(ui.r.rig, this.active);
    if (this.legend.hidden !== !this.active) this.legend.hidden = !this.active;
    if (!this.active) return;
    this.groups.clear();
    for (const [n, members] of ui.groups)
      for (const u of members) {
        if (u.player === ui.player && !u.dead && !this.groups.has(u)) this.groups.set(u, n);
      }
  }

  paint(ctx, u, x, y, enemy, hovered) {
    const shape = this.active && symbol(u);
    if (!shape) return false;
    const edge = enemy ? hostile : friendly;
    ctx.save();
    polygon(ctx, x, y, shapes[shape]);
    ctx.fillStyle = dark;
    ctx.fill();
    ctx.strokeStyle = u.selected || hovered ? bright : edge;
    ctx.lineWidth = u.selected ? 2.5 : 1.5;
    ctx.stroke();
    if (enemy) {
      // Enemy isn't distinguished by color alone.
      ctx.beginPath();
      ctx.moveTo(x - 2, y);
      ctx.lineTo(x + 2, y);
      ctx.stroke();
    }
    if (u.selected) {
      ctx.strokeStyle = bright;
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 13, y - 13, 26, 26);
    }
    // Keep the overview silhouette and group number, but retain the unit's
    // own role/weight in the same lower-right corner as the tactical portrait.
    paintPortraitBadge(ctx, u.type, x - 13, y - 13, 26);
    const group = this.groups.get(u);
    if (group !== undefined) {
      ctx.fillStyle = dark;
      ctx.fillRect(x + 10, y - 15, 14, 14);
      ctx.fillStyle = bright;
      ctx.font = 'bold 11px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(group), x + 17, y - 8);
    }
    ctx.restore();
    return true;
  }
}

export function formationOrders(md, world) {
  return md.movers.map((u, i) => [
    u.id,
    Math.max(world.min.x, Math.min(world.max.x, md.at[i].x)),
    Math.max(world.min.y, Math.min(world.max.y, md.at[i].y))
  ]);
}

export class SpaceFormation {
  constructor(stack) {
    this.node = document.createElement('div');
    this.node.className = 'space-formation-readout';
    this.node.hidden = true;
    stack.prepend(this.node);
  }

  update(ui) {
    const md = ui.moveDrag;
    const active = !!(md?.on && md.at && md.movers.length);
    if (this.node.hidden !== !active) this.node.hidden = !active;
    if (active)
      setText(
        this.node,
        md.turn
          ? 'Facing preview · Release to turn'
          : `Formation · ${md.movers.length} slots · Release to ${ui.keys.has('ControlLeft') || ui.keys.has('ControlRight') ? 'attack-move' : 'move'}`
      );
  }
}

export function drawFormationPlan(ctx, r, md, world, attack) {
  const orders = md.turn ? [[md.movers[0].id, md.at[0].x, md.at[0].y]] : formationOrders(md, world);
  const offsetX = Math.cos(md.face) * 170,
    offsetY = Math.sin(md.face) * 170;
  const points = orders.map(([, x, y]) => ({
    p: r.project(x, y, 0, {}),
    tip: r.project(x + offsetX, y + offsetY, 0, {})
  }));
  ctx.save();
  const tone = attack ? '#ffd691' : friendly;
  ctx.strokeStyle = tone;
  ctx.lineWidth = 1.5;
  for (const { p, tip } of points) {
    if (p.behind || tip.behind) continue;
    const d = Math.hypot(tip.x - p.x, tip.y - p.y);
    if (d < 0.1) continue;
    const dx = (tip.x - p.x) / d,
      dy = (tip.y - p.y) / d;
    const x = p.x + dx * 25,
      y = p.y + dy * 25;
    ctx.fillStyle = dark;
    ctx.fillRect(p.x - 7, p.y - 7, 14, 14);
    ctx.strokeRect(p.x - 7, p.y - 7, 14, 14);
    ctx.beginPath();
    ctx.moveTo(p.x + dx * 7, p.y + dy * 7);
    ctx.lineTo(x, y);
    ctx.lineTo(x - dx * 7 - dy * 4, y - dy * 7 + dx * 4);
    ctx.moveTo(x, y);
    ctx.lineTo(x - dx * 7 + dy * 4, y - dy * 7 - dx * 4);
    ctx.stroke();
  }
  ctx.restore();
}

function setText(node, s) {
  if (node.textContent !== s) node.textContent = s;
}

export class SpaceProduction {
  constructor(stack) {
    this.node = document.createElement('details');
    this.node.className = 'space-production';
    this.summary = document.createElement('summary');
    this.body = document.createElement('div');
    this.body.className = 'space-production-body';
    this.node.append(this.summary, this.body);
    this.node.addEventListener('toggle', () => {
      this.dirty = true;
    });
    stack.append(this.node);
    this.left = 0;
    this.dirty = true;
  }

  update(ui, dt) {
    const hidden = !!(
      ui.placing ||
      ui.moveDrag?.on ||
      ui.direct ||
      ui.track?.on ||
      ui.r.chase?.on ||
      ui.game.cine?.on ||
      ui.game.tacticalCinematics?.on ||
      ui.game.tacticalMovies?.active ||
      ui.game.controlsLocked ||
      ui.game.menus?.open ||
      ui.game.endScreen
    );
    if (this.node.hidden !== hidden) {
      this.node.hidden = hidden;
      this.dirty = true;
    }
    if (hidden || (!this.dirty && (this.left -= dt) > 0)) return;
    this.dirty = false;
    this.left = 0.25;
    const { world: w, player: p } = ui;
    const queues = [];
    let building = 0,
      queued = 0;
    for (const u of w.withQueues())
      for (const [, q] of w.queuesOf(u, p)) {
        if (!q.length) continue;
        building++;
        queued += q.length - 1;
        const front = q[0];
        const pct = front.total > 0 ? ` · ${Math.round(Math.min(1, Math.max(0, 1 - front.left / front.total)) * 100)}%` : '';
        if (this.node.open && queues.length < maximumRows) {
          queues.push(`${typeName(front.type)}${pct}`);
          for (let i = 1; i < q.length && queues.length < maximumRows; i++) queues.push(`${typeName(q[i].type)} · queued`);
        }
      }
    const reserves = reserveCards(p);
    const ready = reserves.reduce((n, card) => n + card.count, 0);
    setText(this.summary, `Production · ${building} building · ${queued} queued · ${ready} in reserve`);
    if (!this.node.open) return;
    const room = w.popRoom(p);
    const held = reserves.map(card => {
      const pop = reinforcePop(card.type);
      return `${card.count} × ${typeName(card.type)}${pop > room ? ' · population cap' : ''}`;
    });
    const blocks = new Map();
    for (const builder of w.buildersOf(p))
      for (const type of w.buildOptions(builder, p)) {
        const why = w.cantBuild(builder, type, p);
        const label = why === 'Population cap reached' ? 'population cap' : why === 'Not enough credits' ? 'credits' : '';
        if (!why) blocks.set(type, '');
        else if (label && !blocks.has(type)) blocks.set(type, label);
      }
    const blocked = [...blocks].filter(([, why]) => why).map(([type, why]) => `${typeName(type)} · ${why}`);
    const sections = [
      ['Building and queued', queues, building + queued, 'Nothing building'],
      ['In reserve', held, held.length, 'No reinforcements in reserve'],
      ['Cannot build', blocked, blocked.length, 'No credit or population blocks at shipyards']
    ];
    const sig = JSON.stringify(sections);
    if (this.sig === sig) return;
    this.sig = sig;
    const nodes = [];
    for (const [title, rows, total, empty] of sections) {
      const heading = document.createElement('strong');
      heading.textContent = title;
      nodes.push(heading);
      const list = document.createElement('ul');
      for (const label of rows.length ? rows.slice(0, maximumRows) : [empty]) {
        const item = document.createElement('li');
        item.textContent = label;
        list.append(item);
      }
      if (total > maximumRows) {
        const more = document.createElement('li');
        more.textContent = `+${total - maximumRows} more`;
        list.append(more);
      }
      nodes.push(list);
    }
    this.body.replaceChildren(...nodes);
  }
}
