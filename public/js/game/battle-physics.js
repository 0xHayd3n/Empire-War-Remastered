import { RamImpacts, wantsRamming } from './ram-impacts.js';
import { TacticalMovement } from './tactical-movement.js';
import { GroundTravel } from './ground-travel.js';
import { BattleWeaponCasts } from './battle-weapon-casts.js';

// A solo battle has one authority: the page OR its simulation worker. This
// version describes changes to game state, not graphics quality. Never change
// the rules halfway through playback or on just one lockstep peer.
export const BATTLE_PHYSICS_RULE = 6;
const knownRule = rule => Number.isInteger(rule) && rule >= 1 && rule <= BATTLE_PHYSICS_RULE ? rule : 0;
export function motionRule(setup) {
  if (!wantsRamming(setup)) return 0;
  if (setup.replay) return knownRule(setup.battlePhysicsRule);
  if (setup.restore) return knownRule(setup.restore.battle?.physicsRule);
  return BATTLE_PHYSICS_RULE;
}
export function installBattlePhysics(w, R, domain, rule, cell) {
  rule = knownRule(rule);
  w.weaponCasts?.dispose();
  w.weaponCasts = rule ? new BattleWeaponCasts(R) : undefined;
  w.battlePhysicsRule = rule;
  w.ramImpacts =
    rule
      ? new TacticalMovement(
          R,
          domain,
          domain === 'land' ? (a, b) => w.ally(a, b) : null,
          domain === 'land' ? (x, y) => w.groundZ(x, y) : null,
          { fighterFlightOwnsPairs: rule >= 3, hostileRamsOnly: rule >= 5, softAllies: rule >= 6 }
        )
      : new RamImpacts(R, domain);
  if (rule && domain === 'land' && cell > 0)
    w.ramImpacts.terrain = new GroundTravel(R, cell, (u, x, y, need) => w.isOpen(x, y, need ?? (((u.need || 1) & ~3) | 1)));
}
