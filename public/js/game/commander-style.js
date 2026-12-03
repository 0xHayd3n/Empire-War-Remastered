import { orderAttack, orderGuard, orderMove } from './orders.js';

export const commanderStyles = ['native', 'raider', 'fortress'];
export function commanderOrders(style, world, player, fleet) {
  const home = player.station;
  if (!home || home.dead || !fleet.length) return '';
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  if (style === 'raider') {
    const pads = world.units.filter(u => !u.dead && u.capture && !u.padChild && (!u.padOwner || u.padOwner.team !== player.team));
    pads.sort((a, b) => distance(a, home) - distance(b, home) || a.id - b.id);
    if (pads.length) {
      orderMove(fleet.slice(0, 4), pads[0].x, pads[0].y, true);
      return 'Raiding a resource point';
    }
  }
  const hostiles = world.units.filter(u => !u.dead && u.player.id >= 0 && u.player.team !== player.team && world.canSee(player, u));
  hostiles.sort((a, b) => distance(a, home) - distance(b, home) || a.id - b.id);
  if (hostiles[0] && (style === 'raider' || distance(hostiles[0], home) < 1600)) {
    orderAttack(fleet, hostiles[0]);
    return 'Intercepting a visible fleet';
  }
  if (style === 'raider') return '';
  orderGuard(fleet, home, home.x, home.y);
  return 'Holding ships near the station';
}
