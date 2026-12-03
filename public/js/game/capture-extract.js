const range = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const infantry = u =>
  u && u.side >= 0 && u.captures && u.kind === 'INFANTRY' && !u.dead && !u.inside && !u.squad?.native && !u.squad?.arriving;

export function extractApplies(setup, stock) {
  return (
    stock &&
    setup?.mode === 'land' &&
    setup.mapFile?.toUpperCase() === '_LAND_PLANET_KUAT_02.TED' &&
    !setup.campaign &&
    !setup.net &&
    !setup.spectate &&
    !setup.instant &&
    !setup.restore &&
    !setup.replay &&
    !setup.skirmishRosters?.length &&
    setup.players?.length === 2 &&
    setup.players.filter(p => p.human).length === 1 &&
    setup.players[0].team !== setup.players[1].team
  );
}

export function extractState(home, middle) {
  return { home, core: { x: middle.x, y: middle.y }, carrier: null, lost: null, next: 0, winner: null };
}
export function stepExtract(state, units) {
  if (state.winner !== null) return state.winner;
  if (state.carrier && !infantry(state.carrier)) {
    state.lost = state.carrier;
    state.carrier = null;
    return null;
  }
  if (state.carrier) {
    const { x, y, side } = state.carrier;
    state.core = { x, y };
    if (state.home[side] && range(state.core, state.home[side]) <= 70 ** 2) state.winner = side;
  } else {
    const nearby = units.filter(u => infantry(u) && range(u, state.core) <= 44 ** 2);
    if (nearby.length && nearby.every(u => u.side === nearby[0].side)) {
      state.carrier = nearby[0];
      state.lost = null;
    }
  }
  return state.winner;
}

export function installExtract(game, hud) {
  const w = game.world,
    n = ((w.n - 1) * 20) / 2;
  const home = game.players.map((_, side) => {
    const u = w.units.find(u => u.side === side && u.structure) || w.units.find(u => u.side === side && infantry(u));
    return u && w.nearestOpen(u.x, u.y, 1);
  });
  const middle =
    w.points.filter(p => !p.locked).sort((a, b) => range(a, { x: n, y: n }) - range(b, { x: n, y: n }))[0] || w.nearestOpen(n, n, 1);
  if (!middle || home.some(p => !p) || home.some(p => range(p, middle) < 180 ** 2)) return null;
  const state = extractState(home, middle),
    node = document.createElement('div');
  node.className = 'convoy-run-readout';
  node.setAttribute('role', 'status');
  node.textContent = 'Capture & Extract · move infantry to the data core';
  hud.append(node);
  state.node = node;
  return state;
}

export function tickExtract(game) {
  const e = game.extract,
    w = game.world,
    win = stepExtract(e, w.units);
  if (win !== null) return win;
  if (w.time >= e.next) {
    e.next = w.time + 2;
    const aiSide = game.me === 0 ? 1 : 0;
    const u = e.carrier?.side === aiSide ? e.carrier : !e.carrier ? w.units.find(u => u.side === aiSide && infantry(u)) : null;
    if (u) {
      const to = e.carrier ? e.home[aiSide] : e.core;
      w.order(u.squad, to.x, to.y);
    }
  }
  const label =
    e.carrier?.side === game.me
      ? 'Bring the carrier to your extraction zone'
      : e.carrier
        ? 'Intercept the enemy courier'
        : 'Move infantry to the data core';
  const text = `Capture & Extract · ${label}`;
  if (e.node.textContent !== text) e.node.textContent = text;
  return null;
}

export function paintExtract(game, g, at) {
  const e = game.extract;
  const mark = (p, label, color) => {
    const v = at(p.x, p.y, game.world.groundZ(p.x, p.y) + 6);
    if (!v) return;
    g.fillStyle = color;
    g.strokeStyle = color;
    g.beginPath();
    g.arc(v[0], v[1], 13, 0, Math.PI * 2);
    g.stroke();
    g.fillText(label, v[0] + 17, v[1] + 4);
  };
  g.save();
  g.font = '13px system-ui';
  g.lineWidth = 2;
  mark(e.home[game.me], 'Extraction zone', '#9dffd5');
  const source = e.carrier || e.lost;
  if (!source || source.side === game.me || source.seen !== false) mark(e.core, 'Data core', '#f8d380');
  g.restore();
}
