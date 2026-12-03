// Optional stock skirmish orders. Existing ships and companies are the only recipients.
export function supportApplies(setup, stock, mode) {
  return (
    stock &&
    setup?.mode === mode &&
    !setup.net &&
    !setup.campaign &&
    !setup.replay &&
    !setup.players?.some(p => p.detachment) &&
    !setup.skirmishRosters?.some(Boolean)
  );
}

export function recoveryCarrier(s) {
  const c = s.isSquad && s.carrier;
  return c && !c.dead && !c.hyper && c.player === s.player && !s.dead && !s.hyper && !s.direct ? c : null;
}
export function recoverSquad(w, player, list) {
  if (!w.carrierRecovery || !player.human) return {};
  let done = false;
  for (const s of list) {
    const c = recoveryCarrier(s);
    if (!c || !s.fighters.some(f => f.health < f.maxHealth)) continue;
    if (s.isActive?.('HUNT')) w.useAbility(s, 'HUNT', false);
    s.setOrder({ kind: 'guard', target: c, recovery: true });
    s.target = s.fireTarget = null;
    done = true;
  }
  return done ? {} : { why: 'Select a damaged squadron with a living carrier.' };
}
export function recovering(w, s, dt) {
  if (!w.carrierRecovery || !s.order.recovery) return false;
  const c = recoveryCarrier(s);
  if (!c || s.order.target !== c) return false;
  for (const f of s.fighters) {
    if (Math.hypot(f.x - c.x, f.y - c.y) <= (c.radius || 0) + 450) f.health = Math.min(f.maxHealth, f.health + f.maxHealth * 0.08 * dt);
  }
  if (s.fighters.every(f => f.health >= f.maxHealth)) delete s.order.recovery;
  return !!s.order.recovery;
}

export function deployDecoy(w, player, list) {
  if (!w.sensorDecoys || !player.human || w.decoy) return {};
  const s = list.find(s => s.isSquad && !s.hyper && !s.direct && s.fighters.length);
  if (!s) return { why: 'Select a friendly squadron to drop a sensor decoy.' };
  w.decoy = { owner: player.id, x: s.x, y: s.y, until: w.time + 25, investigated: false };
  return {};
}
export function decoyInvestigation(w, player, mine, known) {
  const d = w.sensorDecoys && w.decoy;
  if (!d || d.investigated || d.until <= w.time || w.players[d.owner]?.team === player.team) return null;
  const near = a => (a.x - d.x) ** 2 + (a.y - d.y) ** 2 <= 1200 ** 2;
  if (known.some(near)) return null;
  const scout = mine.find(e => e.isSquad && !e.isBomber && e.order.kind === 'idle' && near(e));
  if (!scout) return null;
  d.investigated = true;
  return { scout, x: d.x, y: d.y };
}

export function engineerTarget(w, side, list) {
  if (!w.fieldEngineers || side !== w.viewer || w.fieldRepairSpent) return null;
  const infantry = list.find(
    q =>
      q.side === side && !q.dead && !q.arriving && !q.craft && !q.foe && q.members.some(u => !u.dead && !u.inside && u.kind === 'INFANTRY')
  );
  if (!infantry) return null;
  const c = infantry.members.find(u => !u.dead && !u.inside && u.kind === 'INFANTRY');
  let best = null,
    distance = 145 ** 2;
  for (const q of w.squads)
    if (q.side === side && !q.dead && !q.arriving && !q.craft) {
      for (const u of q.members)
        if (!u.dead && !u.inside && !u.structure && u.kind === 'VEHICLE' && u.health < u.maxHealth) {
          const d = (u.x - c.x) ** 2 + (u.y - c.y) ** 2;
          if (d < distance) {
            best = u;
            distance = d;
          }
        }
    }
  return best;
}
export function fieldRepair(w, side, list) {
  const u = engineerTarget(w, side, list);
  if (!u) return { why: 'Select infantry beside a damaged friendly vehicle, out of combat.' };
  w.fieldRepairSpent = true;
  u.health = Math.min(u.maxHealth, u.health + u.maxHealth * 0.25);
  return {};
}
