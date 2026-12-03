// Crowd policy over the existing terrain route. Distances are along the
// route, not straight-line distances between squads on opposite sides of a turn.
export function trafficSections({ pts, cum, len, f, sides }) {
  const zones = [];
  const reach = Math.max(30, Math.min(80, f.hw));
  for (let i = 1; i + 1 < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
    if (dot < -0.15 * (cum[i] - cum[i - 1]) * (cum[i + 1] - cum[i]))
      zones.push({ start: cum[i] - reach, end: cum[i] + reach });
  }
  if (sides) for (let i = 0; i < sides.s.length; i++) {
    if (Number.isFinite(sides.free[i])) zones.push({ start: sides.s[i] - 30, end: sides.s[i] + 35 });
  }
  const merged = [];
  for (const zone of zones.sort((a, b) => a.start - b.start)) {
    const start = Math.max(0, zone.start), end = Math.min(len, zone.end), last = merged.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else merged.push({ start, end });
  }
  return merged;
}

// Choose a lead, then cap each follower at the space the preceding rank has
// actually cleared. Queue ties are resolved by squad ID, not render order.
export function columnTargets(section, members) {
  const sorted = members.slice().sort((a, b) => b.s - a.s || a.q.id - b.q.id);
  const targets = new Map();
  for (let i = 0; i < sorted.length; i++) {
    const member = sorted[i], before = sorted[i - 1];
    const gap = before ? Math.max(9, member.g.hx + before.g.hx + 3) : 0;
    targets.set(member, Math.max(member.s, Math.min(section.end + 12, member.s + 32, before ? before.s - gap : Infinity)));
  }
  return targets;
}

// Short visibility-graph detour around nearby friendly bodies. Terrain remains
// the authority at every edge. The graph is capped by the caller's obstacle
// budget and never changes another unit's orders or collision geometry.
// Keep a little space during a squad's moving turns. This is not an
// obstacle in the pathfinder; each member keeps following its own slot.
export function infantryStride(u, startX, startY, dx, dy) {
  const a = dx * dx + dy * dy;
  if (a === 0) return 1;
  let fraction = 1;
  for (const o of u.squad.members) {
    if (o === u || o.dead || o.inside || !o.foot) continue;
    const x = startX - o.x, y = startY - o.y;
    const r = (u.hitRadius + o.hitRadius) * 0.6;
    const b = x * dx + y * dy;
    if (b >= 0 || Math.abs(x) > r + Math.abs(dx) || Math.abs(y) > r + Math.abs(dy)) continue;
    const c = x * x + y * y - r * r;
    if (c <= 0) continue; // Already overlapping: leave the existing avoidance in charge.
    const disc = b * b - a * c;
    if (disc > 0) fraction = Math.min(fraction, c / (-b + Math.sqrt(disc)));
  }
  return fraction;
}

export function crowdDetour(from, goal, bodies, clear) {
  function free(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
    if (!(len > 1e-6)) return false;
    for (const o of bodies) {
      const ax = a.x - o.x, ay = a.y - o.y, toward = ax * dx + ay * dy;
      const t = Math.max(0, Math.min(1, -toward / len));
      // At contact (or a shallow existing overlap), turning away is legal.
      if (a === from && t === 0) continue;
      if ((ax + t * dx) ** 2 + (ay + t * dy) ** 2 < o.r ** 2) return false;
    }
    return clear(a, b);
  }
  if (free(from, goal)) return null;
  const nodes = [from, goal];
  for (const o of bodies) for (let i = 0; i < 8; i++) {
    const h = i * Math.PI / 4, r = (o.r + 2) * 1.1;
    nodes.push({ x: o.x + Math.cos(h) * r, y: o.y + Math.sin(h) * r });
  }
  const distance = nodes.map(() => Infinity), prev = [], done = new Set();
  distance[0] = 0;
  for (;;) {
    let at = -1, best = Infinity;
    for (let i = 0; i < nodes.length; i++) if (!done.has(i) && distance[i] < best) { at = i; best = distance[i]; }
    if (at < 0) return null;
    if (at === 1) {
      const path = [];
      for (let i = 1; i !== 0; i = prev[i]) path.unshift(nodes[i]);
      return path;
    }
    done.add(at);
    const a = nodes[at];
    for (let i = 1; i < nodes.length; i++) {
      if (done.has(i)) continue;
      const b = nodes[i], cost = best + Math.hypot(b.x - a.x, b.y - a.y);
      if (cost < distance[i] && free(a, b)) { distance[i] = cost; prev[i] = at; }
    }
  }
}
