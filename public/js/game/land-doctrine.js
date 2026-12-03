import { canExit, ungarrison } from './landbase.js';

const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const infantry = u => !u.dead && !u.inside && u.kind === 'INFANTRY' && u.foot && !u.flies;
const crews = list => list.filter(q => !q.arriving && !q.craft && q.members.some(infantry));
const crewAt = (list, at, radius) => crews(list).find(q => q.members.some(u => infantry(u) && d2(u, at) <= radius ** 2));
const landedTransport = u => !u.dead && !u.structure && !u.inside && u.holds?.length > 0;
const fail = why => ({ why });

export function landDoctrine(w, side, list, cmd) {
  if (!w.tacticalDoctrine || w.viewer !== side) return {};
  const at = { x: cmd.x, y: cmd.y };
  if (cmd.kind === 'dismount') {
    const u = list.flatMap(q => q.members).find(landedTransport);
    if (!u) return fail('Select a transport carrying infantry.');
    u.emergencyDismount = !u.emergencyDismount;
    if (u.emergencyDismount) emergencyExit(w, u, 0);
    return { notice: u.emergencyDismount ? 'Dismount armed at 45% hull.' : 'Emergency dismount off.' };
  }
  if (!Number.isFinite(at.x) || !Number.isFinite(at.y) || !w.inPlay(at.x, at.y)) return {};
  if (cmd.kind === 'suppress') {
    const foe = w.squads.find(
      q =>
        !q.dead && q.side >= 0 && !w.ally(q.side, side) && q.members.some(u => infantry(u) && u.seen && !u.cloaked && d2(u, at) <= 32 ** 2)
    );
    const q = crews(list).find(q => q.members.some(u => infantry(u) && u.weapon));
    if (!q || !foe) return fail('Select armed infantry and click visible enemy infantry.');
    w.attack(q, foe);
    q.suppress = { target: foe, until: w.time + 10 };
    return { notice: 'Suppressing for ten seconds. Hits slow enemy infantry.' };
  }
  if (cmd.kind === 'smoke') {
    if (w.smokeReadyAt > w.time || !crewAt(list, at, 170)) return fail('Smoke needs nearby infantry and a ready charge.');
    w.fieldSmoke = { ...at, side, radius: 80, until: w.time + 10 };
    w.smokeReadyAt = w.time + 28;
    return { notice: 'Smoke deployed for ten seconds; indirect fire ignores it.' };
  }
  if (cmd.kind === 'aid') {
    const p = w.points.find(p => !p.reinforce && p.side === side && d2(p, at) <= 70 ** 2);
    if (!p || !crewAt(list, p, 120) || aidContested(w, p, side)) return fail('Bring infantry to a friendly, uncontested capture point.');
    w.aidStation = { point: p, side };
    return { notice: 'Aid station established. It closes if the point is lost.' };
  }
  if (cmd.kind === 'clear') {
    const u = w.units.find(
      u => !u.dead && u.proximityMine && u.side >= 0 && !w.ally(u.side, side) && u.seen && !u.cloaked && d2(u, at) <= 36 ** 2
    );
    if (!u || !crews(list).some(q => q.members.some(c => infantry(c) && d2(c, u) <= 115 ** 2 && d2(c, u) > u.mineTriggerRadius ** 2)))
      return fail('Bring infantry within 115 of a visible proximity mine; click the mine from outside its trigger area.');
    u.mineDisarmed = true;
    w.hurt(u, 1e9);
    if (!u.dead) {
      delete u.mineDisarmed;
      return fail('The mine could not be cleared.');
    }
    return { notice: 'One proximity mine disarmed.' };
  }
  return {};
}

export function emergencyExit(w, u, damage) {
  if (!u.emergencyDismount || !landedTransport(u) || u.health - damage > u.maxHealth * 0.45 || !canExit(w, u)) return false;
  delete u.emergencyDismount;
  ungarrison(w, u);
  return true;
}

