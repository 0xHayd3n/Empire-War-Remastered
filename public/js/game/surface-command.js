import { db } from '../gamedata.js';
import { Pointers } from './pointers.js';
import { renderGalacticScenes } from './galacticscenes.js';
import {SurfaceNavigation} from './surface-navigation.js';
import { SurfaceMarkers } from './surface-markers.js';
import { padReservation } from './surface-reservations.js';
import { ReservationCard } from './surface-reservation-card.js';
import { swapLayoutMarkers, canViewBaseLayout } from './baselayoutdata.js';
import { surfaceLayout, rememberSurfacePositions } from './surface-garrison.js';
import { dropOverviewUnits } from './fleetmanagement.js';
import { canLand, carriedCompany, companyTransport, planetAllowsCompany } from './invasion.js';
import { stepVisibility } from './galacticfog.js';
import { loadSurfaceField } from './surface-scene.js';
import { surfaceModelFiles } from './surface-models.js';
import { landingReady, orbitCover } from './surface-landing.js';
import { preloadModels } from '../model.js';
import { OpeningOrbit, hasOrbitWings } from './surface-orbit.js';
import { SurfaceFrame } from './surface-frame.js';
import { SurfaceGlass } from './surface-glass.js';
import { SurfaceAir } from './surface-air.js';
import { SurfaceEncounter } from './surface-encounter.js';
import { SurfaceFleets } from './surface-fleets.js';
import { SurfaceConstruction } from './surface-construction.js';
import { SurfaceDossier } from './surface-dossier.js';
import { viewOptions } from './viewpreferences.js';
import { siteSignal } from './surface-site-light.js';

const title = t => (t && (db.t(t.str('Text_ID')) || t.name)) || '';
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  n.className = cls;
  if (text) n.textContent = text;
  return n;
};
const button = (label, act) => {
  const b = el('button', '', label);
  b.type = 'button';
  b.onclick = act;
  return b;
};
const fleetName = slot => `Fleet ${String(slot + 1).padStart(2, '0')}`;
function allowed(game, p, presenting = null) {
  return (
    p &&
    !game.net &&
    !p.background &&
    !p.destroyed &&
    !game.over &&
    !game.modeSuspended &&
    (!game.busy || (presenting && !game.battle && presenting === game.pendingBattle?.request && presenting.p === p.index)) &&
    !game.controlsLocked &&
    !game.scriptUI?.modal &&
    !game.baseLayout?.open &&
    !game.planetInfo?.open &&
    !game.storyDialog?.opened &&
    !game.galacticLog?.opened &&
    !game.neutralizePopup?.opened &&
    !game.menus?.open &&
    !game.storyMovie?.pausesMode &&
    ![game.marketPanel, game.slicePanel, game.hackPanel, game.sabotagePanel, game.corruptionPanel].some(x => x?.open) &&
    !game.galaxy.players.find(f => f.faction === game.me)?.tutorial
  );
}

