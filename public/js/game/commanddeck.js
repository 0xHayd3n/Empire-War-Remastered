import { commandWidgets } from './commandwidgets.js';
import { mountBattleTools } from './commandtools.js';
import { mountCommandContext } from './commandcontext.js';
import { readLayout } from './interfacelayout.js';
import { lineGlyph, mapAction, mapActionGlyph } from './battleline-actions.js';
import { battleLineMapName, diamondBezel, fitRadarInDiamond } from './battleline-map.js';
import { db } from '../gamedata.js';
import { mountRosterCarousel } from './battleline-carousel.js';
import { mountBattleHologram } from './battleline-hologram.js';
import { mountBattleObjectives } from './battleline-objectives.js';
import { markSupport, mountOrbitalSupport } from './battleline-support.js';
import { battleClock, mountDeploymentBank } from './battleline-deployment.js';
import { mountSelectionProfile } from './battleline-selection.js';
import { orderTile, positionPicker, utilityTile } from './battleline-orders.js';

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
    else if (!node.getAttribute('aria-label') && !node.title)
      node.dataset.deckLabel =
        id === 'b_special_weapon' ? (this.mode === 'land' ? 'Bombing run' : 'Special weapon') : id.replace(/_/g, ' ');
    node.style.setProperty('--deck-order', order);
    if (node.tagName !== 'BUTTON') {
      node.setAttribute('role', 'button');
      node.tabIndex = 0;
    }
    this.positionAction(rec);
  }
  positionAction(rec) {
    const position = this.items?.get(itemKey('hud', rec.id));
    const playback = ['b_play_pause_t', 'b_fast_forward_t'].includes(rec.id);
    const icon =
      this.layout.composition === 'battleline' && mapAction(rec.id) && position !== 'pin' && position !== 'strip'
        ? playback
          ? this.mapPlayback
          : this.cornerControls
        : null;
    const support =
      this.layout.composition === 'battleline' &&
      this.supportRack &&
      rec.id === 'b_special_weapon' &&
      position !== 'pin' &&
      position !== 'strip'
        ? this.supportRack
        : null;
    if (!support) this.clearSupport(rec);
    const inBank = this.layout.composition === 'battleline' && position !== 'pin' && position !== 'strip';
    const targetOrder = inBank && rec.id === 'c_button00' ? this.battleTools?.targetOrders : null;
    const teamPing = inBank && rec.id === 'b_special_weapon2' && !!this.utility;
    rec.node.toggleAttribute('data-deck-team-ping', teamPing);
    if (rec.id === 'b_retreat' && !icon) rec.node.removeAttribute('data-evacuation-risk');
    const positionOrder = this.positionOrders && inBank && ['c_button05', 'c_button04'].includes(rec.id);
    const reserveInRoster = this.layout.composition === 'battleline' && this.deployment && rec.id === 'b_reinforcement';
    const parked = reserveInRoster || (icon && (rec.id === 'b_droid_help_tactical' || rec.id === 'b_story_arc_t'));
    const row =
      parked || (icon && rec.id === 'b_camera_t' && this.quickDesk)
        ? this.cameraParking
        : icon
          ? icon
          : position === 'pin'
            ? this.pinned
            : position === 'strip'
              ? this.stripActions
              : positionOrder
                ? this.positionOrders
                : targetOrder || (teamPing && this.utility) || support || this.rows.get(rec.group || 'Mod commands');
    if (icon && !rec.glyph) rec.node.append((rec.glyph = mapActionGlyph(rec.node, rec.id)));
    if (!icon) this.clearMapAction(rec);
    const tile = this.layout.composition === 'battleline' && !icon && !support && !reserveInRoster;
    if (rec.orderGlyph && rec.teamPing !== teamPing) this.clearOrderTile(rec);
    rec.teamPing = teamPing;
    if (tile && !rec.orderGlyph) rec.orderGlyph = orderTile(rec.node, rec.id, teamPing);
    if (!tile) this.clearOrderTile(rec);
    if (support && !rec.supportPaint) rec.supportPaint = markSupport(rec.node, this.mode === 'land' ? 'bombing' : 'space');
    if ((rec.glyph || rec.orderGlyph || rec.supportPaint) && !rec.node.hasAttribute('aria-label')) {
      rec.iconLabel = true;
      rec.node.setAttribute('aria-label', rec.node.title || rec.node.dataset.swrTip || rec.node.dataset.deckLabel);
    } else if (!rec.glyph && !rec.orderGlyph && !rec.supportPaint && rec.iconLabel) {
      rec.node.removeAttribute('aria-label');
      rec.iconLabel = false;
    }
    if (rec.node.parentNode !== row) row.append(rec.node);
    if (rec.id === 'c_button00') this.battleTools?.syncTarget();
  }
  clearSupport(rec) {
    rec.supportPaint?.();
    rec.supportPaint = null;
  }
  attachOrbital(button, charge) {
    this.orbitalSupport = [button, charge];
    this.updateOrbitalMount();
  }
  updateOrbitalMount() {
    const mounted = this.supportRack && this.layout.composition === 'battleline' && this.orbitalSupport;
    if (mounted && !this.restoreOrbital) this.restoreOrbital = mountOrbitalSupport(...this.orbitalSupport, this.supportRack);
    else if (!mounted && this.restoreOrbital) {
      this.restoreOrbital();
      this.restoreOrbital = null;
    }
  }
  updatePositionCount() {
    if (this.positionCount)
      this.positionCount.textContent = this.positionOrders.querySelectorAll('[data-deck-action]:not([hidden])').length;
  }
  clearOrderTile(rec) {
    if (!rec.orderGlyph) return;
    rec.orderGlyph.remove();
    rec.orderGlyph = null;
    delete rec.node.dataset.orderTone;
    rec.node.style.removeProperty('--order-cell');
  }
  clearMapAction(rec) {
    if (!rec.glyph) return;
    rec.glyph.remove();
    rec.glyph = null;
  }
  refreshAbilityPlacement() {
    const enabled = this.layout.composition === 'battleline';
    this.context?.placeRosterGroups?.(enabled);
    this.context?.placeAbilities(enabled);
  }
  refreshItems() {
    if (!this.panel) return;
    this.items = readItems(this.mode);
    for (const rec of this.controls.values()) this.positionAction(rec);
    this.updatePositionCount();
    if (this.quickDesk) this.updateBattleTools();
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
      const document = this.bar.root.ownerDocument;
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
      if (this.mode !== 'galaxy') {
        const orders = this.rows.get('Orders'),
          banks = document.createElement('div'),
          utility = document.createElement('div');
        banks.className = 'deck-command-banks';
        utility.className = 'deck-utility-grid';
        utility.setAttribute('role', 'group');
        utility.setAttribute('aria-label', 'Tactical utilities');
        orders.classList.add('deck-order-grid');
        orders.before(banks);
        banks.append(utility, orders);
        this.utility = utility;
        this.stanceHost = document.createElement('div');
        this.stanceHost.className = 'deck-stance-host';
        this.banks = banks;
        if (this.bar.ui && this.bar.world) this.deployment = mountDeploymentBank(this.bar, banks, this.context.cards);
        const { picker, choices, count } = positionPicker(document);
        this.positionPicker = picker;
        this.positionOrders = choices;
        this.positionCount = count;
        utility.append(picker, this.stanceHost);
        const production = document.createElement('div');
        production.className = 'deck-production-host';
        // Park the optional summary while the live queue cards carry progress.
        production.hidden = true;
        banks.before(production);
        this.battleTools = mountBattleTools(body, utility, production);
        this.selectionProfile = mountSelectionProfile(this.bar, body);
      }
      this.widgets = commandWidgets(this.bar, this.mode, body, this.context.strip);
      this.bar.root.append(panel);
      if (this.mode !== 'galaxy') {
        this.radarFrame = document.createElement('div');
        this.radarFrame.className = 'deck-radar-frame';
        const label = document.createElement('span');
        label.className = 'deck-radar-label';
        label.textContent = 'Map';
        this.radarHeader = document.createElement('div');
        this.radarHeader.className = 'deck-radar-header';
        this.mapName = document.createElement('span');
        this.mapName.className = 'deck-slope-name';
        this.mapEra = document.createElement('span');
        this.mapEra.className = 'deck-slope-era';
        this.radarHeader.append(this.mapName, this.mapEra);
        const north = document.createElement('span');
        north.className = 'deck-radar-north';
        north.textContent = 'N';
        north.setAttribute('role', 'img');
        north.setAttribute('aria-label', 'Tactical north');
        this.radarBezel = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        this.radarBezel.classList.add('deck-bezel');
        this.radarBezel.setAttribute('aria-hidden', 'true');
        this.bezelPaths = new Map();
        for (const layer of ['layer-pod', 'playback-pod', 'planet-plate', 'era-plate', 'rim', 'seat']) {
          const path = document.createElementNS(this.radarBezel.namespaceURI, 'path');
          path.setAttribute('class', `deck-bezel-${layer}`);
          this.radarBezel.append(path);
          this.bezelPaths.set(layer, path);
        }
        this.radarFrame.append(this.radarBezel, label, this.radarHeader, north);
        this.bar.root.prepend(this.radarFrame);
        const toolbar = (cls, name) => {
          const node = document.createElement('div');
          node.className = cls;
          node.setAttribute('role', 'group');
          node.setAttribute('aria-label', name);
          node.onkeydown = panel.onkeydown;
          node.onkeyup = panel.onkeyup;
          this.bar.root.append(node);
          return node;
        };
        this.quickRail = document.createElement('section');
        this.quickRail.className = 'deck-quick-tools';
        this.quickRail.setAttribute('aria-label', 'Quick tactical tools');
        this.quickRail.hidden = true;
        this.context.strip.before(this.quickRail);
        this.mapControls = toolbar('deck-map-controls', 'Map and battle playback');
        this.mapTools = document.createElement('div');
        this.mapTools.className = 'deck-map-tools';
        this.mapPlayback = document.createElement('div');
        this.mapPlayback.className = 'deck-map-playback';
        this.mapControls.append(this.mapTools, this.mapPlayback);
        this.cameraParking = document.createElement('div');
        this.cameraParking.hidden = true;
        this.quickRail.after(this.cameraParking);
        this.cornerControls = toolbar('deck-corner-controls', 'Battle controls');
        this.hologram = mountBattleHologram(this.bar, this.context.strip, panel);
        this.carousel = mountRosterCarousel(this.context.cards);
        this.supportRack = toolbar('deck-support', 'Battle support abilities');
        summary.after(this.supportRack);
        this.objectives = mountBattleObjectives(this.bar);
        const clock = (this.clock = document.createElement('div'));
        clock.className = 'deck-battle-clock';
        clock.setAttribute('role', 'timer');
        clock.setAttribute('aria-label', 'Battle time');
        this.bar.root.append(clock);
        const resource = (key, name, path, dest) => {
          const row = document.createElement('div');
          row.dataset.resource = key;
          row.title = name;
          const label = document.createElement('span');
          label.className = 'deck-resource-name';
          label.textContent = name;
          row.append(lineGlyph(row, 'deck-resource-glyph', [path]), label);
          row.className = 'deck-resource-readout';
          dest.append(row);
          return row;
        };
        const titles = document.createElement('div');
        titles.className = 'deck-command-titles';
        for (const name of ['Orders', 'Utilities', 'Upgrades', 'Units']) {
          const label = document.createElement('span');
          label.className = 'deck-bank-label';
          label.dataset.bank = name.toLowerCase();
          label.setAttribute('aria-hidden', 'true');
          label.textContent = name;
          titles.append(label);
        }
        this.banks.prepend(titles);
        this.resources = {
          credits: resource('credits', 'Credits', 'm12 3 8 4v10l-8 4-8-4V7zm-3 6h6m-6 3h6m-6 3h6', titles),
          population: resource(
            'population',
            'Population',
            'M8 11a3 3 0 1 0 .01-6A3 3 0 0 0 8 11zm-5 8v-3l2-2h6l2 2v3zm13-14a3 3 0 0 1 0 6m0 3h3l2 2v3h-5',
            this.context.strip
          )
        };
        this.fitStack = new ResizeObserver(() => this.stackCommands());
        this.fitStack.observe(this.context.strip);
        this.fitStack.observe(this.quickRail);
        this.fitStack.observe(this.hologram.roster);
      }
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
    const flat = this.mode !== 'galaxy' && layout.composition === 'battleline';
    if (this.positionPicker) {
      const bank = flat ? this.rows.get('Orders') : this.utility;
      if (this.positionPicker.parentElement !== bank) bank.append(this.positionPicker);
    }
    if (flat !== this.panel.hasAttribute('data-flat')) {
      if (flat) this.compactDeckOpen = this.panel.open;
      this.panel.open = flat || this.compactDeckOpen;
      this.panel.toggleAttribute('data-flat', flat);
      if (flat) this.panel.setAttribute('aria-label', 'Tactical command');
      else this.panel.removeAttribute('aria-label');
    }
    if (this.positionPicker && !flat) this.positionPicker.open = false;
    this.hologram?.enable(flat);
    if (this.selectionProfile) (flat ? this.hologram.subjectStage : this.panel.querySelector('.deck-groups')).prepend(this.selectionProfile.node);
    if (this.quickRail) this.quickRail.hidden = !flat;
    this.objectives?.update(flat);
    this.widgets.update(layout);
    this.battleTools?.place(flat ? this.banks : null);
    this.updateBattleTools();
    this.refreshSelection();
    this.placeStances();
    for (const rec of this.controls.values()) this.positionAction(rec);
    this.updatePositionCount();
    this.updateOrbitalMount();
    this.refreshAbilityPlacement();
    this.placeTacticalPlan();
    this.resize();
  }
  syncReadouts(now = performance.now()) {
    if (!this.objectives || this.layout.composition !== 'battleline' || now < (this.nextObjectiveSync || 0)) return;
    this.nextObjectiveSync = now + 200;
    this.objectives.update(true);
    this.battleTools?.syncTarget();
    this.bar.bRetreat?.toggleAttribute('data-evacuation-risk', !!this.bar.game.retreatWarning?.());
    const game = this.bar.ui?.game || this.bar.game;
    const time = battleClock(game.world?.time);
    if (this.clock.textContent !== time) this.clock.textContent = time;
    if (this.bar.root.hasAttribute('data-diamond-radar')) {
      const name = battleLineMapName(db, game, this.bar.tPlanet?.textContent);
      const era = this.bar.tTech?.dataset.era;
      const period = era ? `Era ${era}` : this.bar.tTech?.textContent.trim() || '';
      if (name !== this.mapName.textContent) this.mapName.textContent = this.mapName.title = name;
      if (period !== this.mapEra.textContent) this.mapEra.textContent = this.mapEra.title = period;
    }
  }
  refreshSelection() {
    const line = this.layout.composition === 'battleline';
    this.context?.placeRosterGroups?.(line);
    if (line) this.hologram?.refreshSubject();
    else this.selectionProfile?.update(false);
    this.deployment?.update(line);
    this.carousel?.refresh();
  }
  setStances(node) {
    if (this.stances === node) return;
    this.restoreStances();
    this.stances = node;
    this.placeStances();
  }
  restoreStances() {
    if (!this.stanceHome) return;
    this.stanceHome.replaceWith(this.stances);
    this.stanceHome = null;
    this.resetStanceTiles?.forEach(reset => reset());
    this.resetStanceTiles = null;
  }
  placeStances() {
    if (this.layout.composition !== 'battleline' || !this.stanceHost) {
      this.restoreStances();
    } else if (this.stances?.isConnected && !this.stanceHome) {
      this.stanceHome = this.stances.ownerDocument.createComment('fleet stances position');
      this.stances.before(this.stanceHome);
      this.stanceHost.append(this.stances);
      this.resetStanceTiles = [...this.stances.querySelectorAll('button')].map((b, i) => utilityTile(b, ['hold', 'escort', 'screen'][i]));
    }
  }
  setTacticalPlan(plan) {
    if (this.tacticalPlan === plan) return;
    this.tacticalPlan?.place();
    this.tacticalPlan = plan;
    this.placeTacticalPlan();
  }
  placeTacticalPlan() {
    if (this.layout.composition === 'battleline') this.tacticalPlan?.place(this.mapPlayback, this.banks);
    else this.tacticalPlan?.place();
  }
  setBattleTools(nodes) {
    this.battleToolNodes = nodes.filter(Boolean);
    this.updateBattleTools();
  }
  updateBattleTools() {
    const nodes = this.layout.battleTools === 'dock' ? (this.battleToolNodes ?? []) : [];
    const desk = this.bar.ui?.tacticalDesk;
    const quick = this.quickRail && this.layout.composition === 'battleline' && nodes.includes(desk?.node) ? desk : null;
    if (quick !== this.quickDesk) {
      this.quickDesk?.setQuickRail(null);
      this.quickDesk = quick;
    }
    this.battleTools?.update(quick ? nodes.filter(n => n !== quick.node) : nodes);
    // Both tools use the bottom-right utility cell. When Team Ping is mounted,
    // move the waypoint editor into the existing Position disclosure instead.
    const placement = this.items?.get(itemKey('hud', 'b_special_weapon2'));
    const ping =
      placement !== 'pin' &&
      placement !== 'strip' &&
      this.bar.game.teamPingAvailable?.() &&
      [...this.controls.values()].some(rec => rec.id === 'b_special_weapon2');
    const waypointHost = ping ? this.positionOrders : undefined;
    quick?.setQuickRail(this.quickRail, this.mapTools, this.utility, this.cornerControls, waypointHost);
    if (this.positionPicker)
      this.positionPicker.querySelector('summary').dataset.deckCommandHelp =
        waypointHost && quick && this.mode === 'space'
          ? 'Stop current orders, guard a unit or location, or edit queued waypoints.'
          : 'Stop the current order, or guard a unit or location.';
    if (this.quickRail) this.quickRail.hidden = !this.hologram?.active;
    for (const rec of this.controls.values()) if (rec.id === 'b_camera_t' && rec.home) this.positionAction(rec);
  }
  revealReserves() {
    const section = this.widgets?.reserveSection();
    if (!section?.isConnected) return;
    if (this.panel.contains(section)) this.panel.open = true;
    section.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  stackCommands() {
    if (!this.panel || !this.context) return;
    const scale = this.bar.scale,
      offset = Number.parseFloat(this.context.strip.style.bottom) * scale || 8,
      base = offset + this.context.strip.offsetHeight,
      quickHeight = this.quickRail?.offsetHeight || 0;
    if (this.quickRail) this.quickRail.style.bottom = (base + 3) / scale + 'px';
    if (this.layout.dock !== 'bottom' || this.wideBattleLine) return;
    // A narrow screen uses the roster's column for both tools and commands.
    const roster = this.hologram?.roster;
    const signalTop = roster && !roster.hidden ? roster.ownerDocument.defaultView.innerHeight - roster.getBoundingClientRect().top : 0;
    this.panel.style.bottom =
      (Math.max(base + (quickHeight ? quickHeight + 3 : 0), signalTop) + (quickHeight || signalTop ? 4 : 0)) / scale + 'px';
  }
  resize() {
    if (!this.panel) return;
    const { root, scale: s } = this.bar,
      { innerWidth, innerHeight } = root.ownerDocument.defaultView,
      { dock, strip, radar: radarPosition } = this.layout,
      bottom = dock === 'bottom',
      left = dock !== 'right',
      edge = 8;
    const battleLine = this.layout.composition === 'battleline';
    root.toggleAttribute('data-battle-line', battleLine);
    // Fit the rotated native canvas to the bezel without cropping or stretching.
    // The tactical bearing is presentation-only; mounted map bounds stay intact.
    const radar = this.bar.rect(this.mode === 'galaxy' ? 'radar_galactic' : 'radar');
    const opposite = !!radar && radarPosition === 'opposite';
    const framed = !!radar && (radarPosition === 'dock' || (bottom && opposite));
    const mapOnRight = opposite && left;
    const diamond = framed && battleLine && this.mode !== 'galaxy';
    root.toggleAttribute('data-diamond-radar', diamond);
    const nativeWidth = radar ? radar.w * s : 0,
      nativeHeight = radar ? radar.h * s : 0;
    const baseMap = Math.min(252, Math.max(144, Math.max(nativeWidth, nativeHeight) + 58), innerWidth * 0.33, innerHeight * 0.42);
    const mapScale = diamond ? Math.max(0.5, Math.min(1.5, (innerWidth * 0.36 - 10) / baseMap, innerHeight * 0.43 / baseMap)) : 1;
    const mapWidth = diamond ? baseMap * mapScale : nativeWidth;
    const mapHeight = diamond ? mapWidth : nativeHeight;
    const bezel = diamond ? diamondBezel(mapHeight, this.mode === 'space', mapScale) : null;
    const mapPad = bezel?.gutter ?? 6;
    const chromeWidth = mapWidth + 2 * mapPad;
    const mapLift = bezel?.lift ?? 0;
    let chartWidth = mapWidth,
      chartHeight = mapHeight;
    if (diamond) {
      const { map, world } = this.bar.game;
      const spanX = this.mode === 'land' ? map?.playMax?.[0] - map?.playMin?.[0] : world?.max?.x - world?.min?.x;
      const spanY = this.mode === 'land' ? map?.playMax?.[1] - map?.playMin?.[1] : world?.max?.y - world?.min?.y;
      ({ width: chartWidth, height: chartHeight } = fitRadarInDiamond(mapWidth, spanX, spanY));
      root.style.setProperty('--deck-chart-width', chartWidth / s + 'px');
      root.style.setProperty('--deck-chart-height', chartHeight / s + 'px');
    }
    const defaultTop = Math.min(74, Math.round(64 * s) + 6);
    const top = battleLine ? Math.max(defaultTop, opposite && !framed ? 110 : 74) : defaultTop;
    const transform = `scale(${1 / s})`;
    root.toggleAttribute('data-tactical-dock', bottom);
    root.toggleAttribute('data-deck-radar', opposite || framed);
    root.toggleAttribute('data-deck-radar-framed', framed);
    const mapLeft = framed
      ? mapOnRight
        ? innerWidth - edge - chromeWidth
        : edge
      : opposite
        ? mapOnRight
          ? innerWidth - edge - mapWidth
          : edge
        : (radar?.x || 0) * s;
    const narrowHeader = battleLine && chromeWidth < (diamond ? 174 : 154);
    this.radarFrame?.classList.toggle('deck-radar-narrow', narrowHeader);
    this.context.placeBattleLine(battleLine && framed ? this.radarHeader : null, battleLine ? this.resources : null);
    if (framed) this.radarFrame.style.width = chromeWidth + 'px';
    const frameHeight = diamond
      ? mapHeight + mapLift
      : mapHeight + mapPad + (narrowHeader && framed ? Math.max(22, this.radarHeader.offsetHeight + 5) : 22);
    if (diamond) {
      this.radarFrame.style.setProperty('--deck-diamond-inset', mapLift + 'px');
      this.radarFrame.style.setProperty('--map-gutter', mapPad + 'px');
      this.radarFrame.style.setProperty('--deck-slope-label', bezel.captionLength + 'px');
      this.radarFrame.style.setProperty('--deck-caption-offset', bezel.captionOffset + 'px');
      this.radarFrame.style.setProperty('--deck-map-scale', mapScale);
      this.radarBezel.setAttribute('viewBox', `0 0 ${chromeWidth / mapScale} ${frameHeight / mapScale}`);
      for (const [layer, path] of this.bezelPaths) path.setAttribute('d', bezel.paths[layer]);
      for (const [key, value] of Object.entries({
        'rail-left-y': bezel.leftY,
        'rail-right-y': bezel.rightY,
        'rail-left': bezel.left,
        'rail-right': chromeWidth - bezel.right,
        'map-cell': bezel.cell,
        'map-thickness': bezel.thickness,
        'play-width': bezel.play,
        'speed-width': bezel.speed
      }))
        this.mapControls.style.setProperty(`--${key}`, `${value}px`);
    }
    if (battleLine && this.cornerControls) {
      const topEdge = (root.clientHeight || 330) - (innerHeight - edge) / s + 'px';
      Object.assign(this.cornerControls.style, { top: topEdge, left: edge / s + 'px', transform });
      const trackerTop = (root.clientHeight || 330) - (innerHeight - edge - 46) / s + 'px';
      Object.assign(this.objectives.node.style, { top: trackerTop, left: edge / s + 'px', transform });
      Object.assign(this.clock.style, { top: topEdge, left: innerWidth / 2 / s + 'px', transform: `${transform} translateX(-50%)` });
    }
    if (battleLine && this.mapControls) {
      const mapTop = framed
        ? innerHeight - edge - frameHeight
        : opposite
          ? top
          : radar
            ? innerHeight - (radar.y + radar.h) * s
            : innerHeight - 70;
      const mapRoom = framed ? chromeWidth : mapWidth;
      this.mapControls.classList.toggle('deck-map-tools-narrow', diamond ? mapHeight < 175 : mapRoom < 170);
      this.mapControls.toggleAttribute('data-map-right', mapOnRight);
      const railWidth = diamond ? chromeWidth : Math.min(Math.max(78, mapRoom), 170);
      const railX = mapOnRight ? mapLeft + mapRoom - railWidth : mapLeft;
      Object.assign(this.mapControls.style, {
        width: railWidth + 'px',
        left: Math.max(edge, Math.min(innerWidth - edge - railWidth, railX)) / s + 'px',
        bottom: (diamond ? edge + mapLift : innerHeight - mapTop + 4) / s + 'px',
        height: diamond ? mapHeight + 'px' : '',
        transform
      });
    }
    if (framed) {
      Object.assign(this.radarFrame.style, {
        height: frameHeight + 'px',
        left: mapLeft / s + 'px',
        bottom: edge / s + 'px',
        transform
      });
      root.style.setProperty('--deck-radar-x', (mapLeft + mapPad + (mapWidth - chartWidth) / 2) / s + 'px');
      root.style.setProperty('--deck-radar-y', (edge + (diamond ? mapLift + (mapHeight - chartHeight) / 2 : mapPad)) / s + 'px');
    } else if (opposite) {
      root.style.setProperty('--deck-radar-x', (mapOnRight ? (innerWidth - edge) / s - radar.w : edge / s) + 'px');
      root.style.setProperty('--deck-radar-y', (innerHeight - top) / s - radar.h + 'px');
    }

    // Reserve the lower radar footprint before fitting either panel. A radar
    // parked opposite an upper command deck does not use the lower edge.
    let lo = edge,
      hi = innerWidth - edge,
      adjacentOnLeft = true;
    if (framed) {
      if (mapOnRight) hi -= chromeWidth;
      else lo += chromeWidth;
      adjacentOnLeft = !mapOnRight;
    } else if (radar && !opposite) {
      const x0 = radar.x * s,
        x1 = (radar.x + radar.w) * s;
      adjacentOnLeft = x0 < innerWidth - x1;
      if (adjacentOnLeft) lo = Math.min(hi - 1, x1 + edge);
      else hi = Math.max(lo + 1, x0 - edge);
    }
    const wide = (this.wideBattleLine = battleLine && bottom && strip === 'adjacent' && framed && !mapOnRight && hi - lo >= 690);
    const room = bottom ? hi - lo : innerWidth - 2 * edge - (opposite ? mapWidth + edge : 0);
    const width = Math.max(1, Math.min(battleLine ? 384 : bottom ? 456 : 340, room));
    if (battleLine) {
      // Four utility rows and three order rows occupy the same physical height.
      // Width budget includes the panel padding, inter-bank gap and tile seams.
      const orders = Math.min(63, Math.max(12, Math.floor((width - 31) / 5.5)));
      const utility = (3 * orders - 3) / 4;
      this.panel.style.setProperty('--deck-fit-utility', utility + 'px');
      this.panel.style.setProperty('--deck-fit-order', orders + 'px');
    }
    const supportRoom = this.supportRack?.querySelector('.hb:not([hidden])') ? 72 : 0;
    const stripWidth = wide ? room - width - supportRoom : Math.max(1, Math.min(bottom && strip === 'adjacent' ? 456 : 600, hi - lo));
    const stripX = strip === 'left' || (strip === 'adjacent' && adjacentOnLeft) ? lo : hi - stripWidth;
    const x = wide
      ? hi - width
      : bottom
        ? strip === 'adjacent'
          ? stripX
          : adjacentOnLeft
            ? lo
            : hi - width
        : left
          ? edge
          : innerWidth - width - edge;
    root.toggleAttribute('data-battle-line-wide', wide);
    Object.assign(this.panel.style, {
      width: width + 'px',
      left: x / s + 'px',
      top: bottom ? 'auto' : (root.clientHeight || 330) - (innerHeight - top) / s + 'px',
      bottom: wide ? edge / s + 'px' : 'auto',
      transform
    });
    const bayEdge = battleLine ? edge + 28 : edge;
    const centered = battleLine && bottom && framed && strip === 'adjacent';
    const fitWidth = centered && !wide ? Math.min(width, stripWidth) : stripWidth;
    const bayX = !centered ? stripX : wide ? stripX + stripWidth / 2 : x + width / 2;
    const bayTransform = centered ? `${transform} translateX(-50%)` : transform;
    Object.assign(this.context.strip.style, {
      width: fitWidth + 'px',
      left: bayX / s + 'px',
      bottom: bayEdge / s + 'px',
      transform: bayTransform
    });
    root.toggleAttribute('data-centered-roster', centered);
    root.style.setProperty('--deck-signal-width', Math.min(610, fitWidth) + 'px');
    root.style.setProperty('--deck-free-width', fitWidth + 'px');
    // Restore the center of the rack when its viewport changes, not on every refresh.
    const rosterFit = battleLine ? `${innerWidth}:${innerHeight}:${fitWidth}:${this.context.strip.dataset.cardSize}` : '';
    if (rosterFit && rosterFit !== this.rosterFit) this.deployment?.centerRoster();
    this.rosterFit = rosterFit;
    this.carousel?.refresh();
    if (this.quickRail) Object.assign(this.quickRail.style, { width: fitWidth + 'px', left: bayX / s + 'px', transform: bayTransform });
    this.context.strip.style.setProperty('--deck-radar-height', (mapHeight || 160) + 'px');
    this.stackCommands();
  }
  restore() {
    if (!this.panel) return;
    for (const rec of this.controls.values()) {
      const { node, home } = rec;
      if (!home) continue;
      home.replaceWith(node);
      this.clearMapAction(rec);
      this.clearOrderTile(rec);
      this.clearSupport(rec);
      delete node.dataset.deckTeamPing;
      delete node.dataset.evacuationRisk;
      rec.teamPing = false;
      if (rec.iconLabel) node.removeAttribute('aria-label');
      rec.iconLabel = false;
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
    this.fitStack?.disconnect();
    this.tacticalPlan?.place();
    this.mapControls?.remove();
    this.cornerControls?.remove();
    this.fitStack = this.mapControls = this.mapPlayback = this.cornerControls = null;
    this.restoreStances();
    this.carousel?.restore();
    this.carousel = null;
    this.selectionProfile?.restore();
    this.deployment?.restore();
    this.deployment = null;
    this.selectionProfile = this.banks = this.stanceHost = this.positionOrders = this.positionPicker = this.positionCount = null;
    this.quickDesk?.setQuickRail(null);
    this.hologram?.restore();
    this.objectives?.restore();
    this.hologram = this.objectives = null;
    this.restoreOrbital?.();
    this.supportRack?.remove();
    this.restoreOrbital = this.supportRack = null;
    this.quickRail?.remove();
    this.cameraParking?.remove();
    this.quickDesk = this.quickRail = this.cameraParking = this.mapTools = this.utility = null;
    this.battleTools?.restore();
    this.battleTools = null;
    this.widgets.restore();
    this.context.placeAbilities(false);
    this.context.restore();
    this.radarFrame?.remove();
    this.clock?.remove();
    this.radarFrame =
      this.radarBezel =
      this.bezelPaths =
      this.radarHeader =
      this.resources =
      this.mapName =
      this.mapEra =
      this.clock =
        null;
    this.widgets = this.context = null;
    this.panel.remove();
    this.itemStyle.remove();
    this.panel = null;
    this.notifyDialogs();
    const root = this.bar.root;
    for (const attr of [
      'data-tactical-dock',
      'data-deck-radar',
      'data-deck-radar-framed',
      'data-diamond-radar',
      'data-battle-line',
      'data-battle-line-wide'
    ])
      root.removeAttribute(attr);
    this.rosterFit = '';
    root.removeAttribute('data-centered-roster');
    root.style.removeProperty('--deck-signal-width');
    root.style.removeProperty('--deck-free-width');
    root.style.removeProperty('--deck-radar-x');
    root.style.removeProperty('--deck-radar-y');
    root.style.removeProperty('--deck-chart-width');
    root.style.removeProperty('--deck-chart-height');
  }
}
