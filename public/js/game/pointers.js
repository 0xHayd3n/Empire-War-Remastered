import { fetchText } from '../vfs.js';
import { loadTextureCanvas } from '../dds.js';

let defs = null;
const DEFAULT = { texture: 'DEFAULTPOINTER_00.TGA', x: 0, y: 0, delay: 5 };
const made = new Map();

async function readDefs() {
  const out = new Map();
  const list = (await fetchText('Data/XML/MousePointerFiles.xml').catch(() => null)) || '<File>MousePointers.xml</File>';
  for (const m of list.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<File>\s*([^<]+?)\s*<\/File>/gi)) {
    const xml = await fetchText('Data/XML/' + m[1]).catch(() => null);
    if (!xml) continue;
    for (const p of xml.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<MousePointer\s+Name="([^"]+)"\s*>([\s\S]*?)<\/MousePointer>/gi)) {
      const tag = t => {
        const r = new RegExp('<' + t + '>\\s*([^<]*?)\\s*</' + t + '>', 'i').exec(p[2]);
        return r ? r[1] : '';
      };
      const delay = tag('Anim_Frame_Delay');
      out.set(p[1].toUpperCase(), {
        texture: tag('Base_Texture') || DEFAULT.texture,
        x: +tag('Hot_X') || 0,
        y: +tag('Hot_Y') || 0,
        delay: delay === '' ? DEFAULT.delay : +delay || 0
      });
    }
  }
  return out;
}

export async function pointer(name) {
  const key = String(name).toUpperCase();
  if (made.has(key)) return made.get(key);
  const job = (async () => {
    defs ||= readDefs();
    const d = (await defs).get(key) || DEFAULT;
    return (await pointerFrames(d)) || (key === 'POINTER_NORMAL' && d !== DEFAULT ? pointerFrames(DEFAULT) : null);
  })();
  made.set(key, job);
  return job;
}

async function pointerFrames(d) {
  const base = d.texture.replace(/\.\w+$/, ''), at = base.indexOf('0');
  const frames = [];
  // Some mounts have only the authored TGA; others expose a converted DDS.
  const authored = /\.\w+$/.exec(d.texture)?.[0] || '.dds';
  let format = '.dds';
  for (let i = 0; i < 100; i++) {
    const file = at < 0 ? base : base.slice(0, at) + String(i).padStart(2, '0') + base.slice(at + 2);
    const read = ext => loadTextureCanvas(file + ext).catch(() => null);
    let cv = await read(format);
    if (!cv && !i && authored.toLowerCase() !== format) cv = await read(format = authored);
    if (!cv?.width || !cv.height) break;
    // Chromium drops very large cursor images. Scale hotspot and pixels together
    // so a large mod cursor never silently becomes the Windows arrow.
    const scale = Math.min(1, 96 / Math.max(cv.width, cv.height));
    if (scale < 1) {
      const thumbnail = document.createElement('canvas');
      thumbnail.width = Math.max(1, Math.round(cv.width * scale));
      thumbnail.height = Math.max(1, Math.round(cv.height * scale));
      thumbnail.getContext('2d').drawImage(cv, 0, 0, thumbnail.width, thumbnail.height);
      cv = thumbnail;
    }
    const hot = (n, edge) => Math.min(edge - 1, Math.max(0, Math.round(n * scale) || 0));
    frames.push(`url(${cv.toDataURL()}) ${hot(d.x, cv.width)} ${hot(d.y, cv.height)}, default`);
    if (at < 0) break;
  }
  return frames.length ? { frames, delay: ((d.delay + 1) * 1000) / 60 } : null;
}

export class Pointers {
  constructor(el) {
    this.el = el;
    this.name = null;
    this.timer = null;
    this.change = 0;
  }
  paint(cursor) {
    const root = this.el === document.documentElement;
    const style = this.el.style, prop = root ? '--swr-normal-cursor' : '--swr-action-cursor';
    style.cursor = cursor;
    if (cursor) style.setProperty(prop, cursor);
    else style.removeProperty(prop);
    if (root) this.el.classList.toggle('swr-game-pointer', !!cursor);
  }
  async set(name) {
    if (name === this.name || !this.el?.style) return;
    this.name = name;
    const change = ++this.change;
    clearInterval(this.timer);
    this.timer = null;
    if (!name) {
      this.paint('');
      return;
    }
    const p = await pointer(name).catch(() => null);
    if (this.change !== change) return;
    if (!p) {
      this.paint('');
      return;
    }
    let i = 0;
    this.paint(p.frames[0]);
    if (p.frames.length > 1)
      this.timer = setInterval(() => {
        i = (i + 1) % p.frames.length;
        this.paint(p.frames[i]);
      }, p.delay);
  }
}

export function tacticalPointer(f) {
  if (f.turning) return 'POINTER_MAP_ROTATING_MODE';
  if (f.direct) return f.direct === 'in' ? 'POINTER_ATTACK' : 'POINTER_NORMAL';
  if (f.box) return 'POINTER_DRAG_SELECT_MODE';
  const a = f.armed;
  if (a && a.startsWith('ability:'))
    return (
      'POINTER_TARGET_SPECIAL_ABILITY_TO_' +
      (f.hover === 'enemy' ? 'ENEMY_OBJECT' : f.hover === 'own' ? 'FRIENDLY_OBJECT' : f.land ? 'PASSABLE_TERRAIN' : 'SPACE_POSITION')
    );
  if (a === 'bombing') return 'POINTER_BOMBING_RUN_TARGET';
  if (a === 'beacon') return 'POINTER_PLACE_BEACON';
  if (a === 'orbital') return 'POINTER_NORMAL';
  if (a === 'attackmove') return 'POINTER_ATTACK_MOVE';
  if (a === 'waypoint') return 'POINTER_WAYPOINT_PLACEMENT';
  if (a === 'guard') return 'POINTER_GUARD';
  if (a === 'move') return 'POINTER_MOVE';
  if (a === 'attack') return f.hover === 'enemy' ? 'POINTER_ATTACK' : 'POINTER_CANT_ATTACK';
  if (f.placing) return 'POINTER_REINFORCEMENTS_LANDING_POINT';
  if (f.garrison === 'out') return 'POINTER_GARRISON_OUT';
  if (f.garrison === 'in') return 'POINTER_GARRISON_IN';
  if (f.hover === 'enemy' && f.attack) return 'POINTER_ATTACK';
  if (f.hover) return 'POINTER_SELECT';
  if (f.act) return f.force && f.attack ? 'POINTER_ATTACK_MOVE' : 'POINTER_MOVE';
  return 'POINTER_NORMAL';
}
