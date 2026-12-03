import { LandPaths } from './landpath.js';
import { CELL } from './terrain.js';

// Take only the authored terrain, before live buildings, gates and units modify passage.
export function groundRoutePreview(world) {
  const terrain = { n: world.n, map: world.map, kind: world.kind.slice(), open: world.open.slice(), groundVer: 0 };
  const paths = new LandPaths(terrain);
  let cached,
    next = 0;
  return (unit, dest, now) => {
    if (!unit || !dest || unit.flies) return null;
    const key = [unit.id, unit.need, unit.x, unit.y, dest.x, dest.y].map((v, i) => (i >= 2 ? Math.round(v / CELL) : v)).join(':');
    if (cached?.key === key || (now < next && cached?.unit === unit)) return cached;
    next = now + 140;
    const way = paths.route(unit.x, unit.y, dest.x, dest.y, world.maskOf(unit.need));
    const narrow = [];
    for (const p of way || []) {
      const x = Math.round(p.x / CELL),
        y = Math.round(p.y / CELL);
      if ((!paths.enters(x - 1, y) && !paths.enters(x + 1, y)) || (!paths.enters(x, y - 1) && !paths.enters(x, y + 1))) narrow.push(p);
    }
    return (cached = { key, unit, way, narrow });
  };
}

export function paintGroundRoute(g, view, project) {
  const ui = view.ui,
    w = view.world;
  if (!ui.routePreview?.checked || !ui.mouse.inside || view.menus?.open || ui.placing || ui.armed || view.shooter || view.cine?.on) return;
  const lead = ui.selection.find(q => q.side === view.me && q.isMobile && !q.arriving)?.members.find(u => !u.dead && !u.inside && !u.flies);
  const dest = lead && view.groundAt(ui.mouse.x, ui.mouse.y);
  const preview = view.previewGroundRoute(lead, dest, performance.now());
  if (!preview) return;
  const at = p => project(p.x, p.y, w.groundZ(p.x, p.y) + 4);
  g.save();
  g.fillStyle = '#e4faff';
  g.font = '13px system-ui';
  g.strokeStyle = '#85ddfa';
  g.lineWidth = 2;
  g.setLineDash([6, 5]);
  if (preview.way) {
    g.beginPath();
    let pen = false;
    for (const p of [lead, ...preview.way]) {
      const v = at(p);
      if (!v) {
        pen = false;
        continue;
      }
      if (pen) g.lineTo(...v);
      else g.moveTo(...v);
      pen = true;
    }
    g.stroke();
  }
  const pinch = preview.narrow[0] && at(preview.narrow[0]);
  if (pinch) g.fillText('Narrow pass', pinch[0] + 8, pinch[1] - 7);
  g.fillText(
    preview.way ? 'Terrain route estimate' : 'No terrain route found',
    Math.min(innerWidth - 165, ui.mouse.x + 12),
    Math.max(16, ui.mouse.y - 9)
  );
  g.restore();
}
