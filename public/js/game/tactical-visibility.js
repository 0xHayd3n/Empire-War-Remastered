// Display-only fog. Both battle worlds remember structures in their sight
// state for native rules; that memory must not draw a live unit in the shroud.
export function landContactVisible(world, side, unit) {
  return !!unit && !unit.scriptHidden && !unit.netHidden && unit.seen !== false &&
    (world?.ally?.(unit.side, side) || !world?.viewFogged?.(unit.x, unit.y));
}

export function spaceContactVisible(world, viewer, unit) {
  if (!unit || unit.scriptHidden || unit.netHidden) return false;
  if (!world.fog || !viewer || viewer.id < 0 || world.reveal || (world.fogLifted & viewer.bit)) return true;
  const sees = actor => !actor.dead && !actor.scriptHidden && !actor.netHidden &&
    (actor.player.team === viewer.team ||
      (actor.seenBy & viewer.bit) !== 0 && (actor.player.id < 0 || !world.viewFogged?.(actor.x, actor.y)));
  return unit.isSquad ? unit.fighters.some(sees) : sees(unit);
}
