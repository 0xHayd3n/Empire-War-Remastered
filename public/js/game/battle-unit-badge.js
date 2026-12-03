import { portraitClass } from './portraitclass.js';
import { fallbackPortrait } from './portraitbadge.js';
import { solidMask } from './solidroles.js';
import { symbols } from './tacticalsymbols.js';
import { tacticalPortraitModel } from './tactical-portrait.js';
import { SurfacePortraits } from './surface-portraits.js';
import { viewOptions, showUnitVitals } from './viewpreferences.js';
import { paintPortraitHealthGradient } from './portrait-health-gradient.js';
import { BattleFactionMarks } from './battle-faction-mark.js';

export const remasteredUnitBadges = () => viewOptions.unitBadgeStyle === 'remastered';
const clamp = n => Math.max(0, Math.min(1, n || 0));
const ROLE_WIDTH = 20, ROLE_HEIGHT = 18, ROLE_TOP_PADDING = 3;
const PORTRAIT_INSET = 2;
// Let the two draw boxes meet; the artwork's own transparent margins keep
// the glyph and the model visually separate without adding a blank row.
const HEADER_HEIGHT = ROLE_TOP_PADDING + ROLE_HEIGHT - PORTRAIT_INSET;
const roleStamps = new Map();
function roleStamp(key, color, selected) {
  const id = `${key}:${color}:${!!selected}`;
  if (!roleStamps.has(id)) {
    const { role, grade } = symbols[key];
    const stamp = document.createElement('canvas');
    stamp.width = ROLE_WIDTH * 2;
    stamp.height = ROLE_HEIGHT * 2;
    const g = stamp.getContext('2d');
    g.scale(2, 2);
    g.imageSmoothingQuality = 'high';
    // Draw the bare role silhouette, not the framed roster stamp. Reserve the
    // same space for the role across weights and keep only its weight dots.
    g.drawImage(solidMask(document, role, 2), 0, 0, ROLE_WIDTH, 15);
    g.fillStyle = '#fff';
    for (let i = 0; i < grade; i++) {
      g.beginPath();
      g.arc(ROLE_WIDTH / 2 + 3.5 * (i - (grade - 1) / 2), 15.5, 1, 0, 2 * Math.PI);
      g.fill();
    }
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, ROLE_WIDTH, ROLE_HEIGHT);
    // Highlight the glyph's edge on selection without changing its owner ink.
    g.globalCompositeOperation = 'destination-over';
    if (selected) {
      const edge = document.createElement('canvas');
      edge.width = stamp.width;
      edge.height = stamp.height;
      const outline = edge.getContext('2d');
      const d = 1.5; // stamp pixels (0.75 px on the badge)
      for (const [x, y] of [[-d, 0], [d, 0], [0, -d], [0, d]]) outline.drawImage(stamp, x, y);
      outline.globalCompositeOperation = 'source-in';
      outline.fillStyle = '#fff2bd';
      outline.fillRect(0, 0, edge.width, edge.height);
      g.drawImage(edge, 0, 0, ROLE_WIDTH, ROLE_HEIGHT);
    } else {
      g.shadowBlur = 2.5;
      g.shadowColor = '#cbd6e1';
      g.drawImage(stamp, 0, 0, ROLE_WIDTH, ROLE_HEIGHT);
    }
    if (roleStamps.size >= 256) roleStamps.clear();
    roleStamps.set(id, stamp);
  }
  return roleStamps.get(id);
}

