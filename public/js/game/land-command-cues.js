// Read-only guidance. Never runs a path search or uses hidden enemy units.
export function tightSlot(world, squad, point, radius) {
  const unit = squad.members.find(u => !u.dead && !u.inside);
  if (!unit || unit.flies) return false;
  const need = unit.need || 1;
  if (!world.isOpen(point.x, point.y, need)) return true;
  const r = Math.min(80, Math.max(16, radius));
  return [
    [r, 0],
    [-r, 0],
    [0, r],
    [0, -r]
  ].some(([x, y]) => !world.isOpen(point.x + x, point.y + y, need));
}

// Sample the visible straight line as a pre-order terrain advisory, not a
// promise about the pathfinder’s eventual detour.
export function tightLane(world, squad, goal, radius) {
  const u = squad.members.find(u => !u.dead && !u.inside && !u.flies);
  if (!u) return null;
  const dx = goal.x - u.x,
    dy = goal.y - u.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 40) return null;
  const side = Math.max(16, Math.min(radius, 80)),
    nx = (-dy * side) / distance,
    ny = (dx * side) / distance;
  const steps = Math.min(24, Math.ceil(distance / 32));
  const need = u.need || 1;
  for (let i = 1; i < steps; i++) {
    const x = u.x + (dx * i) / steps,
      y = u.y + (dy * i) / steps;
    if (world.viewFogged(x, y) || world.viewFogged(x + nx, y + ny) || world.viewFogged(x - nx, y - ny)) continue;
    if (!world.isOpen(x, y, need) || !world.isOpen(x + nx, y + ny, need) || !world.isOpen(x - nx, y - ny, need)) return { x, y };
  }
  return null;
}

export function contestedPoints(world, me) {
  const units = world.units.filter(
    u =>
      !u.dead &&
      !u.inside &&
      u.captures &&
      u.side >= 0 &&
      (world.ally(u.side, me) || (u.seen !== false && !u.cloaked && !u.scriptHidden && !u.netHidden && !world.viewFogged(u.x, u.y)))
  );
  return world.points.filter(pt => {
    const site = pt.ground;
    const structure = site?.structure && !site.structure.dead ? site.structure : null;
    if (pt.locked || world.viewFogged(pt.x, pt.y) || (site && !site.capturable && (structure || site.building))) return false;
    let first = -1;
    for (const u of units) {
      if ((u.x - pt.x) ** 2 + (u.y - pt.y) ** 2 > pt.radius ** 2) continue;
      if (first < 0) first = u.side;
      else if (!world.ally(first, u.side)) return true;
    }
    return false;
  });
}

export class LandCommandCues {
  update(game) {
    const w = game.world;
    this.points = contestedPoints(w, game.me);
    this.lag = [];
    for (const f of w.groups) {
      const members = f.members.filter(m => m.q.formMove === f && !m.q.dead && m.dest && Number.isFinite(m.s));
      if (members.length < 2 || !members.some(m => m.q.selected && m.q.side === game.me)) continue;
      const front = Math.max(...members.map(m => m.s - (m.off?.x || 0)));
      for (const m of members) {
        if (m.q.side !== game.me || front - (m.s - (m.off?.x || 0)) < 110) continue;
        const unit = m.q.members.find(u => !u.dead && !u.inside);
        if (unit) this.lag.push(unit);
      }
    }
  }

  draw(g, at, game, heightAt) {
    const print = (text, p, color, dy = 0) => {
      if (!p) return;
      const [x, yy] = p,
        y = yy + dy;
      const w = Math.ceil(g.measureText(text).width) + 12;
      if (x < w / 2 || x > innerWidth - w / 2 || y < 24 || y > innerHeight - 80) return;
      g.fillStyle = '#101b28';
      g.fillRect(x - w / 2, y - 13, w, 18);
      g.fillStyle = color;
      g.fillText(text, x, y);
    };
    g.save();
    g.font = '600 13px system-ui';
    g.textAlign = 'center';
    for (const pt of this.points || []) print('Contested · opposing troops', at(pt.x, pt.y, pt.z + 60), '#ffad9e', -18);
    for (const u of (this.lag || []).slice(0, 8)) print('Falling behind', at(u.x, u.y, u.z + (u.aimZ || 6) * 2.2 + 16), '#ffd691', -17);
    const plan = game.moveAt;
    if (game.moveDragOn && plan) {
      const first = plan.pts.findIndex((p, i) => tightSlot(game.world, plan.squads[i], p, plan.radii[i]));
      if (first >= 0) {
        const p = plan.pts[first];
        print('Tight landing area', at(p.x, p.y, heightAt(game.terrain, p.x, p.y) + 4), '#ffd691', -10);
      } else {
        let choke = null;
        for (let i = 0; i < Math.min(plan.pts.length, 6) && !choke; i++)
          choke = tightLane(game.world, plan.squads[i], plan.pts[i], plan.radii[i]);
        if (choke) print('Tight approach · may detour', at(choke.x, choke.y, heightAt(game.terrain, choke.x, choke.y) + 4), '#ffd691', -10);
      }
    }
    g.restore();
  }
}
