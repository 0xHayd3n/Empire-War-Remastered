import { assignBaseLayout } from './baselayoutdata.js';

// The organizer has one cell per marker, but the land battle reuses defending
// positions for larger garrisons. Give each company its own view record without
// manufacturing a tactical marker or changing the native organizer's layout.
export function surfaceLayout(planet, markers) {
  const layout = assignBaseLayout(planet, markers);
  const anchors = layout.units.map(({marker}, index) => ({marker, index, record:null}));
  layout.units = anchors.slice();
  if (!anchors.length) return layout;
  const byId = new Map(anchors.map(s => [s.marker.id, s]));
  const troops = planet.garrison.filter(u => u.owner === planet.owner);
  const put = (a, record) => {
    if (!a.record) a.record = record;
    else layout.units.push({marker:a.marker, index:a.index, record, shared:true});
  };
  for (const u of troops) if (byId.has(u.markerId)) put(byId.get(u.markerId), u);
  for (const [i,u] of troops.entries()) if (!byId.has(u.markerId)) put(anchors.find(a => !a.record) || anchors[i % anchors.length], u);
  // Two different authored marker IDs can also occupy the same coordinates.
  const groups = new Map();
  for (const s of layout.units) {
    const key = [Math.round(s.marker.x), Math.round(s.marker.y)].join(':');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  for (const group of groups.values()) if (group.length > 1) {
    const cols = Math.ceil(Math.sqrt(group.length)), rows = Math.ceil(group.length / cols);
    group.forEach((s,i) => {
      const row = Math.floor(i / cols), n = Math.min(cols, group.length - row * cols);
      s.spread = [i % cols - (n - 1) / 2, row - (rows - 1) / 2];
    });
  }
  return layout;
}

// Only on the first actual move. A visual offset never goes into a save or order.
export function rememberSurfacePositions(layout) {
  for (const s of [...layout.buildings, ...layout.units]) if (s.record && !s.fixed) s.record.markerId = s.marker.id;
}
