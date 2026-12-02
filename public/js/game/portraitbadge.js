import { portraitClass, insignia } from './portraitclass.js';
import { iconAtlas, iconCanvasRect } from '../icons.js';
import { viewOptions } from './viewpreferences.js';
import { holotableStamp } from './holotableinsignia.js';

import { roles, symbols, tacticalStamp } from './tacticalsymbols.js';
import { databankStamp } from './databankglyphs.js';

import { compactWordWidth, wordStamp } from './portraitwords.js';

import { roleDotStamp } from './rolepictograms.js';
import { polishedRoleStamp } from './polishedroleart.js';
import { precisionStamp } from './precisionroles.js';

import { solidStamp, solidClearStamp } from './solidroles.js';

const stamps = new Map();
const artKey = (key,style) => (style === 'remastered' || style === 'classic') ? roles[symbols[key].role][2] : key;
export function portraitStamp(key, style = viewOptions.portraitBadgeStyle) {
  key = artKey(key,style);
  const id = style + ':' + key;
  if (!stamps.has(id)) {
    let cv;
    switch (style) {
      case 'roleDots': cv = solidClearStamp(document, key); break;
      case 'roleDotsSolid': cv = solidStamp(document, key); break;
      case 'precisionLine': cv = precisionStamp(document, key); break;
      case 'legacyPolish': cv = polishedRoleStamp(document, key); break;
      case 'flatDots': cv = roleDotStamp(document, key); break;
      case 'words': case 'compactWords': cv = wordStamp(document, key, style === 'compactWords'); break;
      case 'databank': cv = databankStamp(document, key, roles[symbols[key].role][1]); break;
      case 'tactical': cv = tacticalStamp(document, key); break;
      case 'classic': cv = classicStamp(key); break;
      default: cv = holotableStamp(document, key);
    }
    stamps.set(id, cv);
  }
  return stamps.get(id);
}
// Small, well-filtered HUD copies: don't place 256px PNG data URLs in every
// portrait node or have a world canvas point-sample a 256px relief into 9px.
const smallStamps = new Map();
function hudStamp(key,style) {
  if (style !== 'roleDots' && style !== 'roleDotsSolid' && style !== 'precisionLine' && style !== 'legacyPolish') return portraitStamp(key,style);
  const id = style + ':' + key;
  if (!smallStamps.has(id)) {
    const cv=document.createElement('canvas'); cv.width=cv.height=64;
    // These little stamps are read back for CSS. Keep them off the galaxy's
    // GPU queue, including the first cold zoom with a new formation class.
    const g=cv.getContext('2d',{willReadFrequently:true}); g.imageSmoothingQuality='high';
    g.drawImage(portraitStamp(key,style),0,0,64,64); smallStamps.set(id,cv);
  }
  return smallStamps.get(id);
}
function classicStamp(key) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  g.scale(4, 4);
  g.fillStyle = '#111820';
  g.fillRect(0, 0, 16, 16);
  g.strokeStyle = '#b8c2c7';
  g.strokeRect(0.5, 0.5, 15, 15);
  g.translate(1.5, 1.5);
  g.scale(13 / 16, 13 / 16);
  g.fillStyle = '#fff';
  g.fill(new Path2D(insignia[key][1]), 'evenodd');
  return cv;
}
export function paintInsignia(g, key, x, y, w, h, style = viewOptions.portraitBadgeStyle) {
  if (!key || w <= 0 || h <= 0) return;
  if (style === 'words') {
    const stamp = portraitStamp(key,w < compactWordWidth ? 'compactWords' : 'words');
    const height = Math.min(h, Math.max(9,Math.min(16,h * .26)),w * stamp.height/stamp.width);
    const width = height * stamp.width/stamp.height;
    g.drawImage(stamp,x+w-width,y+h-height,width,height);
    return;
  }
  const size = Math.min(w, h, Math.max(9, Math.min(24, Math.round(Math.min(w, h) * 0.35))));
  g.drawImage(hudStamp(key, style), x + w - size, y + h - size, size, size);
}
export function paintPortraitBadge(g, type, x, y, w, h = w) {
  if (viewOptions.portraitBadges) paintInsignia(g, portraitClass(type), x, y, w, h);
}
export function portraitClassLabel(type) {
  return symbols[portraitClass(type)]?.label || '';
}
// Share one CSS rule per distinct piece of art (including cloned drag images),
// not nine encoded portraits per tile. Only bake artwork the player requests.
// No DOM-node registry: removed rosters and menus remain collectible.
const sheets = new WeakMap();
function bindArt(doc, selector, paint) {
  let sheet = sheets.get(doc);
  if (!sheet) {
    const style = doc.createElement('style');
    doc.head.append(style);
    sheets.set(doc, (sheet = { css: style.sheet, records: new Map() }));
    doc.addEventListener('portrait-art-change', () => {
      for (const rec of sheet.records.values()) rec.apply();
    });
  }
  if (sheet.records.has(selector)) return;
  const i = sheet.css.insertRule(`${selector}{}`, sheet.css.cssRules.length), rule = sheet.css.cssRules[i].style;
  const applied = new Set();
  const apply = () => {
    const style = viewOptions.portraitBadgeStyle;
    if (applied.has(style) || (!viewOptions.portraitBadges && selector.startsWith('img['))) return;
    applied.add(style);
    paint(rule, style);
  };
  sheet.records.set(selector, {apply, paint});
  apply();
}
// Native HUD previews import cloned controls into a scriptless iframe. Give
// that document the same shared rule, without restamping the portrait pixels.
export function copyPortraitArt(src, doc) {
  const {glyph, portraitImage} = src.dataset || {};
  const selector = glyph ? `.portrait-insignia[data-glyph="${CSS.escape(glyph)}"]`
    : portraitImage ? `img[data-portrait-image="${CSS.escape(portraitImage)}"]` : null;
  const rec = selector && sheets.get(src.ownerDocument)?.records.get(selector);
  if (rec) bindArt(doc, selector, rec.paint);
}
const urls = new Map();
// An occupied tactical slot must not read as empty just because its fitted
// unit has no usable portrait. Use the existing class symbol (not another
// unit's portrait), even when the optional corner badge is disabled.
export function fallbackPortrait(type) {
  return portraitStamp(portraitClass(type) || 'unit', 'classic');
}
export function fallbackPortraitUrl(type) {
  const key = portraitClass(type) || 'unit', id = 'fallback:' + key;
  if (!urls.has(id)) urls.set(id, fallbackPortrait(type).toDataURL());
  return urls.get(id);
}
export function badgeGlyph(doc, key) {
  const glyph = doc.createElement('samp');
  glyph.className = 'portrait-insignia';
  glyph.setAttribute('role', 'img');
  glyph.setAttribute('aria-label', symbols[key].label);
  glyph.dataset.glyph = key;
  bindArt(doc, `.portrait-insignia[data-glyph="${CSS.escape(key)}"]`, (rule, selected) => {
    for (const style of selected === 'words' ? ['words', 'compactWords'] : [selected]) {
      const id = style + ':' + artKey(key, style);
      if (!urls.has(id)) urls.set(id, `url("${hudStamp(key, style).toDataURL()}")`);
      rule.setProperty('--insignia-' + style, urls.get(id));
    }
  });
  return glyph;
}
// Bind to the portrait layer, not its button handler. Recycled slots (even two
// different types sharing artwork) must lose their previous badge. Nothing takes input.
export function markPortrait(el, type) { markClassKey(el, portraitClass(type)); }
// For roster previews that have a projected source class but no locally installed object.
export function markClassKey(el, sourceKey) {
  if (!el?.dataset) return;
  const key = Object.hasOwn(symbols,sourceKey) ? sourceKey : '';
  if (!key && !el.dataset.portraitClass) return;
  if (key && el.dataset.portraitClass === key && el._portraitGlyph?.parentNode === el) return;
  el._portraitGlyph?.remove();
  if (!key) {
    delete el.dataset.portraitClass;
    return;
  }
  el.dataset.portraitClass = key;
  el.append((el._portraitGlyph = badgeGlyph(el.ownerDocument, key)));
}
// Atlas <img>s in authored panels have their own transforms, offsets and drag
// targets. Leave those intact; CSS swaps only the painted pixels and the native
// src remains available immediately when the player turns symbols off.
const markedImages = new Map();
export function markAtlasImage(img, type, name) {
  const key = portraitClass(type),
    rect = key && iconCanvasRect(name);
  if (!rect) {
    img.removeAttribute('data-portrait-image');
    return;
  }
  const id = `${key}:${name}`;
  if (img.dataset.portraitImage === id) return;
  bindArt(img.ownerDocument, `img[data-portrait-image="${CSS.escape(id)}"]`, (rule, style) => {
    const cacheKey = `${style}:${artKey(key,style)}:${name}`;
    if (!markedImages.has(cacheKey)) {
      const cv = document.createElement('canvas'), { x, y, w, h } = rect;
      cv.width = w;
      cv.height = h;
      const g = cv.getContext('2d', { willReadFrequently: true });
      g.drawImage(iconAtlas(), x, y, w, h, 0, 0, w, h);
      paintInsignia(g, key, 0, 0, w, h, style);
      // Encoding an atlas crop synchronously can drain the GPU queue in the
      // middle of a flight. The native img stays visible until this Blob is ready.
      markedImages.set(cacheKey, new Promise(resolve => cv.toBlob(blob => resolve(blob ? `url("${URL.createObjectURL(blob)}")` : 'normal'))));
    }
    markedImages.get(cacheKey).then(url => rule.setProperty('--portrait-' + style, url));
  });
  img.dataset.portraitImage = id;
}
