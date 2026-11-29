import { CommandBar, loadHudAssets } from './hud.js';
import { loadTextureCanvas } from '../dds.js';

// Crop the painted command bar, not a generic border. The radar aperture and
// translucent scan texture both come from this faction's mounted shell.
const frames = new Map();
async function frameArt(stage, faction, signal) {
  if (frames.has(faction)) return frames.get(faction);
  const data = await loadHudAssets(faction);
  if (!data || signal.aborted) return;
  const bar = CommandBar.artwork(stage, data, faction),
    mesh = bar.shell.get('RADAR'),
    r = bar.rect('radar');
  if (!r) return;
  const plate = (bar.plate = document.createElement('canvas'));
  plate.hidden = true;
  stage.append(plate);
  try {
    if (!(await bar.drawFaceplate({ still: true })) || signal.aborted) return;
    const k = plate.width / parseFloat(plate.style.width),
      pad = 12,
      box = { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), w: r.w + pad * 2, h: r.h + pad * 2 };
    const art = document.createElement('canvas');
    art.width = box.w;
    art.height = box.h;
    art.getContext('2d').drawImage(plate, k * box.x, plate.height - k * (box.y + box.h), k * box.w, k * box.h, 0, 0, art.width, art.height);
    const scan = mesh?.texture && (await loadTextureCanvas(bar.skinTexture(mesh.texture)).catch(() => null));
    const result = { frame: art.toDataURL(), scan: scan?.toDataURL(), box, r };
    frames.set(faction, result);
    return result;
  } finally {
    plate.remove();
  }
}
export async function mountRadarFrame(stage, cv, faction, signal) {
  const art = await frameArt(stage, faction, signal);
  if (!art || signal.aborted) return;
  const { box, r } = art,
    wrap = document.createElement('div');
  wrap.className = 'us-radar-frame';
  wrap.style.aspectRatio = `${box.w}/${box.h}`;
  wrap.style.backgroundImage = `url("${art.frame}")`;
  stage.append(wrap);
  const bounds = {
    left: (100 * (r.x - box.x)) / box.w + '%',
    bottom: (100 * (r.y - box.y)) / box.h + '%',
    width: (100 * r.w) / box.w + '%',
    height: (100 * r.h) / box.h + '%'
  };
  wrap.append(cv);
  Object.assign(cv.style, bounds);
  if (art.scan) {
    const scan = document.createElement('img');
    scan.alt = '';
    scan.src = art.scan;
    Object.assign(scan.style, bounds);
    wrap.append(scan);
  }
}
