import { tacticalViewYaw } from './battleline-map.js';

// The rendered chart turns clockwise when the diamond bezel is mounted, and the
// camera turns with it. Read the turn from the shared display rule instead of
// repeating the angle here, so the two can never drift apart.
export const CHART_TURN = tacticalViewYaw(0, true);

const isAnchor = p => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
const apart = (a, b) => !isAnchor(a) || !isAnchor(b) || Math.hypot(a.x - b.x, a.y - b.y) >= 1e-3;

// Mean of the usable anchors. Several enemy sides open toward their common
// centre instead of picking one arbitrarily.
export function anchorCentre(anchors) {
  const points = (anchors || []).filter(isAnchor);
  if (!points.length) return null;
  let x = 0,
    y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return { x: x / points.length, y: y / points.length };
}

// What the opening view should face: the enemy centre, else the battlefield
// centre. An anchor sitting on the player's own start says nothing about
// direction and is skipped.
export function openingAim(own, anchors, centre = null) {
  const aim = anchorCentre(anchors);
  if (aim && apart(own, aim)) return aim;
  return isAnchor(centre) && apart(own, centre) ? centre : null;
}

// Authored camera yaw for the opening. The eye sits at
// own + (cos yaw, sin yaw) * dist and looks back along -(cos yaw, sin yaw), so
// the yaw that faces `aim` has that bearing plus π. The chart turn exists only
// in the displayed frame (tacticalViewYaw adds it), so it is removed here when
// the diamond bezel is mounted; the eye then still sits behind the spawn and
// the view still faces the same world bearing once the chart turn is applied.
export function openingYaw(own, aim, chartTurned = false) {
  if (!isAnchor(own) || !isAnchor(aim)) return null;
  const dx = aim.x - own.x,
    dy = aim.y - own.y;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < 1e-3) return null;
  const shown = Math.atan2(dy, dx) + Math.PI;
  return chartTurned ? shown - CHART_TURN : shown;
}

export function openingView(own, anchors, centre = null, chartTurned = false) {
  return openingYaw(own, openingAim(own, anchors, centre), chartTurned);
}

// The yaw the renderer actually uses, i.e. after the chart turn. Callers that
// want the direction a starting camera faces read this rather than adding the
// turn themselves.
export function openingFacing(own, anchors, centre = null, chartTurned = false) {
  const yaw = openingView(own, anchors, centre, chartTurned);
  return yaw === null ? null : tacticalViewYaw(yaw, chartTurned);
}
