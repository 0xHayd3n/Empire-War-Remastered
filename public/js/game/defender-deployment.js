const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export function setupDefense(game, hud) {
  const w = game.world;
  const candidates = w.squads.filter(
    q =>
      q.side === game.me && q.isMobile && !q.native && !q.structure && !q.arriving && q.members.every(u => !u.dead && !u.flies && !u.inside)
  );
  if (!candidates.length) return null;
  const first = candidates.find(q => q.members[0]?.kind === 'INFANTRY') || candidates[0];
  const state = { x: first.x, y: first.y, allowed: new Set(candidates), radius: 240, group: 'front line', placed: new Map() };
  const node = document.createElement('div');
  node.className = 'convoy-run-readout defense-plan';
  const label = document.createElement('span');
  label.setAttribute('role', 'status');
  const button = (text, action) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.onclick = action;
    node.append(b);
  };
  state.label = label;
  node.append(label);
  label.textContent = 'Defender deployment · select a starting company, then mark its position inside the ring.';
  for (const group of ['front line', 'fallback'])
    button('Place ' + group, () => {
      state.group = group;
      game.mapIntent = 'defender-deployment';
      label.textContent = `Click a ${group} position within the deployment ring.`;
    });
  button('Begin battle', () => finishDefense(game));
  hud.append(node);
  state.node = node;
  game.paused = true;
  return state;
}
export function finishDefense(game) {
  if (!game.defensePlan) return;
  game.defensePlan.node.remove();
  game.defensePlan = null;
  game.mapIntent = null;
  game.paused = false;
}
export function placeDefense(game, at) {
  const state = game.defensePlan,
    w = game.world;
  const fail = msg => {
    if (state) state.label.textContent = msg;
    return false;
  };
  const sel = game.ui.selection;
  if (!state || !at || sel.length !== 1 || !state.allowed.has(sel[0])) return fail('Select a single starting company.');
  if (dist(state, at) > state.radius) return fail('Choose a point inside the deployment ring.');
  const q = sel[0],
    members = q.members.filter(u => !u.dead),
    bounds = [];
  if (!members.length) return false;
  for (const u of members) {
    const spot = { x: at.x + u.x - q.x, y: at.y + u.y - q.y };
    if (dist(spot, state) > state.radius || !w.isOpen(spot.x, spot.y, u.need ?? 1))
      return fail('That formation does not fit on open terrain.');
    if (w.units.some(v => v.squad !== q && !v.dead && !v.inside && dist(spot, v) < Math.min(70, (v.hitRadius || 5) + (u.hitRadius || 5))))
      return fail('Another unit occupies that position.');
    bounds.push(spot);
  }
  w.stop(q);
  for (const [i, u] of members.entries()) {
    const { x, y } = bounds[i];
    u.x = x;
    u.y = y;
    u.z = w.groundZ(x, y) + (u.lift || 0) + (u.hoverZ || 0);
    u.holder?.position.set(u.x, u.y, u.z);
  }
  q.box = null;
  state.placed.set(q.id, state.group);
  state.label.textContent = `${state.group} set · ${state.placed.size} starting companies positioned`;
  return true;
}
export function drawDefense(g, s, game, at) {
  const w = game.world;
  g.save();
  g.lineWidth = 2;
  g.strokeStyle = '#9fe6ff';
  g.setLineDash([5, 5]);
  g.beginPath();
  let has = false;
  for (let i = 0; i <= 32; i++) {
    const r = (i * Math.PI) / 16,
      x = s.x + Math.cos(r) * s.radius,
      y = s.y + Math.sin(r) * s.radius;
    const p = at(x, y, w.groundZ(x, y) + 2);
    if (!p) {
      has = false;
      continue;
    }
    if (has) g.lineTo(...p);
    else g.moveTo(...p);
    has = true;
  }
  g.stroke();
  g.restore();
}
