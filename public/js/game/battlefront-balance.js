import { CAT, categoryOf } from './projflight.js';

export const LAST_STAND_SECONDS = 90;
const PLAYER_EDGE = 1.15;

export function regularSoldier(unit) {
  if (!unit?.foot || unit.structure || unit.flies || !unit.type) return false;
  const tags = unit.type.categories();
  return !tags.has('HERO') && !tags.has('LANDHERO') && !unit.type.bool('Is_Named_Hero');
}

// Browser Edition v0.1.30: regular soldiers take ten body bolts from infantry,
// four from vehicle or emplacement weapons, or three melee hits. Leave authored
// damage in charge for heroes, explosives, non-soldier targets and normal RTS.
export function fixedBattlefrontHit(shooter, shot, victim) {
  const from = shot.from;
  if (!regularSoldier(victim) || !from || !(victim.maxHealth > 0)) return null;
  const vehicle = !from.foot && (from.structure || from.kind === 'VEHICLE' || from.kind === 'AIR');
  if (!vehicle && !regularSoldier(from)) return null;
  const cat = shot.w?.proj ? categoryOf(shot.w.proj) : CAT.DEFAULT;
  if (cat !== CAT.DEFAULT && cat !== CAT.LASER && cat !== CAT.LIGHT_SABER) return null;
  if ((shot.w?.blastR ?? shot.w?.proj?.num('Projectile_Blast_Area_Range', 0)) > 0) return null;
  const edge = from === shooter.body || from.remote ? PLAYER_EDGE : 1;
  if (!vehicle && (cat === CAT.LIGHT_SABER || shooter.meleeOf(from)))
    return victim.maxHealth / 3 * (shot.finisher ? 1.35 : 1) * edge;
  return victim.maxHealth / (vehicle ? 4 : 10) * shooter.hitScale(shot, victim) * edge;
}

const standing = u => !u.dead && !u.gone && !u.structure && u.speed > 0 && !u.squad?.native;

// A team with no tickets finishes when its last troops and arrivals are gone,
// or after a bounded final stand. Ties between expired teams keep the larger
// surviving force, then the one that entered the stand later.
export function finishLastStands(shooter) {
  const { world: w, tickets: tickets } = shooter;
  if (!tickets) return;
  const since = shooter.standSince ||= new Map();
  const teams = new Set(w.team.slice(0, w.playerSides ?? tickets.length).filter(t => t !== undefined && !w.beaten.has(t)));
  const reserve = new Set(), arriving = new Set(), defenders = new Map();
  for (let s = 0; s < tickets.length; s++) {
    if (tickets[s] > 0) reserve.add(w.team[s]);
    if (shooter.spawningN[s] > 0) arriving.add(w.team[s]);
  }
  for (const t of w.transports) if (t.stage === 'land') arriving.add(w.team[t.side]);
  for (const u of w.units) if (u.side >= 0 && standing(u)) {
    const team = w.team[u.side];
    defenders.set(team, (defenders.get(team) || 0) + 1);
  }
  for (const team of since.keys()) if (!teams.has(team) || reserve.has(team)) since.delete(team);
  for (const team of teams) {
    if (reserve.has(team)) continue;
    if (!since.has(team)) since.set(team, w.time);
    if (!defenders.has(team) && !arriving.has(team) && teams.size > 1) {
      shooter.beat(team);
      teams.delete(team);
      since.delete(team);
    }
  }
  const expired = [...since.keys()].filter(team => w.time - since.get(team) >= LAST_STAND_SECONDS);
  expired.sort((a, b) => (defenders.get(a) || 0) - (defenders.get(b) || 0) || since.get(a) - since.get(b));
  for (const team of expired) if (teams.size > 1) {
    shooter.beat(team);
    teams.delete(team);
    since.delete(team);
  }
}

export function nearestLastStandEnemy(shooter, soldier) {
  const w = shooter.world;
  if (!shooter.standSince?.size) return null;
  let closest = null, distance = Infinity;
  for (const other of w.units) {
    if (other.side < 0 || other.inside || !standing(other) || !w.enemy(soldier, other)) continue;
    const d = (other.x - soldier.x) ** 2 + (other.y - soldier.y) ** 2;
    if (d < distance) {
      distance = d;
      closest = other;
    }
  }
  return closest;
}
