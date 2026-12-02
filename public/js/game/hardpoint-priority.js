const parts = {
  engines: /ENGINE/,
  hangars: /FIGHTER_BAY|HANGAR/,
  weapons: /LASER|ION_CANNON|TURBO|MISSILE|TORPEDO|WEAPON|CANNON/
};
export const priorities = ['native', ...Object.keys(parts)];
export function priorityHardpoint(attacker, target, priority) {
  if (!Object.hasOwn(parts, priority)) return null;
  let best = null,
    distance = Infinity;
  for (const hp of target.hardpoints || []) {
    if (!hp.alive || !hp.targetable || !hp.destroyable || !parts[priority].test(hp.kind)) continue;
    const p = hp.worldPos({});
    const d = (p.x - attacker.x) ** 2 + (p.y - attacker.y) ** 2;
    if (d < distance) {
      best = hp;
      distance = d;
    }
  }
  return best;
}
