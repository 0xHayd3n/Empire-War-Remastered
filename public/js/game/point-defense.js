import { orderGuard } from './orders.js';
const escort = e => !e.dead && !e.hyper && !e.isSquad && /^(TARTAN_PATROL_CRUISER|CORELLIAN_CORVETTE)$/i.test(e.type.name);
const capital = e => !e.dead && !e.hyper && !e.isSquad && ['CAPITAL', 'SUPER'].includes(e.sizeClass);
const near = (a, b, d) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= d * d;
export function startScreen(world, player, units) {
  if (!world.pointDefense || !player.human) return {};
  const ship = units.find(capital),
    guards = units.filter(escort).slice(0, 8);
  if (!ship || !guards.length) return { why: 'Select a capital ship and one or more Tartan patrol cruisers or Corellian corvettes.' };
  orderGuard(guards, ship, ship.x, ship.y);
  world.screenEscorts = guards;
  for (const e of guards) e.screenTarget = ship;
  return {};
}
export function screenProjectile(world, p) {
  const target = p.target;
  if (
    !world.screenEscorts?.length ||
    !p.homing ||
    p.point ||
    !target ||
    target.dead ||
    target.hyper ||
    !p.owner ||
    p.owner.team === target.player.team ||
    !/MISSILE|TORPEDO/i.test((p.def?.name || '') + ' ' + (p.def?.str?.('Projectile_Category') || ''))
  )
    return false;
  for (const e of world.screenEscorts) {
    if (
      e.screenTarget !== target ||
      e.order.kind !== 'guard' ||
      e.order.target !== target ||
      !escort(e) ||
      e.playerHoldFire ||
      world.time < (e.screenAt || 0) ||
      !near(e, target, 900) ||
      !near(e, p, 380)
    )
      continue;
    e.screenAt = world.time + 1.5;
    world.onScreenIntercept?.(e, p);
    return true;
  }
  return false;
}
