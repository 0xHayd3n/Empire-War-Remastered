// An opt-in mission on the authored stock start. No retail assets or new spawns.
export const frontier = {
  title: 'Hold the Frontier',
  campaign: 'Sandbox_Equal_Footing_Rebel',
  player: 'Rebel',
  opponent: 'Empire',
  planet: 'Bespin',
  pressureFrom: 'Sullust',
  landMap: '_LAND_PLANET_BESPIN_01.TED',
  cycles: 3,
  defense: { 'Rebel_X-Wing_Squadron': 2, 'Y-Wing_Squadron': 2, Nebulon_B_Frigate: 2 }
};
export const frontierBrief = `Keep Bespin under Rebel control through ${frontier.cycles} completed income cycles. Lose Bespin and the mission ends in defeat. Your fleet is at Bespin; Hoth is a friendly staging point.`;
export const frontierEligible = (p, row, variant) =>
  p?.id === 'stock' &&
  !row?.scripted &&
  row?.faction === frontier.player &&
  row.id === frontier.campaign &&
  variant?.id === frontier.campaign;

const world = (g, name) => g.planets.find(p => p.name === name && p.selectable && !p.background && !p.destroyed && !p.restricted);
const cycles = g => g.fiscal?.cycle ?? 0;

export function frontierProblems(g) {
  const { campaign, player, opponent, planet, pressureFrom, landMap, defense } = frontier;
  const issues = [],
    target = world(g, planet),
    threat = world(g, pressureFrom);
  if (g.campaign?.name !== campaign || g.active !== player) issues.push(`expected ${campaign} as ${player}`);
  for (const faction of [player, opponent]) if (!g.players.some(p => p.faction === faction)) issues.push(`missing faction: ${faction}`);
  if (target?.owner !== player) issues.push(`missing friendly world: ${planet}`);
  if (threat?.owner !== opponent || !g.links[target?.index]?.some(link => link.to === threat.index))
    issues.push(`missing connected ${opponent} approach from ${pressureFrom}`);
  if (target?.type?.str('Land_Tactical_Map')?.toUpperCase() !== landMap) issues.push(`expected land map: ${landMap}`);
  const units = g.fleets.filter(f => target && f.planet === target.index && f.owner === player && !f.leg).flatMap(f => f.units);
  for (const [name, count] of Object.entries(defense))
    if (units.filter(u => !u.dead && u.type?.name === name).length < count) issues.push(`need ${count} ${name} at ${planet}`);
  return issues;
}

export function beginFrontier(g) {
  const issues = frontierProblems(g);
  if (issues.length) throw Error(`${frontier.title} unavailable: ${issues.join('; ')}`);
  return { startCycle: cycles(g), status: 'active' };
}

export function readFrontier(raw) {
  if (Number.isSafeInteger(raw?.startCycle) && raw.startCycle >= 0 && ['active', 'won', 'lost'].includes(raw.status))
    return { startCycle: raw.startCycle, status: raw.status };
  return null;
}

export function frontierProgress(g, mission) {
  return Math.max(0, Math.min(frontier.cycles, cycles(g) - mission.startCycle));
}

export function stepFrontier(g) {
  const mission = g.universalRules?.frontier;
  if (mission?.status !== 'active') return null;
  if (world(g, frontier.planet)?.owner !== frontier.player) {
    mission.status = 'lost';
    return frontier.opponent;
  }
  if (frontierProgress(g, mission) >= frontier.cycles) {
    mission.status = 'won';
    return frontier.player;
  }
  return null;
}