// Battle line marker: one flat gunmetal plate and the class sign. No model
// render, no faction crest and no health gradient, so the marker stays a clean
// map sign at roster scale. Mounted heroes get a decorated trim.
const MARKER_UNIT = 32, MARKER_SCALE = 3, MARKER_CHAMFER = 4.6;
const VITALS_LINE = 2, VITALS_GAP = 1, MARKER_GAP = 3;
// Thin health line sits MARKER_HEALTH_TOP above the plate; a separate shield
// line stacks above it, so the class icon clears MARKER_TOP.
const MARKER_HEALTH_TOP = MARKER_GAP + VITALS_LINE;
const MARKER_TOP = MARKER_HEALTH_TOP + VITALS_GAP + VITALS_LINE + 1;
const MARKER_STEEL = [150, 160, 166];
const markerStamps = new Map();
// A Star Wars plate, not a rounded UI card: straight sides with cut corners.
function markerPlate(g, inset) {
  const a = inset, b = MARKER_UNIT - inset, k = Math.max(0.6, MARKER_CHAMFER - inset * 0.55);
  g.beginPath();
  g.moveTo(a + k, a);
  g.lineTo(b - k, a);
  g.lineTo(b, a + k);
  g.lineTo(b, b - k);
  g.lineTo(b - k, b);
  g.lineTo(a + k, b);
  g.lineTo(a, b - k);
  g.lineTo(a, a + k);
  g.closePath();
}
// The plate carries the owner's battle colour, muted into the gunmetal so the
// sign still reads as one steel marker.
function gunmetalInk(color) {
  const hex = /^#?([0-9a-f]{6})$/i.exec(String(color || ''));
  if (!hex) return '#c6d0d5';
  const n = parseInt(hex[1], 16);
  const ink = [n >> 16 & 255, n >> 8 & 255, n & 255].map((c, i) => Math.round(c * 0.45 + MARKER_STEEL[i] * 0.55));
  return `rgb(${ink[0]},${ink[1]},${ink[2]})`;
}
function markerClass(t) {
  try {
    const key = portraitClass(t);
    if (key && symbols[key]) return key;
  } catch {
    /* An unreadable class is drawn as an unspecified unit. */
  }
  return 'unit';
}
// Same hero test as the mounted land icons: the shared classifier, then the
// authored hero flags for types it leaves unmarked.
function heroType(t) {
  if (!t || typeof t !== 'object') return false;
  try {
    if (markerClass(t) === 'hero') return true;
    return !!(t.bool && (t.bool('Is_Named_Hero') || t.bool('Is_Generic_Hero')));
  } catch {
    return false;
  }
}
function markerStamp(key, ink, hero) {
  const id = `${key}:${ink}:${hero ? 1 : 0}`;
  let stamp = markerStamps.get(id);
  if (!stamp) {
    const { role, grade } = symbols[key], px = MARKER_UNIT * MARKER_SCALE;
    stamp = document.createElement('canvas');
    stamp.width = stamp.height = px;
    const g = stamp.getContext('2d');
    g.scale(MARKER_SCALE, MARKER_SCALE);
    g.imageSmoothingQuality = 'high';
    // Three flat steel steps: rim, cavity, recess. No gradient, no plate wash.
    g.fillStyle = '#7f8c93';
    markerPlate(g, 0);
    g.fill();
    g.fillStyle = '#151e24';
    markerPlate(g, 2.2);
    g.fill();
    g.fillStyle = '#0a1116';
    markerPlate(g, 3.4);
    g.fill();
    if (hero) {
      // Decorated trim keeps a mounted hero apart from a line unit at a glance.
      g.strokeStyle = '#eef4f6';
      g.lineWidth = 1.3;
      markerPlate(g, 0.5);
      g.stroke();
      g.fillStyle = '#eef4f6';
      for (const [x, y, w, h] of [[14.2, 2.4, 3.6, 1.5], [14.2, 28.1, 3.6, 1.5], [2.4, 14.2, 1.5, 3.6], [28.1, 14.2, 1.5, 3.6]])
        g.fillRect(x, y, w, h);
    }
    // The shared solid silhouette, tinted once, keeps the class sign crisp.
    const glyph = document.createElement('canvas');
    glyph.width = glyph.height = px;
    const gg = glyph.getContext('2d');
    gg.scale(MARKER_SCALE, MARKER_SCALE);
    gg.imageSmoothingQuality = 'high';
    // Fit the shared silhouette inside the recess and leave the grade row clear.
    const fit = 0.94;
    gg.drawImage(solidMask(document, role, MARKER_SCALE), (MARKER_UNIT - MARKER_UNIT * fit) / 2, 1.7, MARKER_UNIT * fit, 24 * fit);
    gg.globalCompositeOperation = 'source-in';
    gg.fillStyle = ink;
    gg.fillRect(0, 0, MARKER_UNIT, MARKER_UNIT);
    g.drawImage(glyph, 0, 0, MARKER_UNIT, MARKER_UNIT);
    if (grade) {
      g.fillStyle = ink;
      for (let i = 0; i < grade; i++) {
        g.beginPath();
        g.arc(MARKER_UNIT / 2 + 3.4 * (i - (grade - 1) / 2), 26.4, 1.15, 0, 2 * Math.PI);
        g.fill();
      }
    }
    if (markerStamps.size >= 256) markerStamps.clear();
    markerStamps.set(id, stamp);
  }
  return stamp;
}
// The Battle line deck opts into the marker. The Compact deck and the original
// Mod interface keep the portrait badge they already mount.
export const battleLineMarkers = bar => {
  const layout = bar?.commandDeck?.layout;
  return !!layout && layout.presentation === 'shared' && layout.composition === 'battleline';
};

// Reserve overhead clearance for the optional shield strip and class icon.
export const unitBadgeTop = (y, size, compact = false) =>
  Math.round(y - size / 2) - (compact ? MARKER_TOP : HEADER_HEIGHT + 7);

// Read the same mount-scoped stills as the tactical command cards.
export class BattleUnitBadges {
  constructor(prep, land) {
    this.prep = prep;
    this.land = land;
    this.recipes = new WeakMap();
    this.images = new Map();
    this.factionMarks = new BattleFactionMarks();
  }

