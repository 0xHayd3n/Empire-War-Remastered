import { FAST_FORWARD } from './galacticspeed.js';
import * as THREE from 'three';
import { reserveCards, reserveSignature, wireReserveCard } from './reservecards.js';
import { db, selectionBoxColors } from '../gamedata.js';
import {mountElementGeometry} from './elementgeometry.js';
import { NativeHudLayout } from './nativehudlayout.js';
import { getModelData, buildModel } from '../model.js';
import { BeaconView } from './beacons.js';
import { iconUrl, iconCanvasRect, visibleIconRect, iconAtlas, iconOpaque } from '../icons.js';
import { nativeAbilityIcon } from './nativeabilityicons.js';
import { loadTextureCanvas } from '../dds.js';
import { buildCost, buildTime, isUpgradeType, isSquadronType, isCompanyType, companySpaceUnits, spacePop, reinforcePop, hiddenInJump, directState } from './sim.js';
import { ids } from './commands.js';
import { CommandBar, battlePortraitUrl } from './hud.js';
import { pressed, held, groupKey, withKey, bothButtonsRotate, keysOf, keyName, mouseBind, scrollScale } from './keybinds.js';
import { viewOptions as prefs, tacticalWheel, showUnitVitals } from './viewpreferences.js';
import { edgeCursor, panAxis } from './edge-scroll.js';

// A mission script's `Hide()` writes `scriptHidden` on the units (and on the entity it names);
// the scene already honours it, so the HUD and hit testing must not offer them either.
const hiddenFromPlay = s =>
  !!s.scriptHidden || (!!s.isSquad && s.fighters.length > 0 && s.fighters.every(f => f.scriptHidden));

const ORDER_KEYS = [
  ['ATTACK_MOVE', 'attackmove'],
  ['MOVE', 'move'],
  ['ATTACK', 'attack'],
  ['GUARD', 'guard'],
  ['WAYPOINT', 'waypoint']
];
import { Pointers, tacticalPointer } from './pointers.js';
import { Radar } from './radar.js';
import { DoubleClick } from './doubleclick.js';
import { showHand, formation, slotAt, stretched, laidOut, WHEEL_TURN } from './placehand.js';
import { ArcView } from './directview.js';
import { ChaseView } from './chaseview.js';
import { TrackCam, TRACK_LOOK } from './trackcam.js';
import { playerSpecial, specialTargets } from './superweapon.js';
import { spaceBarWidth } from './healthbars.js';
import { SpaceShowcase } from './space-showcase.js';
import { recoveryCarrier } from './tactical-support.js';
import { priorities } from './hardpoint-priority.js';
import { ReserveBudget } from './reserve-budget.js';
import { TacticalDesk, localTactical } from './tactical-desk.js';
import { movePaceAt, movePaceText, stationaryMove } from './space-move-pace.js';
import { towingPair, carrier, interceptor, damageControlTarget, zoneRadius } from './space-doctrine.js';
import { SpaceOrders } from './space-orders.js';
import { SpaceCommandFeedback, SpaceFleetPanel } from './space-fleet-commands.js';
import { FleetStances } from './fleet-stances.js';
import { AbilityGroupPanel } from './group-abilities.js';
import { TacticalPlan } from './tactical-plan.js';
import { LastKnownContacts } from './last-known-contacts.js';
import { spaceContactVisible } from './tactical-visibility.js';
import { SpaceOverview, SpaceFormation, SpaceProduction, formationOrders, drawFormationPlan } from './space-command-view.js';
// game and mod text goes into markup escaped, so a unit name can't carry HTML
const html = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const $ = id => document.getElementById(id);
const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
import { fallbackPortrait, markPortrait, paintPortraitBadge } from './portraitbadge.js';
import { BattleUnitBadges, battleLineMarkers, remasteredUnitBadges, unitBadgeTop } from './battle-unit-badge.js';
import { diamondRadar, radarFractions, tacticalBearing } from './battleline-map.js';
import { selectionSpeaker, selectionVoiceName } from './selection-voice.js';

const NO_ARCS = [];
const TURN_DRAG = 0.005;

function iconFor(type) {
  let name = type.str('Icon_Name');
  if (!name)
    for (const k of ['Squadron_Units', 'Company_Units']) {
      const t = db.type(type.list(k)[0]);
      if (t) {
        name = t.str('Icon_Name');
        break;
      }
    }
  return iconUrl(name);
}

const heroTypes = new WeakMap();
const heroType = t => {
  if (!t) return false;
  let v = heroTypes.get(t);
  if (v === undefined) heroTypes.set(t, (v = t.bool('Is_Named_Hero') || t.bool('Is_Generic_Hero') || t.bool('Show_Hero_Head')));
  return v;
};
const unitIcon = s => !s.isPad && (!!s.isSquad || heroType(s.type) || !!globalThis.showAllUnitIcons);
const ARMED_ORDERS = new Set(['guard', 'attack', 'move', 'attackmove']);

function iconNameFor(type) {
  let name = type.str('Icon_Name');
  if (!name)
    for (const k of ['Squadron_Units', 'Company_Units']) {
      const t = db.type(type.list(k)[0]);
      if (t) {
        name = t.str('Icon_Name');
        break;
      }
    }
  return name;
}

const defaultAbilityIcon = kind => nativeAbilityIcon(kind) || 'i_sa_' + kind.toLowerCase() + '.tga';
// The health bar under a unit's overlay. A unit without an icon takes a bar as wide as it shows on screen; a squadron
// or a fighter hero under its icon takes the icon's grab-bar width. A hero ship keeps the bar its size gives it, as
// wide as any ship that size, and never less than the grab bar: the icon above it does not make a capital ship's
// bar small.
export function overlayBarWidth(s, hasIcon, screenRadius, iconSize, grabHealth) {
  const bySize = Math.max(26, Math.min(120, screenRadius * 1.5));
  if (!hasIcon) return bySize;
  const icon = grabHealth || iconSize;
  return s.isSquad || s.isFighter ? icon : Math.max(icon, bySize);
}

export function abilityIconName(kind, override = '') {
  for (const n of [override, defaultAbilityIcon(kind), 'i_sa_blank_button.tga'])
    if (n && iconCanvasRect(n)) return n;
  return null;
}

export function shownAbility(abilities) {
  for (let i = 0; i < Math.min(2, abilities?.length || 0); i++) if (abilities[i]?.active) return abilities[i];
  return null;
}

function abilityIcon(kind, override = '') {
  return (
    (override && iconUrl(override)) ||
    iconUrl(defaultAbilityIcon(kind)) ||
    iconUrl('i_sa_blank_button.tga')
  );
}

function ghostModels(type) {
  const out = [];
  const one = (t, x, y, up = 0) => {
    const f = t.str('Space_Model_Name');
    if (!f) return;
    const hardpoints = t
      .list('HardPoints')
      .map(n => db.hardpoint(n))
      .filter(Boolean)
      .map(h => ({ model: h.str('Model_To_Attach'), bone: h.str('Attachment_Bone') || h.str('Collision_Mesh') }))
      .filter(h => h.model && h.bone);
    out.push({ file: f, x: y, y: -x, z: t.num('Layer_Z_Adjust', 0) + up, scale: t.num('Scale_Factor', 1), hardpoints });
  };
  if (isSquadronType(type)) {
    const offs = type.tuples('Squadron_Offsets').map(t => t.map(parseFloat));
    type.list('Squadron_Units').forEach((n, i) => {
      const t = db.type(n);
      if (t) one(t, (offs[i] || [0, 0])[0], (offs[i] || [0, 0])[1], (offs[i] || [])[2] || 0);
    });
  } else if (isCompanyType(type)) {
    for (const t of companySpaceUnits(type)) one(t, 0, 0);
  } else one(type, 0, 0);
  return out;
}

const reticles = new Map();
function reticle(kind, tracked, color) {
  const key = kind + (tracked ? '|T|' : '|') + color;
  let r = reticles.get(key);
  if (r !== undefined) return r;
  reticles.set(key, null);
  const tag = tracked ? 'HardPoint_Target_Reticle_Enemy_Tracked_Texture' : 'HardPoint_Target_Reticle_Enemy_Texture';
  const hit = db.constants.tuples(tag).find(t => t[0].toUpperCase() === kind);
  loadTextureCanvas((hit ? hit[1] : 'I_Hard_Point_Reticle_Generic' + (tracked ? '_Tracked' : '')) + '.dds').then(src => {
    if (!src) return;
    const cv = document.createElement('canvas');
    cv.width = src.width;
    cv.height = src.height;
    const g = cv.getContext('2d');
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = 0.75;
    g.fillStyle = color;
    g.fillRect(0, 0, cv.width, cv.height);
    reticles.set(key, cv);
  });
  return null;
}

function describe(type) {
  const ids = type.list('Encyclopedia_Text');
  for (const k of ['Squadron_Units', 'Company_Units'])
    if (!ids.length) {
      const t = db.type(type.list(k)[0]);
      if (t) ids.push(...t.list('Encyclopedia_Text'));
    }
  return ids
    .map(id => db.text.get(id.toUpperCase()))
    .filter(Boolean)
    .join(' ')
    .replace(/\\n/g, ' ');
}

function typeName(type) {
  let id = type.str('Text_ID');
  if (!id || !db.text.has(id.toUpperCase()))
    for (const k of ['Squadron_Units', 'Company_Units']) {
      const t = db.type(type.list(k)[0]);
      if (t) {
        id = t.str('Text_ID');
        break;
      }
    }
  return db.t(id) || type.name.replace(/_/g, ' ');
}

const ICON_LIFT = 0.048;
// How far from a dogfight cell's centre a squadron's fighters may be for its icon to take its place there: twice the
// distance the battle holds dogfighting fighters within (DOG_NEAR in sim.js, a squared distance).

const autoRetarget = st => !!st && st.auto && st.active && !st.def.toggle && st.def.duration > 0 && st.def.target !== 'none';

// `native` is what the original game's own space view draws at the default bar mode. The Browser Edition
// tactical overlay passes its focus, so the default shows the bars of the hovered or selected unit only.
export function paintSpaceVitals(g, s, focus, x, y, w, native = true) {
  const f=s.healthFrac, shield=!s.isSquad && s.maxShield>0;
  if (!showUnitVitals(native,focus,f<1 || (shield && (s.shieldBarDown || s.shield<s.maxShield)))) return;
  const width=w*prefs.barWidth,left=x-width/2;
  g.fillStyle='rgba(0,0,0,0.6)'; g.fillRect(left-1,y-1,width+2,5);
  g.fillStyle=f>0.5?'#5fe067':f>0.25?'#f2c744':'#ff5a4d'; g.fillRect(left,y,width*f,3);
  if(shield && prefs.barShields){
    g.fillStyle='rgba(0,0,0,0.6)';g.fillRect(left-1,y-6,width+2,4);
    g.fillStyle='#4fb3ff';g.fillRect(left,y-5,width*(s.shieldBarDown?0:Math.max(0,s.shield/s.maxShield)),2);
  }
}

