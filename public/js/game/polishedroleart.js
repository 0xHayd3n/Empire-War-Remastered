// One decoded sheet per game window, shared by the DOM, native panels, world
// canvases and the printable key. No shaders or image requests in the paint loop.
import { tile, columns, frames } from './roleatlasframes.js';
import { roleDotStamp } from './rolepictograms.js';
import { symbols } from './tacticalsymbols.js';

let atlas, loading;
const slots = new Map(frames.map((role, i) => [role, i + 2]));
export function loadRoleAtlas() {
  return loading ||= (async () => {
    try {
      const img = new Image();
      img.src = new URL('../../art/role-insignia.png', import.meta.url).href;
      await img.decode();
      if (img.naturalWidth !== tile * columns || img.naturalHeight !== tile * Math.ceil((frames.length + 2) / columns)) return false;
      atlas = img;
      return true;
    } catch {
      // Cosmetic assets must never keep a mod or an offline game from starting.
      return false;
    }
  })();
}
export function polishedRoleStamp(doc, key) {
  const {role, grade} = symbols[key], slot = slots.get(role);
  if (!atlas || slot == null) return roleDotStamp(doc, key);
  const cv = doc.createElement('canvas'); cv.width = cv.height = tile;
  const g = cv.getContext('2d');
  const draw = i => g.drawImage(atlas, i % columns * tile, Math.floor(i / columns) * tile, tile, tile, 0, 0, tile, tile);
  draw(0); draw(slot);
  // Crop just the lens in atlas slot 1. Its highlight, rim and shadow stay
  // together; the original four dot centers are never shifted to fit the grade.
  const s = tile / 32;
  for (let i = 0; i < grade; i++) g.drawImage(atlas, tile + 2 * s, 24 * s, 7 * s, 6 * s, (2 + 7 * i) * s, 24 * s, 7 * s, 6 * s);
  return cv;
}
