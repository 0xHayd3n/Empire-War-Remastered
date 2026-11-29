import { layoutCallouts } from './surface-callouts.js';
import { sitePulse } from '../survey-signal.js';
import { iconUrl } from '../icons.js';
import { referenceForTile } from './surface-reference-art.js';
import { placeOfficialPortrait } from './surface-official-portrait.js';
import { typeIcon } from './nativepanel.js';
import { markPortrait, portraitClassLabel } from './portraitbadge.js';
import { afterSurfacePaint } from './surface-artqueue.js';

const NS = 'http://www.w3.org/2000/svg';
const paths = {
  building: 'M2 21V10l6 3V8l7 4 1-9h4l1 18Zm4-5v2h3v-2Zm6 0v2h3v-2Z',
  // An empty construction foundation is not the factory/build command.
  foundation: 'M2 10 12 5l10 5-10 5Zm1 3 9 4.5 9-4.5v3l-9 4.5L3 16Z',
  tower: 'M6 2h3l1 8h4l1-8h3l-1 10 2 1v3h-4v3l3 1v2H6v-2l3-1v-3H5v-3l2-1Z',
  shield: 'M1 17a11 12 0 0 1 22 0h-3a8 9 0 0 0-16 0Zm5 1h3v-5l3-3 3 3v5h3v3H6Z',
  shieldPair: 'M1 16a11 13 0 0 1 22 0h-3a8 10 0 0 0-16 0Zm5-4 4 2v6l-4-3Zm5 2 3 1v7l-3-2Zm4 1 3-2v6l-3 3Z',
  reserved: 'M3 3h7v3H6v4H3Zm11 0h7v7h-3V6h-4ZM3 14h3v4h4v3H3Zm15 0h3v7h-7v-3h4Z',
  shutter: 'M3 3l5 2v10l-5-4Zm7 3 4 1v12l-4-3Zm6 2 5-3v8l-5 5ZM4 19l4-2 5 4 6-5 2 2-8 6Z',
  power: 'M5 5h4V2h6v3h4v14h-4v3H9v-3H5Zm8 1L8 13h4l-1 5 6-8h-5Z',
  unit: 'M12 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm-8 19v-3a8 7 0 0 1 16 0v3Z',
  capture: 'M5 2h2v1q4-2 7 0t6 0v10q-3 2-6 0t-7 0v9H5Z',
  reinforce: 'M10 2h4v9h5l-7 7-7-7h5ZM3 18h3v2h12v-2h3v5H3Z',
  outpost: 'M20.8 3.1a6 6 0 0 1-7.2 7.6L6 19.5a2.6 2.6 0 0 1-3.7-3.7l8.8-7.6a6 6 0 0 1 7.6-7.1l-4 4 .9 2.1 2.2.8Z'
};
export function slotIcon(kind) {
  const svg = document.createElementNS(NS, 'svg'),
    p = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('sc-glyph');
  p.setAttribute('d', paths[kind] || paths.capture);
  p.setAttribute('fill-rule', 'evenodd');
  svg.append(p);
  return svg;
}
const pathKind = r =>
  r.kind !== 'capture'
    ? r.kind === 'building' && !r.record ? 'foundation' : r.kind
    : r.purpose === 'Reinforcement point'
      ? 'reinforce'
      : r.purpose === 'Capturable build pad'
        ? 'outpost'
        : 'capture';

