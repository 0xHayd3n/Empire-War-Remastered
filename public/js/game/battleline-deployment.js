import { db } from '../gamedata.js';
import { reserveCards } from './reservecards.js';

export const rosterSocketCount = 10;
export const availableSockets = (occupied, room) => Math.max(0, Math.min(rosterSocketCount - occupied, Math.floor(room) || 0));
export function rosterBalance(occupied, reserve) {
  const vacancies = Math.max(0, rosterSocketCount - occupied);
  const left = Math.max(0, Math.min(vacancies - Number(reserve), Math.floor(vacancies / 2)));
  const right = Math.max(vacancies, Number(reserve)) - left;
  return { vacancies, left, right, spacer: right - left, odd: occupied % 2 === 1 };
}
export const battleClock = time => {
  const seconds = Math.max(0, Math.floor(time) || 0);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

// Retain types that were in this battle's reserve even after the last unit is spent.
// Vessel IDs stay separate from counts of ordinary units of the same type.
export function reserveInventory(history, live) {
  for (const card of live) history.set(card.key, card);
  const current = new Map(live.map(card => [card.key, card]));
  return [...history.values()].map(card => current.get(card.key) || { ...card, count: 0 });
}

export function mountDeploymentBank(bar, host, orders, cards) {
  const doc = host.ownerDocument,
    hud = bar.ui?.game || bar.game;
  const el = (tag, cls, text = '') => Object.assign(doc.createElement(tag), { className: cls, textContent: text });
  const node = el('section', 'deck-deployment');
  node.hidden = true;
  const header = el('header', 'deck-deployment-heading deck-utility-grid'),
    label = el('strong', ''),
    back = el('button', 'deck-deployment-back', 'Orders'),
    grid = el('div', 'deck-deployment-grid deck-order-grid');
  back.type = 'button';
  header.append(back, label);
  node.append(header, grid);
  orders.after(node);
  node.id = 'deck-deployment-bank';
  const reopen = el('button', 'deck-deployment-back deck-deployment-reopen', 'Build units');
  reopen.type = 'button';
  reopen.hidden = true;
  host.before(reopen);
  reopen.onclick = () => {
    if (!enabled || locked()) return;
    dismissedBuilder = null;
    openFallback = true;
    update(true);
    if (mode === 'production') back.focus({ preventScroll: true });
  };
  reopen.onkeydown = reopen.onkeyup = e => {
    if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
  };
  bar.root.style.setProperty('--deck-socket-count', rosterSocketCount);
  const sockets = Array.from({ length: rosterSocketCount }, (_, i) => {
    const socket = el('button', 'deck-roster-socket');
    socket.type = 'button';
    socket.dataset.socket = i;
    socket.tabIndex = -1;
    socket.disabled = true;
    socket.setAttribute('aria-hidden', 'true');
    socket.setAttribute('aria-label', `Call reinforcements in slot ${i + 1}`);
    socket.onclick = () => (reserveOpen ? close(true) : openReserves(socket));
    socket.onkeydown = socket.onkeyup = e => {
      if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
    };
    cards.append(socket);
    return socket;
  });
  const add = el('button', 'deck-roster-add', '+');
  add.type = 'button';
  add.title = 'Call reinforcements';
  add.setAttribute('aria-label', add.title);
  add.setAttribute('aria-expanded', 'false');
  add.setAttribute('aria-controls', node.id);
  add.addEventListener('keydown', e => {
    if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
  });
  add.addEventListener('keyup', e => e.stopPropagation());
  const history = (bar.battleReserveHistory ||= new Map()),
    controls = new Map(),
    readyTiles = new Map();
  let reserveOpen = false,
    openFallback = false,
    enabled = false,
    dismissedBuilder,
    currentBuilder,
    lastSelection,
    mode,
    previous,
    lastArrangement;
  const slides = new Map();
  const mountedCards = () => [
    ...cards.querySelectorAll(
      '.deck-card-slot:has(> .hslot.on:not(.build)), .hqueue[data-deck-queue], .deck-roster-ready, .deck-roster-add'
    )
  ];
  function centerRoster() {
    if (!enabled) return;
    const occupied = mountedCards().filter(n => n !== add && n.offsetParent === cards && n.offsetWidth > 0);
    const min = Math.min(...occupied.map(n => n.offsetLeft));
    const max = Math.max(...occupied.map(n => n.offsetLeft + n.offsetWidth));
    // Use the untransformed track center, not the slanted socket bounds or an
    // even/odd guess. Those paint extents can change as the carousel scrolls.
    const center = occupied.length ? (min + max) / 2 : cards.scrollWidth / 2;
    cards.scrollTo({ left: Math.max(0, center - cards.clientWidth / 2), behavior: 'instant' });
  }
  function rowsForReserve() {
    return reserveInventory(history, reserveCards(bar.player));
  }
  const room = () => bar.world.popRoom?.(bar.player) ?? bar.player.popCap - bar.player.pop;
  const reserveWhy = card => {
    const allowed = hud.reinforcementsEnabled?.[String(bar.player.factionName || '').toUpperCase()] !== false;
    if (!allowed) return 'Reinforcements unavailable';
    if (!card.count) return 'No units remaining';
    if (bar.reservePopulation(card.type) > room()) return 'Population cap reached';
    return '';
  };
  const locked = () => hud.over || hud.controlsLocked || hud.menus?.open || hud.endScreen || hud.cine?.on || hud.tacticalCinematics?.on;
  const key = card => card.key;
  function placeReserve(choice) {
    if (!enabled || locked() || bar.ui.placing) return;
    const live = rowsForReserve().find(c => c.key === choice.key);
    if (!live || reserveWhy(live)) return;
    reserveOpen = false;
    if (currentBuilder) dismissedBuilder = currentBuilder;
    bar.hideInfo();
    bar.ui.addPlacing(live.type, live.id);
    update(true);
  }
  function showTile(card, active) {
    const k = key(card);
    let tile = controls.get(k);
    if (!tile) {
      const button = el('button', 'deck-deployment-tile'),
        art = el('span', 'deck-deployment-art'),
        size = el('span', 'deck-deployment-count'),
        unit = el('span', 'deck-deployment-name');
      button.type = 'button';
      button.append(art, size, unit);
      bar.paintPortrait(art, card.type, null);
      tile = { button, art, size, unit, card };
      controls.set(k, tile);
      button.onmouseenter = button.onfocus = () => bar.tipOn('deckDeployment', tile.card.type, tile.card.builder, tile.card.detail || '');
      button.onmouseleave = button.onblur = () => bar.hideInfo();
      button.onclick = e => {
        const choice = tile.card;
        if (!enabled || locked() || bar.ui.placing) return;
        if (mode === 'reserve') {
          placeReserve(choice);
        } else if (mode === 'production') {
          if (choice.builder !== bar.ui.builder() || bar.world.cantBuild(choice.builder, choice.type, bar.player)) return;
          bar.orderProduction(choice.builder, choice.type, e, choice.padButton);
        }
      };
    }
    tile.card = card;
    const reason = card.reason || '',
      name = db.t(card.type.str('Text_ID')) || card.type.name.replaceAll('_', ' ');
    tile.button.disabled = !!reason;
    const caption = [name, card.detail, card.count != null ? `${card.count} remaining` : '', reason].filter(Boolean).join(' · ');
    if (tile.button.title !== caption) {
      tile.button.title = caption;
      tile.button.setAttribute('aria-label', caption);
    }
    const count = card.count != null ? String(card.count) : card.cost || '';
    if (tile.size.textContent !== count) tile.size.textContent = count;
    if (tile.unit.textContent !== name) tile.unit.textContent = name;
    active.add(k);
    return tile.button;
  }
  function close(restoreFocus = false) {
    if (mode === 'production') dismissedBuilder = currentBuilder;
    openFallback = reserveOpen = false;
    update(enabled);
    if (restoreFocus) {
      if (!reopen.hidden) reopen.focus({ preventScroll: true });
      else if (previous?.isConnected && !previous.disabled && previous.getClientRects().length) previous.focus({ preventScroll: true });
      else if (add.isConnected) add.focus({ preventScroll: true });
    }
  }
  function openReserves(opener = add) {
    if (!enabled || locked() || bar.ui.placing || !rowsForReserve().length) return false;
    reserveOpen = true;
    previous = opener;
    update(true);
    back.focus({ preventScroll: true });
    return true;
  }
  add.onclick = () => (reserveOpen ? close(true) : openReserves(add));
  back.onclick = () => close(true);
  const dismiss = e => {
    if ((mode || (reserveOpen && enabled)) && e.key === 'Escape' && !locked() && !bar.ui.placing) {
      e.preventDefault();
      e.stopImmediatePropagation();
      close(true);
    }
  };
  doc.defaultView.addEventListener('keydown', dismiss, true);
  for (const event of ['keydown', 'keyup'])
    node.addEventListener(event, e => {
      if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
    });
  function updateReady(reserves, limit) {
    const produced = bar.battleProductionReady;
    const shown = new Set();
    for (const card of reserves) {
      const count = Math.min(card.count, produced?.get(card.key) || 0);
      if (produced?.has(card.key)) {
        if (count) produced.set(card.key, count);
        else produced.delete(card.key);
      }
      if (!enabled || !count || shown.size >= limit) continue;
      shown.add(card.key);
      let entry = readyTiles.get(card.key);
      if (!entry) {
        const button = el('button', 'deck-roster-ready'),
          art = el('span', 'deck-deployment-art'),
          amount = el('span', 'deck-deployment-count');
        button.type = 'button';
        button.append(art, amount, el('span', 'deck-deployment-name', 'Deploy'));
        bar.paintPortrait(art, card.type, null, true, true);
        button.onclick = () => placeReserve(card);
        button.onmouseenter = button.onfocus = () => bar.tipOn('deckReady', card.type);
        button.onmouseleave = button.onblur = () => bar.hideInfo();
        button.onkeydown = button.onkeyup = e => {
          if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
        };
        sockets[0].before(button);
        entry = { button, art, amount };
        readyTiles.set(card.key, entry);
      }
      const name = db.t(card.type.str('Text_ID')) || card.type.name,
        why = reserveWhy(card);
      entry.button.disabled = !!why || locked() || !!bar.ui.placing;
      entry.button.title = `Deploy ${name} · ${count} ready${why ? ' · ' + why : ''}`;
      entry.button.setAttribute('aria-label', entry.button.title);
      entry.amount.textContent = count > 1 ? String(count) : '';
    }
    for (const [key, entry] of readyTiles)
      if (!shown.has(key)) {
        bar.portraits?.release(entry.art);
        entry.button.remove();
        readyTiles.delete(key);
      }
    return shown.size;
  }
  function update(on) {
    enabled = on;
    if (!on) openFallback = reserveOpen = false;
    const reserves = rowsForReserve();
    const motion = on && lastArrangement && !doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const capacity = room(),
      committed = bar.slots.filter(({ item }) => item?.unit).length + bar.queueSlots.filter(q => q.hasAttribute('data-deck-queue')).length;
    // A full portrait row scrolls rather than hiding access to the reserve bank.
    const total = committed + updateReady(reserves, Math.max(1, rosterSocketCount - committed - 1));
    const available = availableSockets(total, capacity);
    const showAdd = on && reserves.length > 0;
    const { vacancies, left, spacer, odd } = rosterBalance(total, showAdd);
    const arrangement = on ? `${total}:${showAdd}` : '';
    const recenter = arrangement !== lastArrangement;
    const before = motion && recenter ? new Map(mountedCards().map(n => [n, n.getBoundingClientRect().left])) : null;
    // Light vacancies from the occupied group outward, alternating flanks.
    const flankOrder = [
      ...sockets.slice(Number(showAdd), Number(showAdd) + left).reverse(),
      ...(showAdd ? [add] : []),
      ...sockets.slice(Number(showAdd) + left, vacancies)
    ];
    const inward = flankOrder.slice(0, left),
      outward = flankOrder.slice(left);
    const lit = new Set();
    for (let i = 0; lit.size < available && i < Math.max(inward.length, outward.length); i++) {
      if (outward[i]) lit.add(outward[i]);
      if (lit.size < available && inward[i]) lit.add(inward[i]);
    }
    for (const [i, slot] of sockets.entries()) {
      const hidden = !on || i >= vacancies || (showAdd && i === 0);
      if (slot.hidden !== hidden) slot.hidden = hidden;
      slot.toggleAttribute('data-leading', i - Number(showAdd) < left);
      const availableSlot = on && lit.has(slot);
      const canOpen = availableSlot && !hidden && showAdd && !locked() && !bar.ui.placing;
      slot.toggleAttribute('data-available', availableSlot);
      slot.disabled = !canOpen;
      slot.setAttribute('aria-hidden', String(!canOpen));
      slot.setAttribute('aria-expanded', String(canOpen && reserveOpen));
      if (canOpen) slot.setAttribute('aria-controls', node.id);
      else slot.removeAttribute('aria-controls');
    }
    if (showAdd && add.parentElement !== sockets[0].parentElement) sockets[0].before(add);
    else if (!showAdd) add.remove();
    add.toggleAttribute('data-available', showAdd && lit.has(add));
    add.setAttribute('aria-expanded', String(reserveOpen));
    if (recenter) {
      lastArrangement = arrangement;
      cards.toggleAttribute('data-balance-spacer', on && spacer > 0);
      bar.root.toggleAttribute('data-roster-odd', on && odd);
      for (const animation of slides.values()) animation.cancel();
      slides.clear();
      centerRoster();
      if (before)
        for (const n of mountedCards()) {
          if (!before.has(n)) continue;
          const dx = before.get(n) - n.getBoundingClientRect().left;
          if (Math.abs(dx) < 1 || Math.abs(dx) >= cards.clientWidth) continue;
          const animation = n.animate([{ translate: `${dx}px` }, { translate: '0px' }], {
            duration: 160,
            easing: 'cubic-bezier(.2,.7,.3,1)'
          });
          slides.set(n, animation);
          animation.onfinish = () => {
            if (slides.get(n) === animation) slides.delete(n);
          };
        }
    }
    const selected = bar.ui.selection.length === 1 ? bar.ui.selection[0] : null;
    const b = on && bar.barMode === 'build' ? bar.ui.builder() : null;
    if (b !== currentBuilder || selected !== lastSelection) {
      currentBuilder = b;
      lastSelection = selected;
      dismissedBuilder = null;
      openFallback = false;
    }
    const options = b ? bar.listedBuildOptions(b) : [];
    const build = b !== dismissedBuilder && (selected || openFallback) ? options : [];
    mode = !on || locked() || bar.ui.placing ? null : reserveOpen ? 'reserve' : build.length ? 'production' : null;
    node.hidden = !mode;
    reopen.hidden = !options.length || !!mode || !!locked() || !!bar.ui.placing;
    host.toggleAttribute('data-deployment-open', !!mode);
    bar.root.toggleAttribute('data-production-picker', on && !!b && (build.length > 0 || b === dismissedBuilder));
    if (bar.padMenu)
      bar.padMenu.root.toggleAttribute('data-battleline-production', on && !!b && (build.length > 0 || b === dismissedBuilder));
    const list =
      mode === 'reserve'
        ? reserves.map(card => ({ ...card, reason: reserveWhy(card) }))
        : mode === 'production'
          ? build.map((type, i) => ({
              key: type,
              type,
              builder: b,
              padButton: b === bar.menuPad() ? bar.comp('Build_' + i) || null : undefined,
              cost: bar.productionCost(type),
              reason: bar.world.cantBuild(b, type, bar.player)
            }))
          : [];
    const title = mode === 'reserve' ? 'Call reinforcements' : 'Build units';
    if (label.textContent !== title) label.textContent = title;
    const active = new Set();
    let next = grid.firstElementChild;
    for (const row of list) {
      const tile = showTile(row, active);
      if (next !== tile) grid.insertBefore(tile, next);
      next = tile.nextElementSibling;
    }
    for (const [id, tile] of controls)
      if (!active.has(id)) {
        if (tile.button.contains(doc.activeElement) && mode) back.focus({ preventScroll: true });
        bar.portraits?.release(tile.art);
        tile.button.remove();
        controls.delete(id);
      }
  }
  return {
    update,
    centerRoster,
    openReserves,
    close,
    get mode() {
      return mode;
    },
    restore() {
      update(false);
      doc.defaultView.removeEventListener('keydown', dismiss, true);
      bar.root.style.removeProperty('--deck-socket-count');
      for (const slot of sockets) slot.remove();
      reopen.remove();
      node.remove();
    }
  };
}
