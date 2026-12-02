import { canGarrison, garrison } from './landbase.js';
const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const pickupAllowed = game => !game.setup.net && !game.setup.spectate && !game.setup.replay && !!game.previewGroundRoute;
const infantry = q =>
  q.isMobile && !q.native && !q.craft && !q.arriving && q.members.some(u => !u.dead && u.kind === 'INFANTRY' && !u.inside);
export function pickupPair(game, selected) {
  if (!pickupAllowed(game) || selected.length !== 2) return null;
  const [a, b] = selected;
  for (const [q, s] of [
    [a, b],
    [b, a]
  ]) {
    const u = s.members?.find(u => !u.dead && u.slots && !u.structure && !u.inside && !u.flies);
    if (
      u &&
      s.isMobile &&
      !s.native &&
      !s.arriving &&
      q.side === game.me &&
      s.side === game.me &&
      infantry(q) &&
      canGarrison(game.world, q, u)
    )
      return { q, s, u };
  }
  return null;
}
export function cancelPickup(game) {
  const job = game.world.pickup;
  if (!job) return;
  job.q.entering = null;
  for (const q of [job.q, job.s]) if (!q.dead && q.members.some(u => !u.inside && !u.dead)) game.world.stop(q);
  game.world.pickup = null;
}
export function startPickup(game, selected, point) {
  const w = game.world,
    pair = pickupPair(game, selected);
  if (!pair || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  const { q, s, u } = pair,
    lead = q.members.find(u => !u.dead && !u.inside);
  const a = w.nearestOpen(point.x + 25, point.y, lead.need || 1),
    b = w.nearestOpen(point.x, point.y, u.need || 1);
  if (!a || !b || d(a, b) > 65) return false;
  cancelPickup(game);
  q.entering = null;
  for (const [team, dest] of [
    [q, a],
    [s, b]
  ]) {
    w.stop(team);
    w.order(team, dest.x, dest.y);
  }
  w.pickup = { ...pair, a, b, end: w.time + 35, boarding: false };
  return true;
}
export function stepPickup(game) {
  const w = game.world,
    j = w.pickup;
  if (!j) return;
  if (j.q.members.some(u => u.inside === j.u)) {
    w.pickup = null;
    return;
  }
  if (!pickupPair(game, [j.q, j.s]) || w.time >= j.end || (j.boarding && j.q.entering !== j.u)) {
    cancelPickup(game);
    game.say?.('Pickup canceled. Infantry are holding position.');
    return;
  }
  if (!j.boarding && d(j.q, j.a) <= 45 && d(j.u, j.b) <= 32) {
    w.stop(j.s);
    if (garrison(w, j.q, j.u)) cancelPickup(game);
    else j.boarding = true;
  }
}
