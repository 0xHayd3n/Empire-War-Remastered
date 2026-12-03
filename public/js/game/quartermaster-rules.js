export const localQuartermaster = g => g.universalPath === 1 && !g.humans && !g.observer && !!g.active;
export const treasuryFloor = (g, owner = g.active) => (localQuartermaster(g) && owner === g.active ? g.quartermaster?.floor || 0 : 0);
export function crossesFloor(g, owner, cost) {
  const floor = treasuryFloor(g, owner),
    credits = g.players.find(p => p.faction === owner)?.credits ?? 0;
  return floor > 0 && cost > 0 && credits - cost < floor;
}
export const yardHeld = (g, p, owner) =>
  localQuartermaster(g) && owner === g.active && p?.owner === owner && (g.quartermaster?.yards?.[p.index] || 0) > g.time;
export function noteYardCapture(g, p, before) {
  if (!localQuartermaster(g) || !g.quartermaster?.capture || !before || before === p?.owner || p?.owner !== g.active || p.destroyed) return;
  (g.quartermaster.yards ||= {})[p.index] = g.time + 30;
}
export function safeCallsign(input) {
  return typeof input === 'string'
    ? input
        .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '')
        .trim()
        .slice(0, 32)
    : '';
}
export function readQuartermaster(g, raw) {
  if (!localQuartermaster(g) || !raw || typeof raw !== 'object') return null;
  const p = i => Number.isInteger(i) && i >= 0 && i < g.planets.length;
  const r = raw.repeat;
  const repeat =
    r && p(r.planet) && typeof r.type === 'string' && r.type.length <= 100 && Number.isInteger(r.left) && r.left > 0 && r.left <= 20
      ? { planet: r.planet, type: r.type, left: r.left }
      : null;
  const q = {
    floor: Number.isSafeInteger(raw.floor) && raw.floor > 0 && raw.floor <= 1e9 ? raw.floor : 0,
    repeat,
    depot: p(raw.depot) ? raw.depot : null,
    depotAt: Number.isFinite(raw.depotAt) ? Math.min(g.time + 8, raw.depotAt) : 0,
    capture: raw.capture === true,
    yards: {}
  };
  for (const [world, deadline] of Object.entries(raw.yards || {}))
    if (p(+world) && Number.isFinite(deadline) && deadline > g.time) q.yards[+world] = Math.min(deadline, g.time + 30);
  return q;
}
export function readRecon(g, r) {
  const p = i => Number.isInteger(i) && i >= 0 && i < g.planets.length;
  return localQuartermaster(g) &&
    r &&
    p(r.from) &&
    p(r.to) &&
    r.from !== r.to &&
    ['out', 'observe', 'back'].includes(r.phase) &&
    Number.isFinite(r.at)
    ? { from: r.from, to: r.to, phase: r.phase, at: Math.min(g.time + 2, r.at) }
    : null;
}
