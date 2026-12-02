// One authored retrofit. Never open cells the native terrain or live buildings block.
export const signalGateMap = '_Land_Planet_Kuat_02.ted';
export const gateApplies = (setup, stock) =>
  stock &&
  setup?.mode === 'land' &&
  setup.mapFile?.toUpperCase() === signalGateMap.toUpperCase() &&
  !setup.campaign &&
  !setup.net &&
  !setup.spectate &&
  !setup.instant &&
  setup.players?.filter(p => p.human).length === 1;

export function signalGate(w, me, cell, present) {
  const point = w.points.find(p => !p.reinforce && Math.hypot(p.x - 1808, p.y - 1744) < 2);
  const x = 1800,
    y = 1700,
    halfX = 30,
    halfY = 90;
  if (!point || !w.clear(x - 140, y, x + 140, y, 2)) return null;
  const grid = new Uint8Array(w.n * w.n),
    cells = [];
  for (let cy = y - halfY + cell / 2; cy < y + halfY; cy += cell)
    for (let cx = x - halfX + cell / 2; cx < x + halfX; cx += cell) cells.push(Math.round(cy / cell) * w.n + Math.round(cx / cell));
  w.gateBlocked = grid;
  const gate = {
    point,
    cells,
    x,
    y,
    open: true,
    pending: false,
    sync() {
      const want = point.side >= 0 && w.ally(point.side, me);
      this.pending =
        !want &&
        this.open &&
        w.units.some(
          u =>
            !u.dead &&
            !u.structure &&
            !u.flies &&
            !u.inside &&
            Math.abs(u.x - x) < halfX + Math.max(35, u.hitRadius || 0) &&
            Math.abs(u.y - y) < halfY + Math.max(35, u.hitRadius || 0)
        );
      const open = want || this.pending;
      if (this.open !== open) {
        this.open = open;
        for (const i of cells) grid[i] = open ? 0 : 1;
        w.groundChanged();
      }
      present(this, halfX * 2, halfY * 2);
    }
  };
  gate.sync();
  return gate;
}