export class UI {
  constructor(game) {
    this.game = game;
    this.world = game.world;
    this.r = game.renderer;
    this.player = game.human;
    this.selection = [];
    this.radar = new Radar();
    this.groups = new Map();
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, inside: false };
    this.drag = null;
    this.hover = null;
    this.armed = null;
    this.armedUsers = null;
    this.lastClick = { t: 0, type: null };
    this.hudTimer = 0;
    this.buildSig = '';
    this.selSig = '';
    this.pings = [];
    this.rightTwice = new DoubleClick();
    this.mapTwice = new DoubleClick();
    this.midTwice = new DoubleClick();
    this.lastAlert = -100;
    this.placing = null;
    this.reinSig = null;
    this.syncCommandAids();
    this.bar = game.hudAssets ? new CommandBar(game, this, game.hudAssets) : null;
    this.r.rig.tacticalBearing = () => tacticalBearing(this.bar?.root, game);
    this.dockBattleTools();
    if (!this.bar) {
      this.releaseElementLayout = mountElementGeometry('space');
      this.nativeHudLayout = new NativeHudLayout(null, 'space');
    }
    document.body.classList.toggle('original-hud', !!this.bar);
    this.bind();
  }

  dockBattleTools() {
    this.bar?.commandDeck.setTacticalPlan(this.tacticalPlan);
    this.bar?.commandDeck.setStances(this.fleetStances?.node);
    this.bar?.commandDeck.setBattleTools([
      this.spaceProduction?.node,
      this.hardpointPriority?.parentElement,
      ...(this.fireControls || []),
      this.tacticalDesk?.node
    ]);
  }

  syncCommandAids() {
    const show = !!this.world.spaceShowcase && prefs.spaceCommandAids;
    if (show === !!this.showcase) return;
    if (show) {
      this.showcase = new SpaceShowcase($('hud'));
      this.spaceOrders = new SpaceOrders(this.showcase.node);
      this.commandFeedback = new SpaceCommandFeedback(this.showcase.node);
      this.fleetPanel = new SpaceFleetPanel(this.showcase.node, this);
      this.spaceOverview = new SpaceOverview(this.showcase.node);
      this.contactMemory = new LastKnownContacts();
      this.spaceFormation = new SpaceFormation(this.showcase.node);
      this.spaceProduction = new SpaceProduction(this.showcase.node);
      this.fleetStances = new FleetStances(this.showcase.node, this);
      this.abilityGroup = new AbilityGroupPanel(this.showcase.node, this);
      if (!this.game.setup.net && !this.game.setup.replay && !this.game.observer) {
        const label = document.createElement('label');
        label.className = 'space-hardpoint-priority';
        label.textContent = 'Right-click attack: ';
        const choice = document.createElement('select');
        choice.setAttribute('aria-label', 'Hardpoint priority');
        for (const mode of priorities) {
          const item = document.createElement('option');
          item.value = mode;
          item.textContent = mode === 'native' ? 'Native targeting' : mode[0].toUpperCase() + mode.slice(1);
          choice.append(item);
        }
        label.append(choice);
        this.showcase.node.append(label);
        this.hardpointPriority = choice;
      }
      this.supportButtons = [];
      this.fireControls = [];
      const add = (c, label, ready, status = () => label) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'space-support-order';
        button.textContent = label;
        button.onkeydown = e => {
          if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
        };
        button.onclick = () => this.game.command({ c, u: ids(this.mine()) });
        this.showcase.node.append(button);
        this.supportButtons.push({ button, ready, status });
      };
      if (!this.game.setup.net && !this.game.setup.replay && !this.game.observer) {
        this.reserveBudget = new ReserveBudget(this, this.showcase.node);
        for (const [on, text] of [[true, 'Hold fire'], [false, 'Resume fire']]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'space-support-order';
          button.textContent = text;
          button.onclick = () => this.game.command({ c: 'hold-fire', u: ids(this.mine()), on });
          this.showcase.node.append(button);
          this.fireControls.push(button);
          this.supportButtons.push({ button, ready: list => list.some(u => u.isSquad || u.hasWeapons), status: () => text });
        }
      }
      if (this.world.tacticalDoctrine) {
        const panel=document.createElement('details'); panel.className='space-stance-panel doctrine-panel';
        const summary=document.createElement('summary'); summary.textContent='Space field orders'; panel.append(summary);
        const field=(label,kind,mode,ready,point=false)=>{
          const b=document.createElement('button'); b.type='button'; b.className='space-support-order'; b.textContent=label;
          b.onclick=()=>{
            if(point){this.arm(`doctrine:${kind}:${mode}`);this.game.message(`${label} · choose a point on the map`);}
            else this.game.command({c:'doctrine',kind,mode,u:ids(this.mine())});
          };
          panel.append(b); this.supportButtons.push({button:b,ready,status:()=>label});
        };
        const hasCarrier = units => units.some(carrier);
        const repairReady = mode => units => units.length === 1 && !!damageControlTarget(units[0], mode);
        field('Tow disabled ship','tow','',units=>!!towingPair(units),true);
        field('Set intercept zone','intercept','',units=>units.some(interceptor),true);
        field('Sorties: Defend carrier','sortie','defend',hasCarrier);
        field('Sorties: Screen selected ally','sortie','screen',units=>hasCarrier(units)&&units.length===2);
        field('Sorties: Assemble here','sortie','assemble',hasCarrier,true);
        field('Damage control: Hull', 'repair', 'hull', repairReady('hull'));
        field('Damage control: Engine', 'repair', 'engine', repairReady('engine'));
        field('Damage control: Weapon', 'repair', 'weapon', repairReady('weapon'));
        this.showcase.node.append(panel);
      }
      if (this.world.pointDefense) add('point-defense', 'Screen capital ship', list => list.some(u => ['CAPITAL','SUPER'].includes(u.sizeClass)) && list.some(u => /^(TARTAN_PATROL_CRUISER|CORELLIAN_CORVETTE)$/i.test(u.type.name)));
      if (this.world.carrierRecovery) add('carrier-recovery', 'Recover at carrier', list => list.some(s => recoveryCarrier(s) && s.fighters.some(f => f.health < f.maxHealth)));
      if (this.world.sensorDecoys) add('sensor-decoy', 'Drop sensor decoy', list => !this.world.decoy && list.some(s => s.isSquad && !s.hyper && !s.direct),
        () => !this.world.decoy ? 'Drop sensor decoy' : this.world.decoy.until > this.world.time ? 'Decoy transmitting' : 'Decoy expired');
      if (!this.game.setup.replay && !this.game.setup.net) this.tacticalPlan = new TacticalPlan(this.game, this.showcase.node);
      if (localTactical(this.game)) this.tacticalDesk = new TacticalDesk(this, this.showcase.node);
      this.dockBattleTools();
    } else {
      // Restore children before the feature owner removes its stack.
      this.bar?.commandDeck.setTacticalPlan(null);
      this.bar?.commandDeck.setStances(null);
      this.bar?.commandDeck.setBattleTools([]);
      this.fireControls = null;
      if (this.groupTargeting) this.arm(null);
      this.abilityGroup = this.tacticalPlan = this.supportButtons = this.hardpointPriority = this.reserveBudget = this.tacticalDesk = null;
      this.showcase.destroy();
      this.showcase = this.spaceOrders = this.commandFeedback = this.fleetPanel = this.spaceOverview = this.spaceFormation = this.spaceProduction = this.fleetStances = this.contactMemory = null;
    }
  }

  bind() {
    const dom = this.r.dom;
    this.handlers = [];
    const edgeLife = new AbortController();
    this.edgeCursor = edgeCursor(dom, edgeLife.signal);
    this.handlers.push(() => edgeLife.abort());
    const on = (el, ev, fn, opts) => {
      el.addEventListener(ev, fn, opts);
      this.handlers.push(() => el.removeEventListener(ev, fn, opts));
    };
    on(dom, 'contextmenu', e => e.preventDefault());
    on(dom, 'mousedown', e => this.mouseDown(e));
    on(window, 'mousemove', e => this.mouseMove(e));
    on(window, 'mouseup', e => this.mouseUp(e));
    on(
      dom,
      'wheel',
      e => {
        e.preventDefault();
        this.wheel(e);
      },
      { passive: false }
    );
    on(window, 'keydown', e => this.keyDown(e));
    on(window, 'keyup', e => this.keys.delete(e.code));
    on(window, 'blur', () => {
      this.keys.clear();
      this.cancelPaceHold(true);
    });
    on(dom, 'mouseleave', () => {
      this.mouse.inside = false;
      this.cancelPaceHold(true);
    });
    on(dom, 'mouseenter', e => {
      this.mouse.inside = true;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    });
    const mm = $('minimap');
    on(mm, 'mousedown', e => this.minimapClick(e));
    on(mm, 'mousemove', e => {
      if (e.buttons & 1) this.minimapClick(e);
    });
    on(mm, 'contextmenu', e => e.preventDefault());
  }

  destroy() {
    this.cancelPaceHold(true);
    this.paceHint?.remove();
    this.bar?.commandDeck.setTacticalPlan(null);
    this.bar?.commandDeck.setStances(null);
    this.bar?.commandDeck.setBattleTools([]);
    this.showcase?.destroy();
    for (const off of this.handlers) off();
    this.endTrack();
    this.track?.destroy();
    this.r.chase?.destroy();
    this.r.chase = null;
    this.nativeHudLayout?.destroy();
    this.releaseElementLayout?.();
    if (this.bar) this.bar.destroy();
    this.game.superweaponHUD?.destroy();
  }

  wheel(e) {
    if (this.game.controlsLocked) {
      this.zoom(e.deltaY);
      return;
    }
    if (this.r.chase?.on) {
      this.r.chase.wheel(tacticalWheel(e.deltaY) / 100);
      return;
    }
    if (this.track?.on) {
      this.r.rig.wheel(tacticalWheel(e.deltaY) / 100);
      return;
    }
    const d = Math.sign(e.deltaY),
      pl = this.placing,
      md = this.moveDrag;
    if (md && md.on) {
      md.perm += d;
      return;
    }
    if (pl && (e.shiftKey || (pl.press && Math.hypot(this.mouse.x - pl.press.sx, this.mouse.y - pl.press.sy) > 8))) {
      pl.perm = (pl.perm || 0) + d;
      return;
    }
    if (pl && globalThis.reinforceTurn !== false) {
      this.turnPlacing(e.deltaY);
      return;
    }
    this.zoom(e.deltaY);
  }

  zoom(delta) {
    if (this.game.controlsLocked) return;
    const rig = this.r.rig;
    const before = prefs.cursorZoom && this.r.pickGround(this.mouse.x, this.mouse.y);
    rig.wheel(tacticalWheel(delta) / 100);
    rig.apply(0);
    this.r.camera.updateMatrixWorld();
    const after = before && this.r.pickGround(this.mouse.x, this.mouse.y);
    if (before && after) {
      rig.x += before.x - after.x;
      rig.y += before.y - after.y;
      rig.clamp();
    }
  }

  touchView(dx, dy, turn) {
    if (this.game.controlsLocked || this.game.cine.on) return;
    const rig = this.r.rig,
      k = (rig.dist / this.r.height) * 1.1;
    rig.pan(-dx * k, dy * k);
    rig.yaw += turn;
  }

  mouseDown(e) {
    if (this.game.controlsLocked) return;
    if (!this.placing && !this.game.cine?.on && this.game.coopPlan?.mapClick(e)) return;
    this.game.audio.unlock();
    if (this.game.cine.on) {
      if (!this.game.cine.sequence) this.game.cine.stop();
      return;
    }
    if (this.direct) {
      if (e.button === 0) this.fireHeld = true;
      return;
    }
    if (this.track?.on) {
      this.track.relock();
      return;
    }
    const m = this.mouse;
    m.x = e.clientX;
    m.y = e.clientY;
    if (bothButtonsRotate() && (e.buttons & 3) === 3 && !this.placing) {
      this.drag = null;
      this.pendingCommand = null;
      this.endMoveDrag();
      this.turnDrag = { x: m.x };
      return;
    }
    // The camera turn / tilt drag (Ctrl + middle by default) only takes over once the mouse moves, so a click on its
    // button still does what that button does.
    const orbit = this.placing ? 0 : mouseBind(e, 'CAMERA_ORBIT');
    this.ctrlTurn = orbit ? { x: m.x, y: m.y, bit: orbit, button: e.button } : null;
    if (orbit && e.button === 1) e.preventDefault();
    if (this.placing) {
      if (e.button === 0 && !this.placing.dragging && (this.placing.list.length > 1 || globalThis.reinforceTurn !== false)) {
        const g = this.r.pickGround(m.x, m.y);
        if (g) this.placing.press = { sx: m.x, sy: m.y, x: g.x, y: g.y };
      } else if (e.button === 0) this.finishPlacing(m.x, m.y);
      else this.cancelPlacing();
      return;
    }
    if (e.button === 0) {
      if (ARMED_ORDERS.has(this.armed)) {
        if (this.armed !== 'guard') this.arm(null);
        return;
      }
      if (this.armed) {
        if (this.runArmed(m.x, m.y, e.detail >= 2) && !e.shiftKey && this.armed !== 'waypoint') this.arm(null);
        return;
      }
      const fix = this.repairTarget(m.x, m.y);
      if (fix) {
        this.game.command({ c: 'repair', t: this.hover.id, hp: this.hover.hardpoints.indexOf(fix) });
        this.say(this.player.faction, 'SFXEvent_HUD_Repairing');
        return;
      }
      this.drag = { x0: m.x, y0: m.y, x1: m.x, y1: m.y, box: false, shift: e.shiftKey };
    } else if (e.button === 2) {
      if (ARMED_ORDERS.has(this.armed)) {
        if (this.runArmed(m.x, m.y, e.detail >= 2) && !e.shiftKey && this.armed !== 'attackmove') this.arm(null);
        return;
      }
      if (this.armed) {
        this.arm(null);
        return;
      }
      this.cancelPaceHold();
      this.pendingCommand = { x: m.x, y: m.y, ctrl: e.ctrlKey, shift: e.shiftKey || e.altKey, fast: prefs.hazardShortcut && this.rightTwice.hit(m.x, m.y) };
      this.ctrlTurn = e.ctrlKey && !e.shiftKey && !e.altKey ? { x: m.x, y: m.y } : null;
      const movers = this.mine().filter(s => !s.dead && (s.isSquad || s.isMobile)),
        g = this.r.pickGround(m.x, m.y),
        h = this.pick(m.x, m.y);
      if (this.paceHoldEnabled() && movers.length && g && !h && !this.contextShipAt(m.x, m.y) &&
          !e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && !this.pendingCommand.fast) {
        this.pendingCommand.paceStart = performance.now();
      }
      if (globalThis.lineMove !== false && movers.length > 1 && g && !(h && h.player.id >= 0 && h.player.team !== this.player.team))
        this.moveDrag = { sx: m.x, sy: m.y, a: { x: g.x, y: g.y }, movers, on: false, perm: 0, ghosts: [] };
      else if (movers.length === 1 && !movers[0].isSquad && g) {
        const own = h && (h.squad || h);
        this.moveDrag = { sx: m.x, sy: m.y, a: { x: g.x, y: g.y }, movers, on: false, perm: 0, ghosts: [], single: true, turn: own === movers[0] };
      }
    } else if (e.button === 1) {
      e.preventDefault();
      // A double tap of the middle button puts the camera back to its starting angle, as in the original game.
      if (this.midTwice.hit(m.x, m.y)) this.resetAngle();
      else if (!orbit) this.panDrag = { x: m.x, y: m.y };
    }
  }

  // Turns and tilts the camera back to where the battle started it, keeping the zoom and the spot it looks at.
  resetAngle() {
    const rig = this.r.rig,
      h = rig.home;
    if (!h) return;
    this.turnDrag = this.panDrag = null;
    rig.yaw = h.yaw;
    rig.pitch = h.pitch;
    rig.clamp();
  }

  mouseMove(e) {
    if (this.pendingCommand?.paceStart != null && (!stationaryMove(this.pendingCommand, e.clientX, e.clientY) || !(e.buttons & 2)))
      this.cancelPaceHold();
    if (this.game.controlsLocked) return;
    const m = this.mouse;
    if (this.r.chase?.on) {
      this.r.chase.look(e.movementX || 0, e.movementY || 0);
      return;
    }
    if (this.track?.on) {
      const rig = this.r.rig;
      const k = TRACK_LOOK * prefs.orbitLook;
      rig.yaw -= (e.movementX || 0) * k;
      rig.pitch = Math.min(1.5, Math.max(-1.5, rig.pitch + (e.movementY || 0) * k * (prefs.orbitInvert ? -1 : 1)));
      return;
    }
    if (this.panDrag) {
      const k = (this.r.rig.dist / this.r.height) * 1.1;
      this.r.rig.pan(-(e.clientX - this.panDrag.x) * k, (e.clientY - this.panDrag.y) * k);
      this.panDrag.x = e.clientX;
      this.panDrag.y = e.clientY;
    }
    if (
      this.ctrlTurn &&
      !this.turnDrag &&
      e.buttons & this.ctrlTurn.bit &&
      Math.abs(e.clientX - this.ctrlTurn.x) + Math.abs(e.clientY - this.ctrlTurn.y) > 5
    ) {
      this.pendingCommand = null;
      this.endMoveDrag();
      this.drag = this.panDrag = null;
      this.turnDrag = { x: e.clientX, y: e.clientY, tilt: true, button: this.ctrlTurn.button };
    }
    if (this.turnDrag) {
      this.r.rig.yaw -= (e.clientX - this.turnDrag.x) * TURN_DRAG * prefs.turn;
      this.turnDrag.x = e.clientX;
      if (this.turnDrag.tilt) {
        this.r.rig.tilt((e.clientY - this.turnDrag.y) * TURN_DRAG * prefs.turn);
        this.turnDrag.y = e.clientY;
      }
    }
    m.x = e.clientX;
    m.y = e.clientY;
    m.moved = true;
    if (this.drag) {
      this.drag.x1 = m.x;
      this.drag.y1 = m.y;
      if (Math.abs(m.x - this.drag.x0) + Math.abs(m.y - this.drag.y0) > 8) this.drag.box = true;
    }
  }

  mouseUp(e) {
    if (e.button === 2 && this.pendingCommand?.paceStart != null) {
      if (!this.paceHoldEnabled()) this.cancelPaceHold(true);
      else if (e.ctrlKey || e.shiftKey || e.altKey || e.metaKey || !stationaryMove(this.pendingCommand, e.clientX, e.clientY)) this.cancelPaceHold();
    }
    if (e.button === 2 && this.paceHint) this.paceHint.hidden = true;
    if (this.game.controlsLocked) return;
    if (this.direct && e.button === 0) {
      this.fireHeld = false;
      return;
    }
    if (e.button === 1) this.panDrag = null;
    if (e.button === this.ctrlTurn?.button) this.ctrlTurn = null;
    if (this.turnDrag?.tilt ? e.button === this.turnDrag.button : (e.button === 0 || e.button === 2) && this.turnDrag) {
      this.turnDrag = null;
      return;
    }
    if (e.button === 2 && this.moveDrag) {
      const md = this.moveDrag;
      this.endMoveDrag();
      if (md.on) {
        this.pendingCommand = null;
        const h = md.single ? this.pick(e.clientX, e.clientY) : null;
        if (h && !h.dead && h.player.id >= 0 && h.player.team !== this.player.team && !h.isPad) this.commandAt(e.clientX, e.clientY, false);
        else this.finishMoveDrag(md, e.ctrlKey);
        return;
      }
    }
    if (e.button === 2 && this.pendingCommand) {
      const p = this.pendingCommand;
      this.pendingCommand = null;
      const pace = p.paceStart == null ? undefined : movePaceAt(performance.now() - p.paceStart);
      this.commandAt(p.x, p.y, p.ctrl, p.shift, p.fast, pace);
      return;
    }
    if (e.button === 0 && this.placing && this.placing.press) {
      this.finishPlacing(e.clientX, e.clientY);
      if (this.placing) this.placing.press = null;
      return;
    }
    if (e.button === 0 && this.placing && this.placing.dragging) {
      this.placing.dragging = false;
      if (e.target === this.r.dom) this.finishPlacing(e.clientX, e.clientY);
      return;
    }
    if (e.button !== 0 || !this.drag) return;
    const d = this.drag;
    this.drag = null;
    if (d.box) {
      const x0 = Math.min(d.x0, d.x1),
        x1 = Math.max(d.x0, d.x1),
        y0 = Math.min(d.y0, d.y1),
        y1 = Math.max(d.y0, d.y1);
      const hits = [];
      for (const s of this.world.selectables()) {
        if (s.player !== this.player || !(s.isSquad || s.isMobile)) continue;
        const p = this.screenOf(s);
        if (!p.behind && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) hits.push(s);
      }
      this.select(hits, d.shift);
    } else {
      const hit = this.pick(d.x0, d.y0);
      const now = performance.now();
      if (hit && hit.player === this.player && now - this.lastClick.t < 350 * prefs.multiClick && this.lastClick.type === hit.type) {
        const same = [];
        for (const s of this.world.selectables()) {
          if (s.player !== this.player || s.type !== hit.type) continue;
          const p = this.screenOf(s);
          if (!p.behind && p.x >= 0 && p.x <= this.r.width && p.y >= 0 && p.y <= this.r.height) same.push(s);
        }
        this.select(same, false);
      } else if (!hit) this.select([], d.shift);
      else if (this.canSelect(hit)) this.select([hit], d.shift);
      this.lastClick = { t: now, type: hit ? hit.type : null };
    }
  }

  keyDown(e) {
    if (e.defaultPrevented) return;
    const game = this.game;
    // An open menu owns keyboard input, including cinematic and HUD shortcuts.
    if (game.menus?.open) {
      if (e.code === 'Escape' && !e.repeat) {
        e.preventDefault();
        game.toggleMenu();
      }
      return;
    }
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (
      e.code === 'Escape' &&
      (game.controlsLocked || game.tacticalCinematics?.on || game.tacticalMovies?.active) &&
      (game.scripts ? game.scripts.storyEscape() : !!game.storyEscape?.())
    ) {
      e.preventDefault();
      return;
    }
    if (game.controlsLocked) return;
    this.keys.add(e.code);
    if (game.setup.attract) return;
    if (e.code === 'F2') {
      e.preventDefault();
      game.toggleBenchmark();
      return;
    }
    if (pressed(e, 'DROID_ADVISOR') || pressed(e, 'MISSION_HOLOCRON')) {
      e.preventDefault();
      if (pressed(e, 'DROID_ADVISOR')) game.advisor?.openLog();
      else game.advisor?.openHolocron();
      return;
    }
    const squadCam = pressed(e, 'SQUAD_CAM');
    if (squadCam || pressed(e, 'BATTLE_CAM')) {
      e.preventDefault();
      const pick = this.selection.find(s => !s.dead);
      if (this.track?.on && this.track.whole !== squadCam) this.track.start(squadCam);
      else if (!game.cine.on && (this.following || pick)) {
        if (this.following) this.endTrack();
        else this.startTrack(pick, squadCam);
      } else if (!squadCam) game.cine.toggle();
      return;
      return;
    }
    if (game.cine.on) {
      if (e.code === 'Escape' && !game.cine.sequence) game.cine.stop();
      else if (pressed(e, 'PAUSE')) game.togglePause();
      return;
    }
    if (e.code === 'Escape' && this.track?.on) {
      this.endTrack();
      return;
    }
    if (e.code === 'Escape' && this.placing) {
      this.cancelPlacing();
      return;
    }
    if (pressed(e, 'DIRECT_CONTROL')) {
      this.toggleDirect();
      return;
    }
    if (pressed(e, 'DIRECT_VIEW') && this.direct) {
      this.toggleChase();
      return;
    }
    if (pressed(e, 'TOGGLE_HUD')) {
      document.body.classList.toggle('hud-hidden');
      return;
    }
    if (e.code === 'Escape' && this.direct) {
      this.releaseDirect();
      return;
    }
    if (game.lock && pressed(e, 'INITIATE_CHAT')) {
      e.preventDefault();
      game.openChat();
      return;
    }
    if (e.code === 'Escape') {
      if (this.pendingCommand?.paceStart != null) this.cancelPaceHold(true);
      else if (this.armed) this.arm(null);
      else if (this.selection.length) this.select([]);
      else game.toggleMenu();
      return;
    }
    if (pressed(e, 'PAUSE')) {
      game.togglePause();
      return;
    }
    // Two battle speeds (ours): normal and fast forward, as the fast forward button.
    if (pressed(e, 'SPEED_UP')) {
      game.setSpeed(FAST_FORWARD);
      return;
    }
    if (pressed(e, 'SPEED_DOWN')) {
      game.setSpeed(1);
      return;
    }
    if (pressed(e, 'STOP')) {
      this.stop();
      return;
    }
    for (let n = 1; n <= 5; n++)
      if (pressed(e, 'ABILITY_' + n)) {
        this.useAbilityAt(n);
        return;
      }
    if (pressed(e, 'SUPER_WEAPON')) {
      this.bar?.bWeapon?.click();
      return;
    }
    if (pressed(e, 'PLACE_BEACON')) {
      this.bar?.bPing?.click();
      return;
    }
    if (pressed(e, 'REINFORCE')) {
      this.bar?.bReinforce?.click();
      return;
    }
    if (pressed(e, 'RETREAT')) {
      this.bar?.bRetreat?.click();
      return;
    }
    if (pressed(e, 'SELECT_ALL')) {
      e.preventDefault();
      this.select(this.world.selectables().filter(s => s.player === this.player && (s.isSquad || s.isMobile) && this.canSelect(s)));
      return;
    }
    if (pressed(e, 'SELECT_LIKE')) {
      e.preventDefault();
      const h = this.hover;
      if (h && !h.dead && h.player === this.player) {
        const same = [];
        for (const s of this.world.selectables()) {
          if (s.player !== this.player || s.type !== h.type) continue;
          const p = this.screenOf(s);
          if (!p.behind && p.x >= 0 && p.x <= this.r.width && p.y >= 0 && p.y <= this.r.height) same.push(s);
        }
        this.select(same, true);
      }
      return;
    }
    const armKey = ORDER_KEYS.find(([id]) => pressed(e, id))?.[1];
    if (armKey) {
      this.arm(this.armed === armKey ? null : armKey);
      return;
    }
    const home = pressed(e, 'CAMERA_HOME');
    if (home || pressed(e, 'CAMERA_RESET')) {
      e.preventDefault();
      const rig = this.r.rig,
        h = rig.home;
      if (h) {
        if (home) {
          this.following = null;
          rig.x = h.x;
          rig.y = h.y;
        }
        rig.dist = h.dist;
        rig.yaw = h.yaw;
        rig.pitch = h.pitch;
        rig.fovH = h.fovH;
        rig.clamp();
      }
      return;
    }
    const group = groupKey(e);
    if (group) {
      const n = group.n;
      if (group.assign) {
        e.preventDefault();
        this.groups.set(n, this.selection.slice());
        this.game.message(`Group ${n} set`);
      } else this.recallGroup(n);
    }
  }

  groupMembers(n) {
    return this.groups.get(n)?.filter(s => !s.dead) || [];
  }

  recallGroup(n) {
    const members = this.groupMembers(n);
    if (!members.length) return;
    const same = members.length === this.selection.length && members.every(s => this.selection.includes(s));
    this.select(members, false);
    if (prefs.groupCenter === 'always' || (prefs.groupCenter === 'selected' && same)) {
      let x = 0, y = 0;
      for (const s of members) {
        x += s.x;
        y += s.y;
      }
      this.r.rig.x = x / members.length;
      this.r.rig.y = y / members.length;
    }
  }

  mine() {
    return this.selection.filter(s => s.player === this.player && !s.dead);
  }

  pingTarget(e, hp, color) {
    const at = { x: e.x, y: e.y, z: e.isSquad ? (e.fighters[0] ? e.fighters[0].z : 40) : e.z };
    if (hp) hp.worldPos(at);
    this.pings.push({ x: at.x, y: at.y, z: at.z, t: 0, color, r: 50 });
  }

  voiceOf(list) {
    const s = list[0];
    this.speaker = s || null;
    return s ? (s.isSquad ? s.fighters[0]?.type : s.type) : null;
  }

  speak(name) {
    const A = this.game.audio;
    return A.playVoice ? A.playVoice(this.speaker, name) : A.play(name);
  }

  say(voice, ...keys) {
    if (!voice) return;
    for (const k of keys) {
      const ev = voice.str(k);
      if (ev && this.speak(ev)) return;
    }
  }

  sayMove(mine, x, y, attackMove) {
    const voice = this.voiceOf(mine);
    if (attackMove) return this.say(voice, 'SFXEvent_Attack');
    const inField = kind => this.game.world.fields?.some(f => f[kind] && (x - f.x) ** 2 + (y - f.y) ** 2 < f.r * f.r);
    const remark = inField('asteroid')
      ? voice?.str('SFXEvent_Move_Into_Asteroid_Field')
      : inField('nebula')
        ? voice?.str('SFXEvent_Move_Into_Nebula')
        : '';
    if (remark && this.speak(remark)) return;
    const u = mine[0];
    if (mine.length > 1) return this.say(voice, 'SFXEvent_Fleet_Move', 'SFXEvent_Group_Move', 'SFXEvent_Move');
    let d = Math.atan2(y - u.y, x - u.x) - u.heading;
    d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
    if (d > 2.2 && !u.isSquad) return this.say(voice, 'SFXEvent_Move_Opposite', 'SFXEvent_Move');
    this.say(voice, 'SFXEvent_Move');
  }

  sayAttack(mine, hardpoint) {
    const voice = this.voiceOf(mine);
    if (voice && hardpoint) {
      const t = voice.tuples('SFXEvent_Attack_Hardpoint').find(x => x[0].toUpperCase() === hardpoint.kind);
      if (t && t[1] && this.speak(t[1])) return;
    }
    this.say(voice, 'SFXEvent_Attack');
  }

  stop() {
    const mine = this.mine();
    if (mine.length) this.game.command({ c: 'stop', u: ids(mine) });
    this.arm(null);
    this.say(this.voiceOf(mine.filter(s => s.isSquad || s.isMobile)), 'SFXEvent_Stop');
  }

  startTrack(e, whole) {
    this.following = e;
    (this.track ||= new TrackCam(this.r.dom, () => this.endTrack())).start(whole);
    if (!this.r.rig.free) this.trackPitch = this.r.rig.pitch;
    this.r.rig.free = true;
  }

  endTrack() {
    if (!this.direct) this.following = null;
    this.track?.stop();
    const rig = this.r?.rig;
    if (!rig?.free) return;
    rig.free = false;
    rig.z = 0;
    rig.pitch = this.trackPitch ?? rig.pitch;
    rig.tilt(0);
    rig.clamp();
  }

  toggleDirect() {
    if (this.game.setup.replay?.review) return;
    if (this.direct) return this.releaseDirect();
    if (!globalThis.directControl) return;
    if (this.game.lock) {
      this.game.message('Direct control is not available in multiplayer', 'bad');
      return;
    }
    const e = this.selection.find(s => !s.dead && s.player === this.player && (s.isSquad ? s.fighters.length > 0 : s.isMobile));
    if (!e) {
      this.game.message('Select one of your ships or squadrons to take control of it', 'bad');
      return;
    }
    this.cancelPlacing();
    this.arm(null);
    e.setOrder({ kind: 'idle' });
    e.direct = directState();
    this.endTrack();
    this.direct = e;
    this.following = e;
    this.select([e]);
  }

  releaseDirect() {
    const e = this.direct;
    if (!e) return;
    e.direct = null;
    this.game.mirror?.steer(e, null);
    this.direct = null;
    this.following = null;
    this.fireHeld = false;
    this.r.chase?.exit();
  }

  toggleChase() {
    const C = (this.r.chase ||= new ChaseView(this.r.dom));
    C.onLost = () => C.exit();
    if (C.on) {
      C.exit();
      return;
    }
    const e = this.direct,
      lead = e.isSquad ? e.fighters.find(f => !f.dead) : e;
    let spread = 0;
    if (lead && e.isSquad) for (const f of e.fighters) if (!f.dead) spread = Math.max(spread, Math.hypot(f.x - lead.x, f.y - lead.y));
    if (lead) C.enter(lead.x, lead.y, lead.z, lead.hitRadius, lead.heading, spread * 1.6, lead.obj);
  }

  driveDirect() {
    this.steerDirect();
    if (this.direct) this.game.mirror?.steer(this.direct, this.direct.direct);
  }

  steerDirect() {
    const e = this.direct,
      D = e && e.direct;
    if (!D) return;
    if (e.dead || (e.isSquad && !e.fighters.length) || !globalThis.directControl) {
      this.releaseDirect();
      return;
    }
    const k = this.keys,
      m = this.mouse;
    D.turn = (held(k, 'SCROLL_RIGHT') ? 1 : 0) - (held(k, 'SCROLL_LEFT') ? 1 : 0);
    D.throttle = (held(k, 'SCROLL_UP') ? 1 : 0) - (held(k, 'SCROLL_DOWN') ? 1 : 0);
    const lead = e.isSquad ? e.fighters[0] : e,
      C = this.r.chase;
    if (C && C.on) {
      if (lead) C.setPivot(lead.x, lead.y, lead.z);
      const c = (this.centre ||= { x: 0, y: 0, z: 0 }),
        W = this.r.width / 2,
        H = this.r.height / 2;
      C.aimPoint(this.r.camera, lead ? lead.z : 0, C.dist + 3000, c);
      let t = null;
      const h = this.pick(W, H);
      if (h && !h.dead && h.player.id >= 0 && h.player.team !== this.player.team) {
        if (h.isSquad) {
          let bd = Infinity;
          for (const f of h.fighters) {
            const p = this.screenOf(f, (this.centreP ||= {})),
              d = (p.x - W) ** 2 + (p.y - H) ** 2;
            if (!f.dead && d < bd) {
              bd = d;
              t = f;
            }
          }
        } else t = h;
      }
      if (!t) {
        D.spot.x = c.x;
        D.spot.y = c.y;
        D.spot.z = c.z;
        t = D.spot;
      }
      D.target = t;
      D.firing = !!this.fireHeld;
      C.aim(this.world.directBears(e, t) ? 'in' : 'out');
      return;
    }
    const g = m.inside ? this.r.pickGround(m.x, m.y, undefined, lead ? lead.z : 0) : null;
    let t = null;
    const h = m.inside ? this.pick(m.x, m.y) : null;
    if (h && !h.dead && h.player.id >= 0 && h.player.team !== this.player.team) {
      if (h.isSquad) {
        let bd = Infinity;
        for (const f of h.fighters) {
          const d = g ? (f.x - g.x) ** 2 + (f.y - g.y) ** 2 : 0;
          if (!f.dead && d < bd) {
            bd = d;
            t = f;
          }
        }
      } else t = h;
    }
    if (!t && g) {
      D.spot.x = g.x;
      D.spot.y = g.y;
      D.spot.z = lead ? lead.z : 0;
      t = D.spot;
    }
    D.target = t;
    D.firing = !!this.fireHeld && !!t;
  }

  updateMoveDrag() {
    const md = this.moveDrag,
      m = this.mouse;
    md.movers = md.movers.filter(s => !s.dead && !(s.isSquad && !s.fighters.length));
    if (!md.movers.length) {
      this.endMoveDrag();
      return;
    }
    if (!md.on && (md.single ? Math.max(Math.abs(m.x - md.sx), Math.abs(m.y - md.sy)) > db.constants.num('MinimumDragDistance', 4) : Math.hypot(m.x - md.sx, m.y - md.sy) > 8)) {
      md.on = true;
      md.ghosts = md.movers.map(s => this.r.makeGhost(ghostModels(s.type)));
    }
    if (!md.on) return;
    const g = this.r.pickGround(m.x, m.y);
    if (!g) return;
    if (md.single) {
      if (Math.hypot(g.x - md.a.x, g.y - md.a.y) < 1) return;
      const s = md.movers[0],
        p = md.turn ? { x: s.x, y: s.y } : md.a;
      md.face = Math.atan2(g.y - md.a.y, g.x - md.a.x);
      md.at = [p];
      md.ghosts[0].set(p.x, p.y, md.face, true);
      showHand([s.type], m.x, m.y);
      return;
    }
    const L = laidOut(
      md.movers.map(s => s.type),
      md.ghosts.map(gh => Math.max(40, gh.radius || 0)),
      md.perm,
      r => stretched(r, 30, md.a, g)
    );
    md.at = L.pts;
    md.face = L.facing;
    md.ghosts.forEach((gh, i) => gh.set(L.pts[i].x, L.pts[i].y, L.facing, true));
    showHand(
      L.seq.map(i => md.movers[i].type),
      m.x,
      m.y
    );
  }

  endMoveDrag() {
    const md = this.moveDrag;
    if (!md) return;
    for (const gh of md.ghosts) gh.remove();
    this.moveDrag = null;
    if (!this.placing) showHand(null);
  }

  finishMoveDrag(md, attackMove) {
    if (!md.at) return;
    if (md.turn) {
      this.game.command({ c: 'face', u: ids(md.movers), h: md.face });
      return;
    }
    const p = formationOrders(md, this.world);
    this.game.command({ c: 'formmove', p, h: md.face, attack: !!attackMove, ...this.formationPace() });
    for (const [, x, y] of p) this.pings.push({ x, y, t: 0, color: attackMove ? '#ffb347' : '#6be675', r: 30 });
    this.sayMove(md.movers, p[0][1], p[0][2], attackMove);
  }

  startPlacing(type, dragging, vesselId = null) {
    if (this.placing?.receipt) return;
    this.cancelPlacing();
    this.placing = { list: [], vessels: [], ghosts: [], slots: [], dragging, ok: false, x: 0, y: 0, heading: 0, turned: false, why: '' };
    this.addPlacing(type, vesselId);
    if (this.placing && !this.placing.list.length) this.cancelPlacing();
    const pl = this.placing;
    const escort = this.selection.find(u => !u.dead && u.isMobile && !u.hyper && u.player === this.player);
    const arrivalHud = this.showcase?.node || (this.game.setup.net?.me === this.game.reserveSupport ? this.game.coopHud : null);
    if (pl && arrivalHud && !dragging && escort) {
      const b = (pl.escortButton = document.createElement('button'));
      b.type = 'button';
      b.className = 'space-arrival-order';
      b.textContent = `Guard ${db.t(escort.type.str('Text_ID')) || escort.type.name} on arrival`;
      b.setAttribute('aria-pressed', 'false');
      b.onclick = () => {
        if (this.placing !== pl || pl.receipt) return;
        pl.escort = pl.escort ? null : escort.id;
        b.setAttribute('aria-pressed', String(!!pl.escort));
      };
      arrivalHud.append(b);
    }
  }

  // A placement for another tool (the sandbox): the same ghosts, formation, wheel turning and drag line as calling in
  // reinforcements, without the reinforcement pool, unit cap or reinforcement zones. onPlace gets the spots and facing
  // of a click and returns whether to stay on for another.
  startCustomPlacing(types, onPlace) {
    this.cancelPlacing();
    const pl = (this.placing = { list: [], ghosts: [], slots: [], dragging: false, ok: false, x: 0, y: 0, heading: 0, turned: false, why: '', onPlace });
    for (const type of types) {
      pl.list.push(type);
      pl.ghosts.push(this.r.makeGhost(ghostModels(type)));
    }
    pl.slots = formation(
      pl.ghosts.map(g => Math.max(40, g.radius || 0)),
      30
    );
    this.hudTimer = 0;
  }

  addPlacing(type, vesselId = null) {
    if (this.placing?.onPlace) this.cancelPlacing();
    const pl = this.placing;
    if (pl?.receipt) return;
    if (!pl || pl.dragging) {
      if (!pl || pl.list.length) return this.startPlacing(type, false, vesselId);
    }
    const have = reserveCards(this.player).find(c => c.type === type && c.id === vesselId)?.count || 0;
    let picked = reinforcePop(type);
    for (const t of pl.list) picked += reinforcePop(t);
    if (pl.list.filter((t, i) => t === type && pl.vessels[i] === vesselId).length >= have || picked > this.world.popRoom(this.player)) {
      if (!pl.list.length) this.cancelPlacing();
      this.game.audio.play('GUI_Bad_Sound');
      return;
    }
    pl.list.push(type);
    pl.vessels.push(vesselId);
    pl.ghosts.push(this.r.makeGhost(ghostModels(type)));
    pl.slots = formation(
      pl.ghosts.map(g => Math.max(40, g.radius || 0)),
      30
    );
    this.hudTimer = 0;
  }

  cancelPlacing() {
    if (!this.placing) return;
    this.commandFeedback?.clear('drop');
    for (const g of this.placing.ghosts) g.remove();
    this.placing.escortButton?.remove();
    this.placing = null;
    showHand(null);
  }

  updatePlacing() {
    const pl = this.placing;
    const g = this.r.pickGround(this.mouse.x, this.mouse.y);
    if (!g) {
      pl.ok = false;
      if (this.commandFeedback) pl.why = 'Outside the battle area';
      showHand(pl.dragging ? null : pl.list, this.mouse.x, this.mouse.y);
      return;
    }
    pl.x = g.x;
    pl.y = g.y;
    if (!pl.turned) {
      const sp = this.player.spawnPoints?.[0];
      if (sp && Number.isFinite(sp.heading)) pl.heading = sp.heading;
      else {
        const st = this.player.station;
        const bx = st && !st.dead ? st.x : 0,
          by = st && !st.dead ? st.y : 0;
        const d = Math.hypot(g.x - bx, g.y - by);
        pl.heading = d > 200 ? Math.atan2(g.y - by, g.x - bx) : Math.atan2(-by, -bx);
      }
    }
    let at = null,
      heading = pl.heading;
    const pr = pl.press,
      radii = pl.ghosts.map(gh => Math.max(40, gh.radius || 0));
    let L;
    if (pr && pl.list.length === 1 && Math.hypot(this.mouse.x - pr.sx, this.mouse.y - pr.sy) > 8) {
      L = { pts: [{ x: pr.x, y: pr.y }], seq: [0] };
      at = L.pts;
      heading = pl.heading = Math.atan2(g.y - pr.y, g.x - pr.x);
      pl.turned = true;
    } else if (pr && Math.hypot(this.mouse.x - pr.sx, this.mouse.y - pr.sy) > 8) {
      L = laidOut(pl.list, radii, pl.perm || 0, r => stretched(r, 30, pr, g));
      at = L.pts;
      if (globalThis.reinforceTurn !== false) heading = L.facing;
    } else {
      const c = pr || g;
      L = laidOut(pl.list, radii, pl.perm || 0, r => formation(r, 30).map(o => slotAt(o, c.x, c.y, pl.heading)));
      at = L.pts;
    }
    showHand(pl.dragging ? null : L.seq.map(i => pl.list[i]), this.mouse.x, this.mouse.y);
    pl.at = at;
    pl.face = heading;
    pl.why = '';
    pl.ok = true;
    pl.ghosts.forEach((gh, i) => {
      const p = at[i],
        why = pl.onPlace ? '' : this.world.cantReinforce(this.player, p.x, p.y, gh.radius || 0, pl.list[i], heading) || '';
      if (why && !pl.why) pl.why = why;
      gh.set(p.x, p.y, heading, !why);
    });
    pl.ok = !pl.why;
  }

  turnPlacing(delta) {
    const pl = this.placing;
    if (pl.press) return;
    pl.turned = true;
    pl.heading += Math.sign(delta) * WHEEL_TURN;
  }

  finishPlacing(x, y) {
    const pl = this.placing;
    if (!pl || pl.receipt) return;
    this.mouse.x = x;
    this.mouse.y = y;
    this.updatePlacing();
    if (!pl.ok) {
      const reason = pl.why || 'Cannot call reinforcements there';
      if (this.commandFeedback) this.commandFeedback.reject('drop', reason);
      else this.game.message(reason, 'bad');
      this.game.audio.play('GUI_Bad_Sound');
      return;
    }
    if (pl.onPlace) {
      const keep = pl.onPlace(
        pl.list.map((type, i) => ({ type, x: pl.at[i].x, y: pl.at[i].y })),
        pl.face
      );
      pl.press = null;
      if (!keep) this.cancelPlacing();
      return;
    }
    // For a single drop, keep the reserve hand until the authoritative worker
    // confirms it. Group deployments retain their existing batch behavior.
    if (this.commandFeedback && this.game.mirror && pl.list.length === 1) {
      const id = this.dropReceipt = (this.dropReceipt || 0) + 1;
      const type = pl.list[0], vesselId = pl.vessels[0];
      const count = reserveCards(this.player).find(c => c.type === type && c.id === vesselId)?.count || 0;
      pl.receipt = { id, more: count > 1 && this.keys.has('ShiftLeft'), x: pl.x, y: pl.y };
      this.game.command({ c: 'reinforce', type: type.name, ...pl.at[0], h: pl.face, ...(vesselId ? { vesselId } : {}), ...(pl.escortButton?.isConnected && pl.escort ? { escort: pl.escort } : {}), receipt: id });
      return;
    }
    let r = null;
    for (let i = 0; i < pl.list.length; i++) {
      const p = pl.at[i];
      r = this.game.command({
        c: 'reinforce',
        type: pl.list[i].name,
        x: p.x,
        y: p.y,
        h: pl.face,
        ...(pl.escortButton?.isConnected && pl.escort ? { escort: pl.escort } : {}),
        ...(pl.vessels[i] ? { vesselId: pl.vessels[i] } : {})
      });
      if (r && r.why) {
        // A script may have consumed a ticket after the card was picked.
        if (
          (this.player.reserveBook?.flagship || this.player.reserveBook?.boarder) &&
          (i || !reserveCards(this.player).some(c => c.type === pl.list[i] && c.id === pl.vessels[i]))
        )
          this.cancelPlacing();
        this.hudTimer = 0;
        return;
      }
    }
    const one = pl.list.length === 1 && pl.list[0],
      left = one ? (reserveCards(this.player).find(c => c.type === one && c.id === pl.vessels[0])?.count || 0) - (r ? 0 : 1) : 0;
    const more = left > 0 && this.keys.has('ShiftLeft');
    if (!more) this.cancelPlacing();
    this.hudTimer = 0;
  }

  dropResult(id, why) {
    const receipt = this.placing?.receipt;
    if (!id || receipt?.id !== id) return false;
    this.placing.receipt = null;
    if (why) {
      if (this.commandFeedback) {
        this.commandFeedback.reject('drop', why, receipt);
        this.game.audio.play('GUI_Bad_Sound');
      } else return false;
    } else if (!receipt.more) this.cancelPlacing();
    else this.commandFeedback?.clear('drop');
    this.hudTimer = 0;
    return true;
  }

  refreshReinforcements() {
    const el = $('reinforce'),
      cards = reserveCards(this.player);
    const sig = reserveSignature(cards);
    if (sig === this.reinSig) return;
    this.reinSig = sig;
    el.replaceChildren();
    if (!cards.length) return;
    const head = document.createElement('div');
    head.className = 'head';
    head.innerHTML = '<span>Reinforcements</span><span>drag onto the map</span>';
    const grid = document.createElement('div');
    grid.className = 'grid';
    for (const card of cards) {
      const { type: t, count: n } = card;
      const d = document.createElement('div');
      d.className = 'b';
      const url = iconFor(t);
      if (url) d.style.backgroundImage = `url(${url})`;
      else d.innerHTML = `<span class="label">${html(typeName(t))}</span>`;
      const c = document.createElement('span');
      c.className = 'n';
      c.textContent = n > 1 ? n : '';
      d.appendChild(c);
      markPortrait(d, t);
      wireReserveCard(d, card, this, this, typeName(t));
      grid.appendChild(d);
    }
    el.append(head, grid);
  }

  useAbilityAt(n) {
    const kind = this.bar ? this.bar.abilityAt(n)?.kind : [...new Set(this.mine().flatMap(s => s.abilities.map(a => a.def.kind)))][n - 1];
    if (kind) this.useAbility(kind);
  }

  useAbility(kind = null) {
    const mine = this.mine();
    if (!kind) {
      for (const s of mine)
        if (s.abilities.length) {
          kind = s.abilities[0].def.kind;
          break;
        }
    }
    const users = mine.filter(s => s.abilityState(kind));
    if (!users.length) return;
    const def = users[0].abilityState(kind).def;
    const anyActive = users.some(s => s.abilityState(kind).active);
    const ready = s => {
      const st = s.abilityState(kind),
        lead = s.isSquad ? s.fighters[0] || s : s;
      return !st.active && !(st.cooldown > 0) && !((lead.abilityLock || 0) > this.world.time);
    };
    const turnOn = users.some(ready);
    if (!anyActive && !turnOn) return;
    if (def.target !== 'none' && (turnOn || users.some(s => autoRetarget(s.abilityState(kind))))) {
      this.arm(this.armed === 'ability:' + kind ? null : 'ability:' + kind);
      return;
    }
    const r = this.game.command({ c: 'ability', u: ids(users), kind, on: turnOn });
    if (!r || r.ok) {
      const t = this.player.faction
        .tuples('SFXEvent_GUI_Toggle_Non_Hero_Ability_' + (turnOn ? 'On' : 'Off'))
        .find(x => x[0].toUpperCase() === kind);
      if (t && t[1]) this.game.audio.play(t[1]);
    }
    this.hudTimer = 0;
  }

  screenOf(s, out = {}) {
    const a = this.iconAt(s);
    if (!s.isSquad) return this.r.project(a.x, a.y, s.z, out);
    this.r.project(a.x, a.y, a.z, out);
    out.y -= ICON_LIFT * this.r.height;
    return out;
  }

  boxCentre(s, out) {
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (const f of s.fighters) {
      if (f.dead) continue;
      if (f.x < x0) x0 = f.x;
      if (f.x > x1) x1 = f.x;
      if (f.y < y0) y0 = f.y;
      if (f.y > y1) y1 = f.y;
      if (f.z < z0) z0 = f.z;
      if (f.z > z1) z1 = f.z;
    }
    if (x0 === Infinity) {
      out.x = s.x;
      out.y = s.y;
      out.z = s.type.num('Layer_Z_Adjust', 0);
    } else {
      out.x = (x0 + x1) / 2;
      out.y = (y0 + y1) / 2;
      out.z = (z0 + z1) / 2;
    }
    return out;
  }

  iconAt(s) {
    // The renderer already interpolates the presented hulls. A second glide
    // toward a saved idle or dogfight cell lets the label drift off the unit.
    return s.isSquad ? this.boxCentre(s, (this._iconAnchor ||= {})) : s;
  }

  screenRadius(s, sp) {
    const a = this.iconAt(s),
      cam = this.r.camera;
    // Perspective size follows the view depth, not the straight-line distance: a ship near the
    // edge of the screen is drawn larger than its distance alone suggests, and its pick circle
    // and corner marks must cover the pixels it actually occupies.
    const e = cam.matrixWorldInverse.elements,
      d = Math.max(1, -(e[2] * a.x + e[6] * a.y + e[10] * a.z + e[14]));
    const k = this.r.height / (2 * Math.tan((cam.fov * Math.PI) / 360) * d);
    return Math.max(12, (s.isSquad ? 80 : s.visualRadius) * k);
  }

  pick(x, y) {
    let best = null,
      bd = Infinity;
    const p = {},
      all = this.world.selectablesInto((this.picking ||= []));
    for (const s of all) {
      if (s._iconFrame !== this.overlayFrame || s.dead || hiddenFromPlay(s) || (s.player.team !== this.player.team && !this.sees(s)) || hiddenInJump(s)) continue;
      const h = s._iconSize / 2 + 2;
      if (Math.abs(x - s._iconX) > h || Math.abs(y - s._iconY) > h) continue;
      const d = Math.hypot(x - s._iconX, y - s._iconY);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    if (best) return best;
    for (const s of all) {
      if (!this.sees(s) || hiddenFromPlay(s) || hiddenInJump(s)) continue;
      this.screenOf(s, p);
      if (p.behind) continue;
      const r = this.screenRadius(s);
      let d = Math.hypot(p.x - x, p.y - y);
      if (d > r) {
        if (d > r * 4 || s.isSquad || !s.hpDriven || !this.hardpointAt(s, x, y, 26)) continue;
        d = r;
      }
      const score = d / r + r * 0.002;
      if (score < bd) {
        bd = score;
        best = s;
      }
    }
    return best;
  }

  // An ability aimed for units that are not selected (the Death Star II's superlaser switch).
  armAbilityFor(kind, users) {
    this.arm('ability:' + kind);
    this.armedUsers = users;
  }

  abilityUsers() {
    return this.armedUsers ? this.armedUsers.filter(unit => !unit.dead) : this.mine();
  }

  paceHoldEnabled() {
    const g = this.game;
    return this.bar?.root.hasAttribute('data-battle-line') && localTactical(g) && !g.controlsLocked && !g.menus?.open &&
      !g.cine?.on && !g.tacticalCinematics?.on && !g.tacticalMovies?.active && !g.over && !this.placing && !this.armed &&
      !this.track?.on && !this.r.chase?.on && !this.direct;
  }
  cancelPaceHold(drop = false) {
    if (this.pendingCommand?.paceStart != null) {
      if (drop) this.pendingCommand = null;
      else delete this.pendingCommand.paceStart;
    }
    if (this.paceHint) this.paceHint.hidden = true;
  }
  updatePaceHold() {
    const press = this.pendingCommand;
    if (press?.paceStart == null) return this.cancelPaceHold();
    if (!this.paceHoldEnabled()) return this.cancelPaceHold(true);
    if (this.moveDrag?.on || this.turnDrag || this.keys.has('ControlLeft') || this.keys.has('ControlRight') ||
        this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('AltLeft') || this.keys.has('AltRight'))
      return this.cancelPaceHold();
    const elapsed = performance.now() - press.paceStart;
    if (elapsed < 180) return;
    const hint = (this.paceHint ||= Object.assign(document.body.appendChild(document.createElement('div')), { className: 'deck-pace-hint' }));
    const text = movePaceText(movePaceAt(elapsed));
    if (hint.hidden || hint.textContent !== text) {
      hint.textContent = text;
      hint.hidden = false;
      hint.style.left = Math.max(4, Math.min(innerWidth - hint.offsetWidth - 4, press.x + 14)) + 'px';
      hint.style.top = Math.max(4, press.y - 29) + 'px';
    }
  }
  formationPace(override) {
    const value = override ?? (this.bar?.root.hasAttribute('data-battle-line') ? 'default' : this.tacticalDesk?.paceValue());
    return value && value !== 'default' ? { formationPace: value } : {};
  }

  arm(mode) {
    this.armedUsers = null;
    this.groupTargeting = false;
    if (
      mode &&
      mode !== 'special' &&
      mode !== 'beacon' &&
      !mode.startsWith('ability:') &&
      !this.mine().some(s => s.isSquad || s.isMobile || s.hasWeapons)
    )
      mode = null;
    if (mode !== this.armed) this.commandFeedback?.clear('attack');
    this.armed = mode;
    this.hudTimer = 0;
  }

  runArmed(x, y, fast = false) {
    if (this.armed.startsWith('doctrine:')) {
      const at=this.r.pickGround(x,y), [,kind,mode]=this.armed.split(':');
      if (!at) return false;
      this.game.command({c:'doctrine',kind,mode,u:ids(this.mine()),x:at.x,y:at.y});
      return true;
    }
    if (this.armed === 'relocate-waypoint') return this.tacticalDesk?.relocateAt(x, y) ?? true;
    if (this.armed.startsWith('ability:')) return this.runAbility(this.armed.slice(8), x, y);
    if (this.armed === 'beacon') {
      const g = this.r.pickGround(x, y);
      if (g && this.game.beaconReady?.()) this.game.command({ c: 'beacon', x: g.x, y: g.y, z: 0 });
      return true;
    }
    if (this.armed === 'special') {
      const sp = playerSpecial(this.world, this.player),
        hit = this.pick(x, y);
      if (!sp) return true;
      if (!hit || !specialTargets(this.world, sp, hit)) {
        this.game.message('Not a valid target', 'bad');
        this.game.audio.play('GUI_Bad_Sound');
        return false;
      }
      const r = this.game.command({ c: 'special', t: hit.id });
      if (r && r.why) return true;
      this.pingTarget(hit, null, '#ff5a4d');
      return true;
    }
    const mine = this.mine().filter(s => s.isSquad || s.isMobile || s.hasWeapons);
    if (!mine.length) return true;
    const voice = this.voiceOf(mine);
    const hit = this.systemUnder(this.hover, x, y) || this.pick(x, y);
    const hostile = hit && hit.player.id >= 0 && hit.player.team !== this.player.team && !hit.isPad;
    if (this.armed === 'attack') {
      if (!hostile) {
        if (this.commandFeedback) {
          const reason = hit?.player.team === this.player.team ? 'That unit is friendly.' : 'No visible enemy at that point.';
          this.commandFeedback.reject('attack', reason);
          this.game.audio.play('GUI_Bad_Sound');
        } else this.game.message('Select an enemy to attack', 'bad');
        return false;
      }
      this.commandFeedback?.clear('attack');
      const hp = this.hardpointAt(hit, x, y);
      this.game.command({ c: 'attack', u: ids(mine), t: hit.id, hp: hp && hit.hardpoints ? hit.hardpoints.indexOf(hp) : -1 });
      this.pingTarget(hit, hp, '#ff5a4d');
      this.sayAttack(mine, hp);
      return true;
    }
    if (this.armed === 'guard') {
      const friend = hit && hit.player.team === this.player.team && !hit.isPad && !mine.includes(hit) ? hit : null;
      const g = friend || this.r.pickGround(x, y);
      if (!g) return false;
      this.game.command({ c: 'guard', u: ids(mine), t: friend ? friend.id : 0, x: g.x, y: g.y });
      if (friend) this.pingTarget(friend, null, '#4fb3ff');
      else this.pings.push({ x: g.x, y: g.y, t: 0, color: '#4fb3ff', r: 50 });
      this.say(voice, 'SFXEvent_Guard', 'SFXEvent_Move');
      return true;
    }
    const g = this.r.pickGround(x, y);
    if (!g) return false;
    const w = this.world;
    g.x = Math.max(w.min.x, Math.min(w.max.x, g.x));
    g.y = Math.max(w.min.y, Math.min(w.max.y, g.y));
    const am = this.armed === 'attackmove',
      way = this.armed === 'waypoint';
    this.game.command({ c: 'move', u: ids(mine), x: g.x, y: g.y, attack: am, waypoint: way, fast: fast && !way, ...this.formationPace() });
    this.pings.push({ x: g.x, y: g.y, t: 0, color: am ? '#ffb347' : way ? '#7fd4ff' : '#6be675', r: 40 });
    this.sayMove(mine, g.x, g.y, am);
    return true;
  }

  runAbility(kind, x, y) {
    const users = this.abilityUsers().filter(s => s.abilityState(kind));
    if (!users.length) return true;
    const def = users[0].abilityState(kind).def;
    let target;
    if (def.target === 'unit') {
      target = this.pick(x, y);
      if (!target || target.player.id < 0 || target.player.team === this.player.team || target.isPad) {
        this.game.message('Select an enemy target', 'bad');
        return false;
      }
    } else {
      const hit = this.pick(x, y);
      target = hit && !hit.isPad ? { x: hit.x, y: hit.y, z: hit.z } : this.r.pickGround(x, y);
      if (!target) return false;
    }
    const order = { c: 'ability', u: ids(users), kind, on: true, ...(this.groupTargeting ? { one: true } : {}) };
    const r = this.game.command(def.target === 'unit'
      ? { ...order, t: target.id }
      : { ...order, x: target.x, y: target.y, z: target.z || 0 });
    if (r && !r.ok) return false;
    if (def.target === 'unit') this.pingTarget(target, null, '#ffd76a');
    else {
      this.pings.push({ x: target.x, y: target.y, t: 0, color: '#ffd76a', r: 50 });
      this.radarClick(target.x, target.y, true);
    }
    if (kind === 'BARRAGE') this.say(this.voiceOf(users), 'SFXEvent_Barrage', 'SFXEvent_Attack');
    else if (def.target === 'unit') this.say(this.voiceOf(users), 'SFXEvent_Attack_With_Non_Hero_Ability', 'SFXEvent_Attack');
    this.hudTimer = 0;
    return true;
  }

  // The object under the mouse, once a frame. While the mouse rests, the hovered object stays hovered for as long
  // as the cursor is still on it: a squadron icon or a small ship crossing over it (own fighters swarming the
  // enemy they attack) no longer takes the hover for a frame and hands it back, which flipped the pointer between
  // the attack and the select or move pointer many times a second.
  updateHover(m) {
    const prev = this.hover,
      can = m.inside && !this.drag?.box && !this.placing,
      resting = can && !!prev && m.x === this.hoverX && m.y === this.hoverY;
    this.hoverX = m.x;
    this.hoverY = m.y;
    if (resting && this.stillUnder(prev, m.x, m.y)) return (this.hover = prev);
    const onSystem = prev && can && this.systemUnder(prev, m.x, m.y);
    this.hover = onSystem ? prev : can ? this.pick(m.x, m.y) : null;
    if (
      !this.hover &&
      prev &&
      !prev.dead &&
      !prev.isSquad &&
      prev.hpDriven &&
      m.inside &&
      this.sees(prev) &&
      this.amongHardpoints(prev, m.x, m.y)
    )
      this.hover = prev;
    return this.hover;
  }

  // Whether the cursor is still on this object by the tests pick() uses: its icon, its screen circle, or for a
  // ship with hardpoints a hardpoint or the spread of its hardpoints.
  stillUnder(s, x, y) {
    if (!s || s.dead || hiddenFromPlay(s) || !this.sees(s) || hiddenInJump(s)) return false;
    if (s._iconFrame === this.overlayFrame) {
      const h = s._iconSize / 2 + 2;
      if (Math.abs(x - s._iconX) <= h && Math.abs(y - s._iconY) <= h) return true;
    }
    const p = this.screenOf(s, (this._still ||= {}));
    if (!p.behind && Math.hypot(p.x - x, p.y - y) <= this.screenRadius(s)) return true;
    return !s.isSquad && !!s.hpDriven && (!!this.hardpointAt(s, x, y, 26) || this.amongHardpoints(s, x, y));
  }

  systemUnder(unit, x, y) {
    if (!unit || unit.dead || unit.isSquad || hiddenFromPlay(unit) || !unit.hpDriven || !this.sees(unit)) return null;
    return this.hardpointAt(unit, x, y) ? unit : null;
  }

  amongHardpoints(unit, x, y, margin = 40) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    const w = {},
      p = {};
    this.screenOf(unit, p);
    if (!p.behind) {
      x0 = x1 = p.x;
      y0 = y1 = p.y;
    }
    for (const h of unit.hardpoints) {
      if (!h.alive || !h.targetable || !h.destroyable) continue;
      h.worldPos(w);
      this.r.project(w.x, w.y, w.z, p);
      if (p.behind) continue;
      if (p.x < x0) x0 = p.x;
      if (p.x > x1) x1 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.y > y1) y1 = p.y;
    }
    return x >= x0 - margin && x <= x1 + margin && y >= y0 - margin && y <= y1 + margin;
  }

  repairTarget(x, y) {
    const h = this.hover;
    if (!h || h.dead || !h.isStation || h.player.id < 0 || h.player.team !== this.player.team) return null;
    const hp = this.hardpointAt(h, x, y);
    return hp && hp.health < hp.maxHealth * 0.99 ? hp : null;
  }

  hardpointAt(unit, x, y, reach = 20) {
    if (unit.isSquad || !unit.hpDriven) return null;
    let best = null,
      bd = reach;
    const w = {},
      p = {};
    for (const h of unit.hardpoints) {
      if (!h.alive || !h.targetable || !h.destroyable) continue;
      h.worldPos(w);
      this.r.project(w.x, w.y, w.z, p);
      if (p.behind) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) {
        bd = d;
        best = h;
      }
    }
    return best;
  }

  canSelect(s) {
    const me = this.player;
    if (!s || s.dead || s.type.bool('Not_Really_Selectable')) return false;
    if (s.isPad) return s.padOwner === me;
    return s.player === me || (s.player.id >= 0 && s.player.team === me.team && s.type.bool('Is_Community_Property'));
  }

  select(list, add) {
    if (!add) for (const s of this.selection) s.selected = false;
    const next = add ? this.selection.slice() : [];
    const fresh = list.filter(s => !next.includes(s));
    for (const s of list) if (!next.includes(s)) next.push(s);
    this.selection = next;
    for (const s of next) s.selected = true;
    this.game.tacticalStory?.selected?.(fresh);
    // A roster card, a hero row or a ship on the field answers with its selection
    // voice. The wrapper (squadron) is not the speaker: its first live body is.
    const speaker = selectionSpeaker(list, s => s.player === this.player);
    if (speaker) {
      this.speaker = speaker.entry;
      const voice = selectionVoiceName(speaker);
      if (voice) this.speak(voice);
    }
    this.selSig = '';
  }

  contextShipAt(x, y) {
    const last = this.hover;
    return this.systemUnder(last, x, y) || this.pick(x, y) || (last && !last.dead && this.sees(last) && !hiddenInJump(last) ? last : null);
  }
  commandAt(x, y, attackMove, waypoint = false, fast = false, pace) {
    const mine = this.mine().filter(s => s.isSquad || s.isMobile || s.hasWeapons);
    if (!mine.length) return;
    const hit = this.contextShipAt(x, y);
    if (hit && hit.player.team !== this.player.team && hit.player.id >= 0 && !hit.isPad) {
      const hp = this.hardpointAt(hit, x, y);
      const priority = this.hardpointPriority?.value;
      this.game.command({ c: 'attack', u: ids(mine), t: hit.id, hp: hp && hit.hardpoints ? hit.hardpoints.indexOf(hp) : -1,
        ...(!hp && priority && priority !== 'native' ? { priority } : {}) });
      this.pingTarget(hit, hp, '#ff5a4d');
      this.sayAttack(mine, hp);
      return;
    }
    const g = this.r.pickGround(x, y);
    if (!g) return;
    const w = this.world;
    g.x = Math.max(w.min.x, Math.min(w.max.x, g.x));
    g.y = Math.max(w.min.y, Math.min(w.max.y, g.y));
    this.game.command({ c: 'move', u: ids(mine), x: g.x, y: g.y, attack: !!attackMove, waypoint: !!waypoint, fast: !!fast, ...this.formationPace(hit ? undefined : pace) });
    this.pings.push({ x: g.x, y: g.y, t: 0, color: attackMove ? '#ffb347' : waypoint ? '#7fd4ff' : '#6be675', r: 40 });
    this.radarClick(g.x, g.y, attackMove);
    this.sayMove(mine, g.x, g.y, attackMove);
  }

  radarClick(x, y, attack, twice = false) {
    this.radar.click(x, y, attack, twice);
  }

  minimapClick(e) {
    if (this.game.controlsLocked) return;
    const cv = $('minimap'), w = this.world, sx = w.max.x - w.min.x, sy = w.max.y - w.min.y;
    const point = radarFractions(cv.getBoundingClientRect(), e.clientX, e.clientY, sx, sy, diamondRadar(cv));
    if (!point) return;
    if (e.button === 0) this.following = null;
    const x = w.min.x + point[0] * sx,
      y = w.max.y - point[1] * sy;
    const armed = (e.button === 0 || e.button === 2) && ['attackmove', 'guard', 'move', 'waypoint'].includes(this.armed) ? this.armed : null;
    if (e.button === 2 || armed) {
      if (e.type === 'mousemove') {
        e.preventDefault();
        return;
      }
      const mine = this.mine().filter(s => s.isSquad || s.isMobile || s.hasWeapons);
      if (mine.length) {
        const attack = armed ? armed === 'attackmove' : e.ctrlKey;
        const waypoint = armed === 'waypoint' || (armed !== 'guard' && e.button === 2 && e.shiftKey);
        if (armed === 'guard') this.game.command({ c: 'guard', u: ids(mine), t: 0, x, y });
        else this.game.command({ c: 'move', u: ids(mine), x, y, attack: !!attack, waypoint: !!waypoint, fast: e.detail >= 2 && !waypoint, ...this.formationPace() });
        this.pings.push({ x, y, t: 0, color: attack ? '#ffb347' : waypoint ? '#7fd4ff' : '#6be675', r: 40 });
        this.radarClick(x, y, attack);
        if (armed === 'guard') this.say(this.voiceOf(mine), 'SFXEvent_Guard', 'SFXEvent_Move');
        else this.sayMove(mine, x, y, attack);
      }
      if (armed && !e.shiftKey && armed !== 'waypoint' && armed !== 'attackmove') this.arm(null);
    } else {
      this.r.rig.x = x;
      this.r.rig.y = y;
      this.r.rig.clamp();
    }
    e.preventDefault();
  }

  waypointsUp() {
    return prefs.showWaypoints || this.keys.has('AltLeft') || this.keys.has('AltRight') || this.armed === 'waypoint';
  }

  waypointPaths() {
    const out = (this._wpPaths ||= []);
    out.length = 0;
    if (!this.waypointsUp()) return out;
    for (const u of this.selection) {
      const o = u.order;
      if (u === this.spaceOrders?.ship || u.dead || u.player !== this.player || !o || (o.kind !== 'move' && o.kind !== 'attackmove') || o.x === undefined) continue;
      const z = u.isSquad ? this.iconAt(u).z : u.z || 0,
        pts = [
          { x: u.x, y: u.y, z, start: true },
          { x: o.x, y: o.y, z: 0 }
        ];
      for (const q of u.queue || [])
        if ((q.kind === 'move' || q.kind === 'attackmove') && q.x !== undefined) pts.push({ x: q.x, y: q.y, z: 0 });
      out.push(pts);
    }
    return out;
  }

  updateWaypointBeacons() {
    const pool = (this.beacons ||= []),
      paths = this.waypointPaths();
    let n = 0;
    const file = (this.beaconFile ??= db.constants.str('WaypointFlagModelName').trim());
    const data = file && getModelData(file);
    if (data)
      for (const pts of paths)
        for (const p of pts) {
          if (p.start) continue;
          let b = pool[n];
          if (!b) {
            const inst = buildModel(data);
            b = pool[n] = new THREE.Group();
            b.add(inst.root);
            this.r.scene.add(b);
            this.r.addIdle(inst, file);
          }
          b.position.set(p.x, p.y, p.z);
          b.visible = true;
          n++;
        }
    for (let i = n; i < pool.length; i++) pool[i].visible = false;
  }

  drawWaypointLines(g) {
    const paths = this._wpPaths;
    if (!paths || !paths.length) return;
    const a = (this._wa ||= {}),
      b = (this._wb ||= {});
    g.strokeStyle = 'rgba(255,128,128,0.5)';
    g.lineWidth = 2;
    g.beginPath();
    for (const pts of paths)
      for (let i = 1; i < pts.length; i++) {
        this.r.project(pts[i - 1].x, pts[i - 1].y, pts[i - 1].z, a);
        this.r.project(pts[i].x, pts[i].y, pts[i].z, b);
        if (!a.behind && !b.behind) {
          g.moveTo(a.x, a.y);
          g.lineTo(b.x, b.y);
        }
      }
    g.stroke();
  }

  update(dt) {
    const rig = this.r.rig,
      k = this.keys;
    this.syncCommandAids();
    this.spaceOrders?.update(this);
    this.updateWaypointBeacons();
    const w = this.world;
    if (w.beacons) {
      this.beaconView ||= new BeaconView(this.r.scene, 'Space_Model_Name', {
        colorOf: p => p.color,
        onModel: (inst, file) => this.r.addIdle(inst, file)
      });
      this.beaconView.update(w.beacons.live(w.time).filter(b => b.owner.team === this.player.team));
    }
    const pan = rig.dist * 0.9 * dt * scrollScale() * prefs.pan;
    const g = this.game, m = this.mouse;
    this.showcase?.update(dt, !g.endScreen && !g.cine?.on && !g.controlsLocked && !g.tacticalMovies?.active && !g.menus?.open);
    const edge = !this.drag && !this.panDrag && !this.turnDrag && !this.direct && !this.track?.on && !this.r.chase?.on && !g.menus?.open && !g.chatDlg &&
      !g.controlsLocked && !g.cine?.on && !g.tacticalCinematics?.on && !g.tacticalMovies?.active && !g.setup.attract && !g.over && this.edgeCursor();
    let px = panAxis(k, 'SCROLL_RIGHT', 'SCROLL_LEFT', edge?.right),
        py = panAxis(k, 'SCROLL_UP', 'SCROLL_DOWN', edge?.forward);
    // A story's SCROLL_LOCK holds the camera still.
    if (g.scrollLocked) px = py = 0;
    if (this.direct) {
      px = py = 0;
      this.driveDirect();
    }
    (this.arcView ||= new ArcView(this.r.scene)).update(this.direct ? this.world.directArcs(this.direct, (this.arcs ||= [])) : NO_ARCS);
    const f = this.following;
    if (f && (f.dead || (f.isSquad && !f.fighters.length) || px || py || this.panDrag)) this.following = null;
    if (this.track?.on && this.following !== f) this.endTrack();
    else if (f && this.following) {
      const c = this.track?.on ? this.track.focus(f) : f;
      rig.x = c.x;
      rig.y = c.y;
      if (this.track?.on) rig.z = c.z;
    }
    if (px || py) rig.pan(px * pan, py * pan);
    if (held(k, 'ROTATE_LEFT')) rig.yaw -= dt * 1.2 * prefs.turn;
    if (held(k, 'ROTATE_RIGHT')) rig.yaw += dt * 1.2 * prefs.turn;
    if (held(k, 'TILT_UP')) rig.tilt(-dt * 0.9 * prefs.turn);
    if (held(k, 'TILT_DOWN')) rig.tilt(dt * 0.9 * prefs.turn);
    if (k.has('PageUp')) rig.dist *= Math.exp(-dt * 1.5);
    if (k.has('PageDown')) rig.dist *= Math.exp(dt * 1.5);
    rig.clamp();

    this.selection = this.selection.filter(s => {
      if (!s.dead && !hiddenFromPlay(s)) return true;
      s.selected = false;
      return false;
    });
    this.updateHover(m);
    const pointers = (this.pointers ||= new Pointers(this.r.dom));
    if (this.armed?.startsWith('ability:')) {
      const kind = this.armed.slice(8);
      if (
        !this.abilityUsers().some(s => {
          const st = s.abilityState(kind);
          return st && ((!st.active && !(st.cooldown > 0)) || autoRetarget(st));
        })
      )
        this.arm(null);
    }
    if (this.armed === 'special') {
      const sp = playerSpecial(this.world, this.player),
        action = sp ? (sp.weapon ? sp.weapon.action : sp.station.type.num('Special_Weapon_Target_Action_Index', 0)) : 0;
      pointers.set(
        'POINTER_ATTACK_WITH_SPECIAL_WEAPON_' + (sp && this.hover && specialTargets(this.world, sp, this.hover) ? Math.min(2, action) : 'INVALID')
      );
    } else if (!this.armed && !this.placing && !this.drag?.box && !this.direct && m.inside && this.repairTarget(m.x, m.y)) {
      pointers.set('POINTER_REPAIR_HARDPOINT');
    } else {
      const h = this.hover,
        sel = this.selection.filter(s => s.player === this.player && (s.isSquad || s.isMobile || s.hasWeapons));
      pointers.set(
        tacticalPointer({
          turning: !!this.turnDrag,
          direct: this.direct ? (this.world.directBears(this.direct, this.direct.direct?.target) ? 'in' : 'out') : null,
          box: this.drag?.box,
          armed: this.armed,
          placing: this.placing,
          hover: !h ? null : h.player === this.player ? 'own' : h.player.id >= 0 && h.player.team !== this.player.team ? 'enemy' : 'other',
          act: sel.length > 0,
          attack: sel.some(s => s.hasWeapons || (s.isSquad && s.fighters.some(f => !f.dead && f.hasWeapons))),
          force: k.has('ControlLeft') || k.has('ControlRight')
        })
      );
    }
    if (this.placing) this.updatePlacing();
    if (this.fleetPanel) this.showcase.avoidReserveTray(this.bar?.reinforceOpen);
    this.commandFeedback?.update(this);
    this.fleetPanel?.update();
    if (this.moveDrag) this.updateMoveDrag();
    this.updatePaceHold();
    this.spaceFormation?.update(this);
    this.spaceProduction?.update(this, dt);
    this.fleetStances?.update();
    this.abilityGroup?.update();
    this.tacticalPlan?.update();
    this.tacticalDesk?.update();
    this.reserveBudget?.update();
    for (const { button, ready, status } of this.supportButtons || []) {
      button.disabled = !ready(this.mine()) || this.game.over || this.game.controlsLocked || this.game.menus?.open;
      const label = status();
      if (button.textContent !== label) button.textContent = label;
    }
    this.r.updateSelection(this.game.endScreen || this.track?.on ? [] : this.selection, this.player);
    this.r.fogPlacing = !!this.placing && !this.placing.onPlace;
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.15;
      this.refreshHud();
    } else if (this.bar) this.bar.refreshCredits();
  }

  drawPredictionPaths(g) {
    const me = this.player,
      p = (this._pp ||= {}),
      q = (this._pq ||= {});
    g.strokeStyle = 'rgba(128,255,128,0.5)';
    g.lineWidth = 1;
    g.beginPath();
    for (const u of this.selection) {
      const o = u.order;
      if (
        u.dead ||
        u.isSquad ||
        u.isFighter ||
        !u.isMobile ||
        u.player !== me ||
        !o ||
        (o.kind !== 'move' && o.kind !== 'attackmove') ||
        o.x === undefined
      )
        continue;
      const r = u.route,
        pts = r && r.pts && (r.gx - o.x) ** 2 + (r.gy - o.y) ** 2 <= 150 * 150 ? r.pts : null;
      let lx = u.x,
        ly = u.y;
      this.r.project(lx, ly, u.z, p);
      const to = (x, y) => {
        if ((x - lx) ** 2 + (y - ly) ** 2 <= 400) return;
        this.r.project(x, y, u.z, q);
        if (!p.behind && !q.behind) {
          g.moveTo(p.x, p.y);
          g.lineTo(q.x, q.y);
        }
        lx = x;
        ly = y;
        p.x = q.x;
        p.y = q.y;
        p.behind = q.behind;
      };
      if (pts) for (let i = r.i; i < pts.length; i++) if (!pts[i].turn) to(pts[i].x, pts[i].y);
      to(o.x, o.y);
    }
    g.stroke();
  }

  sees(s) {
    return spaceContactVisible(this.world, this.game.observer ? this.world.viewer : this.player, s);
  }

  drawOverlay(g) {
    if (this.game.endScreen) return;
    this.showcase?.draw(g, this.r);
    this.game.convoy?.draw(g, this.r);
    this.game.warGame?.draw(g, this.r);
    this.game.relays?.draw(g, this.r);
    this.game.race?.draw(g, this.r);
    this.game.coopPlan?.draw(g, this.r);
    this.tacticalPlan?.draw(g, this.r);
    this.tacticalDesk?.draw(g, this.r);
    if (this.world.tacticalDoctrine) {
      const mark=this.mine().find(s=>s.order?.interceptZone)?.order;
      if(mark) {
        g.save();g.strokeStyle='#9ee8fe';g.setLineDash([6,6]);g.beginPath();let pen=false;
        for(let i=0;i<=32;i++){
          const a=i*Math.PI/16,p=this.r.project(mark.x+zoneRadius*Math.cos(a),mark.y+zoneRadius*Math.sin(a),0,{});
          if(p.behind){pen=false;continue;} if(pen)g.lineTo(p.x,p.y);else g.moveTo(p.x,p.y);pen=true;
        }
        g.stroke();g.restore();
      }
    }
    this.spaceOverview?.update(this);
    const p = {},
      me = this.player;
    const decoy = this.world.decoy;
    if (this.showcase && decoy?.owner === me.id && decoy.until > this.world.time) {
      this.r.project(decoy.x, decoy.y, 0, p);
      if (!p.behind && p.x >= 0 && p.x <= this.r.width && p.y >= 18 && p.y <= this.r.height) {
        g.save();
        g.strokeStyle = '#a0e8ff';
        g.fillStyle = '#e5f9ff';
        g.setLineDash([3, 3]);
        g.beginPath();
        g.arc(p.x, p.y, 11, 0, Math.PI * 2);
        g.stroke();
        g.font = '12px system-ui';
        g.textAlign = 'center';
        g.fillText('Sensor decoy', p.x, p.y - 15);
        g.restore();
      }
    }
    const unit = Math.min(this.r.height / 768, this.r.width / 1024);
    const iconSize = Math.max(22, Math.round(28 * unit));
    const gb = this.grabBar(),
      grab = gb && gb.blank ? Math.max(16, Math.round(gb.blank.w * gb.scale * unit)) : 0;
    const grabHealth = gb && gb.health ? Math.max(10, Math.round(gb.health.w * gb.healthScale * unit)) : 0;
    this.overlayFrame = (this.overlayFrame || 0) + 1;
    const shown = this.world.selectablesInto((this.shown ||= []));
    const badgeStyle = remasteredUnitBadges(), compactMarkers = badgeStyle && battleLineMarkers(this.bar);
    if (!this.bar?.root.hasAttribute('data-battle-line') && this.contactMemory && (prefs.lastKnownContacts || this.tacticalDesk?.layers.contacts)) {
      this.contactMemory.update(this, shown);
      if (prefs.lastKnownContacts && this.spaceOverview.active) this.contactMemory.draw(g, this);
    } else this.contactMemory?.clear();
    for (const s of shown) {
      // A capture point shows the owner the viewer last saw, not one it changed to out of sight.
      const owner = s.capture && this.world.shownOwner ? this.world.shownOwner(s) : s.player.id >= 0 ? s.player : null,
        enemy = !!owner && owner.team !== me.team;
      if (s.player.team !== me.team && s.player.id >= 0 && !this.sees(s)) continue;
      if (hiddenFromPlay(s) || hiddenInJump(s)) continue;
      this.screenOf(s, p);
      if (p.behind || p.x < -100 || p.x > this.r.width + 100 || p.y < -100 || p.y > this.r.height + 100) continue;
      if (owner && this.spaceOverview?.paint(g, s, p.x, p.y, enemy, s === this.hover)) {
        // Same icon picking, hover and box-selection paths as the tactical view.
        s._iconFrame = this.overlayFrame;
        s._iconSize = 26;
        s._iconX = p.x;
        s._iconY = p.y;
        continue;
      }
      const size = badgeStyle ? iconSize : grab ? grab : s.isSquad || s.isFighter ? Math.round(iconSize * 0.9) : iconSize;
      const hasIcon = (unitIcon(s) || !!this.world.flagshipRiders?.has(s)) && this.drawUnitIcon(g, s, p.x, p.y, enemy, size, badgeStyle, owner, compactMarkers);
      const modernBadge = hasIcon && badgeStyle;
      // the size on screen only matters without an icon, or for the corners drawn around a selected or hovered unit
      const contrast = prefs.combatReadability && s.selected;
      const cornered = contrast || !this.r.rings && (s.selected || s === this.hover);
      const r = !hasIcon || cornered ? Math.min(Math.max(contrast ? 16 : 0, this.screenRadius(s)), 260) : 0;
      const col = !owner ? '#b9c4cf' : enemy ? '#ff5a4d' : owner === me ? '#6be675' : (owner._hex ||= '#' + owner.color.getHexString());
      if (cornered) {
        g.strokeStyle = contrast ? '#fff2bd' : col;
        g.lineWidth = contrast ? 3 : s.selected ? 1.6 : 1;
        g.globalAlpha = s.selected ? 0.95 : 0.6;
        const c = Math.max(5, r * 0.3);
        g.beginPath();
        for (const [sx, sy] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1]
        ]) {
          g.moveTo(p.x + sx * r, p.y + sy * r - sy * c);
          g.lineTo(p.x + sx * r, p.y + sy * r);
          g.lineTo(p.x + sx * r - sx * c, p.y + sy * r);
        }
        g.stroke();
        g.globalAlpha = 1;
      }
      if (!s.isPad) {
        const w = overlayBarWidth(s, hasIcon, r, size, grabHealth),
          x = p.x - w / 2,
          y = hasIcon ? p.y + size / 2 + 9 : p.y - r - 9;
        const focus = s === this.hover || (s.selected && !s.type.bool('GUI_Hide_Health_Bar'));
        if (!modernBadge) paintSpaceVitals(g, s, focus, p.x, y, w, focus);
        const headerY = modernBadge ? unitBadgeTop(p.y, size, compactMarkers) : p.y - size / 2;
        if (!enemy && s.player.id >= 0) {
          const a = shownAbility(s.abilities),
            name = a && abilityIconName(a.def.kind, a.def.icon),
            rect = name && iconCanvasRect(name);
          if (rect) {
            const z = Math.round(size * 0.8),
              top = hasIcon ? headerY - z - 3 : y - z - 8;
            g.drawImage(iconAtlas(), rect.x, rect.y, rect.w, rect.h, Math.round(p.x - z / 2), Math.round(top), z, z);
          }
        }
        if (hasIcon && s.carrier && !enemy && s.player.id >= 0) {
          const rect = iconCanvasRect('i_garrison_flag.tga');
          if (rect) {
            const k = size / 28,
              fw = Math.round(rect.w * k),
              fh = Math.round(rect.h * k);
            const fx = Math.round(p.x + Math.max(size, w) / 2 + 1);
            g.drawImage(iconAtlas(), rect.x, rect.y, rect.w, rect.h, fx, Math.round(y + 3 - fh), fw, fh);
          }
        }
        if (s.construction) {
          g.fillStyle = 'rgba(0,0,0,0.6)';
          g.fillRect(x - 1, y + 5, w + 2, 4);
          g.fillStyle = '#ffd76a';
          g.fillRect(x, y + 6, w * (1 - s.construction.left / s.construction.total), 2);
        }
        if (s === this.hover && this.game.setup.net && owner && owner !== me) {
          const ty = hasIcon ? headerY - 5 : y - 10;
          g.font = 'bold 12px "Segoe UI", sans-serif';
          g.textAlign = 'center';
          const tw = g.measureText(owner.name).width;
          g.fillStyle = 'rgba(0,0,0,0.7)';
          g.fillRect(p.x - tw / 2 - 4, ty - 12, tw + 8, 16);
          g.fillStyle = owner._hex ||= '#' + owner.color.getHexString();
          g.fillText(owner.name, p.x, ty);
        }
      }
    }
    if ((this.predictionPaths ??= db.constants.bool('ShouldDisplayPredictionPaths', false))) this.drawPredictionPaths(g);
    this.drawWaypointLines(g);
    const W = this.world,
      vbit = W.viewer && W.fog && !W.reveal ? W.viewer.bit : 0;
    for (const u of W.units) {
      if (u.dead || !u.capture) continue;
      // A pad hides under what is built on it; while the viewer cannot see that, the pad still shows what it last saw.
      const child = u.padChild;
      if (child && (!vbit || child.player.team === W.viewer.team || child.seenBy & vbit)) continue;
      this.r.project(u.x, u.y, u.z, p);
      if (p.behind) continue;
      const owner = W.shownOwner ? W.shownOwner(u) : u.isPad ? u.padOwner : u.player.id >= 0 ? u.player : null;
      const c = u.capture;
      g.lineWidth = 2;
      if (owner) {
        g.strokeStyle = '#' + owner.color.getHexString();
        g.beginPath();
        g.arc(p.x, p.y, 15, 0, 6.283);
        g.stroke();
      }
      if (globalThis.showCaptureBars && c.by && c.by !== owner && c.progress > 0 && c.progress < c.time && (!W.viewWatches || W.viewWatches(u))) {
        g.strokeStyle = '#' + c.by.color.getHexString();
        g.beginPath();
        g.arc(p.x, p.y, 19, -1.57, -1.57 + (6.283 * c.progress) / c.time);
        g.stroke();
      }
    }
    let n = 0;
    for (const pg of this.pings) {
      pg.t += 0.016;
      if (pg.t > 0.6) continue;
      this.r.project(pg.x, pg.y, pg.z || 0, p);
      g.strokeStyle = pg.color;
      g.globalAlpha = 1 - pg.t / 0.6;
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(p.x, p.y, 8 + pg.t * 40, (8 + pg.t * 40) * 0.6, 0, 0, 6.283);
      g.stroke();
      if (pg.twice) {
        g.beginPath();
        g.ellipse(p.x, p.y, 4 + pg.t * 70, (4 + pg.t * 70) * 0.6, 0, 0, 6.283);
        g.stroke();
      }
      this.pings[n++] = pg;
    }
    this.pings.length = n;
    g.globalAlpha = 1;
    this.spaceOrders?.draw(g, this.r);
    if (this.showcase && this.moveDrag?.on && this.moveDrag.at && this.moveDrag.movers.length) {
      drawFormationPlan(g, this.r, this.moveDrag, this.world, this.keys.has('ControlLeft') || this.keys.has('ControlRight'));
    }
    if (this.drag && this.drag.box) {
      const d = this.drag;
      const tone = (this.boxTone ||= selectionBoxColors(this.player?.faction));
      g.strokeStyle = tone.stroke;
      g.fillStyle = tone.fill;
      g.lineWidth = 3;
      g.fillRect(d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0);
      g.strokeRect(d.x0 + 0.5, d.y0 + 0.5, d.x1 - d.x0, d.y1 - d.y0);
    }
    const hv = this.hover;
    const tracked = new Set();
    for (const s of this.selection) {
      if (s.dead || s.player !== me) continue;
      const hp = s.isSquad ? s.order?.hp : s.targetHp;
      if (hp?.alive && !hp.unit.dead && this.sees(hp.unit) && !hiddenInJump(hp.unit)) tracked.add(hp);
    }
    const drawHp = (h, focus, isTracked) => {
      const w = {};
      h.worldPos(w);
      this.r.project(w.x, w.y, w.z, p);
      if (p.behind) return;
      // A hardpoint shows its health by its reticle's tint, as in the original game; the bar under it is a tweak.
      const f = h.health / h.maxHealth;
      const color = f >= 0.66 ? '#6be675' : f >= 0.33 ? '#f2c744' : '#ff5a4d';
      const img = reticle(h.kind, isTracked || focus, color);
      const s = focus ? 38 : isTracked ? 34 : 26;
      if (img) {
        g.globalAlpha = focus || isTracked ? 1 : 0.85;
        g.drawImage(img, p.x - s / 2, p.y - s / 2, s, s);
        g.globalAlpha = 1;
      } else {
        g.strokeStyle = color;
        g.lineWidth = 1.5;
        g.strokeRect(p.x - s / 3, p.y - s / 3, s / 1.5, s / 1.5);
      }
      if (globalThis.showHardpointBars) {
        const barWidth = s * 0.8;
        g.fillStyle = 'rgba(0,0,0,0.65)';
        g.fillRect(p.x - barWidth / 2 - 1, p.y + s / 2, barWidth + 2, 4);
        g.fillStyle = color;
        g.fillRect(p.x - barWidth / 2, p.y + s / 2 + 1, barWidth * f, 2);
      }
      if (focus) {
        g.font = 'bold 12px "Segoe UI", sans-serif';
        g.textAlign = 'center';
        const label = `${db.t(h.def.str('Tooltip_Text')) || h.kind.replace('HARD_POINT_', '').replace(/_/g, ' ').toLowerCase()} ${Math.round(100 * f)}%`;
        g.fillStyle = 'rgba(0,0,0,0.7)';
        g.fillRect(p.x - g.measureText(label).width / 2 - 4, p.y - s / 2 - 19, g.measureText(label).width + 8, 16);
        g.fillStyle = '#fff';
        g.fillText(label, p.x, p.y - s / 2 - 7);
      }
    };
    if (hv && !hv.isSquad && hv.hpDriven && this.sees(hv)) {
      const focus = this.hardpointAt(hv, this.mouse.x, this.mouse.y);
      for (const h of hv.hardpoints) if (h.alive && h.targetable && h.destroyable && h !== focus) drawHp(h, false, tracked.has(h));
      if (focus) drawHp(focus, true, tracked.has(focus));
      for (const h of hv.hardpoints) tracked.delete(h);
    }
    for (const h of tracked) drawHp(h, false, true);
    if (this.armed?.startsWith('ability:') && this.mouse.inside) {
      g.font = '12px "Segoe UI", sans-serif';
      g.textAlign = 'left';
      g.fillStyle = '#ffd76a';
      const ab = this.armed.startsWith('ability:')
        ? this.abilityUsers()
            .map(s => s.abilityState(this.armed.slice(8)))
            .find(Boolean)
        : null;
      if (ab) g.fillText(ab.def.label, this.mouse.x + 18, this.mouse.y + 20);
    }
    if (this.direct) {
      g.font = '13px "Segoe UI", sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#ffd76a';
      const msg = `Direct control: W A S D to steer, hold the left button to fire, ${keyName(keysOf('DIRECT_VIEW')[0] || null)} for the view behind it, V or Esc to let go`;
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(0,0,0,0.85)';
      g.strokeText(msg, this.r.width / 2, 64);
      g.fillText(msg, this.r.width / 2, 64);
    }
    if (this.placing && this.placing.why && this.mouse.inside && this.commandFeedback?.kind !== 'drop') {
      g.font = '12px "Segoe UI", sans-serif';
      g.textAlign = 'left';
      g.fillStyle = '#ff8a7a';
      g.fillText(this.placing.why, this.mouse.x + 18, this.mouse.y + 4);
    }
    if (this.hover && this.hover.player !== me) {
      g.font = '12px "Segoe UI", sans-serif';
      g.textAlign = 'left';
      g.fillStyle = '#d7e6f5';
      g.fillText(this.hover.name, this.mouse.x + 16, this.mouse.y + 4);
    }
  }

  grabBar() {
    if (this._grab !== undefined) return this._grab;
    const c = this.game.hudAssets?.comps?.get('ST_GRAB_BAR'),
      tex = k => (c?.val(k) || '').trim().split(/\s+/).filter(Boolean)[0] || '';
    const rgba = (c?.val('Color') || '')
        .trim()
        .split(/[\s,]+/)
        .map(Number),
      hb = this.game.hudAssets?.comps?.get('ST_HEALTH_BAR');
    const health = hb && iconCanvasRect((hb.val('Bar_Texture_Name') || '').trim().split(/\s+/)[0] || '');
    return (this._grab = c
      ? {
          blank: iconCanvasRect(tex('Blank_Texture_Name')),
          selected: iconCanvasRect(tex('Selected_Texture_Name')),
          over: iconCanvasRect(tex('Mouse_Over_Texture_Name')),
          lit: new Set(
            ['Blank_Texture_Name', 'Selected_Texture_Name', 'Mouse_Over_Texture_Name'].filter(k => iconOpaque(tex(k))).map(k => k[0])
          ),
          scale: c.num('Scale', 1),
          alpha: rgba.length >= 4 && Number.isFinite(rgba[3]) ? rgba[3] / 255 : 1,
          health,
          healthScale: hb ? hb.num('Scale', 1) : 1
        }
      : null);
  }

  drawUnitIcon(g, s, x, y, enemy, size, modern, shown, compact = false) {
    const own = unitIcon(s),
      rect = own ? visibleIconRect((s._iconName ??= iconNameFor(s.type) || '')) : null;
    const ix = Math.round(x - size / 2),
      iy = Math.round(y - size / 2);
    s._iconX = x;
    s._iconY = y;
    s._iconSize = size;
    s._iconFrame = this.overlayFrame;
    const selected = s.selected && !enemy;
    const alpha = (s.isSquad ? s.fighters[0]?.cloaked : s.cloaked) ? 0.4 : s === this.hover || selected ? 1 : 0.9;
    const color = shown ? (shown._hex ||= '#' + shown.color.getHexString()) : '#9aa7b4';
    const riders = this.world.flagshipRiders?.get(s);
    if (modern) {
      const badges = (this.unitBadges ||= new BattleUnitBadges(this.game.portraitPrep, false));
      const atlas = iconAtlas(), focus = s.selected || s === this.hover;
      const shield = !s.isSquad && s.maxShield > 0 ? (s.shieldBarDown ? 0 : s.shield / s.maxShield) : null;
      const width = Math.min(size * prefs.barWidth, riders?.length ? size : Infinity);
      if (own)
        badges.paint(g, { type: s.type, body: s.fighters?.[0]?.type, faction: shown?.faction, x, y, size, color, selected, focus, alpha, atlas, rect,
          health: s.healthFrac, shield, width, compact, heroType: s.heroType });
      riders?.forEach((type, i) => {
        const name = (type._riderIcon ??= iconNameFor(type) || '');
        // Riders share the carrier's position, but do not have independent hull vitals here.
        badges.paint(g, { type, faction: shown?.faction, x: x + (size + 4) * (i + (own ? 1 : 0)), y, size, color, selected, focus, alpha, atlas,
          rect: name && visibleIconRect(name), health: !own && i === 0 ? s.healthFrac : null, shield, width, compact, heroType: s.type });
      });
      return own || !!riders?.length;
    }
    const mode = selected ? 2 : s === this.hover ? 1 : 0,
      pad = 12;
    const seen = (this.iconSeen ||= new WeakMap()).get(s);
    let stamp =
      seen &&
      seen.stamp &&
      seen.color === color &&
      seen.size === size &&
      seen.mode === mode &&
      seen.alpha === alpha &&
      seen.name === s._iconName &&
      seen.gen === this.stampGen
        ? seen.stamp
        : null;
    if (own) {
      if (rect) {
        if (!stamp) stamp = this.iconStamp(s._iconName, rect, color, size, mode, alpha, selected, pad, s);
        g.drawImage(stamp, ix - pad, iy - pad, size + pad * 2, size + pad * 2);
        paintPortraitBadge(g, s.type, ix, iy, size);
      } else {
        g.save();
        g.globalAlpha = alpha;
        g.drawImage(fallbackPortrait(s.type), ix, iy, size, size);
        g.strokeStyle = color;
        g.lineWidth = selected ? 2 : 1;
        g.strokeRect(ix, iy, size, size);
        g.restore();
      }
    }
    const first = own ? 1 : 0;
    if (riders)
      riders.forEach((t, i) => {
        const name = (t._riderIcon ??= iconNameFor(t) || ''),
          r = name && iconCanvasRect(name);
        if (!r) return;
        const stampR = this.iconStamp(name, r, color, size, mode, alpha, selected, pad, s);
        const x = ix + (size + 4) * (i + first);
        g.drawImage(stampR, x - pad, iy - pad, size + pad * 2, size + pad * 2);
        paintPortraitBadge(g, t, x, iy, size);
      });
    return true;
  }

  iconStamp(name, rect, color, size, mode, alpha, selected, pad, s) {
    const key = name + '|' + color + '|' + size + '|' + mode + '|' + alpha;
    const stamps = this.iconStamps || (this.iconStamps = new Map());
    let stamp = stamps.get(key);
    if (!stamp) {
      const pr = Math.min(devicePixelRatio, 2),
        dim = size + pad * 2;
      stamp = document.createElement('canvas');
      stamp.width = Math.ceil(dim * pr);
      stamp.height = Math.ceil(dim * pr);
      const c = stamp.getContext('2d');
      c.scale(pr, pr);
      const art = (r, x, y, w, h, ctx = c) => ctx.drawImage(iconAtlas(), r.x, r.y, r.w, r.h, x, y, w, h);
      const bar = this.grabBar();
      const tinted = (r, inset = 0) => {
        const n = size - inset * 2;
        const t = document.createElement('canvas');
        t.width = t.height = Math.ceil(n * pr);
        const tc = t.getContext('2d');
        tc.scale(pr, pr);
        art(r, 0, 0, n, n, tc);
        tc.globalCompositeOperation = 'multiply';
        tc.fillStyle = color;
        tc.fillRect(0, 0, n, n);
        tc.globalCompositeOperation = 'destination-in';
        art(r, 0, 0, n, n, tc);
        c.drawImage(t, pad + inset, pad + inset, n, n);
      };
      c.globalAlpha = alpha * (bar ? bar.alpha : 1);
      const lit = r => {
        c.globalCompositeOperation = 'lighter';
        art(r, pad, pad, size, size);
        c.globalCompositeOperation = 'source-over';
      };
      if (bar) {
        if (bar.blank) {
          if (bar.lit.has('B')) lit(bar.blank);
          else tinted(bar.blank);
        }
        const inset = Math.round((size * 7) / 60);
        tinted(rect, inset);
      } else {
        c.fillStyle = 'rgba(4,10,20,0.55)';
        c.fillRect(pad, pad, size, size);
        c.lineWidth = 1.75;
        c.strokeStyle = color;
        c.beginPath();
        c.roundRect(pad - 0.5, pad - 0.5, size + 1, size + 1, 3.5);
        c.stroke();
        art(rect, pad, pad, size, size);
      }
      c.globalAlpha = 1;
      const top = bar && (mode === 2 ? bar.selected : mode === 1 ? bar.over : null);
      if (top && bar.lit.has(mode === 2 ? 'S' : 'M')) lit(top);
      else if (top) art(top, pad, pad, size, size);
      else if (mode && !bar) {
        c.lineWidth = 3;
        c.strokeStyle = mode === 2 ? '#ffd421' : color;
        c.beginPath();
        c.roundRect(pad - 1.5, pad - 1.5, size + 3, size + 3, 4.5);
        c.stroke();
      }
      if (stamps.size > 400) {
        stamps.clear();
        this.stampGen = (this.stampGen || 0) + 1;
      }
      stamps.set(key, stamp);
    }
    let seen = this.iconSeen.get(s);
    if (!seen) this.iconSeen.set(s, (seen = {}));
    seen.stamp = stamp;
    seen.color = color;
    seen.size = size;
    seen.mode = mode;
    seen.alpha = alpha;
    seen.name = name;
    seen.gen = this.stampGen;
    return stamp;
  }

  refreshHud() {
    const p = this.player,
      w = this.world;
    $('credits').textContent = Math.floor(p.credits).toLocaleString();
    $('pop').textContent = `${p.pop}/${p.popCap}`;
    $('clock').textContent = fmtTime(w.time);
    $('speed').textContent = this.game.paused ? 'PAUSED' : this.game.speed !== 1 ? this.game.speed + '×' : '';
    let inc = 0;
    for (const u of w.units) if (!u.dead && u.player.team === p.team && u.income) inc += (u.income.value / u.income.interval) * 60;
    $('income').textContent = inc ? `+${Math.round(inc)}/min` : '';
    this.drawMinimap();
    if (this.bar) {
      this.bar.refresh();
      return;
    }
    this.refreshReinforcements();
    this.refreshQueue();
    this.refreshSelection();
    this.refreshBuild();
  }

  refreshSelection() {
    const el = $('selection'),
      sel = this.selection,
      me = this.player;
    if (!sel.length) {
      if (this.selSig || el.firstChild) {
        el.replaceChildren();
        this.selSig = '';
      }
      return;
    }
    const one = sel.length === 1 ? sel[0] : null;
    const kinds = new Map();
    for (const s of sel)
      if (s.player === me)
        for (const st of s.abilities) {
          const k = st.def.kind;
          if (!kinds.has(k)) kinds.set(k, []);
          kinds.get(k).push(s);
        }
    const canCommand = sel.some(s => s.player === me && (s.isSquad || s.isMobile));
    const sig = sel.map(s => s.id).join(',') + '|' + [...kinds.keys()].join() + '|' + canCommand;
    if (sig !== this.selSig) {
      this.selSig = sig;
      el.replaceChildren();
      const title = document.createElement('div');
      title.className = 'title';
      const sub = document.createElement('div');
      sub.className = 'sub';
      el.append(title, sub);
      const row = document.createElement('div');
      row.className = 'selrow';
      const cards = document.createElement('div');
      cards.className = 'icons';
      for (const s of sel.slice(0, 36)) {
        const d = document.createElement('div');
        d.className = 'u';
        const url = battlePortraitUrl(s.type);
        if (url) d.style.backgroundImage = `url(${url})`;
        d.title = s.name;
        d.innerHTML = '<b></b><i></i>';
        markPortrait(d, s.type);
        d.onclick = ev => {
          if (ev.ctrlKey || ev.shiftKey)
            this.select(
              this.selection.filter(x => x !== s),
              false
            );
          else this.select([s], false);
        };
        d.ondblclick = () => {
          this.r.rig.x = s.x;
          this.r.rig.y = s.y;
        };
        d._s = s;
        cards.appendChild(d);
      }
      const abil = document.createElement('div');
      abil.className = 'abilities';
      for (const [kind, units] of kinds) {
        const b = document.createElement('button');
        b.className = 'ab';
        const def = units[0].abilityState(kind).def;
        const url = abilityIcon(kind, def.icon);
        if (url) b.style.backgroundImage = `url(${url})`;
        b.innerHTML = '<span></span>';
        const n = [...kinds.keys()].indexOf(kind) + 1;
        b.title =
          (n <= 5 ? withKey(def.label, 'ABILITY_' + n) : def.label) +
          (def.target === 'unit' ? ' — then click an enemy' : def.target === 'point' ? ' — then click a location' : '') +
          (def.recharge ? ` · ${Math.round(def.recharge)}s recharge` : '');
        b.onclick = () => this.useAbility(kind);
        b._kind = kind;
        abil.appendChild(b);
      }
      const cmds = document.createElement('div');
      cmds.className = 'commands';
      if (canCommand) {
        const COMMANDS = [
          ['move', 'i_button_command_bar_move.tga', withKey('Move', 'MOVE') + ' — go there, ignoring enemies on the way'],
          ['attack', 'i_button_command_bar_attack.tga', withKey('Attack', 'ATTACK') + ' — attack the enemy you click'],
          [
            'attackmove',
            'i_button_command_bar_attack_move.tga',
            withKey('Attack move', 'ATTACK_MOVE') + ' — go there, engaging enemies on the way'
          ],
          [
            'guard',
            'i_button_command_bar_guard.tga',
            withKey('Guard', 'GUARD') + ' — escort the friendly unit you click, or hold the clicked position'
          ],
          ['stop', 'i_button_command_bar_stop.tga', withKey('Stop', 'STOP')]
        ];
        for (const [mode, icon, tip] of COMMANDS) {
          const b = document.createElement('button');
          b.className = 'ab cmd';
          const url = iconUrl(icon);
          if (url) b.style.backgroundImage = `url(${url})`;
          else b.textContent = mode;
          b.title = tip;
          b.onclick = () => {
            if (mode === 'stop') this.stop();
            else this.arm(this.armed === mode ? null : mode);
          };
          b._mode = mode;
          cmds.appendChild(b);
        }
      }
      row.append(cmds, abil);
      el.append(cards, row);
      if (one) {
        const hps = document.createElement('div');
        hps.className = 'hps';
        el.appendChild(hps);
      }
      this.selTitle = title;
      this.selSub = sub;
    }
    for (const d of el.querySelectorAll('.u')) {
      const s = d._s;
      d.querySelector('i').style.width = 100 * s.healthFrac + '%';
      d.firstChild.style.width = (!s.isSquad && s.maxShield > 0 && !s.shieldBarDown ? (100 * s.shield) / s.maxShield : 0) + '%';
      d.classList.toggle(
        'active',
        s.abilities.some(st => st.active)
      );
    }
    for (const b of el.querySelectorAll('.cmd')) b.classList.toggle('on', b._mode === this.armed);
    for (const b of el.querySelectorAll('.ab:not(.cmd)')) {
      const units = (kinds.get(b._kind) || []).filter(s => !s.dead);
      if (!units.length) continue;
      const states = units.map(s => s.abilityState(b._kind)).filter(Boolean);
      if (!states.length) continue;
      const d = states[0].def;
      const active = states.some(a => a.active),
        ready = states.some(a => !a.active && a.cooldown <= 0);
      b.classList.toggle('on', active || this.armed === 'ability:' + b._kind);
      b.classList.toggle('cool', !active && !ready);
      b.firstChild.textContent = active
        ? d.duration
          ? Math.ceil(Math.max(...states.map(a => a.timer)))
          : 'ON'
        : ready
          ? ''
          : Math.ceil(Math.min(...states.map(a => a.cooldown)));
    }
    if (one) {
      const who = pl => (pl === me ? pl.factionName : `${pl.name} · ${pl.factionName}`);
      const shown = one.capture && this.world.shownOwner ? this.world.shownOwner(one) : null,
        owner = one.capture && this.world.shownOwner ? (shown ? who(shown) : 'Neutral') : one.player.id < 0 ? (one.isPad && one.padOwner ? who(one.padOwner) : 'Neutral') : who(one.player);
      const hasShield = !one.isSquad && one.maxShield > 0;
      this.selTitle.textContent = one.name;
      let sub = owner;
      if (one.isSquad) sub += ` · ${one.fighters.length} craft`;
      else if (!one.isPad)
        sub +=
          ` · Hull ${Math.ceil(one.health)}/${Math.ceil(one.maxHealth)}` +
          (hasShield ? ` · Shields ${Math.ceil(one.shield)}/${Math.ceil(one.maxShield)}` : '');
      if (one.construction) sub += ` · Building ${Math.round(100 * (1 - one.construction.left / one.construction.total))}%`;
      this.selSub.textContent = sub;
      const hps = el.querySelector('.hps');
      if (!one.isSquad && one.hardpoints.length) {
        const list = one.hardpoints.filter(h => h.destroyable);
        if (hps.childElementCount !== list.length) {
          hps.replaceChildren(
            ...list.map(h => {
              const sp = document.createElement('span');
              sp.innerHTML = '<em></em><b></b>';
              sp.firstChild.textContent =
                db.t(h.def.str('Tooltip_Text')) || h.kind.replace('HARD_POINT_', '').replace(/_/g, ' ').toLowerCase();
              sp.firstChild.style.fontStyle = 'normal';
              return sp;
            })
          );
        }
        list.forEach((h, i) => {
          const sp = hps.children[i];
          sp.className = h.alive ? '' : 'dead';
          sp.lastChild.textContent = h.alive ? Math.round((100 * h.health) / h.maxHealth) + '%' : '—';
        });
      }
    } else {
      const mine = sel.filter(s => s.player === me).length;
      this.selTitle.textContent = `${sel.length} units selected`;
      this.selSub.textContent = mine === sel.length ? 'Click a card to select it · Ctrl-click to remove' : '';
    }
  }

  builder() {
    const sel = this.selection.length === 1 ? this.selection[0] : null;
    if (sel && !sel.isSquad && !sel.construction) {
      if (sel.isPad && !sel.padChild) return sel;
      if (this.world.buildOptions(sel, this.player).length) return sel;
    }
    const st = this.player.station;
    return st && !st.dead ? st : null;
  }

  refreshBuild() {
    const el = $('build'),
      b = this.builder(),
      w = this.world,
      p = this.player;
    if (!b) {
      el.replaceChildren();
      this.buildSig = '';
      return;
    }
    const list = w.buildOptions(b, p);
    const queues = w.queuesOf(b, p);
    const sig = b.id + '|' + list.map(t => t.name).join() + '|' + (b.isPad ? b.padOwner === p : '');
    if (sig !== this.buildSig) {
      this.buildSig = sig;
      el.replaceChildren();
      const head = document.createElement('div');
      head.className = 'head';
      head.innerHTML = '<span></span><span></span>';
      head.firstChild.textContent = b.name;
      if (b.isPad && b.padOwner !== p) head.lastChild.textContent = 'Move ships here to take control';
      const grid = document.createElement('div');
      grid.className = 'grid';
      for (const t of list) {
        const d = document.createElement('div');
        d.className = 'b';
        const url = iconFor(t);
        if (url) d.style.backgroundImage = `url(${url})`;
        else d.innerHTML = `<span class="label">${html(typeName(t))}</span>`;
        markPortrait(d, t);
        const cost = document.createElement('span');
        cost.className = 'cost';
        cost.textContent = buildCost(t);
        const n = document.createElement('span');
        n.className = 'n';
        d.append(cost, n);
        d._t = t;
        d.onclick = ev => {
          const r = this.game.command({ c: 'build', b: b.id, type: t.name, n: ev.shiftKey ? 5 : 1 });
          if (!(r && r.why)) this.game.audio.play('GUI_Button_Press_2_SFX');
          this.hudTimer = 0;
        };
        d.onmouseenter = () => this.showTip(d, t, b);
        d.onmouseleave = () => $('tooltip').classList.add('hidden');
        grid.appendChild(d);
      }
      el.append(head, grid);
    }
    for (const d of el.querySelectorAll('.grid .b')) {
      const t = d._t,
        why = w.cantBuild(b, t, p);
      const done = isUpgradeType(t) && p.upgrades.has(t.name.toUpperCase());
      d.classList.toggle('off', !!why && !done);
      d.classList.toggle('done', done);
      let q = 0;
      for (const [, items] of queues) for (const it of items) if (it.type === t) q++;
      d.querySelector('.n').textContent = q || '';
    }
  }

  refreshQueue() {
    const el = $('queue'),
      w = this.world,
      p = this.player;
    const items = [];
    for (const u of w.units) {
      if (u.dead || !u.buildQueues.size) continue;
      for (const [name, q] of w.queuesOf(u, p)) q.forEach((it, i) => items.push({ u, name, it, i }));
    }
    const sig = items.map(x => x.u.id + x.name + x.it.type.name).join();
    if (sig !== this.queueSig) {
      this.queueSig = sig;
      el.replaceChildren();
      if (!items.length) return;
      const head = document.createElement('div');
      head.className = 'head';
      const research = items.filter(x => isUpgradeType(x.it.type)).length,
        recruit = items.length - research;
      head.innerHTML = '<span></span><span>click or right-click to cancel</span>';
      head.firstChild.textContent = [recruit ? `Recruitment ${recruit}` : '', research ? `Research ${research}` : '']
        .filter(Boolean)
        .join(' · ');
      const grid = document.createElement('div');
      grid.className = 'grid';
      for (const x of items) {
        const d = document.createElement('div');
        d.className = 'b' + (isUpgradeType(x.it.type) ? ' research' : '');
        const url = iconFor(x.it.type);
        if (url) d.style.backgroundImage = `url(${url})`;
        else d.innerHTML = `<span class="label">${html(typeName(x.it.type))}</span>`;
        markPortrait(d, x.it.type);
        const prog = document.createElement('span');
        prog.className = 'prog';
        const t = document.createElement('span');
        t.className = 'cost';
        d.append(prog, t);
        d.title = typeName(x.it.type);
        d.onclick = () => {
          this.game.command({ c: 'cancel', b: x.u.id, q: x.name, i: x.u.buildQueues.get(x.name).indexOf(x.it), type: x.it.type.name });
          this.hudTimer = 0;
        };
        d.oncontextmenu = e => {
          e.preventDefault();
          d.onclick();
        };
        d._x = x;
        grid.appendChild(d);
      }
      el.append(head, grid);
    }
    for (const d of el.querySelectorAll('.b')) {
      const it = d._x.it,
        active = d._x.u.buildQueues.get(d._x.name)?.[0] === it;
      d.querySelector('.prog').style.height = 100 * (1 - it.left / it.total) + '%';
      d.querySelector('.cost').textContent = active ? Math.ceil(it.left) + 's' : '';
      d.classList.toggle('waiting', !active);
    }
  }

  showTip(anchor, type, builder) {
    const tip = $('tooltip');
    const why = this.world.cantBuild(builder, type, this.player);
    const pop = spacePop(type);
    tip.innerHTML = `<b></b><br><span class="c">${buildCost(type)} credits</span> · ${Math.round(buildTime(type))}s${pop ? ` · ${pop} pop` : ''}<div class="w"></div><p></p>`;
    tip.querySelector('b').textContent = typeName(type);
    tip.querySelector('.w').textContent = why && !(isUpgradeType(type) && this.player.upgrades.has(type.name.toUpperCase())) ? why : '';
    tip.querySelector('p').textContent = describe(type).slice(0, 420);
    tip.classList.remove('hidden');
    const r = anchor.getBoundingClientRect(),
      tr = tip.getBoundingClientRect();
    tip.style.left = Math.max(4, Math.min(innerWidth - tr.width - 4, r.left + r.width / 2 - tr.width / 2)) + 'px';
    tip.style.top = Math.max(4, r.top - tr.height - 8) + 'px';
  }

  drawMinimap() {
    const now = performance.now(),
      dt = Math.min(0.5, (now - (this.radarAt || now)) / 1000);
    this.radarAt = now;
    this.radar.draw($('minimap'), this, dt * (this.game.paused ? 0 : this.game.speed || 1));
  }
}