  image(type, body) {
    if (!this.prep || !type) return null;
    const variants = this.recipes.get(type) || new Map();
    if (!this.recipes.has(type)) this.recipes.set(type, variants);
    if (!variants.has(body)) {
      const model = tacticalPortraitModel(type, this.land, body ? [body] : undefined);
      variants.set(body, model && SurfacePortraits.key(model.file, null, model.kind, model.rig));
    }
    const key = variants.get(body);
    const url = key && this.prep.url(key);
    if (!url) return null;
    let image = this.images.get(url);
    if (!image) {
      image = new Image();
      this.images.set(url, image);
      image.src = url;
    }
    return image.complete && image.naturalWidth ? image : null;
  }

  paint(g, { type, body, faction, x, y, size, color, selected, focus = selected, alpha = 1, atlas, rect,
    health, shield = null, width = size, compact = false, heroType: hero = null }) {
    if (compact) return this.paintMarker(g, { type, hero, x, y, size, color, selected, focus, alpha, health, shield, width });
    const left = Math.round(x - size / 2), top = Math.round(y - size / 2), bottom = top + size;
    const key = viewOptions.portraitBadges && portraitClass(type);
    const vitals = health != null && showUnitVitals(true, focus, health < 1 || (shield != null && shield < 1));
    const header = key ? top - HEADER_HEIGHT : top;
    const image = this.image(type, body), tile = !image && atlas && rect;
    const fraction = clamp(health);
    const artX = left + PORTRAIT_INSET, artY = top + PORTRAIT_INSET, artSize = size - PORTRAIT_INSET * 2;
    g.save();
    g.globalAlpha *= alpha;
    // Leave the base visible below even an opaque fallback icon.
    if (vitals && fraction > 0)
      paintPortraitHealthGradient(g, x, bottom + 2, size + 2, width, fraction, this.factionMarks.get(faction, atlas));
    if (image) g.drawImage(image, artX, artY, artSize, artSize);
    else if (tile) g.drawImage(atlas, rect.x, rect.y, rect.w, rect.h, artX, artY, artSize, artSize);
    else g.drawImage(fallbackPortrait(type), artX, artY, artSize, artSize);
    if (key) g.drawImage(roleStamp(key, color, selected), Math.round(x - ROLE_WIDTH / 2), header + ROLE_TOP_PADDING, ROLE_WIDTH, ROLE_HEIGHT);
    g.restore();
    if (vitals && shield != null && viewOptions.barShields) {
      // Shields are a separate resource, not a second health indication.
      const left = Math.round(x - width / 2), y = header - 5;
      g.save();
      g.globalAlpha *= alpha;
      g.fillStyle = '#0a1019';
      g.fillRect(left - 1, y - 1, width + 2, 4);
      g.fillStyle = '#4aa8ff';
      g.fillRect(left, y, width * clamp(shield), 2);
      g.restore();
    }
    return vitals;
  }

  // Opt-in Battle line marker: the class sign alone, plus a standalone thin
  // health line (and a separate shield line) above the plate.
  paintMarker(g, { type, hero, x, y, size, color, selected, focus, alpha, health, shield, width }) {
    const left = Math.round(x - size / 2), top = Math.round(y - size / 2);
    const damaged = health < 1 || (shield != null && shield < 1);
    const vitals = health != null && !!showUnitVitals(true, !!focus, damaged);
    const fraction = clamp(health);
    const stamp = markerStamp(markerClass(type), gunmetalInk(color), heroType(type) || heroType(hero));
    g.save();
    g.globalAlpha *= alpha;
    g.drawImage(stamp, left, top, size, size);
    if (selected || focus) {
      // Light the plate's edge only; the class sign keeps its owner ink.
      g.save();
      g.translate(left, top);
      g.scale(size / MARKER_UNIT, size / MARKER_UNIT);
      markerPlate(g, 1);
      g.lineWidth = ((selected ? 1.6 : 1.1) * MARKER_UNIT) / size;
      g.strokeStyle = selected ? '#ffd421' : '#cfd8dc';
      if (!selected) g.globalAlpha *= 0.9;
      g.stroke();
      g.restore();
    }
    if (vitals) {
      // Health stays a thin line over the plate, never a filled block behind it.
      const barW = Math.max(2, Math.round(width)), barX = Math.round(x - barW / 2),
        healthY = Math.round(top - MARKER_HEALTH_TOP);
      g.fillStyle = '#050a0e';
      g.fillRect(barX - 1, healthY - 1, barW + 2, VITALS_LINE + 2);
      g.fillStyle = fraction > 0.5 ? '#35e04a' : fraction > 0.25 ? '#e0c435' : '#e04535';
      g.fillRect(barX, healthY, Math.max(1, Math.round(barW * fraction)), VITALS_LINE);
      if (shield != null && viewOptions.barShields) {
        // Shields are a separate resource, not a second health indication.
        const shieldY = healthY - VITALS_LINE - VITALS_GAP;
        g.fillStyle = '#050a0e';
        g.fillRect(barX - 1, shieldY - 1, barW + 2, VITALS_LINE + 2);
        g.fillStyle = '#4aa8ff';
        g.fillRect(barX, shieldY, Math.max(1, Math.round(barW * clamp(shield))), VITALS_LINE);
      }
    }
    g.restore();
    return vitals;
  }
}