function segmentCrosses(a, b, circle) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    n = dx * dx + dy * dy;
  const t = n ? Math.max(0, Math.min(1, ((circle.x - a.x) * dx + (circle.y - a.y) * dy) / n)) : 0;
  return d2({ x: a.x + dx * t, y: a.y + dy * t }, circle) <= circle.radius ** 2;
}

export function doctrineHit(w, u, from, shot, amount, indirect) {
  if (!w.tacticalDoctrine || !shot || !from || from.side < 0 || w.ally(u.side, from.side)) return amount;
  const origin = Number.isFinite(shot.sx) && Number.isFinite(shot.sy) ? { x: shot.sx, y: shot.sy } : from;
  if (indirect && w.ally(u.side, w.viewer) && !w.ally(from.side, w.viewer)) {
    // A coarse report from the received shot, not a contact or live position.
    w.batteryEstimate = { x: Math.round(origin.x / 140) * 140, y: Math.round(origin.y / 140) * 140, radius: 110, until: w.time + 12 };
  }
  const smoke = w.fieldSmoke;
  const screened =
    !indirect && !from.flies && !u.flies && smoke?.until > w.time && d2(origin, u) > 80 ** 2 && segmentCrosses(origin, u, smoke);
  const order = from.squad?.suppress;
  if (!screened && order?.until > w.time && from.squad.foe === order.target && u.squad === order.target && infantry(u))
    u.suppressedUntil = w.time + 3;
  return screened ? amount * 0.4 : amount;
}

const aidContested = (w, p, side) =>
  w.units.some(u => !u.dead && !u.inside && !u.flies && !u.mine && u.side >= 0 && !w.ally(u.side, side) && d2(u, p) <= 105 ** 2);
export function tickLandDoctrine(w, dt) {
  for (const u of w.units) if (u.emergencyDismount) emergencyExit(w, u, 0);
  const station = w.aidStation;
  if (!station) return;
  const { point: p, side } = station;
  if (p.side !== side || !w.points.includes(p)) {
    w.aidStation = null;
    return;
  }
  station.contested = aidContested(w, p, side);
  if (station.contested) return;
  for (const u of w.units)
    if (u.side === side && infantry(u) && d2(u, p) <= 95 ** 2 && !(w.time - u.lastHit < 3))
      u.health = Math.min(u.maxHealth, u.health + u.maxHealth * 0.05 * dt);
}

export function paintLandDoctrine(game, g, project) {
  const w = game.world;
  if (!w.tacticalDoctrine) return;
  const a = w.aidStation;
  const markers = [
    w.fieldSmoke?.until > w.time && [w.fieldSmoke, '#d7dee5', 'Smoke screen'],
    w.batteryEstimate?.until > w.time && [w.batteryEstimate, '#ffbc81', 'Battery estimate'],
    a && [{ x: a.point.x, y: a.point.y, radius: 95 }, '#91e6c1', 'Aid station']
  ];
  for (const row of markers)
    if (row) {
      const [m, color, text] = row;
      g.save();
      g.strokeStyle = g.fillStyle = color;
      g.textAlign = 'center';
      g.setLineDash([6, 6]);
      g.beginPath();
      let pen = false;
      for (let i = 0; i <= 32; i++) {
        const theta = (i * Math.PI) / 16,
          x = m.x + m.radius * Math.cos(theta),
          y = m.y + m.radius * Math.sin(theta),
          p = project(x, y, w.groundZ(x, y) + 3);
        if (!p) {
          pen = false;
          continue;
        }
        if (pen) g.lineTo(p[0], p[1]);
        else g.moveTo(p[0], p[1]);
        pen = true;
      }
      g.stroke();
      const p = project(m.x, m.y, w.groundZ(m.x, m.y) + 8);
      if (p) g.fillText(text, p[0], p[1]);
      g.restore();
    }
}
