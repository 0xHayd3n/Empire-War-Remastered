export function knownObjectives(ui, land) {
  const w = ui.world,
    game = ui.game,
    out = [];
  const add = (id, label, pos, optional, publicMarker = false) => {
    if (!pos || pos.dead || pos.cloaked || pos.scriptHidden || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return;
    if (!publicMarker && (pos.seen === false || w.viewFogged?.(pos.x, pos.y))) return;
    out.push({ id, label, x: pos.x, y: pos.y, optional });
  };
  // Use published mission markers or the native story-blip collection, never a hostile roster.
  if (land) {
    if (game.extract) add('extraction', 'Extraction zone', game.extract.home[ui.me], false, true);
    if (game.extract && !game.extract.carrier && !game.extract.lost) add('data-core', 'Data core', game.extract.core, false, true);
    if (game.shieldGround) add('generator', 'Shieldbreaker generator', game.shieldGround.target, false);
    for (const [i, p] of (w.points || []).entries())
      if (p.reinforce && p.side === ui.me) add(`landing-${i}`, `Friendly reinforcement point ${i + 1}`, p, true, true);
  } else {
    if (game.race) add('race', 'Jump beacon', game.race.at, false, true);
    game.relays?.relays.forEach((p, i) => add(`relay-${i}`, `Relay ${'ABC'[i]}`, p, false, true));
    if (game.shieldSpace) add('orbital-station', 'Shieldbreaker orbital station', game.shieldSpace.target, false);
  }
  for (const [key, b] of w.storyBlips || []) add(`story:${key}`, `Story marker · ${String(key).slice(0, 60)}`, b.obj || b, false);
  return out.slice(0, 20);
}
export function drawTacticalLayers(g, X, Y, ui, land = false) {
  const desk = ui.tacticalDesk,
    w = ui.world,
    game = ui.game;
  if (!desk || !desk.live()) return;
  const layers = desk.layers;
  const draw = (p, r, color, kind) => {
    const x = X(p.x),
      y = Y(p.y);
    g.strokeStyle = color;
    g.beginPath();
    if (kind === 'diamond') {
      g.moveTo(x, y - r);
      g.lineTo(x + r, y);
      g.lineTo(x, y + r);
      g.lineTo(x - r, y);
      g.closePath();
    } else g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
  };
  g.save();
  g.lineWidth = 1.4;
  if (layers.objectives) for (const p of knownObjectives(ui, land)) if (!p.optional) draw(p, 5, '#ffea9c', 'diamond');
  if (layers.zones) {
    if (land) {
      for (const p of w.points) if (p.reinforce && p.side === ui.me) draw(p, 5, '#9bffbd', 'circle');
    } else {
      // Mark the player's known entry anchors, not an authoritative drop-range calculation.
      for (const p of (ui.player.spawnPoints || []).slice(0, 8)) draw(p, 5, '#9bffbd', 'circle');
    }
  }
  if (layers.orders) {
    g.strokeStyle = '#8febff';
    for (const u of desk.units().slice(0, 24)) {
      const move = land ? u.box?.dest || u.members?.[0]?.goal : u.order;
      if (!Number.isFinite(move?.x) || !Number.isFinite(move?.y)) continue;
      g.beginPath();
      g.moveTo(X(u.x), Y(u.y));
      g.lineTo(X(move.x), Y(move.y));
      g.stroke();
    }
  }
  if (!land && layers.contacts && w.fog && !w.reveal && !game.reveal && ui.contactMemory?.visible) {
    g.setLineDash([2, 2]);
    let shown = 0;
    for (const p of ui.contactMemory.stale(w.time, ui.contactMemory.visible)) {
      if (++shown > 12) break;
      if (w.viewFogged(p.x, p.y)) draw(p, 4, '#f1b77f', 'diamond');
    }
  }
  g.restore();
}
export function jumpToObjective(ui, p, land) {
  if (land) {
    ui.game.view.x = p.x;
    ui.game.view.y = p.y;
    ui.game.following = null;
  } else {
    ui.r.rig.x = p.x;
    ui.r.rig.y = p.y;
    ui.r.rig.clamp?.();
  }
}
