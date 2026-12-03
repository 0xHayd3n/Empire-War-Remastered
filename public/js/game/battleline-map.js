import { battleBriefing } from './battlebriefing.js';

// Some Workshop HUD layouts omit Text_Planet_tactical. Keep the shared chart
// labeled from the same mounted map metadata as its briefing in that case.
export function battleLineMapName(db, game, authored = '') {
  const setup = game.setup || {};
  return authored.trim() || setup.planet?.trim() || battleBriefing(db, {
    map: game.map || {}, mapFile: setup.mapFile, campaign: setup.campaign
  }).title;
}

// CSS rotates the existing canvas clockwise by 45°. World +Y is up on the
// unrotated canvas, so tactical north points toward the (-X,+Y) corner.
export const TACTICAL_YAW = -Math.PI / 4;
const Q = Math.SQRT1_2;
const AUTHORED_YAW = -Math.PI / 2;

export const diamondRadar = canvas => canvas?.parentElement?.hasAttribute('data-diamond-radar');

export function tacticalBearing(root, game) {
  return (
    root?.hasAttribute('data-diamond-radar') &&
    !game.controlsLocked &&
    !game.cine?.on &&
    !game.tacticalCinematics?.on &&
    !game.setup?.attract &&
    (!game.shooter || game.shooter.state === 'command')
  );
}

// Apply the local display bearing without rewriting saved/bookmarked angles.
export function tacticalViewYaw(yaw, enabled, authoredYaw = AUTHORED_YAW) {
  return enabled ? yaw + (TACTICAL_YAW - authoredYaw) : yaw;
}

// The bezel and chart share the same turned axes. Uniform scale fills square
// charts and leaves symmetric padding along the short edges of rectangles.
export function fitRadarInDiamond(size, spanX, spanY) {
  if (!(Number.isFinite(spanX) && Number.isFinite(spanY) && spanX > 0 && spanY > 0)) spanX = spanY = 1;
  const scale = (Math.max(0, size - 6) * Q) / Math.max(spanX, spanY);
  return { width: spanX * scale, height: spanY * scale };
}

// Fit each recessed insert in local slope coordinates. Only the thin rim is
// continuous; the chart and its input plane never stretch to fit the chrome.
export function diamondBezel(size, planner = false, scale = 1) {
  size /= scale;
  const blend = Math.max(0, Math.min(1, (size - 130) / 110));
  const fit = Math.min(1, size / 128);
  const lerp = (a, b) => a + (b - a) * blend;
  const half = size / 2;
  const rim = 2.5;
  const pad = 3;
  const depth = 14;
  const thickness = lerp(20, 24) * fit;
  const cell = Math.min(lerp(19, 26) * fit, (size * Q - 4) / 5);
  const play = lerp(40, 58) * fit;
  const speed = lerp(21, 27) * fit;
  const captionTip = half * Q + rim;
  const captionCut = depth * 0.8;
  const captionOffset = (rim + depth / 2) * Q;
  const pane = (before, after, inner, outer, project) => {
    const cut = 2;
    return [
      [-before, inner],
      [after, inner],
      [after, outer - cut],
      [after - cut, outer],
      [-before + cut, outer],
      [-before, outer - cut]
    ].map(([along, normal]) => project(along, normal));
  };
  const left = (along, normal) => [-half / 2 + (along - normal) * Q, half / 2 + (along + normal) * Q];
  const right = (along, normal) => [half / 2 + (along + normal) * Q, half / 2 + (-along + normal) * Q];
  const caption = (along, normal) => [-half / 2 + (along - normal) * Q, -half / 2 - (along + normal) * Q];
  const podDepth = thickness + 2 * pad;
  const railCenter = rim + podDepth / 2;
  const halfPlayback = (play + speed) / 2;
  const playShift = planner ? speed / 2 : 0;
  const leftAt = left(0, railCenter),
    rightAt = right(playShift, railCenter);
  // The inner edge joins both diamond vertices. The outer edge terminates
  // in long, angled flats instead of a separate rounded end cap.
  const leftCaption = [
    [-captionTip, rim],
    [captionTip, rim],
    [captionTip - captionCut, rim + depth],
    [-captionTip + captionCut, rim + depth]
  ].map(([u, v]) => caption(u, v));
  const layers = {
    'layer-pod': pane(2.5 * cell + pad, 2.5 * cell + pad, rim, rim + podDepth, left),
    'playback-pod': pane(halfPlayback + playShift + pad, halfPlayback + playShift + pad, rim, rim + podDepth, right),
    'planet-plate': leftCaption,
    'era-plate': leftCaption.map(([x, y]) => [-x, y])
  };
  const diamond = r => [
    [0, -r],
    [r, 0],
    [0, r],
    [-r, 0]
  ];
  layers.rim = diamond(half + rim / Q);
  layers.seat = diamond(half);
  const points = Object.values(layers).flat();
  const gutter = Math.ceil(Math.max(...points.map(([x]) => Math.abs(x))) - half) + 2;
  const lift = Math.ceil(Math.max(...points.map(([, y]) => y)) - half) + 2;
  const path = pts => 'M' + pts.map(([x, y]) => `${x + half + gutter} ${y + half}`).join('L') + 'Z';
  return {
    paths: Object.fromEntries(Object.entries(layers).map(([name, pts]) => [name, path(pts)])),
    gutter: gutter * scale,
    lift: lift * scale,
    rim: rim * scale,
    captionOffset: captionOffset * scale,
    captionLength: (2 * (captionTip - captionCut) - 4) * scale,
    leftY: (leftAt[1] + half) * scale,
    rightY: (rightAt[1] + half) * scale,
    left: (leftAt[0] + half + gutter) * scale,
    right: (rightAt[0] + half + gutter) * scale,
    cell: cell * scale,
    thickness: thickness * scale,
    play: play * scale,
    speed: speed * scale
  };
}

