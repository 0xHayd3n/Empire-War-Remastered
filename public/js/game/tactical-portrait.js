import { loadTextureCanvas } from '../dds.js';
import { SurfacePortraits } from './surface-portraits.js';
import { surfaceSubject } from './surface-models.js';
import { poseRig } from './surface-placement-pose.js';

// Tactical slots keep their authored atlas art when it exists. Only misses do
// asynchronous work; a recycled slot can never receive someone else's art.
export class TacticalPortraits {
  constructor() {
    this.slots = new WeakMap();
    this.textures = new Map();
  }

  texture(name) {
    const key = name.trim().toUpperCase();
    if (!this.textures.has(key)) this.textures.set(key, this.readTexture(name));
    return this.textures.get(key);
  }

  async readTexture(name) {
    try {
      const cv = await loadTextureCanvas(name, { maxEdge: 96, readback: true });
      if (!cv) return '';
      const thumb = document.createElement('canvas');
      const scale = Math.min(1, 96 / Math.max(cv.width, cv.height));
      thumb.width = Math.max(1, Math.round(cv.width * scale));
      thumb.height = Math.max(1, Math.round(cv.height * scale));
      const ctx = thumb.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(cv, 0, 0, thumb.width, thumb.height);
      const data = ctx.getImageData(0, 0, thumb.width, thumb.height).data;
      return data.some((channel, i) => i % 4 === 3 && channel > 16) ? thumb.toDataURL() : '';
    } catch {
      return '';
    }
  }

  bind(node, { type, atlas, name, fallback, land, bodies, models }) {
    const old = this.slots.get(node);
    if (old && old.type === type && old.atlas === atlas && old.name === name && old.land === land && old.body === bodies?.[0]) return;
    this.stills?.release(node);
    const request = { type, atlas, name, land, body: bodies?.[0] };
    this.slots.set(node, request);
    const paint = (url, source, mask = url) => {
      node.style.backgroundImage = url ? `url("${url}")` : 'none';
      node.parentElement?.style.setProperty('--slot-portrait', mask ? `url("${mask}")` : 'none');
      node.dataset.artSource = source;
    };
    paint(atlas || fallback, atlas ? 'atlas' : type ? 'fallback' : 'empty');
    if (!type || atlas) return;
    const resolve = async () => {
      const url = name && await this.texture(name);
      if (this.dead || this.slots.get(node) !== request) return;
      if (url) {
        paint(url, 'texture');
        return;
      }
      if (!models) return;
      const field = land ? 'Land_Model_Name' : 'Space_Model_Name';
      const subject = land && surfaceSubject(type, /structure/i.test(type.tag) ? 'building' : 'unit');
      const body = (land ? subject.bodies : [type, ...bodies]).find(t => t?.str(field).trim()) ||
        (land ? bodies.find(t => t?.str(field).trim()) : null);
      const file = body?.str(field).trim();
      if (!file || /^(none|null)$/i.test(file)) return;
      const kind = land ? (subject.kind || 'unit') : 'ship';
      (this.stills ||= new SurfacePortraits({ size: 96, limit: 24 })).bind(node, file, null, kind, land && poseRig(body), ready => {
        if (this.slots.get(node) !== request) return;
        if (ready === true) paint('', 'model', node.querySelector('.surface-portrait')?.src);
        else if (ready === false) paint(fallback, 'fallback');
      });
    };
    void resolve();
  }

  dispose() {
    this.dead = true;
    this.stills?.dispose();
    this.textures.clear();
  }
}
