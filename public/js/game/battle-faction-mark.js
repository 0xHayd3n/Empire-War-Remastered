import { loadTextureCanvas } from '../dds.js';
import { db } from '../gamedata.js';
import { edition } from '../edition.js';
import { visibleIconRect } from '../icons.js';

function crestMask(source, { x = 0, y = 0, w = source.width, h = source.height } = {}) {
  const stamp = document.createElement('canvas');
  const scale = 48 / Math.max(w, h);
  stamp.width = Math.max(1, Math.round(w * scale));
  stamp.height = Math.max(1, Math.round(h * scale));
  const g = stamp.getContext('2d', { willReadFrequently: true });
  const W = stamp.width, H = stamp.height;
  g.drawImage(source, x, y, w, h, 0, 0, W, H);
  const image = g.getImageData(0, 0, W, H), rgba = image.data;
  let clear = 0;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 32) clear++;
  const opaqueTile = clear < W * H * 0.015;
  const background = [0, 0, 0];
  if (opaqueTile) {
    // Some mounted logos are opaque tiles rather than cutouts. Key only a
    // consistent matte; a textured tile is not a usable watermark.
    const corners = [0, W - 1, (H - 1) * W, H * W - 1];
    for (let c = 0; c < 3; c++) background[c] = corners.reduce((sum, p) => sum + rgba[p * 4 + c], 0) / 4;
    if (corners.some(p => background.some((c, j) => Math.abs(c - rgba[p * 4 + j]) > 32))) return null;
  }
  let visible = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (opaqueTile) {
      const delta = Math.max(Math.abs(rgba[i] - background[0]), Math.abs(rgba[i + 1] - background[1]), Math.abs(rgba[i + 2] - background[2]));
      rgba[i + 3] = Math.min(255, Math.max(0, (delta - 14) * 5));
    }
    rgba[i] = rgba[i + 1] = rgba[i + 2] = 255;
    if (rgba[i + 3] > 64) visible++;
  }
  if (!visible || (opaqueTile && visible > W * H * 0.86)) return null;
  g.putImageData(image, 0, 0);
  return stamp;
}

async function imageMask(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return crestMask(image, { w: image.naturalWidth, h: image.naturalHeight });
}

const svgUrl = svg => svg && 'data:image/svg+xml,' + encodeURIComponent(svg);

async function catalogMask({ profile, revision, faction }) {
  // Cross-era seats do not have their own icon atlas in this frame. Reuse the
  // exact revision's verified commander crest, never the host's inherited art.
  const { soloLibrary } = await import('./solooperationlibrary.js');
  const { profiles } = await soloLibrary();
  const source = profiles.find(p => p.id === profile && p.revision === revision);
  const mark = source?.skirmishEmblems?.[faction];
  if (!mark) return null;
  const { commandFaceSvg } = await import('./crestface.js');
  const face = commandFaceSvg({ ...mark, faceColor: '#ffffff' });
  for (const url of [svgUrl(face), mark.hd, mark.art]) {
    if (!url) continue;
    try {
      const mask = await imageMask(url);
      if (mask) return mask;
    } catch { /* Try the next representation of the same verified crest. */ }
  }
  return null;
}

// Prefer the faction's authored multiplayer crest, as in the faction picker.
// Loose mod textures and visiting faction crests resolve without delaying a battle.
export class BattleFactionMarks {
  constructor() { this.cache = new WeakMap(); }

  get(faction, atlas) {
    if (!faction) return null;
    const guest = faction.detachment;
    // Same-mount aliases can use their original faction's winning VFS art.
    // Foreign aliases inherit host XML only for facilities, never for crests.
    const native = !guest ? faction : guest.profile === db.universalProfile ? db.faction(guest.faction) : null;
    const key = native || faction;
    if (this.cache.has(key)) return this.cache.get(key);
    this.cache.set(key, null);
    if (!native && !guest?.revision) return null;
    const names = native && [...new Set(['Multiplayer_Map_Preview_Icon', 'Icon_Name'].map(name => native.str(name).trim()).filter(Boolean))];
    const ready = native ? this.load(names, atlas, native) : catalogMask(guest);
    void ready.then(mask => this.cache.set(key, mask)).catch(() => {});
    return null;
  }

  async load(names, atlas, native) {
    for (const name of names) {
      try {
        const rect = atlas && visibleIconRect(name);
        const source = rect ? atlas : await loadTextureCanvas(name, { maxEdge: 96, readback: true });
        const mask = source && crestMask(source, rect || undefined);
        if (mask) return mask;
      } catch { /* Absent or unsupported mod artwork leaves the meter plain. */ }
    }
    // The original stock edition lacks usable tactical MP crests. Use the
    // existing stock symbols; a Workshop faction with the same IDs may not
    // be the Empire or Alliance at all and must never use this fallback.
    if (db.universalProfile === 'stock' && edition() === 'eaw') {
      const master = { Empire: 'empire', Rebel: 'alliance' }[native.name];
      if (master) {
        const { masterFaceSvg } = await import('./crestmasters.js');
        return imageMask(svgUrl(masterFaceSvg(master, '#ffffff')));
      }
    }
    return null;
  }
}
