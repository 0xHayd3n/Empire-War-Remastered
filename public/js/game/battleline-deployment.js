import { db } from '../gamedata.js';
import { reserveCards } from './reservecards.js';
import { isUpgradeType } from './sim.js';
import { landContactVisible } from './tactical-visibility.js';
import { lineGlyph } from './battleline-actions.js';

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

export function reserveInventory(history, live) {
  for (const card of live) history.set(card.key, card);
  const current = new Map(live.map(card => [card.key, card]));
  return [...history.values()].map(card => current.get(card.key) || { ...card, count: 0 });
}

const nameOf = type => db.t(type.str('Text_ID')) || type.name.replaceAll('_', ' ');

export const commandPanelMode = (buildOpen, hasSelection) => buildOpen ? 'build' : hasSelection ? 'command' : 'idle';

export function battleLineBank(name, grid) {
  const doc = grid.ownerDocument, frame = doc.createElement('div'), label = doc.createElement('div');
  frame.className = 'deck-bank';
  label.className = 'deck-bank-label';
  label.dataset.bank = name.toLowerCase();
  label.setAttribute('aria-hidden', 'true');
  label.textContent = name;
  frame.append(label, grid);
  return frame;
}

export function mountDeploymentBank(bar, host, cards) {
  const doc = host.ownerDocument, ui = bar.ui, hud = ui.game || bar.game;
  const el = (tag, cls, text = '') => Object.assign(doc.createElement(tag), { className: cls, textContent: text });
  const node = el('section', 'deck-build-section');
  node.id = 'battle-line-build';
  node.setAttribute('aria-label', 'Build');
  const opener = el('button', 'deck-roster-build');
  opener.type = 'button';
  opener.setAttribute('aria-controls', node.id);
  opener.append(lineGlyph(opener, 'deck-build-card-mark', [
    'M3 17h18m-15 0v-5l6-4 6 4v5M9 17v-4h6v4M4 20h16',
    'M12 2v5m-3-3h6M3 10V6h3m15 4V6h-3'
  ]), el('span', 'deck-deployment-name', 'Build'));
  opener.onkeydown = opener.onkeyup = e => {
    if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
  };
  opener.onclick = () => {
    if (!enabled || locked()) return;
    buildOpen = !buildOpen;
    update(true);
  };
  const header = el('header', 'deck-build-heading');
  const paging = el('span', 'deck-build-paging');
  const prev = el('button', '', '‹'), next = el('button', '', '›'), pageStatus = el('span', 'deck-build-page');
  prev.type = next.type = 'button';
  prev.setAttribute('aria-label', 'Previous build choices');
  next.setAttribute('aria-label', 'Next build choices');
  paging.append(prev, pageStatus, next);
  header.append(paging);
  const hint = el('span', 'deck-build-hint');
  const columns = el('div', 'deck-bank-pair');
  const upgrades = el('div', 'deck-bank-grid deck-build-upgrades');
  const units = el('div', 'deck-bank-grid deck-build-units');
  upgrades.setAttribute('role', 'group');
  upgrades.setAttribute('aria-label', 'Upgrades');
  units.setAttribute('role', 'group');
  units.setAttribute('aria-label', 'Units');
  const upgradeBank = battleLineBank('Upgrades', upgrades);
  const queue = el('div', 'deck-build-queue');
  upgradeBank.append(queue);
  columns.append(upgradeBank, battleLineBank('Units', units));
  node.append(columns, hint, header);
  host.append(node);
  cards.append(opener);
  const sockets = Array.from({ length: rosterSocketCount }, () => {
    const socket = el('span', 'deck-roster-socket');
    socket.setAttribute('aria-hidden', 'true');
    cards.append(socket);
    return socket;
  });
  const reserveTiles = new Map(), fieldTiles = new Map(), buildTiles = new Map(), queueHomes = new Map();
  let enabled = false, buildOpen = false, currentBuilder, page = 0, lastCount, buildCursor = null, buildFocus = null;
  const land = bar.game.land === true || hud.setup?.mode === 'land';
  const locked = () => hud.over || hud.controlsLocked || hud.menus?.open || hud.endScreen || hud.cine?.on || hud.tacticalCinematics?.on;
  const clear = (rows, active = new Set()) => {
    for (const [key, tile] of rows) if (!active.has(key)) {
      bar.portraits?.release(tile.art);
      if (tile.button === buildCursor) buildCursor = null;
      if (tile.button === buildFocus) buildFocus = null;
      tile.button.remove();
      rows.delete(key);
    }
  };
  function cardFace(style, type, object, activate) {
    const button = el('button', style), art = el('span', 'deck-deployment-art');
    const tile = { button, art };
    button.type = 'button';
    button.append(art);
    if (style !== 'deck-build-tile') {
      tile.amount = el('span', 'deck-deployment-count');
      tile.name = el('span', 'deck-deployment-name');
      button.append(tile.amount, tile.name);
    }
    button.onclick = activate;
    button.onkeydown = button.onkeyup = e => {
      if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
    };
    bar.paintPortrait(art, type, object, !isUpgradeType(type), true);
    return tile;
  }
  const owned = u => !u.dead && !u.gone && !u.scriptHidden && !u.netHidden && !u.isPad &&
    (land ? u.side === hud.me && u.members?.some(m => !m.dead && landContactVisible(hud.world, hud.me, m)) :
      u.player === bar.player && !u.hyper && ui.canSelect(u) && !u.isFighter);
  function updateField() {
    const represented = new Set(bar.slots.flatMap(({ item }) => item?.unit ? item.group || [item.unit] : []));
    const units = enabled ? [...(land ? bar.world.units : bar.world.selectables())].filter(owned) : [];
    const show = new Set();
    for (const u of units) {
      if (represented.has(u)) continue; // keep the native card's abilities, stack and health when selected
      show.add(u);
      let tile = fieldTiles.get(u);
      if (!tile) {
        tile = cardFace('deck-roster-field', u.type, u, e => {
          if (locked() || ui.placing || !owned(u)) return;
          buildOpen = false;
          ui.select([u], e.shiftKey || e.ctrlKey);
          ui.hudTimer = 0;
          update(true);
        });
        tile.name.textContent = nameOf(u.type);
        tile.button.title = `Select ${tile.name.textContent}`;
        tile.button.dataset.rosterId = String(u.id);
        tile.button.setAttribute('aria-label', tile.button.title);
        const firstReserve = reserveTiles.values().next().value?.button;
        (firstReserve || opener).before(tile.button);
        fieldTiles.set(u, tile);
      }
      const fraction = u.healthFrac;
      if (Number.isFinite(fraction)) tile.button.style.setProperty('--roster-field-health', `${Math.round(fraction * 100)}%`);
    }
    const focused = doc.activeElement;
    for (const [u, tile] of fieldTiles) if (focused === tile.button && !show.has(u)) {
      const slot = bar.slots.find(({ item }) => item?.unit === u || item?.group?.includes(u));
      if (slot?.el.tabIndex >= 0) slot.el.focus({ preventScroll: true });
      break;
    }
    clear(fieldTiles, show);
    return units.length;
  }
  const reserveWhy = card => {
    if (hud.reinforcementsEnabled?.[String(bar.player.factionName || '').toUpperCase()] === false) return 'Reinforcements unavailable';
    if (bar.reservePopulation(card.type) > (bar.world.popRoom?.(bar.player) ?? bar.player.popCap - bar.player.pop)) return 'Population cap reached';
    return '';
  };
  function updateReserves() {
    const live = enabled ? reserveCards(bar.player) : [], show = new Set();
    for (const card of live) {
      show.add(card.key);
      let tile = reserveTiles.get(card.key);
      if (!tile) {
        tile = cardFace('deck-roster-ready', card.type, null, () => {
          if (locked() || ui.placing?.receipt) return;
          const now = reserveCards(bar.player).find(row => row.key === card.key);
          if (now && !reserveWhy(now)) ui.addPlacing(now.type, now.id);
        });
        tile.name.textContent = nameOf(card.type);
        tile.button.dataset.reserveType = card.type.name;
        opener.before(tile.button);
        reserveTiles.set(card.key, tile);
      }
      const why = reserveWhy(card);
      tile.button.setAttribute('aria-disabled', String(!!why || !!locked() || !!ui.placing?.receipt));
      tile.button.title = `Deploy ${tile.name.textContent} · ${card.count} ready${card.detail ? ' · ' + card.detail : ''}${why ? ' · ' + why : ''}`;
      tile.button.setAttribute('aria-label', tile.button.title);
      tile.amount.textContent = card.count > 1 ? String(card.count) : '';
    }
    clear(reserveTiles, show);
    return show.size;
  }
  function shopChoices() {
    if (!enabled) return [];
    const b = ui.builder();
    if (b !== currentBuilder) { currentBuilder = b; page = 0; }
    if (!b || b.dead) return [];
    return bar.listedBuildOptions(b).map((type, index) => ({ type, builder: b, index }));
  }
  function updateBuild() {
    const list = shopChoices();
    // Page each bank at its own slot count: the same 2×4 and 4×3 as Commands.
    const groups = [
      { choices: list.filter(({ type }) => isUpgradeType(type)), slots: 8 },
      { choices: list.filter(({ type }) => !isUpgradeType(type)), slots: 12 }
    ];
    const pages = Math.max(1, ...groups.map(({ choices, slots }) => Math.ceil(choices.length / slots)));
    page = Math.min(page, pages - 1);
    paging.hidden = pages <= 1;
    pageStatus.textContent = `${page + 1}/${pages}`;
    prev.disabled = page <= 0;
    next.disabled = page + 1 >= pages;
    hint.hidden = !!list.length;
    hint.textContent = land ? 'Select a production building' : 'No production available';
    const show = new Set();
    for (const choice of groups.flatMap(({ choices, slots }) => choices.slice(page * slots, (page + 1) * slots))) {
      const { type, builder } = choice;
      show.add(type);
      let tile = buildTiles.get(type);
      if (!tile) {
        tile = cardFace('deck-build-tile', type, null, e => {
          const { builder, type, index } = tile.choice;
          if (!enabled || !buildOpen || locked() || ui.placing || builder !== ui.builder() || bar.world.cantBuild(builder, type, bar.player)) return;
          bar.orderProduction(builder, type, e, builder === bar.menuPad() ? bar.comp('Build_' + index) || null : undefined);
        });
        tile.button.onpointerenter = () => (buildCursor = tile.button);
        tile.button.onpointerleave = () => { if (buildCursor === tile.button) buildCursor = null; };
        tile.button.onfocus = () => (buildFocus = tile.button);
        tile.button.onblur = () => { if (buildFocus === tile.button) buildFocus = null; };
        tile.button.dataset.buildType = type.name;
        tile.button.toggleAttribute('data-research', isUpgradeType(type));
        tile.label = nameOf(type);
        (isUpgradeType(type) ? upgrades : units).append(tile.button);
        buildTiles.set(type, tile);
      }
      tile.choice = choice;
      const reason = bar.world.cantBuild(builder, type, bar.player) || '';
      tile.button.setAttribute('aria-disabled', String(!!reason || !!locked() || !!ui.placing));
      const label = `${isUpgradeType(type) ? 'Research' : 'Build'} ${tile.label} · ${bar.productionCost(type)} credits${reason ? ' · ' + reason : ''}`;
      tile.button.setAttribute('aria-label', label);
      const key = `${type.name}|${builder.id}|${reason}`;
      if (tile.tip?.key !== key) tile.tip = { id: tile.button, key, show: () => bar.showInfo(type, { builder, compactBuild: true }) };
    }
    clear(buildTiles, show);
  }
  prev.onclick = () => { page--; updateBuild(); if (prev.disabled) next.focus(); };
  next.onclick = () => { page++; updateBuild(); if (next.disabled) prev.focus(); };
  const escape = e => {
    if (e.key !== 'Escape' || !enabled || !buildOpen || locked() || ui.placing || e.defaultPrevented) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    buildOpen = false;
    update(true);
    opener.focus({ preventScroll: true });
  };
  doc.defaultView.addEventListener('keydown', escape, true);
  for (const event of ['keydown', 'keyup']) node.addEventListener(event, e => {
    if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
  });
  // Queue controls remain the native cancellation targets; only research moves
  // into Build. Slots retain a home so Compact and the authored UI restore.
  function placeResearch() {
    for (const n of bar.queueSlots) {
      const go = enabled && n._item && isUpgradeType(n._item.it.type);
      if (go && !queueHomes.has(n) && n.parentNode) {
        const home = doc.createComment('research queue home');
        n.before(home);
        queueHomes.set(n, home);
        queue.append(n);
      } else if (!go && queueHomes.has(n)) {
        queueHomes.get(n).replaceWith(n);
        queueHomes.delete(n);
      }
    }
    queue.hidden = !queue.childElementCount;
  }
  function centerRoster() {
    if (!enabled) return;
    // With spare sockets on both ends, start on the occupied center rather
    // than letting leading placeholders push Build out of the viewport.
    cards.scrollLeft = Math.max(0, (cards.scrollWidth - cards.clientWidth) / 2);
  }
  function update(on) {
    enabled = on;
    if (!on) buildOpen = false;
    const mode = commandPanelMode(buildOpen, !!ui.mine().length || ui.selection.some(u => u.isPad && !u.dead));
    if (on) bar.root.dataset.deckCommandMode = mode;
    else delete bar.root.dataset.deckCommandMode;
    node.hidden = !on || mode !== 'build';
    opener.hidden = !on;
    opener.setAttribute('aria-expanded', String(on && buildOpen));
    placeResearch();
    const total = Number(on) + updateField() + updateReserves() + bar.queueSlots.filter(n => n.hasAttribute('data-deck-queue') && !queueHomes.has(n)).length;
    const vacancies = Math.max(0, rosterSocketCount - total);
    for (let i = 0; i < sockets.length; i++) {
      sockets[i].hidden = !on || i >= vacancies;
      sockets[i].toggleAttribute('data-leading', i < Math.floor(vacancies / 2));
    }
    if (lastCount === undefined && on) centerRoster();
    lastCount = on ? total : undefined;
    if (on && buildOpen) updateBuild();
    else if (!on) {
      clear(buildTiles);
      currentBuilder = null;
      page = 0;
    }
    if (bar.padMenu) bar.padMenu.root.toggleAttribute('data-battleline-production', on);
  }
  return {
    update,
    centerRoster,
    tip() {
      const button = buildCursor || (buildFocus?.matches(':focus-visible') && buildFocus);
      return buildOpen && button?.getClientRects().length ? [...buildTiles.values()].find(tile => tile.button === button)?.tip : null;
    },
    openReserves() {
      const first = reserveTiles.values().next().value?.button;
      if (!enabled || !first || locked() || ui.placing) return false;
      first.focus({ preventScroll: true });
      first.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return true;
    },
    restore() {
      update(false);
      doc.defaultView.removeEventListener('keydown', escape, true);
      opener.remove();
      for (const slot of sockets) slot.remove();
      node.remove();
    }
  };
}
