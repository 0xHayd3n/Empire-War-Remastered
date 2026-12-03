// HUD connectors indicate the selected planet, not a tactical location or an
// enemy contact. Re-measure on layout/scroll, never on the planet's spin clock.
import { orbitRadius, hasOrbitWings } from './surface-orbit.js';
const NS = 'http://www.w3.org/2000/svg';
const svg = name => document.createElementNS(NS, name);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

export class SurfaceLeaders {
  constructor(s) {
    this.s = s;
    this.root = svg('svg');
    this.root.classList.add('sc-orbit-leaders');
    this.root.setAttribute('aria-hidden', 'true');
    this.nodes = new Map();
    this.schedule = () => {
      if (!this.raf && s.active)
        this.raf = requestAnimationFrame(() => {
          this.raf = 0;
          this.draw();
        });
    };
  }
  connect() {
    const { fleets, dossier, brief, root } = this.s;
    this.resize = new ResizeObserver(this.schedule);
    for (const n of [root, fleets.root, brief, dossier.root]) this.resize.observe(n);
    this.mutations = new MutationObserver(this.schedule);
    this.mutations.observe(fleets.root, { childList: true });
    for (const n of [this.s.name, dossier.sections]) this.mutations.observe(n, { childList: true, subtree: true, characterData: true });
    this.mutations.observe(brief, { attributes: true, attributeFilter: ['data-page', 'hidden'] });
    this.mutations.observe(root, { attributes: true, attributeFilter: ['data-camera', 'hidden', 'class'] });
    brief.addEventListener('scroll', this.schedule, { passive: true });
    document.fonts.addEventListener('loadingdone', this.schedule);
  }
  draw() {
    const { root, fleets, brief, dossier } = this.s;
    if (root.hidden || root.dataset.camera !== 'overview') return;
    const w = innerWidth,
      h = innerHeight,
      cx = w / 2,
      cy = h / 2,
      r = orbitRadius(w, h),
      wide = hasOrbitWings(w, h),
      clip = brief.getBoundingClientRect(),
      rail = fleets.root.getBoundingClientRect();
    this.s.frameUI.dockLens(rail, wide);
    const layout = [], text = document.createRange();
    const trace = (node, side) => {
      const b = node.getBoundingClientRect();
      if (!b.width || !b.height) return;
      // Anchor the rule to the actual heading, including a landing manifest.
      // Never slide a clipped report's rule down over its prose when scrolled.
      const heading =
        (side < 0 && node.querySelector('.sc-invasion-manifest:not([hidden]) .sc-fleet-heading')) ||
        node.querySelector('.sc-fleet-heading, .sc-head h1, .sd-heading');
      const label = heading?.getBoundingClientRect();
      if (!label?.width) return;
      // The heading box can span the entire column. Measure the text itself
      // so the overline reaches its outer edge, including wrapped translations.
      text.selectNodeContents(heading);
      const title = text.getBoundingClientRect();
      if (!title.width) return;
      const sy = label.top - 5,
        sx = side < 0 ? title.left : title.right;
      if (side > 0 && (sy < clip.top || label.bottom > clip.bottom)) return;
      let tx, ty, kx, ky;
      if (wide) {
        const dy = clamp((sy - cy) * 0.78, -r * 0.86, r * 0.86);
        tx = cx + side * Math.sqrt(r * r - dy * dy);
        ty = cy + dy;
        const edge = side < 0 ? b.right : b.left;
        kx = edge + (tx - edge) * 0.48;
        ky = sy;
      } else if (side < 0) {
        // Portrait manifests sit above the globe. Fan their leaders out from
        // the lower-left of the stack without crossing the title or the lens.
        const slot = Number(node.dataset.slot),
          angle = ((-119 - slot * 15) * Math.PI) / 180;
        tx = cx + r * Math.cos(angle);
        ty = cy + r * Math.sin(angle);
        // Clear all three card edges before bending back to the left. The
        // upper cards use the outer lanes, so none of the traces cross.
        kx = Math.max(b.right, rail.right) + 3 + (2 - slot) * 4;
        ky = Math.min(ty - 3, Math.max(sy, rail.bottom + 5 + slot * 5));
        layout.push({ node, side, d: `M${sx},${sy}H${kx}V${ky}L${tx},${ty}`, x: tx, y: ty });
        return;
      } else {
        // Use the outer gutter beside the scrolling copy, not a diagonal back
        // across the preceding paragraph. One link is enough on a handset.
        if (layout.some(item => item.side > 0)) return;
        kx = clip.left - 7;
        tx = clamp(kx, cx - 0.85 * r, cx);
        ty = cy + Math.sqrt(r * r - (tx - cx) ** 2);
        if (sy < ty + 4) return;
        layout.push({ node, side, d: `M${sx},${sy}H${kx}L${tx},${ty}`, x: tx, y: ty });
        return;
      }
      layout.push({ node, side, d: `M${sx},${sy} L${kx},${ky} L${tx},${ty}`, x: tx, y: ty });
    };
    for (const { group } of fleets.panes.values()) trace(group, -1);
    if (!brief.hidden && brief.dataset.page === 'planet') for (const n of [dossier.summary, ...dossier.sections.children]) trace(n, 1);
    const live = new Set(layout.map(item => item.node));
    for (const [node, line] of this.nodes)
      if (!live.has(node)) {
        line.g.remove();
        this.nodes.delete(node);
      }
    for (const { node, side, d, x, y } of layout) {
      let line = this.nodes.get(node);
      if (!line) {
        const g = svg('g'),
          p = svg('path'),
          dot = svg('circle');
        dot.setAttribute('r', '2');
        g.setAttribute('data-source', node.dataset.field || (side < 0 ? 'fleet-' + node.dataset.slot : 'details'));
        g.append(p, dot);
        this.root.append(g);
        line = { g, p, dot };
        this.nodes.set(node, line);
      }
      line.p.setAttribute('d', d);
      line.dot.setAttribute('cx', x);
      line.dot.setAttribute('cy', y);
    }
  }
  dispose() {
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    this.mutations.disconnect();
    this.s.brief.removeEventListener('scroll', this.schedule);
    document.fonts.removeEventListener('loadingdone', this.schedule);
    this.nodes.clear();
  }
}
