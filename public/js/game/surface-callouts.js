// Surface callouts: where to put the marker text that names something on the
// ground, and which labels cannot be shown at all. Pure geometry, no DOM. The
// caller measures each label once, hands over screen-space anchors and measured
// rectangles, and gets back a top-left corner plus the point on the label the
// leader line should reach. Same input, same Map, so a resize or a camera settle
// cannot shuffle labels that did not actually move.
//
// Coordinates match DOM rects: x grows right, y grows down. `bounds` is the safe
// area a callout may occupy (already clear of the HUD frame); `obstacles` are the
// panels and readouts that happen to be open right now.

const RINGS = [10, 24, 48];
// Nearest ring first, then right, left, above, below, then the diagonals: a
// marker with room to its right reads left to right, and a crowded one is pushed
// outward before it is turned away.
const DIRECTIONS = [
  [1, 0],
  [-1, 0],
  [0, -1],
  [0, 1],
  [1, -1],
  [-1, -1],
  [1, 1],
  [-1, 1]
];

const finite = v => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const holds = (r, x, y) => x > r.left && x < r.right && y > r.top && y < r.bottom;
const rectOf = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height });

// A missing or non-finite edge just drops that constraint; a real viewport
// always supplies all four.
const areaOf = b => ({
  left: finite(b?.left) ? b.left : -Infinity,
  top: finite(b?.top) ? b.top : -Infinity,
  right: finite(b?.right) ? b.right : Infinity,
  bottom: finite(b?.bottom) ? b.bottom : Infinity
});

const obstacleRects = obstacles => {
  const out = [];
  for (const o of Array.isArray(obstacles) ? obstacles : []) {
    if (!o || !finite(o.left) || !finite(o.top) || !finite(o.right) || !finite(o.bottom)) continue;
    out.push({ left: o.left, top: o.top, right: o.right, bottom: o.bottom });
  }
  return out;
};

// The label keeps its side when the bounds allow it. Clamping can drag a label
// back over its own anchor at a screen edge, so anchors are tested after clamping
// and a rejected side falls through to the next direction.
function place(item, width, height, area, anchors, taken) {
  const maxLeft = area.right - width,
    maxTop = area.bottom - height;
  for (const gap of RINGS)
    for (const [sx, sy] of DIRECTIONS) {
      const left = clamp(sx > 0 ? item.x + gap : sx < 0 ? item.x - gap - width : item.x - width / 2, area.left, maxLeft);
      const top = clamp(sy > 0 ? item.y + gap : sy < 0 ? item.y - gap - height : item.y - height / 2, area.top, maxTop);
      const r = rectOf(left, top, width, height);
      if (taken.some(t => overlaps(r, t))) continue;
      if (anchors.some(a => holds(r, a.x, a.y))) continue;
      return r;
    }
  return null;
}

/**
 * Place callouts for on-surface markers.
 * @param {Array<{key: *, x: number, y: number, width: number, height: number, priority?: number}>} items
 *   Screen-space anchor (`x`, `y`) and the measured label size. `priority`
 *   defaults to 0; the focused or selected marker should carry the highest one.
 * @param {{left: number, top: number, right: number, bottom: number}} bounds
 *   Safe area in which labels may sit.
 * @param {Array<{left: number, top: number, right: number, bottom: number}>} [obstacles]
 *   UI rectangles labels must not cover.
 * @returns {Map<*, {left: number, top: number, endX: number, endY: number}>}
 *   Label top-left corner plus the closest point on the label to its anchor, for
 *   the leader line. Unplaceable labels are absent; entries iterate in `items`
 *   order. Inputs are never mutated.
 */
export function layoutCallouts(items, bounds, obstacles = []) {
  const out = new Map();
  if (!Array.isArray(items) || !items.length) return out;
  const area = areaOf(bounds);
  // Anchors are reserved before any label is placed, including anchors whose own
  // label is later dropped: the marker itself stays visible either way.
  const anchors = [];
  const order = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || !finite(item.x) || !finite(item.y)) continue;
    anchors.push({ x: item.x, y: item.y });
    if (!finite(item.width) || !finite(item.height) || item.width <= 0 || item.height <= 0) continue;
    // A label larger than the safe area can never fit; drop it before placing.
    if (item.width > area.right - area.left || item.height > area.bottom - area.top) continue;
    order.push({ i, item, width: item.width, height: item.height, priority: finite(item.priority) ? item.priority : 0 });
  }
  // Highest priority first, ties in input order: the focused marker keeps its
  // preferred side and everything else arranges around it.
  order.sort((a, b) => b.priority - a.priority || a.i - b.i);
  const taken = obstacleRects(obstacles);
  const placed = new Map();
  for (const entry of order) {
    const r = place(entry.item, entry.width, entry.height, area, anchors, taken);
    if (!r) continue;
    taken.push(r);
    placed.set(entry.i, r);
  }
  for (let i = 0; i < items.length; i++) {
    const r = placed.get(i);
    if (!r || out.has(items[i].key)) continue;
    out.set(items[i].key, {
      left: r.left,
      top: r.top,
      endX: clamp(items[i].x, r.left, r.right),
      endY: clamp(items[i].y, r.top, r.bottom)
    });
  }
  return out;
}
