import { orderGuard, orderMove } from './orders.js';
const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const ship = u => u && !u.dead && !u.hyper && !u.direct && !u.retreated && !u.isSquad && u.isMobile;
const tug = u => ship(u) && /^(TARTAN_PATROL_CRUISER|NEBULON_B_FRIGATE|CORELLIAN_CORVETTE)$/i.test(u.type.name) && u.engineAlive();
const capital = u => ship(u) && ['CAPITAL', 'SUPER'].includes(u.sizeClass);
export const carrier = u => ship(u) && u.garrison?.length > 0;
export const interceptor = u => u && !u.dead && !u.hyper && !u.direct && !u.retreated && u.isSquad && !u.isBomber;
export function towingPair(units) {
  if (units.length !== 2) return null;
  const tractor = units.find(tug),
    load = units.find(u => u !== tractor && ship(u) && !u.engineAlive());
  return tractor && load && tractor.player === load.player && d2(tractor, load) <= 850 ** 2 ? { tractor, load } : null;
}
export function towAt(units, point) {
  const p = towingPair(units);
  if (!p) return { why: 'Select a working escort and an engine-disabled ship within tow range.' };
  const { tractor, load } = p;
  orderMove([load], point.x, point.y);
  orderGuard([tractor], load, load.x, load.y);
  load.emergencyTow = { tractor, loadOrder: load.order, tractorOrder: tractor.order };
  return {};
}
export function towPace(u) {
  const link = u.emergencyTow;
  if (!link) return 0;
  const { tractor, loadOrder, tractorOrder } = link;
  if (
    u.order !== loadOrder ||
    tractor.order !== tractorOrder ||
    !tug(tractor) ||
    !ship(u) ||
    u.engineAlive() ||
    tractor.player !== u.player ||
    d2(u, tractor) > 1050 ** 2
  ) {
    delete u.emergencyTow;
    if (u.order === loadOrder) u.setOrder({ kind: 'idle' });
    return 0;
  }
  return Math.min(u.maxSpeed, tractor.maxSpeed * 0.35);
}
const supported = (h, mode) =>
  h?.alive &&
  h.health > 0 &&
  h.health < h.maxHealth &&
  (mode === 'engine' ? h.kind === 'HARD_POINT_ENGINE' : mode === 'weapon' && h.isWeapon);
export function damageControlTarget(unit, mode) {
  if (!capital(unit) || unit.damageControlUsed) return null;
  if (mode === 'hull') return unit.health < unit.maxHealth ? unit : null;
  return unit.hardpoints.find(h => supported(h, mode)) || null;
}
export function damageControl(unit, mode) {
  const target = damageControlTarget(unit, mode);
  if (!target) return false;
  const rate = mode === 'hull' ? 0.18 : 0.35;
  target.health = Math.min(target.maxHealth, target.health + target.maxHealth * rate);
  unit.damageControlUsed = true;
  return true;
}
export function setSortie(units, mode, point) {
  const c = units.find(carrier);
  if (!c) return { why: 'Select a carrier.' };
  const target = mode === 'screen' && units.find(u => u !== c && ship(u));
  if (mode === 'screen' && !target) return { why: 'Select a carrier and the ship to screen.' };
  if (!['defend', 'screen', 'assemble'].includes(mode)) return {};
  c.sortieOrder = { mode, target, point };
  return {};
}
export function launchSortie(u, s) {
  const o = u.sortieOrder;
  if (!s.isSquad || !o || s.player !== u.player) return false;
  if (o.mode === 'assemble') orderMove([s], o.point.x, o.point.y);
  else {
    const target = o.mode === 'screen' && ship(o.target) && o.target.player === u.player ? o.target : u;
    orderGuard([s], target, target.x, target.y);
  }
  return true;
}
export const zoneRadius = 720;
export function setIntercept(units, at) {
  const ready = units.filter(interceptor);
  if (!ready.length) return { why: 'Select fighters, not bombers.' };
  for (const u of ready) {
    u.setOrder({ kind: 'guard', x: at.x, y: at.y, interceptZone: true });
    u.target = null;
    u.fireTarget = null;
    u.scanTimer = 0;
  }
  return {};
}
export function interceptTarget(s, o) {
  if (!o || o.dead || o.hyper || o.player.team === s.player.team) return false;
  const inside = u =>
    !!u.squad && !u.dead && !u.cloaked && !u.scriptHidden && !u.hyper && !!(u.seenBy & s.player.bit) && d2(u, s.order) <= zoneRadius ** 2;
  return o.isSquad ? o.fighters.some(inside) : inside(o);
}
