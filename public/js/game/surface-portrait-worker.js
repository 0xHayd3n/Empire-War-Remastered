// Roster portrait stills, baked off the render thread. The worker owns one
// OffscreenCanvas GL context, so a cold portrait's context creation, its draw and
// its alpha readback never land in a frame the roster is painting. It reuses the
// page's baker, materials and framing (surface-portrait-bake.js), which is the
// same code the page keeps as its fallback.
//
// The page supplies mounted bytes through the VFS overlay bridge below, so the
// edition, the active pack and loose overlays pick the art. One job at a time;
// the page decides whether the drawn still is still wanted before it is encoded.
import './workeroverlay.js';
import { openStudio, bakePortrait } from './surface-portrait-bake.js';
import { usePageRefit } from '../texture-showcase/store.js';

const DECIDE_MS = 20000; // the page answers "encode" or "drop" at once unless it is gone

let studio = null,
  width = 0,
  height = 0;
const asked = new Map();

// Stale work is dropped before it is encoded: a tile rebound to another model
// must never cache, or show, the previous model's still.
function wanted(id) {
  return new Promise(resolve => {
    const settle = encode => {
      clearTimeout(timer);
      asked.delete(id);
      resolve(encode);
    };
    const timer = setTimeout(() => settle(false), DECIDE_MS);
    asked.set(id, settle);
    postMessage({ kind: 'drawn', id });
  });
}

function close() {
  for (const settle of asked.values()) settle(false);
  asked.clear();
  const closing = studio;
  studio = null;
  closing?.dispose();
}

self.onmessage = async ({ data: q }) => {
  if (!q || q.k === 'vfsr') return;
  try {
    if (q.kind === 'open') {
      globalThis.SWR_BASE = q.base || new URL('../../', import.meta.url).href;
      usePageRefit(q.refit);
      width = Math.max(1, Math.round(q.width) || 192);
      height = Math.max(1, Math.round(q.height) || 192);
      studio = openStudio({ width, height, canvas: new OffscreenCanvas(width, height) });
      postMessage({ kind: 'ready' });
      return;
    }
    if (q.kind === 'encode' || q.kind === 'drop') {
      asked.get(q.id)?.(q.kind === 'encode');
      asked.delete(q.id);
      return;
    }
    if (q.kind === 'bake') {
      if (!studio) throw Error('No portrait studio');
      const blob = await bakePortrait({ file: q.file, paint: q.paint, kind: q.framing, rig: q.rig }, studio, {
        width,
        height,
        wanted: () => wanted(q.id)
      });
      if (!blob) return; // the page dropped this still before it was encoded
      const png = await blob.arrayBuffer();
      postMessage({ kind: 'still', id: q.id, png }, [png]);
    }
  } catch (error) {
    const lost = !!studio?.gl.getContext().isContextLost?.();
    if (lost) close();
    postMessage({
      kind: lost ? 'lost' : q.kind === 'open' ? 'fail' : 'error',
      id: q.id,
      message: String(error?.message || error)
    });
  }
};
