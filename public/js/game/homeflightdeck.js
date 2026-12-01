import { menuMotion } from './menumotion.js';

// Opt-in Home presentation. It owns disclosure only; the existing title action
// router owns entry to all modes, checkpoint lookup, and return from setup.
export function mountHomeFlightDeck(home, { button, tools, canContinue, prefetch }) {
  home.innerHTML = `<div class="fh-mast">
      <span class="fh-brand">Star Wars</span>
      <div class="title-tools fh-tools" role="group" aria-label="Menu tools"></div>
    </div>
    <div class="fh-identity">
      <h1>Empire at War <span>Remastered</span></h1>
    </div>
    <div class="fh-departures">
      <div class="fh-checkpoint" role="group" aria-label="Latest campaign checkpoint" hidden>
        <div class="fh-checkpoint-copy"><span>Last checkpoint</span><p id="fh-checkpoint-status" role="status"></p></div>
      </div>
      <header class="fh-departure-title"><span id="fh-departures-label">Flight deck</span></header>
      <div class="fh-gates" role="group" aria-labelledby="fh-departures-label"></div>
      <section class="fh-panel" id="fh-solo" aria-labelledby="fh-solo-button" hidden></section>
      <section class="fh-panel" id="fh-online" aria-labelledby="fh-online-button" hidden></section>
    </div>`;
  const $ = s => home.querySelector(s),
    gates = $('.fh-gates'),
    byId = new Map();
  $('.fh-tools').append(...tools);
  let current, checkpoint, motion;
  if (canContinue) {
    const bar = $('.fh-checkpoint');
    checkpoint = button(bar, 'CONTINUE', 'Continue Campaign');
    checkpoint.disabled = true;
    checkpoint.setAttribute('aria-describedby', 'fh-checkpoint-status');
    // The focus order mirrors the visual order on narrow screens.
    bar.prepend(checkpoint);
    bar.hidden = false;
  }
  function gate(id, label, purpose, lane) {
    const b = button(gates, id, ''),
      panel = lane && $('#fh-' + lane);
    b.className = 'fh-gate';
    b.innerHTML = `<span><strong>${label}</strong><small>${purpose}</small></span><i aria-hidden="true"></i>`;
    b.setAttribute('aria-label', label);
    if (panel) {
      b.id = panel.id + '-button';
      b.setAttribute('aria-controls', panel.id);
      b.setAttribute('aria-expanded', 'false');
      byId.set(id, { b, panel, lane });
    }
    return b;
  }
  const solo = gate('TITLE_PLAY', 'Solo', 'Campaigns and battles', 'solo');
  gate('TITLE_ONLINE', 'Multiplayer', 'Matchmaking and custom games', 'online');
  const workshop = gate('TITLE_WORKSHOP', 'Workshop', 'Mods and playsets');
  const painter = button($('.fh-departure-title'), 'TITLE_CUSTOMIZE', 'Army Painter');
  for (const b of [workshop, painter]) {
    b.addEventListener('focus', prefetch);
    b.addEventListener('pointerenter', prefetch);
  }
  function stop() {
    motion?.cancel();
    motion = null;
  }
  function close(restore = true) {
    if (!current) return false;
    stop();
    current.b.setAttribute('aria-expanded', 'false');
    current.panel.hidden = true;
    if (restore) current.b.focus();
    current = null;
    return true;
  }
  return {
    lane: () => current?.lane,
    close,
    toggle(id) {
      const next = byId.get(id);
      if (!next) return false;
      if (current === next) return close();
      close(false);
      current = next;
      next.b.setAttribute('aria-expanded', 'true');
      next.panel.hidden = false;
      if (!menuMotion.matches)
        motion = next.panel.animate?.([{ opacity: 0.7 }, { opacity: 1 }], { duration: 130, easing: 'ease-out' });
      (next.panel.querySelector('.fh-mode:not(:disabled)') || next.b).focus();
      return true;
    },
    populate(render) {
      for (const { panel, lane } of byId.values()) {
        const existing = document.activeElement;
        const id = panel.contains(existing) && existing.dataset.id;
        panel.replaceChildren();
        render(panel, lane);
        if (id) [...panel.querySelectorAll('button')].find(b => b.dataset.id === id)?.focus({ preventScroll: true });
      }
    },
    reset: stop,
    setCheckpoint(state, row) {
      if (!checkpoint) return;
      const ready = state === 'ready';
      if (!ready && document.activeElement === checkpoint) solo.focus();
      checkpoint.disabled = !ready;
      $('#fh-checkpoint-status').textContent = ready
        ? row.name || 'Latest Galactic Conquest checkpoint'
        : state === 'loading' ? 'Checking campaign saves…'
        : state === 'error' ? 'Campaign saves unavailable.'
        : 'No Galactic Conquest checkpoint yet.';
    }
  };
}