// Controls stay anchored to their actual projected pads. Labels and leaders live in an inert
// overlay: moving a word never moves the pick target or makes its leader a valid drop zone.
export class SurfaceMarkers {
  constructor(surface) {
    this.surface = surface;
    this.names = new Map();
    this.lines = document.createElementNS(NS, 'svg');
    this.lines.classList.add('sc-leaders');
    this.lines.setAttribute('aria-hidden', 'true');
    this.labels = document.createElement('div');
    this.labels.className = 'sc-callouts';
    this.labels.setAttribute('aria-hidden', 'true');
    this.reset();
    document.fonts?.ready.then(() => {
      this.dirty = true;
    });
  }
  reset() {
    this.names.clear();
    this.lines.replaceChildren();
    this.labels.replaceChildren();
    this.dirty = true;
  }
  remove(key) {
    const item = this.names.get(key);
    item?.name.remove(); item?.line.remove();
    this.names.delete(key);
  }
  pin(b, r) {
    const kind = r.reservation?.symbol || pathKind(r);
    const subject = r.site?.type || r.record?.type;
    if (kind !== b.dataset.glyph || subject !== b.subject || r.reservation !== b.reservation) {
      const prior = b.querySelector('.sc-res-mark');
      if (prior) this.surface.build.portraits.release(prior);
      b.reservation = r.reservation;
      b.dataset.glyph = kind;
      b.subject = subject;
      b.replaceChildren(); b.piece = null;
      b.removeAttribute('aria-description');
      if (subject) {
        // Separate the non-interactive moving artwork from the real hit target.
        const piece = document.createElement('span');
        piece.className = 'sc-piece';
        b.append(b.piece = piece);
        const url = iconUrl(typeIcon(subject));
        if (url) {
          const img = document.createElement('img');
          img.alt = ''; img.draggable = false; img.className = 'sc-pad-portrait'; img.src = url;
          piece.append(img);
        } else {
          const name = document.createElement('span');
          name.className = 'sc-no-model'; name.textContent = r.label;
          piece.append(name);
        }
        if (r.record && !r.file && kind==='unit') {
          placeOfficialPortrait(piece,typeIcon(subject))?.classList.add('sc-pad-portrait');
          referenceForTile(piece,subject,'unit','');
        }
        const label = portraitClassLabel(subject);
        if (label) b.setAttribute('aria-description', label);
        afterSurfacePaint(piece, () => markPortrait(piece, subject));
      } else if (!r.reservation && kind !== 'unit') b.append(slotIcon(kind)); // An empty troop socket has no bust.
      if (r.reservation) {
        const mark = document.createElement('span'), info = r.reservation;
        mark.className = 'sc-res-mark'; mark.setAttribute('aria-hidden','true');
        if (info.symbol !== 'reserved' || !info.choices.length) mark.append(slotIcon(info.symbol));
        else {
          const c = info.choices[0], url = iconUrl(c.icon);
          if (url) { const img = document.createElement('img'); img.src = url; img.alt = ''; mark.append(img); }
          else {
            // Keep a specific monogram even on mounts with neither portrait nor model.
            mark.textContent = c.name.split(/[\s_-]+/).slice(0,2).map(w => w[0]).join('').toUpperCase();
            if (c.file) this.surface.build.portraits.bind(mark, c.file, [.72,.74,.76], 'building');
          }
        }
        b.append(mark);
      }
    }
    let item = this.names.get(r.key);
    if (!r.record) {
      if (item) this.remove(r.key);
      return;
    }
    if (!item) {
      const line = document.createElementNS(NS, 'line'),
        name = document.createElement('span');
      name.dataset.labelKey = r.key;
      this.lines.append(line);
      this.labels.append(name);
      this.names.set(r.key, (item = { line, name }));
    }
    if (item.name.textContent !== r.label) item.name.textContent = r.label;
  }
  paint(rows, field) {
    const s = this.surface;
    if(s.round){const pulse=sitePulse(field.optics.surface.uniforms.optics.value.x).toFixed(2);
      if(pulse!==this.pulse){this.pulse=pulse;s.pins.style.setProperty('--sc-pulse',pulse);}}
    let changed = this.dirty || this.revision !== field.revision;
    for (const r of rows) {
      const b = s.nodes.get(r.key);
      if (!b) continue;
      const x = Math.round(r.x),
        y = Math.round(r.y);
      if (b.px !== x || b.py !== y) {
        b.style.left = x + 'px';
        b.style.top = y + 'px';
        b.px = x;
        b.py = y;
        changed = true;
      }
      if (b.piece) {
        const d = s.drag;
        const shift = d?.moving && !d.card && d.key === r.key ? `${Math.round(d.x-r.x)}px ${Math.round(d.y-r.y)}px` : '';
        if (shift !== b.pieceShift) { b.piece.style.translate = shift; b.pieceShift = shift; }
      }
      const figure=field.figures.get(r.key),model = !!figure?.measure && (!figure.preview || figure.root.visible);
      if (model !== b.hasModel) {
        b.hasModel = model;
        b.dataset.model = String(model);
        changed = true;
      }
    }
    if (s.reserved.anchor) s.reserved.position(s.byKey.get(s.reserved.anchor.dataset.key));
    if (!changed) return;
    this.dirty = false;
    this.revision = field.revision;
    const { top = 0, bottom = 0, left = 0, right = 0 } = s.insets ?? {},
      bounds = { left: left + 8, right: innerWidth - right - 8, top: top + 4, bottom: innerHeight - bottom - 5 };
    const items = [],
      obstacles = [];
    if (!s.tray.hidden) obstacles.push(s.tray.getBoundingClientRect());
    if (!s.build.root.hidden) obstacles.push(s.build.root.getBoundingClientRect());
    for (const r of rows) {
      const b = s.nodes.get(r.key),
        item = this.names.get(r.key);
      if (!b) continue;
      if (!item) {
        obstacles.push({ left: r.x - 5, right: r.x + 5, top: r.y - 5, bottom: r.y + 5 });
        continue;
      }
      if (b.hasModel) {
        const half = r.kind === 'building' ? 19 : 12;
        obstacles.push({ left: r.x - half, right: r.x + half, top: r.y - half * 1.9, bottom: r.y + 3 });
      }
      const priority = s.linked === r.key || s.selection?.key === r.key || document.activeElement === b ? 2 : r.kind === 'building' ? 1 : 0;
      items.push({
        key: r.key,
        x: r.x,
        y: r.y - (b.hasModel ? (r.kind === 'building' ? 12 : 6) : 0),
        width: item.name.offsetWidth,
        height: item.name.offsetHeight,
        priority
      });
    }
    const placed = layoutCallouts(items, bounds, obstacles);
    for (const { key, x, y } of items) {
      const p = placed.get(key),
        { name, line } = this.names.get(key);
      name.style.visibility = p ? 'visible' : 'hidden';
      line.style.display = p ? '' : 'none';
      if (!p) continue;
      name.style.transform = `translate(${Math.round(p.left)}px,${Math.round(p.top)}px)`;
      name.classList.toggle('sc-lit', s.linked === key || s.selection?.key === key);
      line.setAttribute('x1', x);
      line.setAttribute('y1', y);
      line.setAttribute('x2', p.endX);
      line.setAttribute('y2', p.endY);
    }
  }
}