export class SurfaceCommand {
  constructor(game) {
    this.game = game;
    this.opening = new OpeningOrbit();
    this.air = new SurfaceAir();
    this.token = 0;
    this.reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
    this.ids = new WeakMap();
    this.serial = 0;
    this.root = el('section', 'surface-command');
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Surface command');
    this.frameUI = new SurfaceFrame(this);
    this.encounter = new SurfaceEncounter(this);
    const head = el('header', 'sc-head');
    this.name = el('h1', '');
    this.stats = el('div', 'sc-stats');
    head.append(this.name);
    this.cue = button('', () => this.setGround(true));
    this.cue.className = 'sc-depth-cue';
    this.cue.hidden = true;
    this.cue.setAttribute('aria-label', 'Enter ground placement');
    for (let i = 0; i < 3; i++) {
      const chevron = el('i', '');
      chevron.setAttribute('aria-hidden', 'true');
      this.cue.append(chevron);
    }
    this.cue.append(this.frameUI.lens, this.frameUI.reticle);
    this.back = button('Step back', () => this.stepBack());
    this.back.className = 'sc-key-back';
    this.back.setAttribute('aria-keyshortcuts', 'PageDown');
    this.tray = el('aside', 'sc-tray');
    this.pins = el('div', 'sc-pins');
    this.hint = el('p', 'sc-hint');
    this.hint.setAttribute('role', 'status');
    this.fleets = new SurfaceFleets(this);
    this.build = new SurfaceConstruction(this);
    this.markers = new SurfaceMarkers(this);
    this.reserved = new ReservationCard(this);
    const brief = (this.brief = el('div', 'sc-brief'));
    this.dossier = new SurfaceDossier(game);
    this.planetFace = el('div', 'sc-planet-face');
    this.name.tabIndex = -1;
    this.dossier.summary.prepend(head);
    this.dossier.summary.append(this.stats);
    this.planetFace.append(this.dossier.root);
    brief.append(this.planetFace, this.build.root);
    this.root.append(
      this.frameUI.leaders.root, this.frameUI.connector,
      this.frameUI.owner,
      this.encounter.root,
      brief,
      this.cue,
      this.back,
      this.pins,
      this.markers.lines,
      this.markers.labels,
      this.reserved.root,
      this.tray,
      this.hint,
      this.fleets.root,
      this.build.roster
    );
    this.nav=new SurfaceNavigation(this);
    document.body.append(this.root);
    this.glass = new SurfaceGlass(this);
    this.frameUI.leaders.connect();
    this.nodes = new Map();
    this.measureInsets = () => {
      if (!this.active) return;
      const rect = brief.getBoundingClientRect(),
        narrow = !hasOrbitWings(innerWidth, innerHeight);
      this.frameUI.fit(innerWidth, innerHeight);
      const top =
        narrow && !this.fleets.root.hidden
          ? this.fleets.root.getBoundingClientRect().bottom
          : Math.max(24, this.frameUI.owner.getBoundingClientRect().bottom);
      const cardHeight = brief.hidden ? 0 : innerHeight - rect.top;
      const bottom = narrow ? cardHeight : 6;
      const right = narrow || brief.hidden ? 0 : innerWidth - rect.left + 10;
      this.root.style.setProperty('--sc-card-height', cardHeight + 'px');
      this.root.style.setProperty('--sc-head-height', top + 'px');
      this.root.style.setProperty('--sc-dock-height', bottom + 'px');
      const left = narrow || this.fleets.root.hidden ? 0 : this.fleets.root.getBoundingClientRect().right + 8;
      this.insets = { top, bottom: bottom + 12, right, left };
      this.markers.dirty = true;
    };
    this.resize = new ResizeObserver(this.measureInsets);
    for (const n of [brief, this.fleets.root, this.root]) this.resize.observe(n);
    this.rows = [];
    this.root.onwheel = e => {
      if (
        this.tray.contains(e.target) ||
        (this.build.roster.contains(e.target) && this.build.roster.scrollHeight > this.build.roster.clientHeight) ||
        this.encounter.invasion.contains(e.target) ||
        this.fleets.root.contains(e.target) ||
        brief.contains(e.target) ||
        Math.abs(e.deltaX) > Math.abs(e.deltaY)
      )
        return;
      e.preventDefault();
      this.nav.wheel(e);
    };
    // Activation (not pointerdown) leaves fleet drags and pinch gestures intact.
    game.listen(
      'click',
      e => {
        if (this.active && this.build.mode && !brief.contains(e.target)) this.build.close();
      },
      true
    );
    this.root.onpointerdown = e => {
      if (this.reserved.anchor && !this.reserved.anchor.contains(e.target)) this.reserved.hide();
      if (!this.nav.beginPan(e)) this.startDrag(e);
    };
    this.root.onpointermove = e => {if(!this.nav.movePan(e))this.moveDrag(e);};
    this.root.onpointerup = e => {if(!this.nav.endPan(e.pointerId))this.endDrag(e);};
    this.root.onpointercancel = e => {this.nav.endPan(e.pointerId);this.abortDrag();};
    this.root.onpointerleave = () => {
      if (!this.drag?.moving) this.cancelDrag();
    };
    this.root.onlostpointercapture = e => {
      if(e.target===this.root)this.nav.endPan(e.pointerId);
      if (e.target === this.root && this.drag?.id === e.pointerId) this.abortDrag();
    };
    let pinch = null;
    const distance = ts => Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY);
    this.root.addEventListener(
      'touchstart',
      e => {
        if (e.touches.length !== 2 || this.drag?.moving || [...e.touches].some(t => t.target.closest('.sc-brief,.sc-fleets,.sc-tray')))
          return;
        this.cancelDrag();
        pinch = { span: distance(e.touches), zoom: this.zoomTarget ?? 0, exited: false };
        e.preventDefault();
      },
      { passive: false }
    );
    this.root.addEventListener(
      'touchmove',
      e => {
        if (!pinch || e.touches.length !== 2) return;
        e.preventDefault();
        const ratio = distance(e.touches) / Math.max(1, pinch.span);
        if (!pinch.exited && pinch.zoom === 0 && ratio < 0.76) {
          pinch.exited = true;
          this.game.zoomOut();
        } else if (!pinch.exited && pinch.zoom===0){if(ratio>1.12)this.setGround(true);}
        else if(!pinch.exited){const z=pinch.zoom+Math.log(Math.max(.05,ratio))*1.6;this.setZoom(z<.82?0:Math.max(1,z));}
      },
      { passive: false }
    );
    for (const type of ['touchend', 'touchcancel'])
      this.root.addEventListener(type, () => {
        pinch = null;
      });
    this.root.ondblclick = e => {
      if (e.target === this.root) this.stepBack();
    };
    game.listen(
      'keydown',
      e => {
        if (!this.active || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input,select,textarea')) return;
        if (e.key === 'Escape' && this.drag) {
          e.preventDefault(); e.stopImmediatePropagation(); this.abortDrag(); return;
        }
        if (this.reserved.key(e)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
        if (e.key === 'Escape' && this.build.mode) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.build.close(true);
          return;
        }
        if (e.code !== 'PageDown' && e.code !== 'PageUp') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        if (e.code === 'PageDown') this.stepBack();
        else this.setGround(true);
      },
      true
    );
    game.listen('blur', () => {
      pinch = null;
      this.reserved.hide(); this.nav.endPan();this.abortDrag();
    });
  }
  stepBack() {
    if ((this.zoomTarget ?? 0) > 0) this.setGround(false);
    else this.game.zoomOut();
  }
  setGround(ground, animate = true) {
    this.setZoom(ground ? 1 : 0, animate);
  }
  setZoom(value, animate = true) {
    if ((this.decisionMode && value > 0) || (!this.field && !this.loading)) return;
    if(value===0 || !this.zoomTarget)this.field?.resetPan();
    this.zoomTarget = Math.max(0, Math.min(4, value));
    if (this.zoomTarget < 0.78) this.focusSite = this.focusRecord = null;
    this.zoomMotion = animate && !this.reduceMotion.matches && !this.drag?.moving;
    if (this.zoomTarget > 0 && !(this.field?.blend > 0) && viewOptions.groundDisplay !== 'terrain') return; // Remember a cold first gesture.
    if (!this.zoomTarget) { this.coverPending=false;this.cover?.remove();this.cover=null; }
    this.field?.tilt(this.zoomTarget, this.zoomMotion);
  }
  prepareLanding() {
    const f = this.field;
    if (!f || f.blend > 0 || this.decisionMode || viewOptions.groundDisplay==='terrain') return;
    const ready = landingReady(f, this.game.renderer, viewOptions.groundDisplay);
    if (!this.zoomTarget || !ready || this.game.view.zoom < 1) return;
    this.coverPending = !!this.zoomMotion && !this.reduceMotion.matches && viewOptions.groundDisplay !== 'terrain';
    f.tilt(this.zoomTarget, false);
    this.showDepth();this.measureInsets(); // Fit once against the actual ground HUD, not the orbital wings.
  }
  showDepth(force = false) {
    const z = this.field?.blend ?? 0,
      ground = !!this.field && (this.ground ? z > 0.69 : z >= 0.78);
    const tablet = ground && viewOptions.groundDisplay !== 'terrain';
    const round=ground && viewOptions.groundDisplay==='tablet';
    if (!force && ground === this.ground && tablet === this.tablet && round===this.round) return;
    this.round=round;this.root.dataset.round=String(round);
    this.ground = ground;
    this.tablet = tablet;
    this.root.dataset.tablet = String(tablet);
    if (tablet && this.build.mode) this.build.close();
    const focusHidden = tablet && this.brief.contains(document.activeElement);
    this.brief.hidden = tablet;
    if (focusHidden) this.frameUI.title.focus({preventScroll:true});
    this.root.dataset.camera = ground ? 'ground' : 'overview';
    this.cue.hidden = ground || (!this.field && !this.loading);
    this.markers.dirty = true;
    if (ground && this.selection?.key.startsWith('berth:')) this.clear();
    if (!ground) {
      this.reserved.hide();
      this.clear();
      this.linkSite(this.linked, false);
    } else if (this.focusSite) {
      const key = this.focusSite,
        r = this.byKey.get(key);
      this.focusSite = null;
      if (r) {
        this.clear();
        if (r.record) this.selection = { key, record: r.record };
        this.linkSite(key, true);
        this.nodes.get(key)?.focus({ preventScroll: true });
        this.message = r.record ? '' : r.description;
      }
    }
    this.build.present();
    // frame() just projected these rows. Refresh the roster on the next tick, not
    // between projection and painting (new rows have no screen coordinates yet).
    this.next = 0;
    this.stamp = '';
  }
  id(o) {
    if (!o) return 0;
    if (!this.ids.has(o)) this.ids.set(o, ++this.serial);
    return this.ids.get(o);
  }
  hide() {
    if (!this.active) return;
    this.reserved.hide();
    this.encounter.clear();
    this.frameUI.source = null;
    this.setDecisionMode(false);
    this.active = false;
    this.root.hidden = true;
    this.cue.hidden = true;
    this.zoomTarget = 0;
    this.focusSite = this.focusRecord = null;
    this.ground = false;
    this.nav.reset();this.field?.resetPan();this.turn=0;this.turnAt=null;this.flightProgress=null;
    this.linkSite(this.linked, false);
    this.field?.thaw();
    this.coverPending=false;this.cover?.remove();this.cover=null;
    this.dossier.clear();
    this.build.reset();
    for (const pane of this.fleets.panes.values()) pane.stamp = null; // Rebind retired company portraits when returning.
    this.build.portraits.setDeferred(true);
    this.planetFace.hidden = false;
    this.build.root.hidden = this.fleets.root.hidden = true;
    document.body.classList.remove('surface-command-on');
    this.opening.clear();
    this.air.clear();
    this.game.hudTimer = 0; // Refresh the original command bar as soon as it is visible again.
    this.cancelDrag();
    this.selection = null;
    this.fleetKey = null;
    this.stamp = '';
  }
  dispose() {
    this.hide();
    this.token++;
    this.resize.disconnect();
    this.frameUI.leaders.dispose();
    this.glass.dispose();
    clearTimeout(this.warmTimer);
    this.dropWarm();
    this.recent?.field.dispose();
    this.recent = null;
    this.build.portraits.dispose();
    this.dossier.dispose();
    this.field?.dispose();
    this.field = null;
    this.root.remove();

  }
  dropWarm() {
    const w = this.warm;
    this.warm = null;
    w?.field?.dispose();
  }
  // Prepare one deliberately selected planet, including its exact terrain print.
  // Cancellation, adoption and eviction never touch a different world's field.
  async afterFlight(wanted) {
    const view = this.game.view;
    while (wanted() && view.dir && view.zoom < 1) await new Promise(requestAnimationFrame);
  }
  warmPieces(p) {
    if (p.owner!==this.game.me) return;
    const files=new Set();
    for(const [records,kind] of [[p.garrison,'unit'],[p.groundStructures,'building']])
      for(const r of records)if(r.owner===p.owner) files.add(surfaceModelFiles(r.type,kind)[0]);
    preloadModels([...files].filter(Boolean).slice(0,16)).catch(()=>{});
  }
  warmSelected(index) {
    clearTimeout(this.warmTimer);
    const g = this.game,
      p = g.galaxy.planets[index];
    if (this.warm && this.warm.planet !== p) this.dropWarm();
    if (!p || this.warm || g.view.zoom || g.view.dir || p.owner !== g.me || viewOptions.planetView === 'organizer')
      return;
    this.warmTimer = setTimeout(() => {
      if (
        g.selected !== index ||
        g.view.zoom ||
        g.view.dir ||
        g.battle ||
        viewOptions.planetView === 'organizer' ||
        !allowed(g, p) ||
        p.owner !== g.me ||
        !p.type.bool('Planet_Surface_Accessible', true)
      )
        return;
      const file = p.type.str('Land_Tactical_Map').trim();
      if (!file || (p === this.planet && this.field) || this.recent?.planet === p) return;
      this.warmPieces(p);
      const entry = (this.warm = { planet: p, file });
      const wanted = () => this.warm === entry || entry.token === this.token;
      entry.pending = loadSurfaceField(file, wanted, ref => {
        entry.ref = ref;
        if (entry.token === this.token) {
          this.photoRef = ref;
          this.nextDossier = 0;
        }
      }, () => this.afterFlight(wanted))
        .then(field => {
          if (!wanted()) {
            field?.dispose();
            return null;
          }
          entry.field = field;
          // After adoption the live command owns preparation, including a pending ground gesture.
          if (field && this.warm === entry && p.owner === g.me) {
            field.prime(g.renderer);
            const layout=surfaceLayout(p,field.pads);
            field.sync(this.placementRows(layout,field),g.factionColor(g.me),true);
            field.prepareDetail();landingReady(field,g.renderer,viewOptions.groundDisplay);
          }
          return field;
        })
        .catch(() => null);
    }, 150); // Map browsing is immediate; only speculate after the selection settles.
  }
  // All discovered allegiances use the same approach; intelligence gates the contents.
  canOpen(index) {
    const g = this.game,
      p = g.galaxy.planets[index];
    const request=this.encounter.match(p);
    return g.view.planet === index && (p?.owner===g.me || g.galaxy.visibility?.planets[index]?.discovered || request) && viewOptions.planetView!=='organizer' && allowed(g,p,request);
  }
  beginApproach(index){
    if(!this.canOpen(index))return;
    if(this.reduceMotion.matches){this.game.view.zoom=1;this.game.view.dir=0;}
    this.update();
  }
  update() {
    const g = this.game,
      v = g.view,
      p = g.galaxy.planets[v.planet];
    const request = this.encounter.match(p);
    const eligible = (v.zoom>0||v.dir>0) && this.canOpen(v.planet);
    if (!eligible) {
      this.hide();
      if (this.loading) {
        this.loading = false;
        this.token++;
      }
      if (!v.zoom || p !== this.planet) {
        this.failed = false;
      }
      return false;
    }
    const own = p.owner === g.me,
      landAccess = p.type.bool('Planet_Surface_Accessible', true),
      surveyed = own || (canViewBaseLayout(g.galaxy, p, g.me) && g.galaxy.visibility?.planets[p.index]?.discovered),
      file = landAccess && surveyed && p.type.str('Land_Tactical_Map').trim();
    if (p !== this.planet || own !== this.own || file !== this.file || landAccess !== this.landAccess) {
      this.hide();
      const cached = this.recent;
      const reuse = own && cached?.planet === p && cached.file === file && cached.owner === g.me;
      if (reuse) this.recent = null;
      // Only a completed, owned field can be revisited. Never retain foreign
      // survey content or let an old fleet/garrison become a destination.
      if (this.field?.detailReady && this.own && this.planet?.owner === g.me && this.planet !== p) {
        this.recent?.field.dispose();
        // Keep finished artwork, not order targets. Activation refreshes the live
        // rows and reconciles their art before this scene can render again.
        if (!this.field.landing?.ready) this.field.sync([], g.factionColor(g.me));
        this.recent = { planet: this.planet, file: this.file, owner: g.me, field: this.field };
      } else this.field?.dispose();
      this.field = reuse ? cached.field : null;
      this.own = own;
      this.file = file;
      this.landAccess = landAccess;
      this.token++;
      this.loading = false;
      this.photoRef = this.field?.photoRef;
      this.planet = p;
      this.failed = false;
      this.reserved.hide();
      this.nodes.clear();
      this.rows = this.groundRows = [];
      this.byKey = new Map();
      this.pins.replaceChildren();
      this.markers.reset();
    }
    if (!this.field && !this.failed && !this.loading && file) {
      const token = ++this.token;
      this.loading = true;
      const wanted = () => this.token === token;
      const w = this.warm;
      const adopt = w?.planet === p && w.file === file && own;
      if (adopt) {
        w.token = token;
        this.warm = null;
        this.photoRef = w.ref;
      } else {
        this.dropWarm();
        this.afterFlight(wanted).then(() => { if (wanted()) this.warmPieces(p); });
      }
      if (adopt && w.field) {
        // Transfer a completed warm field synchronously. No outstanding adoption
        // callback may dispose it if the player immediately changes planets.
        this.field = w.field;
        this.loading = false;
        this.nextDossier = 0;
      } else
        (adopt
          ? w.pending
          : loadSurfaceField(file, wanted, ref => {
              if (wanted()) {
                this.photoRef = ref;
                this.nextDossier = 0;
              }
            }, () => this.afterFlight(wanted))
        )
          .then(field => {
            if (!wanted()) {
              field?.dispose();
              return;
            }
            this.field = field;
            this.failed = !field;
            this.stamp = '';
            this.next = 0;
            if (field) {
              field.tilt(viewOptions.groundDisplay==='terrain' ? this.zoomTarget || 0 : 0, false);
              this.cue.hidden = this.ground;
            }
          })
          .catch(() => {
            if (wanted()) {
              this.failed = true;
              this.stamp = '';
              this.next = 0;
              this.cue.hidden = true;
            }
          })
          .finally(() => {
            if (wanted()) {
              this.loading = false;
              if (!this.field) {
                this.cue.hidden = true;
                this.focusRecord = null;
                this.zoomTarget = 0;
              }
            }
          });
    }
    const clean = viewOptions.galaxyAnnotations === 'clean';
    if (this.cleanOverlays !== clean) {
      this.cleanOverlays = clean;
      this.root.classList.toggle('sc-clean-overlays', clean);
    }
    const arriving=v.zoom<1;
    const flybys = !clean && !arriving;
    if (flybys !== this.flybys) {
      this.flybys = flybys;
      if (!flybys) this.air.clear();
      this.stamp = ''; this.next = 0; // Rebuild the manifest's flybys on arrival or a live preference change.
    }
    this.build.portraits.setBakeMissing(viewOptions.rosterPortraits === 'live');
    this.build.portraits.setDeferred(arriving || (!!this.zoomTarget && (!this.ground || (this.build.roster.hidden && !this.build.mode))));
    // Opacity follows every camera step; the layout selector only changes at
    // the endpoints. Don't invalidate the whole HUD's flight rules per frame.
    if (this.flightProgress !== v.zoom) {
      this.flightProgress = v.zoom;
      this.root.style.opacity = String(v.zoom * v.zoom * (3 - 2 * v.zoom));
      if (this.root.dataset.flight !== String(arriving)) this.root.dataset.flight = String(arriving);
    }
    if (!this.active || this.pins.hidden) {
      this.pins.hidden = false;
      this.fleets.root.hidden = false;
      this.build.root.hidden = !own;
      this.active = true;
      this.root.hidden = false;
      document.body.classList.add('surface-command-on');
      this.name.textContent = 'Planet details';
      this.next = 0;
      this.message = '';
      this.stamp = '';
      this.setGround(false, false);
      this.build.setLandAccess(this.landAccess);
      this.showDepth(true);
      if (!own) {
        this.stats.textContent = file?'Terrain survey':'';
        this.hint.textContent = ''; 
        this.tray.hidden = true;
      }
      g.mouse.in = false;
      g.overviewTip = null;
      g.overview?.cancelDrag();
    }
    this.encounter.show(!arriving?request:null);
    this.setDecisionMode(!!request);
    this.frameUI.identify(p);
    this.field?.prime(g.renderer);
    this.field?.prepareDetail(this.zoomTarget>0 && viewOptions.groundDisplay!=='terrain');
    const now = performance.now();
    if (!this.brief.hidden && !this.build.mode && (this.dossier.planet !== p || now >= (this.nextDossier || 0))) {
      this.dossier.show(p, own, this.photoRef);
      this.nextDossier = now + 350;
    }
    if (!own) {
      // Only the contacts the native organizer reports. Never assign foreign
      // records to ground sites, grant orders, or inspect their production.
      if(now>=this.next){this.next=now+350;this.fleets.survey(p);}
      if (!this.field) return true;
      this.prepareLanding();
      this.field.frame([], null, this.insets, this.ground);
      this.showDepth();
      return true;
    }
    if (now >= this.next) {
      this.next = now + 250;
      this.refresh();
    }
    if (!this.field) return true; // Use the final optical frame even before the TED arrives.
    this.prepareLanding();
    this.field.frame(this.groundRows, this.drag?.moving && !this.drag.card ? this.drag : null, this.insets, this.ground);
    this.showDepth();
    if (this.ground) this.markers.paint(this.groundRows, this.field);
    return true;
  }
  render(renderer) {
    const g=this.game,v=g.view;
    if(v.zoom<1){const eye=this.opening.approach(g,v.zoom);renderGalacticScenes(renderer,eye,g.scene,g.backgroundScene,g.midgroundScene,g.midforegroundScene);this.field?.thaw();return;}
    const now=performance.now(),still=this.reduceMotion.matches;
    if (!still && !this.zoomTarget) {
      const dt = Math.min(.08,(now-(this.turnAt??now))/1000);
      this.turn = (this.turn || 0) + dt*.055;
      if (!g.paused) this.air.phase += dt*.28;
    }
    this.turnAt=now;
    const angle=this.turn||0, air=viewOptions.galaxyAnnotations === 'clean' ? null : this.air;
    if(this.coverPending){this.coverPending=false;this.cover?.remove();this.cover=orbitCover(renderer,()=>this.opening.render(renderer,g,angle,air));}
    if (this.field) {this.field.globe.body.rotation.z=angle;this.field.composed(renderer,g,still&&!this.decisionMode,air);}
    else this.opening.render(renderer,g,angle,air);
    if (!this.cue.hidden) this.frameUI.aimLens(this.field);
  }
  placementRows(layout,field) {
    const g=this.game,rows=[];
    for (const [kind, slots] of [
      ['building', layout.buildings],
      ['unit', layout.units]
    ])
      slots.forEach((site, i) => {
        const type = site.type || site.record?.type,
          files = surfaceModelFiles(type, kind),
          reservation = site.fixed ? padReservation(site.marker.type, g.me) : null,
          place = kind === 'unit' ? 'Garrison pad' : 'Building pad';
        rows.push({
          key: kind + ':' + site.marker.id + (site.shared ? ':' + this.id(site.record) : ''),
          kind,
          site,
          marker: site.marker,
          record: site.record,
          reservation,
          files,
          file: files[0] || '',
          label: title(type) || `${place} ${i + 1}`,
          place: `${place} ${(site.index ?? i) + 1}${site.shared ? ' (shared)' : ''}`,
          mark: (kind === 'building' ? 'B' : 'U') + (i + 1),
          slotIndex: i,
          description: `${place} ${(site.index ?? i) + 1}${site.shared ? ' (shared)' : ''} · ${title(type) || 'Empty'} · ${
            reservation
              ? 'Reserved for ' + reservation.label
              : site.marker.type.name.replaceAll('_', ' ').toLowerCase()
          }`
        });
      });
    field?.captures.forEach(({ marker, type, purpose }, i) =>
      rows.push({
        key: 'capture:' + marker.id,
        kind: 'capture',
        marker,
        pointType: type,
        file: type.str('Land_Model_Name').trim(),
        mark: purpose === 'Reinforcement point' ? '⇩' : purpose === 'Capturable build pad' ? '◇' : '⚑',
        purpose,
        label: title(type),
        description: `${purpose} ${i + 1} · ${title(type)}`
      })
    );
    return rows;
  }
  refresh(force = false) {
    if (!this.active || this.pins.hidden || this.planet.owner !== this.game.me) return;
    this.build.refresh();
    const g=this.game,p=this.planet;
    this.layout=surfaceLayout(p,this.field?.pads ?? []);
    const rows=this.placementRows(this.layout,this.field);
    this.groundRows = rows.slice();
    const berths = this.build.garrisonBerths();
    rows.push(...berths);
    if (this.focusRecord && this.field) {
      this.focusSite = rows.find(r => r.record === this.focusRecord)?.key;
      this.focusRecord = null;
    }
    const here = g.galaxy.fleets.filter(f => f.owner === g.me && f.planet === p.index && !f.leg && f.units.length);
    // Use the organizer's overflow policy for multiple own fleets with the same slot.
    const slots = [];
    for (const f of here) {
      let i = f.slot ?? 0;
      if (slots[i]) i = [0, 1, 2].find(n => !slots[n]);
      if (i !== undefined) slots[i] = f;
    }
    for (let slot = 0; slot < 3; slot++) {
      const fleet = slots[slot],
        units = fleet?.units.filter(r => !r.dead) || [];
      rows.push({ key: 'fleet:' + slot, kind: 'fleet', slot, fleet, units, label: fleetName(slot) });
    }
    this.rows = rows;
    const byKey = new Map(rows.map(r => [r.key, r]));
    this.byKey = byKey;
    let source = byKey.get(this.selection?.key);
    if (source && !(source.kind === 'fleet' ? source.units.includes(this.selection.record) : source.record === this.selection.record))
      source = null;
    if (!source) this.selection = null;
    const stamp =
      rows
        .map(r => [r.key, this.id(r.record), this.id(r.fleet), r.units?.map(u => this.id(u) + ':' + u.type.name).join(',')].join('/'))
        .join('|') +
      '|' +
      this.id(this.selection?.record) +
      '|' +
      this.fleetKey +
      '|' +
      [p.structureSlots, p.garrison.map(u => this.id(u)), p.groundStructures.map(u => this.id(u))].join(';');
    if (!force && stamp === this.stamp) return;
    this.stamp = stamp;
    const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    this.stats.textContent = `${count(p.groundStructures.length, 'structure')} · ${count(p.garrison.length, 'ground force')} · ${count(here.length, 'fleet')}`;
    for (const [key, node] of this.nodes) if (!byKey.has(key)) {
      node.remove(); this.nodes.delete(key); this.markers.remove(key);
    }
    this.field?.sync(this.groundRows, g.factionColor(g.me), true); // Prepare permitted landmarks and vacancies behind the globe.
    this.fleets.sync(rows);
    this.build.syncSites(this.groundRows.filter(r => r.kind === 'building'));
    this.build.syncGarrison(berths);
    this.paintBerths(this.heldSource ?? this.selection);
    for (const r of this.groundRows) {
      let b = this.nodes.get(r.key);
      if (!b) {
        b =
          r.kind === 'capture'
            ? el('span', '')
            : button('', e => {
                if (!this.ignoreClick || e.detail === 0) this.choose(r.key);
              });
        if (r.kind === 'capture') b.setAttribute('role', 'img');
        if (r.kind === 'building') {
          b.onpointerenter = b.onfocus = () => { this.linkSite(r.key, true); this.reserved.show(b); };
          b.onpointerleave = b.onblur = () => { this.linkSite(r.key, false); this.reserved.leave(b); };
        }
        b.dataset.key = r.key;
        b.className = 'sc-pin';
        this.nodes.set(r.key, b);
        this.pins.append(b);
      }
      const dest = this.accepts(r, this.heldSource ?? this.selection),
        empty = r.kind !== 'capture' && !r.record;
      b.dataset.fixed = String(!!r.site?.fixed);
      b.dataset.signal=siteSignal(r);
      b.dataset.kind = r.kind;
      b.dataset.empty = String(empty);
      b.dataset.target = String(dest);
      b.dataset.selected = String(source?.key === r.key || (!source && this.fleetKey === r.key));
      b.setAttribute('aria-label', r.description);
      b.title = r.reservation ? '' : r.description;
      this.markers.pin(b, r);
    }
    this.markers.dirty = true;
    this.inspector();
  }
  accepts(to, s = this.selection) {
    const from = this.byKey?.get(s?.key);
    if (!from || !to || to.kind === 'capture' || from === to || !s.record || s.record.dead || s.record.owner !== this.game.me) return false;
    const live = from.kind === 'fleet' ? from.units.includes(s.record) : from.record === s.record;
    if (!live) return false;
    if (to.kind === 'fleet') return from.kind === 'fleet' || (['unit','berth'].includes(from.kind) && !!companyTransport(carriedCompany(from.record)));
    if (to.kind === 'berth') {
      if ((this.ground && this.layout?.units.length) || !this.landAccess) return false;
      if (from.kind === 'berth') return !to.record || (!to.record.dead && to.record.owner === this.game.me);
      if (from.kind !== 'fleet' || to.record) return false;
    } else if (!this.ground || from.kind === 'berth' || to.site.fixed) return false;
    if (from.kind === to.kind) return !from.site.fixed && from.marker.id !== to.marker.id;
    if (from.kind !== 'fleet' || !['unit','berth'].includes(to.kind) || to.record) return false;
    const type = carriedCompany(s.record),
      p = this.planet;
    return (
      !!type &&
      p.garrison.length < db.constants.num('Max_Ground_Forces_On_Planet', 10) &&
      canLand(this.game.galaxy, from.fleet, p.index) &&
      planetAllowsCompany(p, type)
    );
  }
  linkSite(key, on) {
    if (!key || (!on && this.linked !== key)) return;
    for (const n of [this.nodes.get(this.linked), this.build.siteButtons.get(this.linked)]) n?.classList.remove('sc-linked');
    this.linked = on ? key : null;
    this.markers.dirty = true;
    if (on) for (const n of [this.nodes.get(key), this.build.siteButtons.get(key)]) n?.classList.add('sc-linked');
  }
  inspectSite(key, record) {
    if (!this.canOrder()) return;
    if (record && this.loading && !this.field) {
      this.focusRecord = record;
      this.setGround(true);
      return;
    }
    const r = this.byKey.get(key);
    if (!r) return;
    if (!this.ground && this.field) {
      this.focusSite = key;
      this.setGround(true);
      return;
    }
    this.linkSite(key, true);
    this.clear();
    this.message = r.description;
    this.refresh(true);
  }
  inspector() {
    const row = this.byKey.get(this.selection?.key || this.fleetKey),
      s = this.selection;
    this.tray.replaceChildren();
    this.tray.hidden = !s;
    const landable = this.rows.some(r => r.units?.some(u => carriedCompany(u)));
    this.hint.textContent =
      this.message ||
      (s
        ? row?.kind === 'fleet' && !carriedCompany(s.record)
          ? 'Space unit — transfer to another fleet.'
          : 'Choose a highlighted destination.'
        : !this.landAccess
          ? 'Orbital operations only. This world has no accessible surface.'
          : this.loading || (this.field && !this.ground)
            ? ''
            : !this.field
              ? 'No usable land battlefield. Fleet and production orders remain available.'
              : !this.field.pads.length
                ? 'Terrain survey · No authored garrison or building sites.'
                : landable && this.layout.units.length
                  ? 'Drag a company from its fleet to a garrison pad.'
                  : 'Select a ground force to embark it, or a building to reposition it.');
    if (!row || !s) return;
    const bar = el('div', 'sc-tray-head'),
      close = button('×', () => {
        this.clear();
        this.refresh(true);
      });
    close.setAttribute('aria-label', 'Clear selection');
    bar.append(el('strong', '', title(s.record.carries || s.record.type)), close);
    this.tray.append(bar);
    {
      const list = el('select', '');
      list.setAttribute('aria-label', 'Move to destination');
      list.append(new Option('Move to…', ''));
      for (const r of this.rows.filter(r => this.accepts(r)))
        list.append(new Option(r.kind === 'fleet' ? r.label : r.place + (r.record ? ` · ${r.label}` : ''), r.key));
      if (list.length > 1) {
        list.onchange = () => {
          if (list.value) this.choose(list.value);
        };
        this.tray.append(list);
      } else this.hint.textContent = row.site?.fixed ? 'This structure has a fixed tactical position.' : 'No eligible destination.';
    }
  }
  clear() {
    this.selection = null;
    this.fleetKey = null;
    this.message = '';
  }
  canPresent(request) {
    const g = this.game;
    return (
      this.active &&
      g.view.zoom === 1 &&
      !g.view.dir &&
      g.view.planet === request.p &&
      viewOptions.planetView !== 'organizer' &&
      allowed(g, this.planet, request)
    );
  }
  setDecisionMode(on) {
    if (on === !!this.decisionMode) return;
    this.decisionMode = on;
    if (on) {
      this.reserved.hide(); this.abortDrag();
      this.clear();
      if (this.build.mode) this.build.close();
      this.setGround(false, false);
    }
    for (const n of [this.cue, this.build.roster, this.build.root, this.tray, this.pins]) n.inert = on;
    this.root.classList.toggle('sc-decision', on);
  }
  canOrder() {
    return !!(
      this.active &&
      !this.pins.hidden &&
      viewOptions.planetView !== 'organizer' &&
      this.planet.owner === this.game.me &&
      allowed(this.game, this.planet) &&
      this.game.view.planet === this.planet.index &&
      this.game.view.zoom === 1 &&
      !this.game.view.dir
    );
  }
  selectCargo(key, record) {
    if (!this.canOrder() || record.structure) return;
    this.refresh();
    if (!this.byKey.get(key)?.units.includes(record)) return;
    this.clear();
    this.selection = { key, record };
    this.refresh(true);
  }
  choose(key) {
    if (!this.canOrder()) return;
    this.refresh(); // Revalidate ownership and record identity against the live campaign, not a cached DOM slot.
    const row = this.byKey.get(key);
    if (!row || (this.ground ? row.kind === 'berth' && this.layout?.units.length : !['berth','fleet'].includes(row.kind))) return;
    if (row.reservation) this.reserved.show(this.nodes.get(key)); // tap / keyboard activation
    if (this.accepts(row)) {
      const s = this.selection,
        from = this.byKey.get(s.key),
        p = this.planet,
        g = this.game;
      // Freeze the inferred layout on the first actual order, not merely on viewing the planet.
      // Otherwise embarking one company would slide the next garrison onto its vacated pad.
      if (this.field && (from.kind === 'unit' || row.kind === 'unit' || from.kind === 'building')) rememberSurfacePositions(this.layout);
      let ok;
      if (from.kind === 'berth' && row.kind === 'berth') {
        if (row.record) row.record.guiIndex = from.slot;
        s.record.guiIndex = row.slot;
        ok = true; // Strategic roster order is not a tactical marker assignment.
      } else if (from.kind === row.kind && row.kind !== 'fleet') ok = swapLayoutMarkers(p, this.layout, from.site, row.site, g.me);
      else {
        const src = { kind: from.kind === 'fleet' ? 'fleet' : 'ground', planet: p.index, fleet: from.fleet, records: [s.record] },
          dst = { kind: row.kind === 'fleet' ? 'fleet' : 'ground', planet: p.index, slot: row.slot, fleet: row.fleet };
        ok = dropOverviewUnits(g, src, dst);
        if (ok && row.kind === 'unit') s.record.markerId = row.marker.id;
        if (ok && row.kind === 'berth') s.record.guiIndex = row.slot;
      }
      this.clear();
      this.message = ok ? `Moved to ${row.place || row.label}.` : 'Order unavailable.';
      if (ok) {
        g.galacticBattleChanged();
        stepVisibility(g.galaxy, g.me);
        g.ui?.refresh();
      }
    } else {
      this.clear();
      if (row.kind === 'fleet' && row.fleet) {
        this.fleetKey = key;
        this.message = `${row.label} selected. Choose a unit in its manifest.`;
      } else if (row.record) this.selection = { key, record: row.record };
    }
    this.refresh(true);
  }
  startDrag(e) {
    if (e.button !== 0 || this.drag || !this.canOrder()) return;
    const cargo = this.fleets.cargo(e.target), berth = e.target.closest('[data-berth]'),
      key = cargo?.key || berth?.dataset.berth || e.target.closest('.sc-pin')?.dataset.key,
      row = this.byKey?.get(key);
    if (cargo ? !row?.units.includes(cargo.record) : !row?.record || row.record.dead || row.record.owner !== this.game.me || row.site?.fixed || this.accepts(row)) return;
    this.drag = {
      key,
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      x: e.clientX,
      y: e.clientY,
      record: cargo?.record || row.record,
      card: cargo ? e.target.closest('.sc-card') : berth
    };
    if (!cargo && !berth) {
      this.heldSource = {key, record:row.record};
      this.nodes.get(key).dataset.held = 'true';
      this.paintDestinations(this.heldSource);
    }
  }
  paintBerths(source) {
    for (const b of this.build.unitTiles.children) {
      const row = this.byKey.get(b.dataset.berth);
      if (!row) continue;
      const accepts = this.accepts(row, source), target = row.place;
      b.dataset.target = String(accepts);
      b.setAttribute('aria-pressed', String(!!source && source.key === row.key));
      b.setAttribute('aria-label', accepts ? `${row.record ? 'Swap with ' + title(row.record.type) + ' in' : 'Move to'} ${target}`
        : `${target} · ${row.record ? title(row.record.type) : 'Empty · Build units'}`);
    }
  }
  paintDestinations(source) {
    this.paintBerths(source);
    for (const [key,node] of this.nodes) node.dataset.target = String(this.accepts(this.byKey?.get(key), source));
  }
  moveDrag(e) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    d.x = e.clientX;
    d.y = e.clientY;
    if (!d.moving && d.card?.classList.contains('sc-card') && e.pointerType === 'touch' && Math.abs(d.x - d.sx) > Math.abs(d.y - d.sy)) return;
    if (!d.moving && Math.hypot(d.x - d.sx, d.y - d.sy) > 6) {
      d.moving = true;
      // A drag issues a strategic order in the current view. Only an explicit
      // survey gesture (or key) enters the hologram.
      this.selection = { key: d.key, record: d.record };
      this.message = '';
      this.root.setPointerCapture(e.pointerId);
      (this.dragPointer ||= new Pointers(this.root)).set('POINTER_GRABBING');
      if (d.card) {
        // Take a snapshot of the art the player actually picked up. The ghost
        // lives outside the fleet/roster CSS that hides native fallback icons.
        const shown = [...d.card.children].find(img => img.matches('img.surface-portrait') && img.naturalWidth &&
          getComputedStyle(img).visibility === 'visible' && getComputedStyle(img).display !== 'none');
        this.ghost = d.card.cloneNode(true);
        if (shown) [...this.ghost.children].forEach((child, i) => {
          if (d.card.children[i] !== shown && child.matches('img, small, .sc-missing-icon, .sc-glyph')) child.remove();
        });
        this.ghost.removeAttribute('aria-label');
        this.ghost.removeAttribute('title');
        for (const node of [this.ghost, ...this.ghost.querySelectorAll('[data-swr-tip]')]) delete node.dataset.swrTip;
        this.ghost.setAttribute('aria-hidden', 'true');
        this.ghost.tabIndex = -1;
        this.ghost.className += ' sc-drag-card';
        if (d.card.hasAttribute('data-berth')) {
          this.ghost.removeAttribute('data-berth'); this.ghost.removeAttribute('data-unit-slot');
          this.ghost.classList.add('sc-drag-berth');
        }
        this.root.append(this.ghost);
      }
      this.refresh(true);
    }
    if (!d.moving) return;
    if (this.ghost) {
      this.ghost.style.left = d.x + 'px';
      this.ghost.style.top = d.y + 'px';
    }
    const key = this.dropKey(d.x, d.y),
      target = this.accepts(this.byKey.get(key)) && (this.nodes.get(key) || this.build.unitTiles.querySelector(`[data-berth="${key}"]`) || this.fleets.panes.get(this.byKey.get(key)?.slot)?.group);
    if (this.hot !== target) {
      this.hot?.classList?.remove('sc-drop-over');
      target?.classList?.add('sc-drop-over');
      this.hot = target;
    }
  }
  dropKey(x, y) {
    const hit = document.elementFromPoint(x, y);
    const berth = hit?.closest('[data-berth]');
    if (berth && (!this.ground || !this.layout?.units.length)) return berth.dataset.berth;
    const pin=hit?.closest('.sc-pin');
    if(!pin || !this.drag?.moving)return pin?.dataset.key || (hit && this.fleets.target(hit));
    // The whole circular table fits on a phone: two real sockets can overlap.
    // Inside their existing hit areas use the closest compatible centre, not
    // DOM stacking order. Never promote a point on the survey margin to a pad.
    let key=null,best=Infinity;
    for(const el of document.elementsFromPoint(x,y)){
      const btn=el.closest('.sc-pin'),k=btn?.dataset.key;
      if(!k || !this.accepts(this.byKey.get(k)))continue;
      const rect=btn.getBoundingClientRect(),d=(rect.x+rect.width/2-x)**2+(rect.y+rect.height/2-y)**2;
      if(d<best){best=d;key=k;}
    }
    return key ?? pin.dataset.key;
  }
  endDrag(e) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    const key = this.dropKey(e.clientX, e.clientY);
    this.cancelDrag();
    if (d.moving) {
      this.ignoreClick = true;
      setTimeout(() => {
        this.ignoreClick = false;
      }, 0);
      if (this.canOrder()) {
        this.refresh();
        if (this.selection?.record === d.record && key && this.accepts(this.byKey.get(key))) this.choose(key);
        else {
          this.clear();
          this.refresh(true);
        }
      }
    }
  }
  abortDrag() {
    const moved = this.drag?.moving;
    this.cancelDrag();
    if (moved) {
      this.clear();
      this.refresh(true);
    }
  }
  cancelDrag() {
    const d = this.drag;
    this.drag = null;
    if (this.heldSource) {
      const n = this.nodes.get(this.heldSource.key);
      if (n) { delete n.dataset.held; if (n.piece) n.piece.style.translate = n.pieceShift = ''; }
      this.heldSource = null;
      this.paintDestinations(this.selection);
    }
    this.ghost?.remove();
    this.ghost = null;
    this.dragPointer?.set(null);
    this.hot?.classList?.remove('sc-drop-over');
    this.hot = null;
    if (d && this.root.hasPointerCapture(d.id)) this.root.releasePointerCapture(d.id);
  }
}
