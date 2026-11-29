import { commandWidgets } from './commandwidgets.js';
import { mountCommandContext } from './commandcontext.js';
import { readLayout } from './interfacelayout.js';

import { deckBindings, deckGroups } from './deckbindings.js';
import { itemKey, readItems, markedControlsCSS } from './interfaceitems.js';

export class CommandDeck {
  constructor(bar, mode) {
    this.bar = bar;
    this.mode = mode;
    this.controls = new Map();
    for (const node of bar.root.querySelectorAll(':scope > .hb[data-component]')) {
      const id = node.dataset.component.toLowerCase();
      if (deckBindings.has(id) && bar.rect(id)) this.register(node, id);
    }
    this.apply(readLayout(mode));
  }
  // ScriptUI registers only hit-testable controls from its main shell, not modal dialogs.
  register(node, id) {
    id = id.toLowerCase();
    const rec = { node, id, ...deckBindings.get(id) };
    this.controls.set(node, rec);
    if (this.panel) this.move(rec);
  }
  move(rec) {
    const { node, id, order = 0 } = rec;
    if (rec.home || !node.parentNode) return;
    rec.home = document.createComment('command position');
    node.before(rec.home);
    rec.role = node.getAttribute('role');
    rec.tab = node.getAttribute('tabindex');
    node.dataset.deckAction = '';
    // The full localized tooltip remains on the button. Unknown commands use their
    // live accessible name (ScriptUI updates it when the mission changes the text).
    if (rec.label) node.dataset.deckLabel = rec.label;
    else if (!node.getAttribute('aria-label') && !node.title) node.dataset.deckLabel = id.replace(/_/g, ' ');
    node.style.setProperty('--deck-order', order);
    if (node.tagName !== 'BUTTON') {
      node.setAttribute('role', 'button');
      node.tabIndex = 0;
    }
    this.positionAction(rec);
  }
  positionAction(rec) {
    const position = this.items?.get(itemKey('hud', rec.id));
    const row = position === 'pin' ? this.pinned : position === 'strip' ? this.stripActions : this.rows.get(rec.group || 'Mod commands');
    if (rec.node.parentNode !== row) row.append(rec.node);
  }
  refreshItems() {
    if (!this.panel) return;
    this.items = readItems(this.mode);
    for (const rec of this.controls.values()) this.positionAction(rec);
    this.itemStyle.textContent = markedControlsCSS(this.items);
    this.notifyDialogs();
  }
  notifyDialogs() {
    if (this.bar.root.ownerDocument === document) window.dispatchEvent(new Event('swr-refit-dialogs'));
  }
  apply(layout) {
    this.layout = { ...layout };
    if (layout.presentation !== 'shared') {
      this.restore();
      return;
    }
    if (!this.panel) {
      const panel = (this.panel = document.createElement('details'));
      panel.className = 'shared-command-deck';
      panel.dataset.mode = this.mode;
      panel.open = true;
      const summary = document.createElement('summary');
      summary.textContent = 'Commands';
      panel.append(summary);
      const body = document.createElement('div');
      body.className = 'deck-groups';
      this.rows = new Map();
      this.pinned = document.createElement('div');
      this.pinned.className = 'deck-pinned';
      this.pinned.setAttribute('role', 'group');
      this.pinned.setAttribute('aria-label', 'Pinned commands');
      body.append(this.pinned);
      for (const group of [...deckGroups, 'Mod commands']) {
        const row = document.createElement('div');
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', group);
        body.append(row);
        this.rows.set(group, row);
      }
      panel.append(body);
      // Keep the original event target: native click, script, hotkey, disabled and net
      // paths stay owned by the existing bar. Don't also issue a gameplay Space order.
      panel.onkeydown = e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.stopPropagation();
        if (e.target.matches('[data-deck-action]:not(button)')) {
          e.preventDefault();
          if (!e.repeat) e.target.click();
        }
      };
      panel.onkeyup = e => {
        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
      };
      this.context = mountCommandContext(this.bar);
      this.stripActions = document.createElement('div');
      this.stripActions.className = 'deck-shortcuts';
      this.stripActions.setAttribute('role', 'group');
      this.stripActions.setAttribute('aria-label', 'Selected shortcuts');
      this.stripActions.onkeydown = panel.onkeydown;
      this.stripActions.onkeyup = panel.onkeyup;
      this.context.strip.prepend(this.stripActions);
      this.widgets = commandWidgets(this.bar, this.mode, body, this.context.strip);
      this.bar.root.append(panel);
      this.itemStyle = document.createElement('style');
      this.bar.root.ownerDocument.head.append(this.itemStyle);
      for (const rec of this.controls.values()) this.move(rec);
      this.refreshItems();
    }
    Object.assign(this.panel.dataset, { spacing: layout.spacing, artwork: layout.artwork, cardSize: layout.cardSize });
    Object.assign(this.context.strip.dataset, { spacing: layout.spacing, artwork: layout.artwork, cardSize: layout.cardSize });
    if (this.mode === 'galaxy') {
      const row = this.rows.get('Mod commands'),
        main = this.rows.get('Command');
      if (layout.priority === 'mod') this.pinned.after(row);
      else if (main.nextElementSibling !== row) main.after(row);
    }
    this.widgets.update(layout);
    this.resize();
  }
  revealReserves() {
    const section = this.widgets?.reserveSection();
    if (!section?.isConnected) return;
    if (this.panel.contains(section)) this.panel.open = true;
    section.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  resize() {
    if (!this.panel) return;
    const { root, scale: s } = this.bar,
      { innerWidth, innerHeight } = root.ownerDocument.defaultView,
      left = this.layout.dock === 'left';
    // Keep the native minimap's size (and therefore its world-space hit testing).
    const radar = this.bar.rect(this.mode === 'galaxy' ? 'radar_galactic' : 'radar');
    const relocate = this.layout.radar === 'opposite' && radar;
    const width = Math.max(1, Math.min(340, innerWidth - 16 - (relocate ? radar.w * s + 8 : 0)));
    const top = Math.min(74, Math.round(64 * s) + 6);
    const rootHeight = this.bar.root.clientHeight || 330;
    Object.assign(this.panel.style, {
      width: width + 'px',
      left: (left ? 8 : innerWidth - width - 8) / s + 'px',
      top: rootHeight - (innerHeight - top) / s + 'px',
      transform: `scale(${1 / s})`
    });
    // Reserve the authored radar footprint while it is still on the lower edge.
    // Choose the larger free interval instead of placing the strip over its input surface.
    let lo = 8,
      hi = innerWidth - 8;
    if (radar && !relocate) {
      const x0 = radar.x * s,
        x1 = (radar.x + radar.w) * s;
      if (x0 < innerWidth - x1) lo = Math.min(hi - 1, x1 + 8);
      else hi = Math.max(lo + 1, x0 - 8);
    }
    const stripWidth = Math.min(600, hi - lo);
    Object.assign(this.context.strip.style, {
      width: stripWidth + 'px',
      left: (this.layout.strip === 'left' ? lo : hi - stripWidth) / s + 'px',
      bottom: 8 / s + 'px',
      transform: `scale(${1 / s})`
    });
    root.toggleAttribute('data-deck-radar', !!relocate);
    if (relocate) {
      root.style.setProperty('--deck-radar-x', (left ? (innerWidth - 8) / s - radar.w : 8 / s) + 'px');
      root.style.setProperty('--deck-radar-y', (innerHeight - top) / s - radar.h + 'px');
    }
  }
  restore() {
    if (!this.panel) return;
    for (const rec of this.controls.values()) {
      const { node, home } = rec;
      if (!home) continue;
      home.replaceWith(node);
      rec.home = null;
      for (const [attr, value] of [
        ['role', rec.role],
        ['tabindex', rec.tab]
      ])
        if (value === null) node.removeAttribute(attr);
        else node.setAttribute(attr, value);
      delete node.dataset.deckAction;
      delete node.dataset.deckLabel;
      node.style.removeProperty('--deck-order');
    }
    this.widgets.restore();
    this.context.restore();
    this.widgets = this.context = null;
    this.panel.remove();
    this.itemStyle.remove();
    this.panel = null;
    this.notifyDialogs();
    const root = this.bar.root;
    root.removeAttribute('data-deck-radar');
    root.style.removeProperty('--deck-radar-x');
    root.style.removeProperty('--deck-radar-y');
  }
}
