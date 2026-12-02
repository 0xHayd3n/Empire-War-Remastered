import { db } from '../gamedata.js';
import { isSquadronType } from './sim.js';

export function scoutRead(world, player, memo) {
  let bombers = 0;
  for (const squad of world.squads) {
    if (squad.dead || squad.hyper || squad.player.id < 0 || squad.player.team === player.team || squad.sizeClass !== 'BOMBER') continue;
    if (squad.fighters.some(u => !u.dead && !u.cloaked && !u.scriptHidden && world.canSee(player, u))) bombers++;
  }
  if (bombers >= 2) memo.until = world.time + 35;
  return (memo.until || 0) > world.time;
}

function fighterProduct(type) {
  if (!isSquadronType(type)) return false;
  return type.list('Squadron_Units').some(n => db.type(n)?.categories().has('FIGHTER'));
}

export function scoutCounter(world, player, station, options, memo) {
  if (!scoutRead(world, player, memo) || world.time < (memo.buyAt || 0)) return false;
  const screen = options.find(fighterProduct);
  if (!screen) return false;
  // Keep the native price, prerequisites and caps. At most one extra order
  // preference per observation window; never give the bot free ships.
  if (world.startBuild(station, screen, player)) return false;
  memo.buyAt = world.time + 35;
  return true;
}
