import { iconUrl } from '../icons.js';
import { markPortrait } from './portraitbadge.js';
import { reservationPaint } from './surface-roster-subject.js';

const node = (tag, cls, text) => {
  const n = document.createElement(tag); n.className = cls;
  if (text) n.textContent = text;
  return n;
};
const clamp = (v,min,max) => Math.max(min, Math.min(v,max));

// One inspector for the surface. Its previews share the roster's offscreen
// renderer; nothing is spawned on the field and only visible rows request art.
export class ReservationCard {
  constructor(surface) {
    this.surface = surface;
    const root = this.root = node('aside', 'sc-reservation');
    root.id = 'sc-reservation-card'; root.hidden = true;
    root.setAttribute('role', 'tooltip');
    root.onpointerenter = () => clearTimeout(this.timer);
    root.onpointerleave = () => this.leave(this.anchor);
    for (const evt of ['wheel','pointerdown','touchstart','touchmove','dblclick']) root.addEventListener(evt, e => e.stopPropagation());
    this.observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting || !this.root.contains(target)) continue;
        this.observer.unobserve(target);
        const c = target.choice;
        const portrait = target.querySelector('.sc-res-icon'), url = iconUrl(c.icon);
        if (url) { const img = node('img',''); img.alt = ''; img.src = url; portrait.append(img); }
        markPortrait(portrait, c.type);
        if (c.file) surface.build.portraits.bind(target.querySelector('.sc-res-model'), c.file, reservationPaint, 'building');
      }
    }, { root });
  }
  show(anchor) {
    const s = this.surface, row = s.byKey?.get(anchor?.dataset.key);
    if (!row?.reservation || !s.ground || s.drag || !s.canOrder()) return this.hide();
    clearTimeout(this.timer);
    if (this.anchor === anchor && this.info === row.reservation && this.installed === row.record) return;
    this.hide(); this.anchor = anchor; this.info = row.reservation;
    this.installed = row.record;
    this.root.dataset.vacant=String(!row.record);
    this.root.append(node('strong', 'sc-res-kicker', row.record ? `Installed: ${row.label}` : 'Not built · Reserved for'));
    if (!this.info.choices.length) this.root.append(node('p','',this.info.label));
    for (const c of this.info.choices) {
      const entry = node('div','sc-res-entry'), model = node('span','sc-res-model'),
        icon = node('span','sc-res-icon'), copy = node('div','sc-res-copy');
      copy.append(node('b','',c.name), node('span','sc-res-class',c.className || 'Class unavailable'));
      if (c.factions.size && this.info.choices.some(other => other !== c && other.name === c.name))
        copy.append(node('small','',[...c.factions].join(' · ')));
      entry.choice = c; entry.append(model, icon, copy); this.root.append(entry); this.observer.observe(entry);
    }
    this.root.hidden = false; this.root.scrollTop = 0; anchor.setAttribute('aria-describedby', this.root.id);
    this.position(row);
  }
  position(row) {
    if (!this.anchor) return;
    if (!row || !this.anchor.isConnected) return this.hide();
    const root = this.root, { x, y } = row;
    if (!Number.isFinite(x+y)) return; // A refresh may precede this frame's projection.
    if (x < 0 || x > innerWidth || y < 0 || y > innerHeight) return this.hide();
    const w = root.offsetWidth, h = root.offsetHeight, gap = 19, edge = 7;
    let left = x + gap, top = y - h / 2;
    if (left + w > innerWidth - edge) {
      if (x - gap - w >= edge) left = x - gap - w;
      else { left = x - w / 2; top = y >= h + gap + edge || y > innerHeight/2 ? y - gap - h : y + gap; }
    }
    left = Math.round(clamp(left,edge,innerWidth-w-edge))+'px';
    top = Math.round(clamp(top,edge,innerHeight-h-edge))+'px';
    if (root.style.left !== left) root.style.left = left;
    if (root.style.top !== top) root.style.top = top;
  }
  leave(anchor) {
    if (!anchor || this.anchor !== anchor) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.anchor === anchor && !anchor.matches(':hover,:focus-visible') && !this.root.matches(':hover')) this.hide();
    }, 160);
  }
  key(e) {
    if (!this.anchor) return false;
    if (e.key === 'Escape') { this.hide(); return true; }
    if (e.target !== this.anchor || this.root.scrollHeight <= this.root.clientHeight) return false;
    if (!['ArrowUp','ArrowDown','Home','End'].includes(e.key)) return false;
    this.root.scrollTop += ({ArrowUp:-60, ArrowDown:60, Home:-this.root.scrollHeight, End:this.root.scrollHeight})[e.key];
    return true;
  }
  hide() {
    clearTimeout(this.timer);
    if (!this.anchor) return;
    this.anchor.removeAttribute('aria-describedby'); this.anchor = this.info = null;
    this.observer.disconnect(); this.surface.build.portraits.reset(this.root);
    this.root.hidden = true; this.root.replaceChildren();
  }
}
