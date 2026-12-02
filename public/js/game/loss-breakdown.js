const lastHits = 5;
export function lossRecorder(list, viewer, canSee, now) {
  const previous = new WeakMap();
  return (unit, source, hull, shields, shieldDown) => {
    if (!viewer || unit.player?.team !== viewer.team || unit.isFighter || unit.isStation || (hull <= 0 && shields <= 0 && !unit.dead))
      return;
    const step = now(),
      item = previous.get(unit) || { hits: [], shieldsAt: null };
    if (shieldDown) item.shieldsAt = step;
    const name = source?.type && canSee(source) && !source.cloaked && !source.scriptHidden ? String(source.name || '').slice(0, 80) : '';
    const hit = { step, source: name, hull: Math.round(Math.max(0, hull)), shields: Math.round(Math.max(0, shields)) };
    item.hits.push(hit);
    if (item.hits.length > lastHits) item.hits.shift();
    if (!unit.dead) previous.set(unit, item);
    else {
      list.push({ kind: 'loss-detail', step, name: unit.name, x: unit.x, y: unit.y, source: name, ...item });
      const total = list.reduce((n, e) => n + (e.kind === 'loss-detail' ? 1 : 0), 0);
      if (total > 40)
        list.splice(
          list.findIndex(e => e.kind === 'loss-detail'),
          1
        );
      previous.delete(unit);
    }
  };
}
