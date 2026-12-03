import { actionScenes, battlelineArtViewBox, scenePalette } from './battleline-art.js';
import { loadTextureCanvas } from '../dds.js';

// Presentation only: the original command nodes keep their handlers and bindings.
const mapGlyphs = new Map([
  ['b_play_pause_t', 'M9 5v14M15 5v14'],
  ['b_fast_forward_t', 'm4 6 7 6-7 6zm9 0 7 6-7 6z'],
  ['b_camera_t', 'M3 7h12v10H3zm12 3 6-3v10l-6-3'],
  ['b_retreat', 'M11 5h8v14h-8m2-7H3m4-4-4 4 4 4'],
  ['b_droid_help_tactical', 'M4 4h16v12H9l-5 4zm5 5h.01m3 0h.01m3 0h.01'],
  ['b_story_arc_t', 'M6 3h12v18H6zm3 5h6m-6 4h6m-6 4h4'],
  ['b_option_t', 'M4 6h16M4 12h16M4 18h16']
]);
export const mapAction = id => mapGlyphs.has(id);
export function mapActionGlyph(node, id) {
  const paths = id === 'b_play_pause_t' ? [mapGlyphs.get(id), 'M8 5l11 7-11 7z'] : [mapGlyphs.get(id)];
  return lineGlyph(node, 'deck-map-glyph', paths);
}

const sharedAbilities = new Map([
  ['SPREAD_OUT', 'spread'],
  ['SPRINT', 'sprint'],
  ['DEFEND', 'defend'],
  ['TURBO', 'turbo']
]);
const iconKey = name =>
  String(name || '')
    .trim()
    .toUpperCase();
const isBlank = name => /^I_SA_BLANK_BUTTON(?:\.\w+)?$/i.test(name);

export function abilityFace(def, atlas = {}) {
  if (def.text) return { source: 'native-text' };
  const authored = iconKey(def.icon),
    mounted = iconKey(atlas.name);
  const hasArt = mounted && !isBlank(mounted) && atlas.url;
  if (hasArt && authored === mounted) return { source: 'mounted', value: atlas.url };
  const scene = sharedAbilities.get(def.kind);
  if (scene) return { source: 'shared', value: scene };
  if (hasArt) return { source: 'mounted', value: atlas.url };
  return { source: 'label', value: def.label || def.kind.replaceAll('_', ' ') };
}

export function actionIllustration(node, cls, key) {
  const glyph = lineGlyph(node, cls, actionScenes[key]);
  glyph.classList.add('deck-action-illustration');
  glyph.dataset.actionScene = key;
  const [body, accent] = scenePalette(key);
  glyph.style.setProperty('--scene-body', body);
  glyph.style.setProperty('--scene-accent', accent);
  return glyph;
}

export function actionImage(key) {
  const [body, accent, detail] = actionScenes[key];
  const [shadow, signal] = scenePalette(key);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${battlelineArtViewBox}"><path fill="${shadow}" d="${body}"/><path fill="${signal}" d="${accent}"/><path fill="none" stroke="#e6f5fa" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" d="${detail}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
export function lineGlyph(node, className, paths) {
  const ns = 'http://www.w3.org/2000/svg',
    svg = node.ownerDocument.createElementNS(ns, 'svg');
  svg.classList.add(className);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const path = node.ownerDocument.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

// Keep each card's ability controls attached to that card, using the same
// command handlers as the native bar.
export function rosterAbilities(bar, wrappers, layer) {
  const doc = layer.ownerDocument,
    racks = new Map();
  const textures = new Map();
  function standalone(name) {
    if (!name || isBlank(name) || !/^[\w .()-]+\.(tga|dds|png|webp|jpe?g)$/i.test(name)) return null;
    const key = iconKey(name);
    if (!textures.has(key)) {
      if (textures.size >= 32) textures.delete(textures.keys().next().value);
      textures.set(
        key,
        loadTextureCanvas(name, { maxEdge: 48 })
          .then(canvas => {
            if (!canvas) return null;
            const thumb = doc.createElement('canvas');
            thumb.width = thumb.height = 48;
            const scale = 48 / Math.max(canvas.width, canvas.height);
            const w = canvas.width * scale,
              h = canvas.height * scale;
            thumb.getContext('2d').drawImage(canvas, (48 - w) / 2, (48 - h) / 2, w, h);
            return thumb.toDataURL();
          })
          .catch(() => null)
      );
    }
    return textures.get(key);
  }
  function paint(rec, face) {
    rec.glyph?.remove();
    rec.b.dataset.deckAbilityArt = face.source;
    if (face.source === 'native-text') return;
    if (face.source === 'shared') rec.glyph = actionIllustration(rec.b, 'deck-ability-glyph', face.value);
    else {
      rec.glyph = doc.createElement('span');
      rec.glyph.setAttribute('aria-hidden', 'true');
      if (face.source === 'mounted') {
        rec.glyph.className = 'deck-ability-image';
        rec.glyph.style.backgroundImage = `url("${face.value}")`;
      } else {
        rec.glyph.className = 'deck-ability-label';
        rec.glyph.textContent = face.value;
      }
    }
    rec.b.append(rec.glyph);
  }
  function rackFor(wrapper) {
    if (!racks.has(wrapper)) {
      const rack = doc.createElement('div');
      rack.className = 'deck-unit-abilities';
      rack.setAttribute('role', 'group');
      rack.setAttribute('aria-label', 'Unit abilities');
      wrapper.prepend(rack);
      racks.set(wrapper, rack);
    }
    return racks.get(wrapper);
  }
  return enabled => {
    for (const rec of bar.abilityButtons || []) {
      const wrapper = enabled && wrappers[rec.slot],
        target = wrapper ? rackFor(wrapper) : layer;
      if (rec.b.parentNode !== target) {
        const focused = doc.activeElement === rec.b;
        if (wrapper) {
          rec.b.setAttribute('role', 'button');
          rec.b.tabIndex = 0;
          paint(rec, abilityFace(rec.def, rec.art));
          const local = !rec.def.text && iconKey(rec.art?.name) !== iconKey(rec.def.icon) && standalone(rec.def.icon?.trim());
          if (local)
            local.then(url => {
              if (url && rec.b.isConnected && rec.b.parentNode === target) paint(rec, { source: 'mounted', value: url });
            });
        } else {
          rec.glyph?.remove();
          rec.glyph = null;
          delete rec.b.dataset.deckAbilityArt;
          rec.b.removeAttribute('role');
          rec.b.removeAttribute('tabindex');
          rec.b.removeAttribute('aria-disabled');
          rec.b.removeAttribute('aria-pressed');
        }
        target.append(rec.b);
        if (focused) rec.b.focus({ preventScroll: true });
      }
    }
    for (const [wrapper, rack] of racks) {
      if (!rack.childElementCount) {
        rack.remove();
        racks.delete(wrapper);
        continue;
      }
    }
  };
}
