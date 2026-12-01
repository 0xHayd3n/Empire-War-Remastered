import { equalFooting } from './universaleligibility.js';

export const yardType = 'Rebel_Star_Base_1';
const first = 'Sullust';
const phases = ['sullust', 'supported', 'unsupported', 'complete'];
const uuid = v => typeof v === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
export const reliefEligible = g => g.universalPath === 1 && !g.humans && g.active === 'Rebel' && g.campaign?.name === equalFooting;

export function readRelief(raw) {
  return phases.includes(raw?.phase) && (raw.open === null || uuid(raw.open)) ? { phase: raw.phase, open: raw.open } : null;
}

export function reliefStage(g, b) {
  const state = g.universalRules?.relief;
  if (!state || !reliefEligible(g) || b.linked || b.mode !== 'space' || b.attacker !== g.active || b.defender !== 'Empire') return null;
  const world = g.planets[b.p];
  if (!world || world.destroyed) return null;
  if (state.phase === 'sullust') return world.name === first ? state.phase : null;
  return world.name !== first && ['supported', 'unsupported'].includes(state.phase) ? state.phase : null;
}

export function finishRelief(g, stage, winner) {
  const op = g.universalRules?.relief;
  if (!stage || !op || op.phase !== stage) return false;
  op.phase = stage === 'sullust' ? (winner === 'attacker' ? 'supported' : 'unsupported') : 'complete';
  return true;
}

export function reliefLine(phase) {
  return (
    {
      sullust:
        'Operation Relief Line I · Fight a Rebel attack at Sullust. A victory secures a repair shipyard for the next operation battle.',
      supported: 'Operation Relief Line II · Attack the Empire over another world. A repair shipyard will deploy near your entry point.',
      unsupported: 'Operation Relief Line II · Attack the Empire over another world. The Sullust defeat leaves you without repair support.',
      complete: 'Operation Relief Line complete.'
    }[phase] || ''
  );
}

export function tendReliefYard(world, yard, dt) {
  if (!yard || yard.dead) return;
  for (const u of world.units) {
    if (u.dead || u.hyper || u.retreated || !u.isMobile || u.squad || u.player.team !== yard.player.team) continue;
    if ((u.x - yard.x) ** 2 + (u.y - yard.y) ** 2 <= 600 ** 2) world.mend(u, u.maxHealth * 0.04 * dt);
  }
}
