// Battle line roster carousel pose. This module only authors the inline
// --carousel-transform custom property (and a marker attribute) on cards that
// are already mounted in the deck. Layout, card identity, selection, focus,
// tooltips and input handlers stay with commandcontext, the roster groups and
// the live slots.
//
// The pose is scroll-driven only: every update is scheduled from a single rAF
// after a scroll (or an explicit refresh), never from a transition, timer or
// animation loop. Nothing here needs a reduced-motion branch because the cards
// only move while the player is scrolling them, and the CSS contract below has
// no transition.

const EDGE = (12 * Math.PI) / 180;
const CAMERA = 1350;

const round = (n, digits = 3) => {
  const factor = 10 ** digits;
  return Math.round(n * factor) / factor || 0;
};
const px = n => round(n, 2);
const deg = n => round(n, 2);

// Pure, native-offset geometry: `ratio` is the card centre's signed offset from
// the centre of the visible deck viewport, where -1 is the left half-width and
// 1 is the right half-width. Positive ratio means the card sits to the right.
//
// Each card is tangent to a vertical cylinder: x = R sin(theta).
// Receding ends roll away in depth, not sideways across the next lane. A
// card-local perspective centers projection on its own lane, so scrolling
// does not change layout width or push neighbors under each other.
export function carouselPose(ratio, width = 0, half = 0) {
  const r = Number.isFinite(ratio) ? Math.max(-1, Math.min(1, ratio)) : 0;
  const tangent = Math.asin(r * Math.sin(EDGE));
  const yaw = (tangent * 180) / Math.PI;
  const radius = Math.max(0, half) / Math.sin(EDGE);
  const depth = -radius * (1 - Math.cos(tangent));
  // Clamp the near edge inside its untransformed half-width. This handles
  // narrow viewports where local perspective would otherwise widen it.
  const scale = CAMERA / (CAMERA + (Math.max(0, width) / 2) * Math.abs(Math.sin(tangent)));
  return {
    yaw,
    depth,
    scale,
    transform: `perspective(${CAMERA}px) translate3d(0, 0, ${px(depth * 0.32)}px) rotateY(${deg(yaw)}deg) scale(${round(scale, 4)})`
  };
}

const TARGETS = '.deck-card-slot, .hqueue[data-deck-queue], .deck-roster-field, .deck-roster-ready, .deck-roster-build, .deck-roster-socket';

export function mountRosterCarousel(cards) {
  if (!cards?.querySelectorAll) return { refresh() {}, restore() {} };

  const doc = cards.ownerDocument;
  const win = doc.defaultView;
  const request = win?.requestAnimationFrame?.bind(win) || (cb => win.setTimeout(cb, 16));
  const cancel = win?.cancelAnimationFrame?.bind(win) || (id => win.clearTimeout(id));
  const poses = new Map(); // element -> last authored transform
  const ownedAttr = new WeakSet();
  let frame = 0;
  let restored = false;

  const activeSlot = el => el.querySelector(':scope > .hslot.on:not(.build)');

  function targets() {
    const found = [];
    for (const el of cards.querySelectorAll(TARGETS)) {
      if (el.classList.contains('deck-card-slot') && !activeSlot(el)) continue;
      if (el.classList.contains('deck-roster-socket') && el.hidden) continue;
      found.push(el);
    }
    return found;
  }

  // The wrapper can still be display:contents before the carousel layout CSS
  // lands, so measure its live card instead. Offsets keep their own transform
  // out of the measurement (unlike getBoundingClientRect).
  function measure(el) {
    let node = el;
    if (!node.offsetWidth && el.classList.contains('deck-card-slot')) {
      const card = activeSlot(el);
      if (card) node = card;
    }
    let x = 0;
    let ancestor = node;
    for (let guard = 0; ancestor && ancestor !== cards && guard < 32; guard++) {
      x += ancestor.offsetLeft;
      ancestor = ancestor.offsetParent;
    }
    if (ancestor !== cards) {
      // Defensive fallback if a future positioned wrapper appears between the
      // card and the deck. This only runs when the offset chain is broken.
      const deck = cards.getBoundingClientRect();
      const rect = node.getBoundingClientRect();
      return { width: node.offsetWidth, center: rect.left - deck.left + cards.scrollLeft + rect.width / 2 };
    }
    return { width: node.offsetWidth, center: x + node.offsetWidth / 2 };
  }

  function clear(el) {
    el.style.removeProperty('--carousel-transform');
    if (ownedAttr.has(el)) {
      el.removeAttribute('data-carousel-slot');
      ownedAttr.delete(el);
    }
    poses.delete(el);
  }

  function apply() {
    if (restored) return;
    const viewport = cards.clientWidth;
    const half = Math.max(1, viewport / 2);
    const center = cards.scrollLeft + half;
    const seen = new Set();

    for (const el of targets()) {
      const slot = activeSlot(el);
      const visible = el.getClientRects().length > 0 || (slot?.getClientRects().length || 0) > 0;
      if (!el.isConnected || el.hidden || !visible) {
        clear(el);
        continue;
      }
      seen.add(el);
      const { width, center: cardCenter } = measure(el);
      const ratio = Math.max(-1, Math.min(1, (cardCenter - center) / half));
      const transform = carouselPose(ratio, width, half).transform;
      if (poses.get(el) === transform && el.style.getPropertyValue('--carousel-transform') === transform) continue;
      poses.set(el, transform);
      if (!el.hasAttribute('data-carousel-slot')) {
        el.setAttribute('data-carousel-slot', '');
        ownedAttr.add(el);
      }
      el.style.setProperty('--carousel-transform', transform);
    }

    for (const el of [...poses.keys()]) if (!seen.has(el)) clear(el);
  }

  function refresh() {
    if (restored || frame) return;
    frame = request(() => {
      frame = 0;
      apply();
    });
  }

  // Keep overflow reachable with a normal mouse now that the browser
  // scrollbar is hidden. Trackpad horizontal scrolling and tab focus stay native.
  function scrollRoster(e) {
    if (e.ctrlKey || e.shiftKey || e.deltaX || !e.deltaY || cards.scrollWidth <= cards.clientWidth ||
        e.target.closest?.('.deck-ship-picker')) return;
    e.preventDefault();
    cards.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? cards.clientWidth : 1);
  }
  cards.addEventListener('wheel', scrollRoster, { passive: false });
  cards.addEventListener('scroll', refresh, { passive: true });
  refresh();

  return {
    refresh,
    restore() {
      if (restored) return;
      restored = true;
      cards.removeEventListener('scroll', refresh);
      cards.removeEventListener('wheel', scrollRoster);
      if (frame) cancel(frame);
      frame = 0;
      for (const el of [...poses.keys()]) clear(el);
    }
  };
}
