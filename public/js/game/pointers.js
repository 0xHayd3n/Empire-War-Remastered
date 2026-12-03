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

// Each frame is decoded into an image the page keeps, before the pointer is used: a cursor whose url the browser
// still has to load shows the fallback system arrow meanwhile, so swapping animation frames that were not ready
// flashed the normal pointer between the attack pointer frames.
async function ready(url) {
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {}
  return img;
}

// The frame number is the two digits at the end of the texture name (ATTACKPOINTER_00 is followed by _01, _02 ...).
export function pointerFrameName(base, i) {
  const m = /^(.*)(\d\d)$/.exec(base);
  return m ? m[1] + String(i).padStart(2, '0') : i ? null : base;
}

const loaded = new Map();
export async function pointer(name) {
  const key = String(name).toUpperCase();
  if (made.has(key)) return made.get(key);
  const job = (async () => {
    defs ||= readDefs();
    const d = (await defs).get(key) || DEFAULT;
    return (await pointerFrames(d)) || (key === 'POINTER_NORMAL' && d !== DEFAULT ? pointerFrames(DEFAULT) : null);
  })();
  made.set(key, job);
  job.then(
    p => loaded.set(key, p),
    () => loaded.set(key, null)
  );
  return job;
}

// The pointer frame each element shows (el.swrPointer: image and hotspot), for the cursor the game draws itself
// when Hardware Mouse is off; watchers hear each change.
const frameWatchers = new Set();
export const onPointerFrame = f => frameWatchers.add(f);
function showFrame(el, p, i) {
  const hot = p?.points?.[i];
  el.swrPointer = p?.images?.[i] && hot ? { image: p.images[i], x: hot.x, y: hot.y } : null;
  for (const f of frameWatchers) f(el);
}

async function pointerFrames(d) {
  const base = d.texture.replace(/\.\w+$/, '');
  const frames = [], urls = [], points = [];
  // Some mounts have only the authored TGA; others expose a converted DDS.
  const authored = /\.\w+$/.exec(d.texture)?.[0] || '.dds';
  let format = '.dds';
  for (let i = 0; i < 100; i++) {
    const file = pointerFrameName(base, i);
    if (!file) break;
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
    const x = hot(d.x, cv.width),
      y = hot(d.y, cv.height);
    const url = cv.toDataURL();
    urls.push(url);
    points.push({ x, y });
    frames.push(`url(${url}) ${x} ${y}, default`);
  }
  return frames.length ? { frames, images: await Promise.all(urls.map(ready)), points, delay: ((d.delay + 1) * 1000) / 60 } : null;
}

export class Pointers {
  constructor(el) {
    this.el = el;
    this.name = null;
    this.timer = null;
    this.change = 0;
  }
  paint(cursor) {
    // The page's own root takes the normal pointer; every other element takes the action one. The
    // guards keep a Pointer on a bare style object (tests, an unmounted node) from needing a document.
    const root = this.el === this.el.ownerDocument?.documentElement;
    const style = this.el.style, prop = root ? '--swr-normal-cursor' : '--swr-action-cursor';
    style.cursor = cursor;
    if (cursor) style.setProperty?.(prop, cursor);
    else style.removeProperty?.(prop);
    if (root) this.el.classList.toggle('swr-game-pointer', !!cursor);
  }
  // Sets the pointer at once when it is loaded; the first use of a pointer waits for its frames.
  set(name) {
    if (name === this.name || !this.el?.style) return;
    this.name = name;
    const change = ++this.change;
    clearInterval(this.timer);
    this.timer = null;
    if (!name) {
      this.paint('');
      showFrame(this.el, null);
      return;
    }
    const key = String(name).toUpperCase();
    if (loaded.has(key)) return this.show(loaded.get(key));
    return pointer(name).catch(() => null).then(p => {
      if (this.change === change) this.show(p);
    });
  }
  show(p) {
    if (!p) {
      this.paint('');
      showFrame(this.el, null);
      return;
    }
    let i = 0;
    this.paint(p.frames[0]);
    showFrame(this.el, p, 0);
    if (p.frames.length > 1)
      this.timer = setInterval(() => {
        i = (i + 1) % p.frames.length;
        this.paint(p.frames[i]);
        showFrame(this.el, p, i);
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
