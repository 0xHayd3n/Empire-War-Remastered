export function terrainOcclusion(height, start, aim, cell) {
  const length = Math.hypot(aim.x - start.x, aim.y - start.y);
  const n = Math.min(1500, Math.ceil(length / (cell * 0.5)));
  for (let i = 1; i < n; i++) {
    const t = i / n,
      x = start.x + (aim.x - start.x) * t,
      y = start.y + (aim.y - start.y) * t;
    if (height(x, y) > start.z + (aim.z - start.z) * t + 1) return { x, y };
  }
  return null;
}
export function firePreview(game, at) {
  const w = game.world,
    origin = game.groundAt(game.ui.mouse.x, game.ui.mouse.y);
  const unit = game.ui.selection
    .filter(q => q.side === game.me)
    .flatMap(q => q.members)
    .find(u => !u.dead && !u.inside && !u.flies && u.kind === 'VEHICLE' && (u.weapon || u.guns?.length));
  if (!origin || !unit) return null;
  const start = { ...origin, z: w.groundZ(origin.x, origin.y) + Math.max(2, unit.aimZ || 0) };
  return terrainOcclusion((x, y) => w.groundZ(x, y), start, at, 20);
}
export function paintFirePreview(game, g, project) {
  const aim = game.firePreviewAim,
    ui = game.ui;
  if (!aim || !ui.mouse.inside || game.menus.open || game.cine.on || game.shooter || ui.placing || ui.armed) return;
  if (
    !ui.selection.some(
      q =>
        q.side === game.me && q.members.some(u => !u.dead && !u.inside && !u.flies && u.kind === 'VEHICLE' && (u.weapon || u.guns?.length))
    )
  )
    return;
  const p = project(aim.x, aim.y, aim.z),
    cut = firePreview(game, aim);
  if (!p) return;
  g.save();
  g.setLineDash([4, 5]);
  g.lineWidth = 2;
  g.strokeStyle = cut ? '#ffb27d' : '#84e7e0';
  g.fillStyle = g.strokeStyle;
  g.beginPath();
  g.moveTo(ui.mouse.x, ui.mouse.y);
  g.lineTo(...p);
  g.stroke();
  g.font = '13px system-ui';
  g.fillText(cut ? 'Terrain blocks direct line' : 'Terrain clear · direct line only', p[0] + 10, p[1] - 10);
  g.restore();
}
