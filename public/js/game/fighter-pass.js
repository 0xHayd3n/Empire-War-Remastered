// A normal combat pass aims at the selected hardpoint, peels clear of the hull,
// then turns back in. Derive the turn from the current pose and stable pilot ID
// rather than storing a manoeuvre timer or consuming the battle's RNG stream.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const edgeRoom = (w, x, y) => Math.min(x - w.min.x, w.max.x - x, y - w.min.y, w.max.y - y);

export function steerFighterPass(w, u, target, aim, want, out) {
  const pilot = Math.imul(u.id, 0x9e3779b1) >>> 0;
  const trim = (pilot >>> 16) / 65535;
  const wave = Math.sin(w.time * (1.1 + trim * 0.45) + (pilot & 255) * (Math.PI / 128));
  out.want = want;
  if (!target) {
    // Idle patrols still follow the authored formation, with a small individual climb/dip.
    out.goalZDefault += wave * (12 + trim * 12);
    return;
  }
  const dx = u.x - target.x, dy = u.y - target.y;
  const d = Math.hypot(dx, dy);
  const hx = Math.cos(u.heading), hy = Math.sin(u.heading);
  const ux = d > 1 ? dx / d : hx, uy = d > 1 ? dy / d : hy;
  const steer = Math.max(0.1, u.turnRate);
  const v = want * (0.86 + trim * 0.14);
  const turnRoom = Math.max(v, u.speed) / steer;
  // The enclosing footprint protects the bow and stern too, even when the
  // aimed hardpoint is on the far side of the ship or model art isn't ready.
  const clearance = Math.max(target.hitRadius || 0, (target.hitA || 0) + Math.abs(target.hitF || 0)) +
    (u.hitRadius || 0) + 18 + trim * 24;
  const peelAt = clearance + turnRoom * (1.75 + trim * 0.2);
  out.want = v;
  out.goalZ = aim.z + wave * (14 + trim * 22);
  out.loopAllowed = 0;
  if (d > peelAt) {
    out.goalX = aim.x;
    out.goalY = aim.y;
    return;
  }
  // Keep turning past the tangent until there's room to line up another run.
  // Prefer the side already being flown, using the pilot's preference head-on.
  const cross = ux * hy - uy * hx;
  const preference = (pilot & 1) ? 1 : -1;
  let side = Math.abs(cross) > 0.1 ? Math.sign(cross) : preference;
  const ahead = Math.max(80, turnRoom * 1.4);
  const room = edgeRoom(w, u.x - uy * side * ahead, u.y + ux * side * ahead);
  if (room < 0 && edgeRoom(w, u.x + uy * side * ahead, u.y - ux * side * ahead) > room) side *= -1;
  const urgency = clamp((peelAt - d) / Math.max(1, turnRoom), 0, 1);
  const outwards = 0.3 + urgency * 0.75;
  out.want = v * (1 - 0.55 * urgency);
  out.goalX = u.x + (ux * outwards - uy * side) * ahead;
  out.goalY = u.y + (uy * outwards + ux * side) * ahead;
  out.goalZ = Math.max(u.z, aim.z + 35 + wave * 20);
}
