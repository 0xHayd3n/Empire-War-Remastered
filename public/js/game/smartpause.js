// Collect local, already observed events; give native battle prompts and script pauses priority.
export function arrivalPause(prefs, fleet, planet, me) {
  return prefs.pauseFleetArrival && fleet.owner === me && fleet.dest === planet && !!fleet.units.length;
}

export function smartPauseEvent(current, kind, planet) {
  if (!Number.isInteger(planet) || planet < 0 || (current?.kind === 'approach' && kind === 'arrival')) return current;
  return { kind, planet };
}

export function playSmartPause(game, label) {
  const event = game.smartPauseEvent;
  game.smartPauseEvent = null;
  if (
    !event ||
    game.net ||
    game.paused ||
    game.galacticPauseCount ||
    game.busy ||
    game.held ||
    game.over ||
    game.menus?.open ||
    game.storyDialog?.opened ||
    game.planetInfo?.open ||
    game.baseLayout?.open
  )
    return false;
  const p = game.galaxy.planets[event.planet];
  if (!p?.selectable || p.destroyed || !game.focusPlanet(event.planet)) return false;
  const text = `${event.kind === 'approach' ? 'Enemy fleet approaching' : 'Fleet arrived'} · ${label(p)}`;
  game.smartPauseReason = text;
  game.setUserPaused(true);
  game.galacticLog?.message(text, { urgent: true, planet: p.index, kind: event.kind });
  return true;
}