export function radarPlane(rect, spanX, spanY, rotate) {
  if (!rotate || !(spanX > 0 && spanY > 0)) return rect;
  // getBoundingClientRect includes the rotation and the parent HUD scale. Undo
  // just the rotation using the chart's known aspect before reading input/DPR.
  const sum = rect.width / Q;
  const width = (sum * spanX) / (spanX + spanY),
    height = sum - width;
  return { width, height, left: rect.left + (rect.width - width) / 2, top: rect.top + (rect.height - height) / 2 };
}

export function radarFractions(rect, x, y, spanX, spanY, rotate) {
  const plane = radarPlane(rect, spanX, spanY, rotate);
  if (!plane.width || !plane.height) return null;
  if (!rotate) return [(x - plane.left) / plane.width, (y - plane.top) / plane.height];
  const dx = x - (rect.left + rect.width / 2),
    dy = y - (rect.top + rect.height / 2);
  const u = 0.5 + (Q * (dx + dy)) / plane.width,
    v = 0.5 + (Q * (dy - dx)) / plane.height;
  // Reject padded bezel input. Allow numerical noise at the exact map edge.
  const eps = 1e-7;
  if (u < -eps || v < -eps || u > 1 + eps || v > 1 + eps) return null;
  return [Math.max(0, Math.min(1, u)), Math.max(0, Math.min(1, v))];
}

// Chart colors apply only to information already displayed by the native radar.
export function chartTerrain([r, g, b]) {
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [18 + light * 0.39, 25 + light * 0.42, 31 + light * 0.43];
}

export function chartPoint(g, x, y, radius, color, kind, changing = false) {
  g.save();
  g.lineJoin = 'round';
  if (changing) {
    g.strokeStyle = '#ffe3a3';
    g.lineWidth = Math.max(1, radius * 0.25);
    g.setLineDash([radius * 0.7, radius * 0.42]);
    g.beginPath();
    g.arc(x, y, radius * 1.55, 0, 2 * Math.PI);
    g.stroke();
    g.setLineDash([]);
  }
  g.beginPath();
  if (kind === 'station') g.rect(x - radius, y - radius, 2 * radius, 2 * radius);
  else if (kind === 'reinforce') g.arc(x, y, radius, 0, 2 * Math.PI);
  else {
    g.moveTo(x, y - radius);
    g.lineTo(x + radius, y);
    g.lineTo(x, y + radius);
    g.lineTo(x - radius, y);
    g.closePath();
  }
  g.strokeStyle = '#081119';
  g.lineWidth = Math.max(2, radius * 0.55);
  g.stroke();
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = '#e3eef1';
  g.lineWidth = Math.max(1, radius * 0.19);
  g.stroke();
  if (kind === 'reinforce') {
    g.beginPath();
    g.moveTo(x - radius * 0.48, y);
    g.lineTo(x + radius * 0.48, y);
    g.moveTo(x, y - radius * 0.48);
    g.lineTo(x, y + radius * 0.48);
    g.strokeStyle = '#081119';
    g.stroke();
  }
  g.restore();
}

export function chartView(g, trace, weight, chart, color = '#fff') {
  g.save();
  g.beginPath();
  trace(g);
  if (chart) {
    g.strokeStyle = '#081119';
    g.lineWidth = weight * 2.5;
    g.stroke();
  }
  g.strokeStyle = chart ? '#f4fcff' : color;
  g.lineWidth = weight;
  g.stroke();
  g.restore();
}
