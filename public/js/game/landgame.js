import { tacticalIntro } from './tacticalintro.js';
import { gateApplies, signalGate } from './signal-gate.js';
import { paintLandDoctrine } from './land-doctrine.js';
import { expansion } from '../edition.js';
import { readWarGame } from './war-game-rules.js';
import { GroundWarGame } from './war-game.js';
import { groundRoutePreview, paintGroundRoute } from './ground-route-preview.js';
import { paintFirePreview } from './ground-fire-preview.js';
import { stepPickup } from './transport-pickup.js';
import { extractApplies, installExtract, tickExtract, paintExtract } from './capture-extract.js';
import { setupDefense, placeDefense, drawDefense } from './defender-deployment.js';
import { shieldbreakerLand, groundShieldbreaker, groundShieldStep } from './shieldbreaker.js';
import { supportApplies } from './tactical-support.js';
import { TacticalMarker } from './tacticalobjects.js';
import { colorizes } from './teamcolor.js';
import { battleAnchor, landInstantWinner, stagePlanetSkirmish } from './planetbattle.js';
import { setTacticalRules } from './tacticalrules.js';
import { linkedParent, reportLinkedVictory, authoredMapOwner, ensureMissionPlayers, missionMapActor } from './linktactical.js';
import { mpBattleParent } from './galacticmpbattle.js';

import * as THREE from 'three';
import { fallbackPortrait, paintPortraitBadge } from './portraitbadge.js';
import { BattleUnitBadges, remasteredUnitBadges, unitBadgeTop, battleLineMarkers } from './battle-unit-badge.js';
import { landContactVisible } from './tactical-visibility.js';
import { tacticalBearing, tacticalViewYaw } from './battleline-map.js';
import { openingView } from './opening-camera.js';
import { prepareDetachments } from './skirmishdetachments.js';
import { prepareBattlePortraits } from './tactical-portrait.js';
import { db, selectionBoxColors } from '../gamedata.js';
import { switchTarget } from './switchsides.js';
import { Sandbox, landSandboxWorld } from './sandbox.js';
import { mapSourceDigest, loadMap, startEnvironment } from '../ted.js';
import { battlePrefs, hasBattleAtmosphere } from '../battlerealism.js';
import { CloseSubject } from './close-subject.js';
import { HullShadow } from './hullshadow.js';
import { BlastField } from './blastfield.js';
import { BattleImpactFx, impactFxOn } from './battle-impact-fx.js';
import { BattleSmokeVolume } from './battle-smoke-volume.js';
import { bindSkyFaces } from './orbitprobe.js';
import { landSkyFaces,landFinish,weatherProbeDue } from './land-sky-light.js';
import { loadModel, lighting, blastLights, setBattleSurface, setPlanetEnvironment, depthMaterial, leafShadowMaterial, programSources, planetClock } from '../model.js';
import { env as gpuEnv, wantGPU } from '../gpu/env.js';
import { openFiberRenderer } from '../gpu/renderer-stack.js';
import { loadALO } from '../alo.js';
import { iconUrl, iconCanvasRect, iconAtlas, visibleIconRect } from '../icons.js';
import { renderSkyAtlas, clearSkyAtlas } from '../skyreflect.js';
import { refreshModEffects } from '../d3d9/material.js';
import { buildTerrain, buildWater, drawSky, skyMaterial, heightAt, paintFog, fogTexture, CELL } from './terrain.js';
import { VehicleWrecks } from './vehicle-wrecks.js';
import { CrushedRemains } from './crushed-remains.js';
import { usesBattleDestruction, loadWreckPhysics } from './rapier-runtime.js';
import { wantsRamming } from './ram-impacts.js';
import { motionRule, installBattlePhysics } from './battle-physics.js';
import { LandScars } from './land-scars.js';
import { ArmorDamage } from './armor-geometry.js';
import { InfantryBlast } from './infantry-blast.js';
import { combinedStarts } from './combined-arms.js';
import { LandWorld, costOf, timeOf, isUpgrade, buildsFor, FACING, placeRotation, landPop } from './land.js';
import { showHand, formation, slotAt, stretched, laidOut, WHEEL_TURN } from './placehand.js';
import { ArcView } from './directview.js';
import { ChaseView } from './chaseview.js';
import { Shooter, shooterWanted } from './shooter.js';
import { ShooterNet } from './shooternet.js';
import { noteMapShot } from './defense-marks.js';
import { TrackCam, TRACK_LOOK } from './trackcam.js';
import { Menus } from './menus.js';
import { iconNameFor, loadHudAssets } from './hud.js';
import { LandUI, sidePlayersOf } from './landhud.js';
import { SelectionRings, loadBlobMaterials } from './render.js';
import { shownAbility, abilityIconName } from './ui.js';
import { LandCommandCues } from './land-command-cues.js';
import { landBarWidth } from './healthbars.js';
import { Pointers, tacticalPointer } from './pointers.js';
import { showSummary } from './summary.js';
import { openRetryDialog } from './retrydialog.js';
import { checkRetreat, openRetreatDialog, resolveTactical, landRosters } from './tacticalautoresolve.js';
import { FAST_FORWARD, tacticalSpeed } from './galacticspeed.js';
import { RetreatCoordinator, showRetreatLine, hasRetreatPrevention, evacuationWarning } from './retreat.js';
import { aiAbilities } from './landabilities.js';
import { commandArmy } from './landai.js';
import { LandGoals } from './landgoals.js';
import { DoubleClick } from './doubleclick.js';
import { Decals, scorch } from './landdecals.js';
import {
  activateSpawners,
  addHouse,
  addWall,
  putInside,
  tickCapturables,
  usedOf,
  setupBombard,
  setupBombingRuns,
  bombRunOf,
  bombardOf,
  bombardLightsNow,
  windDisturbances
} from './landbase.js';
import { loadLandTables } from './landtables.js';
import { loadClashes } from './landclash.js';
import { LandCinematic } from './landcine.js';
import { Wildlife, isAmbient } from './landlife.js';
import { Bolts } from './landbolts.js';
import { RollPose } from './infantry-roll.js';
import { Shots } from './landshots.js';
import { BenchOverlay } from '../benchoverlay.js';
import { loadBrain, Mind, target, buildGoal, aiFreeStore } from './landbrain.js';
import { loadPrioritySets } from './priorities.js';
import { weaponFireSound } from './weaponswap.js';
import { LandScripts } from './landscripts.js';
import { ScriptHost } from './scripts.js';
import { TacticalStoryHost } from './tacticalstory.js';
import { stepTacticalSpeech, releaseTacticalSpeech } from './tacticalspeech.js';
import { fetchText } from '../vfs.js';
import { gfx, pixelRatio, shadowSize, shadowReach, gammaOn, frameCap, menuFrameCap, FrameGate } from '../gfx.js';
import { airDensity, windVector } from '../battlefield.js';
import { ForestWeather } from '../endor-weather.js';
import { ImmersiveWeather, useWeatherLibrary, weatherContext } from '../immersive-weather.js';
import { proceduralLandSky } from './procedural-land-sky.js';
import { GroundRain } from '../groundrain.js';
import { snapGroundGrid, nearGroundFit, nearGroundTarget } from './groundday.js';
import { fitShadowToView } from './shadowfit.js';
import { tickGarrisons, adoptGarrisons } from './landgarrison.js';
import { PostFX } from './post.js';
import { imagePostNeeded, postVertex } from '../imagesampling.js';
import { BoltFeed, boltTint, clearBolts, extraFxOn, useGrade, GRADE } from './extrafx.js';
import { categoryOf, CAT, projectileImpactCue } from './projflight.js';
import { placeLandInvasion, invasionWinner, landInvasionResult, invasionStructureDeath, restoreSheltered } from './campaignland.js';
import { campaignSetup } from './savegame.js';
import { trySaveBattleScripts, restoreBattleScripts, scriptFlags, applyScriptFlags } from './tacticalsave.js';
import { plainGlobalValues } from './globalvalues.js';

async function landCamera() {
  const own = {
    steps: [
      [170, 27],
      [271.5, 45],
      [460, 55],
      [1000, 65],
      [1600, 80]
    ],
    start: 460
  };
  const xml = await fetchText('Data/XML/TacticalCameras.xml').catch(() => null);
  const m = xml && /<TacticalCamera\s+Name="Land_Mode">([^]*?)<\/TacticalCamera>/i.exec(xml.replace(/<!--[^]*?-->/g, ''));
  if (!m) return own;
  const get = k => {
    const x = new RegExp('<' + k + '>\\s*([^<]*?)\\s*</' + k + '>', 'i').exec(m[1]);
    return x ? x[1] : '';
  };
  const num = (k, d) => {
    const v = parseFloat(get(k));
    return Number.isFinite(v) ? v : d;
  };
  const pairs = k => {
    const v = get(k)
        .split(/[\s,]+/)
        .map(parseFloat)
        .filter(Number.isFinite),
      out = [];
    for (let i = 0; i + 1 < v.length; i += 2) out.push([v[i], v[i + 1]]);
    return out;
  };
  const steps = [];
  const ps = pairs('Pitch_Spline'),
    ds = pairs('Distance_Spline');
  if (/^(yes|true|1)$/i.test(get('Use_Splines')) && ps.length > 1 && ds.length > 1) {
    const near = ds[0][1],
      far = ds[ds.length - 1][1];
    for (const [f, pitch] of ps) if (f <= 1) steps.push([near + f * (far - near), pitch]);
  } else {
    const pitch = num('Pitch_Default', 50);
    steps.push([num('Distance_Min', 170), pitch], [num('Distance_Max', 460), pitch]);
  }
  for (const n of ['', '2']) {
    const d = num('Tactical_Overview_Distance' + n, 0),
      p = num('Tactical_Overview_Pitch' + n, 0);
    if (d > steps[steps.length - 1][0] && p > 0) steps.push([d, Math.min(89, p)]);
  }
  if (steps.length < 2 || !(steps[steps.length - 1][0] > steps[0][0])) return own;
  return { steps, start: Math.min(steps[steps.length - 1][0], Math.max(steps[0][0], num('Distance_Default', 460))) };
}
import { ParticleManager, loadParticles } from '../particles.js';
import { basisOf } from '../particlesim.js';
import { LandInstances, viewTest, shaderScene } from './landinstances.js';
import { ModelDetail } from './model-detail.js';
import { LandScenery } from './scenery-lod.js';
import { MirrorRenderer, mirrorSupported } from '../mirror.js';
import { loadBlackMarket } from './blackmarket.js';
import { giveFreeUpgrades } from './planetabilities.js';
import { stageStart } from './transit.js';
import { stepDualFlash, tutorialFx } from './tutorialrewards.js';
import { lightningState, stepLightning } from './weatherlightning.js';
import { loadALA, animName, AnimState } from '../ala.js';
import { simRandom, seedSim, simRandomState, simSeed } from './simrandom.js';
import { startUnitNames } from './unitnames.js';
import { resetLandIds, preloadLand } from './land.js';
import { resetBrainIds, adjustmentKey } from './landbrain.js';
import { executeLand } from './landcommands.js';
import { Lockstep, TURN, CHAT_MAX, chatText } from './netgame.js';
import { toggleTacticalPause, showPauseView, mountPauseView } from './pauseview.js';
import { unitHash } from './desyncreport.js';
import { ticker } from '../net.js';
import { openDialog } from './dialogs.js';

import { showLoadScreen, endLoadScreen } from './loadscreen.js';
import { pressed, held, groupKey, bothButtonsRotate, keysOf, keyName, mouseBind, scrollScale } from './keybinds.js';
import { battleMessage } from './battlemessages.js';
import { viewOptions as prefs, tacticalWheel, landZoomStep, showUnitVitals } from './viewpreferences.js';
import { edgeCursor, panAxis } from './edge-scroll.js';
import { beaconType } from './beacons.js';
import { SpectatorView } from './spectator.js';
import { applySetupLiveries, liveriesForSides } from './liverytransport.js';
import { releaseRenderer } from '../rendererrelease.js';
import { TacticalMovies } from './tacticalmovies.js';

const LAND_TICK = 1 / 30;
// The engine blends into an ability's attack animation over 0.2 s before its model proxy starts emitting.
const PROXY_FX_BLEND_SECONDS = 0.2;
// cos of 10 degrees: how far a unit's proxy bone may turn before its particle system is made again
const PROXY_FX_REAIM_COS = Math.cos((10 * Math.PI) / 180);
const proxyAxisZ = basis => (basis ? basis[8] : 1),
  proxyAxisCos = (a, b) => (a ? a[6] : 0) * (b ? b[6] : 0) + (a ? a[7] : 0) * (b ? b[7] : 0) + proxyAxisZ(a) * proxyAxisZ(b);
const ARMED_ORDERS = new Set(['guard', 'attack', 'move', 'attackmove']);
const nextTask = () =>
  new Promise(r => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      ch.port2.close();
      r();
    };
    ch.port2.postMessage(0);
  });

const DEG = Math.PI / 180;
const beh = t => (t._landBeh ||= new Set([...t.list('Behavior'), ...t.list('LandBehavior')].map(x => x.toUpperCase())));
const $ = id => document.getElementById(id);
const nameOf = t => db.t(t.str('Text_ID')) || t.name.replace(/^UC_/, '').replace(/_/g, ' ');
const iconOf = t => {
  let n = t.str('Icon_Name');
  if (!n) {
    const c = db.type(t.list('Company_Units')[0]) || db.type(t.str('Tactical_Buildable_Constructed'));
    n = c ? c.str('Icon_Name') : '';
  }
  return n ? iconUrl(n) : '';
};

const CSS = `
#landend { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; z-index: 30; pointer-events: none; font: 700 54px "EmpireAtWar-Bold", "Segoe UI", sans-serif; color: #ffd421; text-shadow: 0 0 14px #000, 0 0 4px #000; }
`;

function hostileOwner(t, o) {
  const affil = t.list('Affiliation').map(f => f.trim().toUpperCase());
  if (affil.length) return affil.includes('HOSTILE') && !affil.some(f => f !== 'HOSTILE' && f !== 'NEUTRAL');
  const owner = o.owner >= 0 ? [...db.factions.values()][o.owner]?.name : null;
  return !!owner && owner.toUpperCase() === 'HOSTILE';
}

async function spawnMapLoadTables(game, world, map) {
  const rows = [];
  for (const o of map.objects) {
    const text = o.type.str('Map_Load_Spawn_Table');
    if (!text) continue;
    const parts = text
        .split(',')
        .map(x => x.trim())
        .filter(Boolean),
      table = [];
    let total = 0;
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const t = db.type(parts[i]),
        w = parseFloat(parts[i + 1]);
      if (t && w > 0) table.push({ t, at: (total += w) });
    }
    if (!table.length || simRandom() < 1 - total) continue;
    const r = simRandom() * total,
      pick = (table.find(e => r <= e.at) || table[table.length - 1]).t;
    rows.push({ o, t: pick });
  }
  for (const { o, t } of rows) {
    const affil = t
      .list('Affiliation')
      .map(f => f.trim().toUpperCase())
      .filter(Boolean);
    let side = -1;
    const present = f => world.factions.findIndex(x => String(x).toUpperCase() === f),
      neutral = f => !!db.faction(f)?.bool('Is_Neutral') || f === 'NEUTRAL',
      owned = affil.find(f => present(f) >= 0 || neutral(f) || f === 'HOSTILE');
    if (owned) side = present(owned) >= 0 ? present(owned) : neutral(owned) ? -1 : world.wild;
    else {
      const owner = o.owner >= 0 ? [...db.factions.values()][o.owner]?.name : null;
      side = owner ? present(owner.toUpperCase()) : -1;
      if (side < 0 && owner) side = db.faction(owner)?.bool('Is_Neutral') ? -1 : world.wild;
    }
    const forced = world.alwaysSide(t);
    if (forced !== undefined) side = forced;
    const at = { type: t, pos: o.pos, rot: o.rot, scale: 1 };
    let made = null;
    try {
      if (beh(t).has('CAPTURE_POINT')) {
        const { pt, capturable } = await world.addCapturePoint(at, side);
        pt.hostile = side === world.wild && hostileOwner(t, o);
        made = capturable || { type: t, point: pt };
      } else if (t.has('Company_Units') || beh(t).has('WALK_LOCOMOTOR')) {
        const q = await world.spawn(t.name, o.pos[0], o.pos[1], o.rot[2] * DEG, side < 0 ? world.wild : side);
        if (q && (side < 0 || side === world.wild)) {
          q.native = true;
          for (const m of q.members) m.captures = false;
        }
        made = q?.members?.[0] || null;
      } else if (t.str('Lua_Script') && !t.str('Behavior').trim() && !t.str('LandBehavior').trim()) {
        const q = await world.spawn(t.name, o.pos[0], o.pos[1], o.rot[2] * DEG, side);
        made = q?.members?.[0] || null;
      } else if (t.str('Land_Model_Name')) {
        const site = {
          base: false,
          side: side < 0 ? world.wild : side,
          point: { side: -1, type: t },
          x: o.pos[0],
          y: o.pos[1],
          z: o.pos[2],
          rot: o.rot,
          scale: 1,
          options: [],
          structure: null,
          building: null
        };
        made = await world.finishSite(site, t, site.side);
      }
    } catch (e) {
      console.warn('map load spawn', t.name, e);
    }
    game.sandboxStructure = made || { type: t };
  }
}

// A replacement tree can use leaf cards and bark in different geometry groups of the
// same InstancedMesh. Keep group indices (and non-leaf render state) intact.
const leafGroups = new WeakMap();
function groundLeafDepth(material, remaster) {
  if (!remaster || !Array.isArray(material)) return leafShadowMaterial(material);
  let slots = leafGroups.get(material);
  if (!slots) leafGroups.set(material, (slots = []));
  let any = false;
  for (let i = 0; i < material.length; i++) {
    const leaf = leafShadowMaterial(material[i]);
    slots[i] = leaf || (material[i]?.visible && depthMaterial(material[i])) || material[i];
    if (leaf) any = true;
  }
  slots.length = material.length;
  return any ? slots : null;
}

function readyDrawsOnly(R, mustDraw) {
  if (!R.extensions.get('KHR_parallel_shader_compile')) return;
  const props = R.properties,
    direct = R.renderBufferDirect.bind(R),
    building = new WeakSet();
  R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    // The terrain and post passes must paint the frame even if a shader
    // still reports pending. Let WebGL handle first use for these draws.
    if (material.vertexShader === postVertex || mustDraw(object)) return direct(camera, scene, geometry, material, object, group);
    const prog = props.get(material).currentProgram;
    if (prog) {
      if (prog.isReady()) return direct(camera, scene, geometry, material, object, group);
      return;
    }
    if (!scene || building.has(material)) return;
    building.add(material);
    queueMicrotask(() =>
      Promise.resolve(R.compileAsync(object, camera, shaderScene(scene)))
        .catch(() => {})
        .then(() => building.delete(material))
    );
  };
}

// Selection marks stand for a model on the field, not for simulation membership: fog, script Hide and a net-replaced
// model conceal it without clearing selection. Mirrors the holder visibility rule so a hidden unit never leaves a
// floating ring or shifts its squad anchor away from the members a player can see.
const markOnField = (u, world, side) => !u.dead && !u.inside && landContactVisible(world, side, u);

const LAND_BOLT = { radius: 45, power: 0.9, blast: 110, blastPower: 1.6, blastTime: 0.18 };
const LOAD_WAIT = { first: 20000, after: 2000 },
  LOAD_LATE = Symbol('late');
export class LandGame {
  constructor(setup, { audio, progress }) {
    this.setup = setup;
    this.audio = audio;
    this.progress = progress;
    this.environmentFogEnabled = true;
    this.warSpec = readWarGame(setup, { stock: document.querySelector('meta[name="swr-still-scope"]')?.content === 'stock:stock', foc: expansion() });
    if (setup.warGame && !this.warSpec) throw Error('This War Game requires the stock Forces of Corruption battlefield and roster.');
    this.noSave = !!this.warSpec || !!(setup.campaign && setup.net);
    this.paused = false;
    this.over = false;
    this.landBattle = true;
    this.netRole = setup.shooterNet?.role || null;
    this.speed = setup.net || setup.benchmark || setup.attract ? 1 : tacticalSpeed();
    this.tacticalWinner = undefined;
    if (setup.net || this.warSpec) {
      resetLandIds();
      resetBrainIds();
      seedSim((this.warSpec?.setup.seed ?? setup.seed) >>> 0);
    }
    if (!setup.campaign) startUnitNames(setup.seed ?? simSeed());
    const netMe = setup.net ? setup.net.me : setup.shooterNet && (setup.shooterNet.role === 'client' || setup.campaign) ? setup.shooterNet.me : undefined;
    const human =
      (netMe !== undefined && setup.players.find(p => p.human && (p.peer === netMe || p.peers?.includes(netMe)))) ||
      setup.players.find(p => p.human) ||
      setup.players[0];
    this.observer = !!setup.spectate || (!setup.campaign && !!setup.net?.spectators?.includes(setup.net.me));
    this.spectator = this.observer || !!setup.net?.spectators?.includes(setup.net.me);
    this.players = setup.players;
    this.me = setup.players.indexOf(human);
    this.teams = setup.players.map(p => p.team);
    this.myTeam = human.team;
    this.factions = setup.players.map(p => p.skirmishFaction || setup.teamFactions[p.team] || setup.teamFactions[0]);
    this.ai = setup.players.map(() => ({ timer: 4 + simRandom() * 3, wait: null, sleep: 0 }));
    this.view = { x: 0, y: 0, dist: 460, yaw: -90 * DEG, pitch: 55 * DEG };
    this.keys = new Set();
    this.bolts = [];
    this.zones = [];
    this.props = [];
    this.aiTimer = 5;
    this.hudTimer = 0;
    this.frame = this.frame.bind(this);
    this.life = new AbortController();
  }

  listen(ev, fn, opts) {
    addEventListener(ev, fn, { ...(typeof opts === 'boolean' ? { capture: opts } : opts), signal: this.life.signal });
  }

  dispose() {
    this.pauseView?.close();
    this.portraitPrep?.dispose();
    clearSkyAtlas();
    this.world?.weaponCasts?.dispose();
    this.closeShadow?.dispose();
    this.impactFx?.clear(); this.impactFx = null;
    this.blastSmoke?.dispose(); this.blastSmoke = null;
    this.scars?.dispose(); this.scars = this.craters = null;
    this.armorDamage?.clear();
    this.crushedRemains?.dispose();
    this.crushedRemains=null;
    this.vehicleWrecks?.dispose();
    this.vehicleWrecks = null;
    this.scenery?.dispose();
    this.modelDetail?.dispose();
    this.fx?.dispose();
    this.dropGroundShadow();
    if(this.cast){const t=this.cast.target;if(lighting.shadowMap.value===t.depthTexture){lighting.shadowOn.value=0;lighting.shadowMap.value=this.noShadow;}
      this.cast.renderer?.releaseTarget?.(t);t.depthTexture.dispose();t.dispose();this.cast=null;}
    this.landProbe = null;
    for (const entry of this.environmentSkies?.values() || []) entry.procedural?.dispose();
    this.landFinish?.cancel?.();this.landFinish?.texture?.dispose();this.landFinish=null;this.terrain?.paint?.soilGrid?.tex.dispose();
    this.shooter?.dispose();
    releaseTacticalSpeech(this);
    this.gateStatus?.remove();
    if (this.gateMesh) {
      this.gateMesh.removeFromParent();
      this.gateMesh.geometry.dispose();
      this.gateMesh.material.dispose();
    }
    this.modeSuspended = true;
    this.over = true;
    this.life.abort();
    this.missTicker?.stop();
    this.lock?.close();
    this.cine?.stop?.();
    if (this.menus) while (this.menus.stack.length) this.menus.stack.pop().close();
    this.ui?.destroy?.();
    this.spectatorView?.destroy();
    this.warGame?.destroy();
    this.spectatorView = null;
    this.reportView?.destroy();
    this.reportView = null;
    this.bench?.dispose?.();
    const R = this.renderer;
    if (R?.isMirror) R.dispose?.();
    else if (R) {
      releaseRenderer(R);
      R.dispose();
      R.forceContextLoss();
    }
    this.gpu?.dispose();
    this.endTrack();
    this.track?.destroy();
    this.chase?.destroy();
    if (window.game === this) window.game = null;
  }

  resumeModeMusic() {
    if (!this.music) return;
    const mode = this.music.mode || 'ambient';
    this.music.mode = '';
    this.setMusic(mode);
  }

  setMusic(mode, fade = false) {
    const m = this.music;
    if (!m || !this.audio.setPlaylist) return;
    const list = m[mode] && m[mode].length ? m[mode] : m.battle.length ? m.battle : m.ambient;
    if (m.mode === mode || !list.length) return;
    m.mode = mode;
    // Battlefront crossfades between the calm and battle music.
    this.audio.setPlaylist(list, fade, false, fade && this.shooter ? 2.5 : 0);
  }

  updateMusic() {
    const m = this.music,
      w = this.world;
    if (!m || this.over || !w) return;
    const sh = this.shooter;
    if (sh) {
      // Battlefront: the battle music comes in with the fight around the player and swells with it
      const H = sh.heat ?? sh.gun?.heat ?? 0;
      if (m.mode !== 'battle' && (H > 0.18 || w.time - m.fought < 1)) this.setMusic('battle', true);
      else if (m.mode === 'battle' && H < 0.06 && w.time - m.fought >= m.peace) this.setMusic('ambient', true);
      this.audio.setMusicSwell?.(m.mode === 'battle' ? 0.62 + 0.38 * H : 0.9);
      return;
    }
    if (m.mode !== 'battle' && w.time - m.fought < 1) this.setMusic('battle', true);
    else if (m.mode === 'battle' && w.time - m.fought >= m.peace * prefs.peaceDelay) this.setMusic('ambient', true);
  }

  scriptEffect(kind, d) {
    if (kind !== 'scriptHighlight' || !d?.unit) return;
    const u = d.unit.members?.find(m => !m.dead) || d.unit.site?.structure || d.unit,
      parent = u.holder || u.mesh || u.inst?.root;
    if (parent) tutorialFx(this).highlight(d.unit, d.on, { parent, kind: d.small ? 'Object_Highlight_Small' : 'Object_Highlight', z: d.z || 0 });
  }

  message(text, cls, color, life, speaker) {
    this.say(text, cls, color, life, speaker);
  }
  togglePause(manual = true) {
    toggleTacticalPause(this,manual);
  }
  setSpeed(s) {
    if (this.lock) {
      if (s !== this.speed) this.lock.setSpeed(s);
    } else this.speed = s;
  }

  command(cmd) {
    if (this.observer) return null;
    if (this.spectator) {
      this.message?.('You are watching this battle.', 'bad');
      return null;
    }
    if (this.lock) {
      this.lock.command(cmd);
      return null;
    }
    this.tacticalStory?.command?.(this.world, cmd);
    const r = executeLand(this, this.me, cmd);
    this.commandResult(cmd, r);
    return r;
  }
  execute(pid, cmd) {
    return executeLand(this, pid, cmd);
  }
  commandResult(cmd, r) {
    if (r?.notice) this.say(r.notice);
    if (!r || !r.why) return;
    if (r.soft) {
      this.say(r.why);
      return;
    }
    this.say(r.why, 'bad');
    this.audio.play('GUI_Bad_Sound');
    if (cmd.c === 'build' && /population cap|unit max/i.test(r.why))
      this.audio.play(db.faction(this.factions[this.me])?.str('SFXEvent_Tactical_Pop_Cap_Reached'));
  }
  netPlayer(i) {
    const p = this.players[i];
    if (!p) return null;
    return ((this.netPlayers ||= [])[i] ||= {
      id: i,
      get name() {
        return p.name || 'Player';
      },
      get team() {
        return p.team;
      },
      get human() {
        return !!p.human;
      },
      left: false,
      color: p.color
    });
  }
  // The battle report's figures, carried over a resync (Lockstep.relaunch): the save holds the battle, not what
  // this machine has counted about it, so without this the report would start again at Built 0 / Lost 0 with a flat
  // graph. Earned income is only report figures as well (World.earned and collected decide nothing).
  keepReport() {
    const w = this.world;
    return {
      view: this.reportView?.carry?.() || null,
      losses: [...(this.losses || new Map())].map(([k, m]) => [k, [...m].map(([t, n]) => [t.name, n])]),
      earned: w?.earned ? w.earned.slice() : null,
      collected: Array.isArray(w?.collected) ? w.collected.slice() : null
    };
  }
  takeReport(k) {
    const w = this.world;
    if (k.view) this.reportView?.adopt?.(k.view);
    if (Array.isArray(k.losses))
      for (const [key, list] of k.losses) {
        const m = new Map();
        for (const [name, n] of list) {
          const t = db.type(name);
          if (t) m.set(t, n);
        }
        this.losses.set(key, m);
      }
    for (const f of ['earned', 'collected'])
      if (Array.isArray(k[f]) && Array.isArray(w[f]) && k[f].length === w[f].length) for (let i = 0; i < k[f].length; i++) w[f][i] = Math.max(w[f][i], k[f][i]);
  }
  hashState(keep = null) {
    const w = this.world;
    let h = 0x811c9dc5 | 0;
    const f64 = new Float64Array(1),
      u32 = new Uint32Array(f64.buffer);
    const mixInt = v => {
      h = Math.imul(h ^ (v | 0), 0x01000193);
    };
    const mix = v => {
      f64[0] = v || 0;
      mixInt(u32[0]);
      mixInt(u32[1]);
    };
    mix(w.time);
    for (const x of simRandomState()) mixInt(x);
    for (const c of w.credits) mix(c);
    mixInt(w.units.length);
    mixInt(w.squads.length);
    mixInt(w.shots.length);
    for (let i = 0; i < w.units.length; i++) {
      const u = w.units[i],
        g = unitHash([u.x, u.y, u.heading, u.health, u.shield, u.dead ? 1 : 0]);
      mixInt(u.squad?.id || 0);
      mixInt(g);
      if (keep) {
        keep.ids.push(u.id ?? 'u' + i);
        keep.hs.push(g);
      }
    }
    return h >>> 0;
  }
  switchSides(target = '') {
    if (this.setup.net || this.observer) return false;
    const n = this.players.length,
      from = this.me,
      to = switchTarget(n, from, i => !!db.faction(this.factions[i])?.bool('Is_Debug_Switchable_To', false), i => this.factions[i], target);
    if (to === from || !this.players[to]) return false;
    this.players[from].human = false;
    this.players[from].difficulty ||= 'medium';
    this.players[to].human = true;
    this.me = to;
    this.world.viewer = to;
    this.ui?.refresh?.();
    return true;
  }
  takeOver(p, pid) {
    const cfg = this.players[pid];
    if (!cfg || !cfg.human || this.world.beaten.has(this.teams[pid])) return false;
    cfg.human = false;
    cfg.difficulty = cfg.difficulty || 'medium';
    if (this.netPlayers?.[pid]) this.netPlayers[pid].left = true;
    const fs = this.freeStores?.get(pid);
    if (fs) fs();
    return true;
  }
  beaconAvailable() {
    return !!this.lock && !!beaconType(db.faction(this.factions[this.me]));
  }

  teamPingAvailable() {
    return !!this.setup.net && this.beaconAvailable();
  }

  beaconReady() {
    const w = this.world;
    return this.beaconAvailable() && (!w.beacons || w.beacons.ready(this.me, w.time));
  }

  beaconPlaced(b) {
    if (!this.world.ally(b.owner, this.me)) return;
    this.audio.play(b.type.str('SFXEvent_Beacon_Placed'));
    this.ui.radar?.event(b.type.str('Beacon_Radar_Map_Event_Name').trim(), b.x, b.y);
  }

  async openChat() {
    if (this.chatDlg) {
      this.chatDlg.edit('IDC_IME_EDITBOX')?.focus();
      return;
    }
    if (this.chatOpening) return;
    this.chatOpening = true;
    const dlg = await openDialog('IDD_INGAME_CHAT_DIALOG', { modal: false }).catch(() => null);
    this.chatOpening = false;
    if (!dlg) return;
    this.chatDlg = dlg;
    this.spectatorView?.placeChat(dlg);
    let team = !!this.chatTeam;
    const box = dlg.edit('IDC_IME_EDITBOX');
    dlg.check('IDC_TEAM_MEMBERS_ONLY', team, v => {
      team = this.chatTeam = v;
      box?.focus();
    });
    const close = () => {
      dlg.close();
      this.chatDlg = null;
    };
    if (!box) {
      close();
      return;
    }
    box.maxLength = CHAT_MAX;
    box.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (box.value.trim()) this.audio.play('GUI_Common_Chat_Send');
        this.lock?.say(box.value, team);
        close();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    });
    box.focus();
  }
  chatLine(from, text, team, mine) {
    if (!from) return;
    this.say(chatText(from, text, team), 'chat', from.color || '');
    if (!mine) this.audio.play('GUI_Common_Chat_Receive');
  }

  async prepareLockstep() {
    this.progress('Preparing the battle', 1);
    if (this.scripts) await this.scripts.host.preloadAll();
    await Promise.all(this.freeStoreJobs || []);
    this.speed = 1;
    this.lock = new Lockstep(this, this.setup.net);
    this.lock.onPause = on => showPauseView(this,on);
    this.progress('Waiting for the other players', 1);
    await this.lock.ready();
    if (globalThis.autofireDefault) this.command({ c: 'autofire', on: true });
    this.missTicker = ticker(1000 / 30, () => {
      if (this.over) {
        this.missTicker.stop();
        return;
      }
      const now = performance.now();
      if (!document.hidden && now - this.last < 100) return;
      const real = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.lockFrame(real);
    });
  }

  lockFrame(real) {
    const lock = this.lock;
    const behind = lock.behind();
    if (this.paused) this.owed = 0;
    this.owed = Math.min((this.owed || 0) + (this.paused ? 0 : real * this.speed), (4 + behind * TURN) * LAND_TICK);
    if (behind > 1) this.owed = Math.max(this.owed, Math.min(behind, 3) * LAND_TICK);
    if (!this.pumping) this.pump();
    lock.frame(this.owed / LAND_TICK, 3, null);
    if (lock.started && !this.paused && this.owed >= LAND_TICK) {
      if ((this.stalled = (this.stalled || 0) + real) > 2 && !this.stallSaid) {
        this.stallSaid = true;
        const who = lock.waitingFor();
        this.say(who.length ? `Waiting for ${who.join(', ')}…` : 'Waiting…', 'bad');
      }
    } else {
      this.stalled = 0;
      this.stallSaid = false;
    }
  }
  async pump() {
    this.pumping = true;
    const w = this.world,
      lock = this.lock;
    try {
      // a company or transport the last tick asked for is still loading: it must come in before the next tick on
      // every machine, so no tick runs until it is placed (World.spawnTurn)
      const loading = () => w.spawnsPending > 0 && ((lock.blocked = 'loading arriving units'), true);
      while (!this.over && this.owed >= LAND_TICK && !loading() && lock.step()) {
        if (this.paused) {
          this.owed = 0;
          break;
        }
        w.update(LAND_TICK);
        this.cinematicTransports?.update();
        if (this.scripts) this.scripts.update(LAND_TICK);
        this.landRetreat?.step(LAND_TICK);
        this.stepCommanders(LAND_TICK);
        this.stepEnd(LAND_TICK);
        this.scripts?.host.updateStory(LAND_TICK);
        lock.stepped();
        this.owed -= LAND_TICK;
        await nextTask();
      }
    } catch (e) {
      console.error('[land lockstep]', e);
    } finally {
      this.pumping = false;
    }
  }

  toggleMenu() {
    this.menus.toggle();
  }

  async start() {
    $('lobby').classList.add('hidden');
    const briefing = this.setup.attract ? null : showLoadScreen({ setup: this.setup, land: true });
    try {
      await this.loadBattle(briefing);
    } catch (error) {
      briefing?.close();
      throw error;
    }
  }

  async loadBattle(briefing) {
    const P = this.progress, setup = this.setup;
    await prepareDetachments(setup);
    if (setup.attract) document.body.classList.add('attract', 'hud-hidden');
    P('Loading map', 0);
    const readingMap = loadMap(setup.mapFile);
    const landTables = loadLandTables().catch(() => null);
    const map = (this.map = await readingMap);
    briefing?.setMap(map);
    stagePlanetSkirmish(map, setup);
    ensureMissionPlayers(setup, map);
    applySetupLiveries(setup);
    startEnvironment(map, setup);
    // A named solo shortcut selects one of this TED's authored environments, once. Do
    // not set a phase, change the scenario, or override restore/network/normal rolls.
    if(setup.endorShowers && setup.instant && !setup.net && !setup.restore && map.file?.toUpperCase()==='_MP_LAND_ENDOR.TED'){
      const [{reviewedEndor},{edition}]=await Promise.all([import('../forestfloor.js'),import('../edition.js')]);
      const i=map.environments?.findIndex(e=>e.name==='Noon_Rain' && e.weather?.toUpperCase()==='RAIN_RANDOM');
      if(i>=0 && reviewedEndor(edition(),await mapSourceDigest(map))){map.environment=map.environments[i];map.activeEnvironment=i;}
    }
    if (setup.dantooineSky && setup.instant && !setup.net && !setup.restore && map.file?.toUpperCase() === '_MP_LAND_DANTOOINE.TED') {
      const [{ dantooineRecipe }, { edition }, { pageOverlay }] = await Promise.all([
        import('../dantooine-recipe.js'), import('../edition.js'), import('../vfs.js')
      ]);
      const i = map.environments?.findIndex(e => e.name === setup.dantooineSky) ?? -1;
      if (i >= 0 && edition() === dantooineRecipe.edition && !(await pageOverlay()) && (await mapSourceDigest(map)) === dantooineRecipe.ted) {
        map.environment = map.environments[i];
        map.activeEnvironment = i;
      }
    }
    this.teams = this.players.map(p => p.team);
    this.factions = this.players.map(p => p.skirmishFaction || setup.teamFactions[p.team]);
    if (setup.linkedTactical) {
      let team = Math.max(-1, ...this.teams) + 1;
      for (const o of map.objects || []) {
        const owner = o.type && authoredMapOwner(setup, o),
          faction = owner && db.faction(owner);
        if (!faction || faction.bool('Is_Neutral') || /^(NEUTRAL|HOSTILE)$/i.test(faction.name) || !missionMapActor(setup, o)) continue;
        if (faction.bool('Can_Control_Planets') && o.type.bool('Is_Branched_Map_Discardable', true) && !o.type.bool('Is_Marker')) continue;
        if (this.factions.some(f => String(f).toUpperCase() === faction.name.toUpperCase())) continue;
        this.factions.push(faction.name);
        this.teams.push(team++);
      }
    }
    while (this.ai.length < this.players.length) this.ai.push({ timer: 4, wait: null, sleep: 0 });
    const t = (this.terrain = map.terrain);
    if (!t) throw new Error('not a land map: ' + setup.mapFile);

    const q = new URLSearchParams(location.search);
    const scriptInputs = !q.has('noscripts') && ScriptHost.prepare().catch(() => null);
    const hud = !setup.headless && loadHudAssets(this.factions[this.me]).catch(e => { console.warn('command bar', e); return null; });
    const glOpts = { antialias: gfx.aa !== false, powerPreference: 'high-performance', stencil: true };
    const onThread = q.has('worker') && mirrorSupported();
    const renderer = (this.renderer = onThread ? new MirrorRenderer({ ...glOpts, webgpu: wantGPU() }) :
      (await openFiberRenderer({ ...glOpts, antialias: false })) || new THREE.WebGLRenderer(glOpts));
    if (renderer.isMirror && renderer.webgpu) renderer.gpuEnv(lighting, programSources, blastLights);
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.debug.checkShaderErrors = /[?&]shadercheck/.test(location.search);
    readyDrawsOnly(renderer, object => !!this.ground && (object === this.ground || object.parent === this.ground ||
      object.parent === this.ground.userData.effectGround));
    renderer.setPixelRatio(pixelRatio());
    $('view').appendChild(renderer.domElement);
    gammaOn(renderer.domElement);
    if (!renderer.isFiberRenderer && wantGPU() && !renderer.isMirror) await this.startGPU();
    this.camera = new THREE.PerspectiveCamera(55, 1, 5, 40000);
    this.camera.up.set(0, 0, 1);
    const scene = (this.scene = new THREE.Scene());
    this.sky = new THREE.Scene();
    this.skyTick = [];
    this.immersiveWeather = new ImmersiveWeather();

    const env = map.environment;
    P('Building the ground', 0.2);
    t.extraLayers = [
      ...new Set(
        [...db.types.values()]
          .filter(x => x.has('Terrain_Texture_Modifier_Material'))
          .map(x => x.num('Terrain_Texture_Modifier_Material', -1))
          .filter(i => i >= 0)
      )
    ];
    const [ground, tables, brains] = await Promise.all([
      buildTerrain(t, map, this.gpuOn ? this.gpu : renderer, this.life.signal), landTables,
      Promise.all(this.factions.map(f => db.faction(f)?.detachment ? null : loadBrain(f).catch(() => null))),
      this.applyEnvironment(env), loadBlobMaterials().catch(() => null),
      loadPrioritySets().catch(e => console.warn('targeting priorities not loaded', e)), loadClashes().catch(() => null)
    ]);
    this.ground = ground;
    lighting.fowMap.value = fogTexture(t);
    lighting.fowSide.value = (t.size - 1) * CELL;
    scene.add(this.ground);
    // (a mod's own terrain effect draws the ground in Universal's place; Universal's mesh keeps the soil, the
    // recipes and the uniforms the rest of the battle reads from it)
    if (this.ground.userData.effectGround) {
      scene.add(this.ground.userData.effectGround);
      this.ground.visible = false;
    }
    this.water = await buildWater(t);
    if (this.water) scene.add(this.water);

    if (shooterWanted(setup)) setup.fog = false;
    const world = (this.world = new LandWorld(map, scene, {
      factions: this.factions,
      teams: this.teams,
      credits: setup.credits,
      popCap: setup.popCap
    }));
    if (!setup.headless && !setup.net && !setup.spectate && !setup.replay &&
        document.querySelector('meta[name="swr-universal"]') && !shooterWanted(setup)) this.previewGroundRoute = groundRoutePreview(world);
    let destructionReady;
    if (usesBattleDestruction(setup)) {
      this.infantryBlast = new InfantryBlast();
      this.scars = new LandScars(world,ground,scene,setup);
      this.craters = this.scars.pits;
      const armor = this.armorDamage = new ArmorDamage();
      world.onArmorHit = (u,s,d) => {
        if ((!u.structure && u.kind!=='VEHICLE') || u.foot || u.inside || u.scriptHidden || u.seen===false || world.viewFogged(u.x,u.y) || !u.inst?.root) return;
        armor.hit(u,u.holder,s.ax,s.ay,s.z??u.z+u.aimZ,Math.max(.7,Math.min(u.hitRadius*.22,1.4+d*.1)),d>=16,world.time);
      };
      destructionReady = loadWreckPhysics().then(R => {
        if (!this.life.signal.aborted && wantsRamming(setup)) {
          installBattlePhysics(world,R,'land',motionRule(setup),CELL);
          world.landingCrushRule=!!world.battlePhysicsRule && !setup.replay && (!setup.restore || setup.restore.battle?.landingCrushRule===1);
          world.formationAvoidance = world.battlePhysicsRule
            ? setup.restore ? (setup.restore.battle?.formationAvoidance || 0) : setup.replay ? 1 : 2
            : 0;
        }
        if (!this.life.signal.aborted) this.vehicleWrecks = new VehicleWrecks(R, scene, this.scars.visibleZ, (x, y) => world.viewFogged(x, y), () => gfx.keepInfantryBodies === true, () => this.scars?.pits.revision ?? 0);
      }).catch(e => console.warn('Using stock vehicle deaths:', e));
    }
    world.campaign = !!setup.campaign;
    world.campaignSides = setup.campaign?.attacker && setup.campaign?.defender ? { attacker: setup.campaign.attacker.side, defender: setup.campaign.defender.side } : null;
    world.landControl = setup.type === 'control';
    world.tacticalRules = setTacticalRules({ campaign: !!setup.campaign, skirmish: !!setup.campaign?.skirmishRules, corrupted: (setup.campaign?.corruption ?? -1) !== -1 });
    world.playerSides = this.players.length;
    world.clearShots = !setup.net;
    world.fowOn = setup.fog !== false;
    if (shooterWanted(setup)) world.shooter = this.shooter = new Shooter(this);
    world.autofireSides = new Set(!setup.net && !this.observer && this.me >= 0 && globalThis.autofireDefault ? [this.me] : []);
    world.isHumanSide = s => !!this.players?.[s]?.human;
    {
      const c = setup.campaign,
        up = s => String(s || '').toUpperCase(),
        galaxyPlayers = c?.galaxy?.players || [];
      world.spawnerReward =
        c && !c.linked && !setup.linkedTactical && !setup.tacticalStoryPlot
          ? Math.trunc(db.constants.num('Indigenous_Spawn_Destruction_Reward', 0))
          : 0;
      world.spawnerSides = this.factions.map(
        (f, s) => !!this.players?.[s]?.human && !galaxyPlayers.find(q => up(q.faction) === up(f))?.tutorial
      );
    }
    const treasury = setup.campaign?.treasury;
    if (treasury)
      world.tacticalSessions = this.factions.map((f, side) => {
        const t = treasury[String(f).toUpperCase()];
        if (!t) return null;
        const cap = !setup.campaign.skirmishRules && Number.isFinite(t.cap) ? t.cap : Infinity;
        (world.creditCap ||= [])[side] = t.ai ? Math.max(0, cap - Math.max(0, t.credits - t.share)) : cap;
        if (!t.ai) {
          world.credits[side] = t.credits;
          return { ai: false };
        }
        world.credits[side] = t.share;
        return { ai: true, reserve: Math.max(0, t.credits - t.share), released: 0, adjust: t.adjust ?? 1, parts: t.parts || [] };
      });
    world.viewer = this.me;
    world.colorize = colorizes(setup);
    world.colors = this.factions.map((f, i) => {
      const p = this.players[i];
      if (p) return p.color ? new THREE.Color(p.color) : null;
      const c = db.faction(f)?.vec('Color', null);
      return c ? new THREE.Color(c[0] / 255, c[1] / 255, c[2] / 255) : null;
    });
    world.liveries = liveriesForSides(this.players);
    world.tables = tables;
    this.brains = brains;
    // START_MOVIE from a battle story; `done` lets STORY_MOVIE_DONE fire
    this.playStoryMovie = (name, done) => {
      const movies = (this.tacticalMovies ||= new TacticalMovies(this, { missing: new Map() }));
      // a full-screen movie over the command bar; the battle waits for it, as the original's movie mode does
      movies.canvas.style.zIndex = '70';
      movies.play(name, { skippable: true, pause: !this.setup?.net });
      movies.onFinish = typeof done === 'function' ? done : null;
      return true;
    };
    // a story script hands a computer-run side to another AI player type (SWITCH_CONTROL)
    this.switchLandControl = (side, playerTypeName) => {
      if (!this.ai?.[side] || this.players[side]?.human) return false;
      this.ai[side].playerType = playerTypeName;
      loadBrain(this.factions[side], playerTypeName)
        .then(brain => {
          if (brain) this.brains[side] = brain;
        })
        .catch(() => {});
      return true;
    };
    this.goals = new URLSearchParams(location.search).has('oldai') ? null : new LandGoals(this);
    world.setWeather(env && env.weather);
    this.players.forEach((p, i) => {
      const d =
        !p.human &&
        world.tables &&
        world.tables.difficulty.get(adjustmentKey(this.brains[i], p.difficulty));
      if (d) {
        world.mods[i] = { build: d.build, credit: d.credit, damage: d.damage, health: d.health, shield: d.shield };
        this.ai[i].sleep = d.sleep;
      }
    });
    const captain = team => this.teams.indexOf(team);
    const preBuilt = setup.preBuilt !== false;
    this.wildlife = new Wildlife(world, scene, setup.fog !== false);
    this.lightning = new Bolts(scene);
    world.onWeather = name => {
      if (name !== 'clear')
        this.say(db.text.get('TEXT_WEATHER_NAME_' + name.toUpperCase()) || name.charAt(0).toUpperCase() + name.slice(1));
    };
    if (setup.net) {
      const roots = [];
      for (const f of this.factions)
        for (const n of db.faction(f)?.list('Land_Skirmish_AI_Default_Forces') || []) {
          const t = db.type(n);
          if (t) roots.push(t);
        }
      this.preloaded = await preloadLand(roots, this.factions, (d, n) => P(`Loading units (${d}/${n})`, 0.3 + (0.1 * d) / Math.max(1, n)), [
        ...new Set(map.objects.map(o => o.type))
      ]);
      world.fixed = true;
    }
    P('Placing the map', 0.4);
    let done = 0;
    await Promise.all(
      map.objects.map(async (o, mapIndex) => {
        const name = o.type.name,
          team = /^TEAM_(\d\d)_(.+)$/i.exec(name),
          side = team ? captain(+team[1]) : -1;
        try {
          if (beh(o.type).has('MARKER') || o.type.bool('Is_Marker'))
            world.mapObjects.set(mapIndex, [new TacticalMarker(o, () => world.sidePlayers[side >= 0 ? side : world.wild])]);
          if (setup.instant && (team || beh(o.type).has('CAPTURE_POINT'))) return;
          if (beh(o.type).has('CAPTURE_POINT')) {
            const { pt } = await world.addCapturePoint(o);
            pt.hostile = hostileOwner(o.type, o);
            world.mapObjects.set(mapIndex, [{ point: pt }]);
          } else if (setup.sandbox && team) {
            // a sandbox starts with no bases or team points: the player places what the battle needs
          } else if (team && /^REINFORCEMENT_POINT/i.test(team[2]) && db.type(team[2])) {
            if (side >= 0) await world.addPoint(o, side, db.type(team[2]));
          } else if (team && o.type.has('Marker_For_Specific_Object_Type')) {
            if (side >= 0 && !/SPACE_STATION/i.test(team[2])) await world.addBaseSite(o, side, preBuilt && !/BUILDPADS/i.test(team[2]));
          } else if (isAmbient(o.type)) {
            await this.wildlife.add(o.type, o.pos[0], o.pos[1], o.rot[2] * DEG, o.scale || 1);
          } else if (
            o.type.has('Spawned_Indigenous_Units_Type') &&
            o.type.list('Spawned_Indigenous_Units_Type').every(n => db.type(n) && isAmbient(db.type(n)))
          ) {
            const kinds = o.type.list('Spawned_Indigenous_Units_Type'),
              n = Math.min(12, o.type.num('Spawned_Indigenous_Units_Quantity', 6)),
              r = o.type.num('Spawn_Indigenous_Units_Radius', 80);
            for (let i = 0; i < n; i++)
              await this.wildlife.add(
                db.type(kinds[i % kinds.length]),
                o.pos[0] + (Math.random() - 0.5) * r,
                o.pos[1] + (Math.random() - 0.5) * r,
                Math.random() * 6.28
              );
          } else if (
            authoredMapOwner(setup, o) &&
            !this.factions.slice(0, this.players.length).some(f => String(f).toUpperCase() === String(authoredMapOwner(setup, o)).toUpperCase()) &&
            db.faction(authoredMapOwner(setup, o))?.bool('Can_Control_Planets') &&
            o.type.bool('Is_Branched_Map_Discardable', true) &&
            !o.type.bool('Is_Marker')
          ) {
          } else if (
            authoredMapOwner(setup, o) &&
            missionMapActor(setup, o) &&
            /structure$/i.test(o.type.tag) &&
            !beh(o.type).has('WALK_LOCOMOTOR')
          ) {
            const owner = this.factions.indexOf(authoredMapOwner(setup, o)),
              side = owner < 0 ? world.wild : owner;
            const site = {
              base: false,
              side,
              point: { side: -1, type: o.type },
              x: o.pos[0],
              y: o.pos[1],
              z: o.pos[2],
              rot: o.rot,
              scale: o.scale || 1,
              options: [],
              structure: null,
              building: null
            };
            const u = await world.finishSite(site, o.type, side);
            if (u) {
              world.mapObjects.set(mapIndex, [u]);
              u.mapIndex = mapIndex;
            }
          } else if (authoredMapOwner(setup, o) && missionMapActor(setup, o)) {
            const owner = this.factions.indexOf(authoredMapOwner(setup, o)),
              q = await world.spawn(o.type.name, o.pos[0], o.pos[1], o.rot[2] * DEG, owner < 0 ? world.wild : owner);
            if (q) {
              world.mapObjects.set(mapIndex, q.mates || [q]);
              for (const member of q.mates || [q]) member.mapIndex = mapIndex;
            }
          } else if (!team && beh(o.type).has('WEAPON') && beh(o.type).has('WALK_LOCOMOTOR') && !o.type.has('Company_Units')) {
            const q = await world.spawn(o.type.name, o.pos[0], o.pos[1], o.rot[2] * DEG, world.wild);
            if (q) {
              q.native = true;
              for (const m of q.members) m.captures = false;
            }
          } else if (beh(o.type).has('WALL') && (await addWall(world, o))) {
          } else if (o.type.has('Spawned_Indigenous_Units_Type') && (await addHouse(world, o))) {
          } else await this.addProp(o, side, mapIndex);
        } catch (e) {
          console.warn('map object', name, e);
        }
        if (++done % 100 === 0) P(`Placing the map (${done}/${map.objects.length})`, 0.4 + (0.5 * done) / map.objects.length);
      })
    );

    if (!setup.instant && !(setup.restore && setup.restore.battle) && this.netRole !== 'client') await spawnMapLoadTables(this, world, map);
    const save = setup.restore && setup.restore.battle;
    world.fieldEngineers = setup.fieldEngineers === true && supportApplies(setup, document.querySelector('meta[name="swr-still-scope"]')?.content === 'stock:stock', 'land');
    world.fieldRepairSpent = world.fieldEngineers && save?.fieldRepairSpent === true;
    world.tacticalDoctrine = setup.tacticalDoctrine === true && expansion() && !save && !setup.restore && !setup.replay &&
      !setup.captureExtract && !setup.signalGate && supportApplies(setup, document.querySelector('meta[name="swr-still-scope"]')?.content === 'stock:stock', 'land') &&
      gateApplies(setup,true);
    if (world.tacticalDoctrine) this.noSave = true;
    const marks = team =>
      map.objects
        .filter(o => new RegExp('^TEAM_0' + team + '_SPAWN_POINT_MARKER$', 'i').test(o.type.name))
        .map(o => world.nearestOpen(o.pos[0], o.pos[1]))
        .filter(Boolean);
    const homeOf = side => world.points.find(p => p.reinforce && p.side >= 0 && world.ally(p.side, side));
    const sides = this.players.map((_, i) => i);
    const spots = sides.map(side => {
      const m = marks(this.teams[side]);
      if (m.length) return m;
      if (setup.instant) {
        const [x,y] = battleAnchor(map, this.teams[side]);
        const at = world.nearestOpen(x,y);
        if (at) return [at];
      }
      const h = homeOf(side);
      const middle = (world.n * CELL) / 2;
      return [world.nearestOpen(h ? h.x + 40 : 400, h ? h.y : 400) || world.nearestOpen(middle + side * 200, middle)];
    });
    // Physics encounters stage the first exchange in camera range. Ordinary
    // Instant armies still use their map starts.
    const encounter = !setup.net && !save && spots.length === 2 && setup.instant?.physicsEncounter;
    const infantryEncounter = encounter === 'infantry', mixed = encounter === 'combined' || encounter === 'offensive';
    if (mixed) spots.splice(0,spots.length,...combinedStarts(world,spots));
    else if (encounter) {
      const a = spots[0][0], b = spots[1][0], angle = Math.atan2(b.y - a.y, b.x - a.x), dx = Math.cos(angle), dy = Math.sin(angle);
      const spread = infantryEncounter ? 19 : 45, distance = infantryEncounter ? 56 : 140;
      for (const side of sides) spots[side] = [-spread, 0, spread].map(offset =>
        world.nearestOpen(a.x + side * distance * dx - offset * dy, a.y + side * distance * dy + offset * dx, infantryEncounter ? 1 : 2) || spots[side][0]);
    }
    if (setup.campaign?.tech) world.campaignTech = this.factions.map(f => setup.campaign.tech[f]);
    if (setup.campaign) world.planetCorruption = setup.campaign.corruption ?? -1;
    for (const [name, f] of Object.entries(setup.campaign?.spawn || {})) activateSpawners(world, name, f);
    if (setup.campaign)
      this.factions.forEach((f, i) =>
        giveFreeUpgrades(
          setup.campaign.upgrades?.[f]?.land,
          f,
          t => world.owned[i].has(t.name),
          t => world.grant(i, t)
        )
      );
    if (setup.campaign) await loadBlackMarket();
    if (setup.campaign) world.market = this.factions.map(f => setup.campaign.blackMarket?.[f] || []);
    if (setup.campaign?.abilityOverrides && Object.keys(setup.campaign.abilityOverrides).length)
      world.powerOverrides = JSON.parse(JSON.stringify(setup.campaign.abilityOverrides));
    if (setup.campaign) world.defenderSide = setup.campaign.defender.side;
    setupBombard(world, setup.campaign || null);
    if (setup.campaign) {
      const had = new Set(world.squads);
      this.invasionBook = await placeLandInvasion(world, map, setup.campaign);
      setupBombingRuns(world, setup.campaign);
      if (save && setup.restore.campaign) {
        for (const q of world.squads)
          if (!had.has(q) && !q.structure) {
            for (const u of q.members) {
              u.dead = true;
              u.died = -1e9;
            }
            q.members = [];
          }
        this.restoreLandCampaign(setup.restore.campaign, (this.loadedLand = await this.landRestore(save)));
      }
    }
    if (this.invasionBook) {
      world.retreat = this.landRetreat = this.makeRetreat();
      if (this.loadedLand && save.retreat)
        this.landRetreat.restore(save.retreat, r => {
          const [q, m] = String(r).slice(1).split('.').map(Number);
          return this.loadedLand.squads[q]?.members[m] || null;
        });
    } else if (save) this.loadedLand = await this.landRestore(save);
    else if (this.netRole !== 'client' && !setup.sandbox)
      await Promise.all(
        sides.flatMap(side => {
          const enemy = sides.find(o => !world.ally(o, side)) ?? side,
            other = spots[enemy][0],
            list = setup.instant?.groundArmies?.[side] || db.faction(this.factions[side]).list('Land_Skirmish_AI_Default_Forces');
          const nth = world.teamSides(side).indexOf(side);
          return list.map((n, i) => {
            const sp = spots[side],
              at = sp[(i + nth) % sp.length],
              o = world.nearestOpen(at.x + (i >= sp.length ? 40 : 0) + nth * 70, at.y + nth * 50) || at;
            const facing = mixed ? spots[enemy][i] : other;
            return world.spawn(n, o.x, o.y, Math.atan2(facing.y - o.y, facing.x - o.x), side);
          });
        })
      );
    world.onReady = (side, type) => {
      if (side !== this.me) return;
      if (!isUpgrade(type)) this.ui?.bar?.noteProductionReady(type);
      this.say(isUpgrade(type) ? `${nameOf(type)} complete` : `${nameOf(type)} ready - call it in from Reinforcements`, 'good');
      if (!this.audio.play(type.str('SFXEvent_Build_Complete')))
        this.audio.play(db.faction(this.factions[side]).str('Reinforcements_Ready_SFXEvent'));
    };
    const fx = (this.fx = new ParticleManager(scene, this.immersiveWeather.dustAir));
    this.shotLooks = new Shots(scene, fx, !!this.shooter);
    const decals = (this.decals = new Decals(world, scene));
    if (this.scars) {
      decals.heightAt = this.scars.visibleZ;
      // Crater hits re-seat the marks they open under, not just the soot.
      this.scars.decals = decals;
    }
    this.groundRain = new GroundRain();
    this.forestSky = new ForestWeather();
    const particle = name => {
      const t = db.type(name);
      return t ? t.str('Land_Model_Name') || t.str('Space_Model_Name') : '';
    };
    const burst = (file, x, y, z) => {
      if (file && fx.systems.length < 300 && fx.state(file) === 'ready') fx.burst(file, x, y, z);
    };
    world.onAttachFx = (u, file, seconds) => {
      if (!file || fx.systems.length >= 300 || world.viewFogged(u.x, u.y) || fx.state(file) !== 'ready') return;
      const until = world.time + seconds;
      fx.spawn(
        file,
        f => {
          f.x = u.x;
          f.y = u.y;
          f.z = u.z || 0;
          f.rot = 0;
          f.scale = 1;
          f.vx = f.vy = 0;
          // The model is hidden by shroud, a transport or a script; its attached
          // emitter must not keep announcing the unit from inside the fog.
          return !u.dead && world.time < until && !world.viewFogged(u.x, u.y) && (u.holder ? u.holder.visible !== false : true);
        },
        { maxEmit: 4 }
      );
    };
    world.onProxyFx = (unit, proxyName, running) => {
      if (!proxyName) return;
      fx.state(proxyName);
      (this.unitProxyFx ||= []).push({ unit, name: proxyName.toUpperCase(), running, wait: PROXY_FX_BLEND_SECONDS, sys: null, basis: null });
    };
    world.onShot = s => {
      if (this.shooter) noteMapShot(s.from, world.time);
      const made = (s.w.proj._landMade ??= particle(s.w.proj.str('Projectile_Object_Creation_Particle')));
      const sh = this.shooter;
      const tip = sh && s.from === sh.body && this.shotLooks.launches.start(s, sh.shotSource, sh.zoom);
      if (made && !world.viewFogged(s.x, s.y)) { const p = tip || s; burst(made, p.x, p.y, p.z); }
      const own = !!this.shooter && this.shooter.mine(s.from);
      if (this.music && s.from && (this.shooter ? own || this.shooter.nearFight(s.x, s.y) : world.ally(s.from.side, this.me) || (s.target && s.target.side >= 0 && world.ally(s.target.side, this.me))))
        this.music.fought = world.time;
      if (!own && s.from?.seen === false) return;
      if (own) {
        this.audio.forceNext = true;
        this.audio.boostNext = this.shooter.shotBoost(s);
        this.shooter.recoil(s.from, s);
      }
      this.audio.playFrom(s.from, weaponFireSound(s.from.type, s.w), s.x, s.y);
    };
    world.onSound = (name, x, y, side, from) => {
      if (side !== undefined && side !== this.me && this.audio.isVoice(name)) return;
      this.audio.playFrom(from, name, x, y);
    };
    world.onOverrun = side => {
      if (side === this.me) this.audio.play(db.faction(world.factions[side])?.str('SFXEvent_HUD_Tactical_Victory_Near'));
    };
    world.onBlastGround = (p,x,y,z) => this.scars?.shot({w:{proj:p},ax:x,ay:y,z,ground:true},world.viewFogged(x,y));
    world.onImpact = s => {
      const p = s.w.proj;
      const concealed = world.viewFogged(s.ax,s.ay) || (!s.ground && s.struck?.seen === false);
      this.scars?.shot(s,concealed);
      if (concealed) return;
      if (!this.shooter && extraFxOn()) this.blastAt(s);
      const splash = s.w.blastR ?? p.num('Projectile_Blast_Area_Range', 0);
      if (!s.dud && !s.expired && splash > 0) {
        const z=s.z ?? heightAt(t,s.ax,s.ay);
        this.infantryBlast?.emit(world.units,s.ax,s.ay,z,Math.min(100,splash*1.4));
        if (p.num('Projectile_Blast_Area_Damage',0)>0) {
          this.vehicleWrecks?.blast(s.ax,s.ay,z,Math.min(72,splash));
        }
      }
      if (!s.dud && !s.expired && splash > 0) {
        const z = (s.z ?? heightAt(this.terrain, s.ax, s.ay)) + 6;
        const lit = gfx.battleRealism === 'on' || battlePrefs(gfx, !this.setup.attract).litPuffs;
        if (lit) (this.blastField ||= new BlastField()).emit(s.ax, s.ay, z, splash, false);
        if (!this.setup.attract && impactFxOn(gfx)) (this.impactFx ||= new BattleImpactFx(this.scene)).blast(s.ax, s.ay, z, splash * 1.25, {
          field: lit ? null : (this.blastField ||= new BlastField())
        });
        if (!this.setup.attract && gfx.battleSmokeDepth === true && splash >= 26) {
          (this.blastSmoke ||= new BattleSmokeVolume(this.scene, true)).emit(s.ax, s.ay, z, splash * 0.95);
        }
      }
      const first = s.ground ? 'Projectile_Ground_Detonation_Particle' : 'Projectile_Object_Detonation_Particle',
        second = s.ground ? 'Projectile_Object_Detonation_Particle' : 'Projectile_Ground_Detonation_Particle';
      const lifetimeEffect = s.expired ? particle(p.str('Projectile_Lifetime_Detonation_Particle')) : '';
      if (s.expired) burst(lifetimeEffect, s.ax, s.ay, s.z);
      else burst(particle(p.str(first)) || particle(p.str(second)), s.ax, s.ay, s.z);
      // The mixer already enforces the event probability and voice budget.
      // A round that simply ran out of range did not detonate.
      const cue = projectileImpactCue(p);
      if (cue && (!s.expired || lifetimeEffect || (!s.dud && splash > 0))) this.audio.play(cue, s.ax, s.ay);
    };
    this.losses = new Map();
    this.floats = [];
    this.presentLandDeath = (u,how,crusher) => {
      // Capture the last live pose before LandWorld selects its death clone. Its
      // original death clock, explosions, survivors and obstacle logic still run.
      const concealed = u.netHidden || u.cloaked || u.seen === false || world.viewFogged(u.x,u.y);
      const pressed = how === 'CRUSHED' && !u.flies && !u.structure && !u.inside && !u.scriptHidden;
      if (pressed) this.scars?.crushPrint?.(crusher,u,concealed);
      else this.scars?.wreck(u,concealed);
      if (u.inside || u.scriptHidden || concealed) return;
      if (pressed && this.vehicleWrecks) {
        this.crushedRemains ||= new CrushedRemains(this.scene,this.scars.visibleZ,(x,y)=>world.viewFogged(x,y),()=>gfx.keepInfantryBodies===true);
        if (this.crushedRemains.present(u, crusher?.heading ?? u.heading ?? 0)) {
          this.vehicleWrecks.residue.emit(u);
          this.vehicleWrecks.replaced.add(u);
          u.holder.visible=false;
          return;
        }
      }
      if (!this.infantryBlast) return;
      const explodes = u.kind === 'VEHICLE' && !u.foot && !u.flies && !u.structure && u.type.list('Death_Explosions').length;
      const braced = this.infantryBlast.applyOne(u);
      try { this.vehicleWrecks?.presentDeath(u); } finally { if (braced) this.infantryBlast.restore(); }
      if (explodes && !u.spin) {
        const z = u.z + u.aimZ * 0.5;
        this.infantryBlast?.emit(world.units, u.x, u.y, z, Math.min(125, Math.max(92, u.hitRadius * 5)));
        this.vehicleWrecks?.blast(u.x, u.y, z, 64);
        if (!this.setup.attract && impactFxOn(gfx)) (this.impactFx ||= new BattleImpactFx(this.scene)).blast(u.x, u.y, z, Math.min(156, Math.max(115, u.hitRadius * 6.25)), {
          big: true, field: (this.blastField ||= new BlastField())
        });
        if (!this.setup.attract && gfx.battleSmokeDepth === true) {
          (this.blastSmoke ||= new BattleSmokeVolume(this.scene, true)).emit(u.x, u.y, z, Math.min(78, Math.max(30, u.hitRadius * 2.7)));
        }
      }
    };
    world.onDeath = (u,how,crusher) => {
      this.presentLandDeath(u,how,crusher);
      if (this.invasionBook) invasionStructureDeath(world, this.invasionBook, u);
      this.reportView?.landDeath(u);
      if (world.companyLost(u)) {
        const lk = this.teams[u.side] ?? 'w' + u.side,
          ty = u.squad?.type || u.type;
        if (!this.losses.has(lk)) this.losses.set(lk, new Map());
        const lost = this.losses.get(lk);
        lost.set(ty, (lost.get(ty) || 0) + 1);
      }
      const ex = u.type.list('Death_Explosions');
      if (!u.spin && ex.length) {
        const z = u.z + u.aimZ * 0.5;
        burst(particle(ex[Math.floor(Math.random() * ex.length)]), u.x, u.y, z);
      }
      if ((u.kind !== 'VEHICLE' || u.foot) && !u.flies && u.seen !== false && !world.viewFogged(u.x,u.y))
        for (const n of u.type.list('Death_Explosions')) scorch(decals, n, u.x, u.y);
      this.audio.play(u.type.str('Death_SFXEvent_Start_Die') || u.type.str('SFXEvent_Die'), u.x, u.y);
      const f = db.faction(this.factions[this.me]);
      if (u.structure && world.ally(u.side, this.me)) this.audio.play(u.type.str('SFXEvent_Unit_Lost'));
      if (!world.fog || world.ally(u.side, this.me) || u.seen !== false) this.ui.radar?.event('Default_Unit_Die', u.x, u.y);
    };
    world.onBounty = (u, n) => {
      if (this.floats.length < 64) this.floats.push({ x: u.x, y: u.y, z: u.z + (u.aimZ || 6) * 2, text: '+' + n, at: performance.now() });
    };
    world.onReselect = (from, to) => {
      const ui = this.ui;
      if (ui && ui.selection.includes(from)) ui.select([...ui.selection.filter(s => s !== from), ...(to ? [to] : [])]);
    };
    const transition = (pt, tag, a, b) => {
      if ((a >= 0 && world.ally(a, this.me)) || (b >= 0 && world.ally(b, this.me)))
        this.ui.radar?.event(pt.type.str(tag).trim(), pt.x, pt.y);
    };
    world.onCaptureStart = (pt, taker) => transition(pt, 'Begin_Control_Transition_Radar_Event', pt.side, taker);
    world.onFx = (name, x, y, z, emitParticles = true, soilMarked = false) => {
      if (!soilMarked) scorch(decals, name, x, y);
      if (!emitParticles) return;
      // Damage smoke, crash explosions and corpse end effects use this dispatch.
      // A shroud-covered point must not advertise the event; its terrain scorch
      // above stays recorded for when the cell is revealed.
      if (world.viewFogged(x, y)) return;
      const t = db.type(name);
      burst(t ? t.str('Land_Model_Name') || t.str('Space_Model_Name') : name, x, y, z);
    };
    world.onSound = (name, x, y, side, from) => {
      if (side !== undefined && side !== this.me && this.audio.isVoice(name)) return;
      this.audio.playFrom(from, name, x, y);
    };
    if (setup.signalGate && gateApplies(setup, document.querySelector('meta[name="swr-still-scope"]')?.content === 'stock:stock')) {
      world.signalGate = signalGate(world, this.me, CELL, (gate, width, depth) => {
        if (!this.gateMesh) {
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, depth, 48), new THREE.MeshBasicMaterial({ color: 0x7894a0 }));
          this.gateMesh = mesh;
          mesh.position.set(gate.x, gate.y, heightAt(this.terrain, gate.x, gate.y) + 17);
          scene.add(mesh);
          this.gateStatus = document.createElement('div');
          this.gateStatus.className = 'convoy-run-readout';
          const line = (this.gateLine = document.createElement('span'));
          line.setAttribute('role', 'status');
          const locate = document.createElement('button');
          locate.type = 'button';
          locate.textContent = 'Find gate controls';
          locate.onclick = () => this.lookAt(gate.point);
          this.gateStatus.append(line, locate);
          $('hud').append(this.gateStatus);
        }
        this.gateMesh.visible = !gate.open;
        const next = gate.pending
          ? 'Signal Gate closing once the lane clears'
          : gate.open
            ? 'Signal Gate open · armor route available'
            : 'Signal Gate sealed · capture the marked control point';
        if (this.gateLine.textContent !== next) this.gateLine.textContent = next;
      });
    }
    world.onCapture = (pt, was) => {
      if (world.signalGate?.point === pt) world.signalGate.sync();
      transition(pt, 'End_Control_Transition_Radar_Event', was, pt.side);
      if (pt.side >= 0 && this.factions[pt.side]) this.tacticalStory?.signalCapture(pt.type.name, this.factions[pt.side]);
      const f = db.faction(this.factions[this.me]);
      if (pt.reinforce)
        this.audio.play(f.str(world.ally(pt.side, this.me) ? 'SFXEvent_HUD_Landing_Zone_Captured' : 'SFXEvent_HUD_Landing_Zone_Lost'));
      else if (world.ally(pt.side, this.me)) this.audio.play(f.str('SFXEvent_HUD_Build_Pad_Captured'));
      if (this.setup.type === 'control') this.dominationCheck(pt.side);
    };

    if (setup.campaign?.orbitalRecon === true && world.time < 18 && !setup.net) {
      world.revealUntil[setup.campaign.attacker.side] = 18;
      if (!save) this.say('Orbital recon · battlefield visible for the first 18 seconds', 'good');
    }
    const own = world.units.find(u => !u.dead && u.side === this.me);
    const home = this.invasionBook?.anchors[this.me] ||
      homeOf(this.me) ||
      spots[this.me]?.[0] ||
      own || { x: (world.n * CELL) / 2, y: (world.n * CELL) / 2 };
    this.view.x = home.x;
    this.view.y = home.y;
    if (save && save.view && (!setup.net || setup.restoreSlot === this.me)) Object.assign(this.view, save.view);
    this.menus = new Menus(this);
    this.buildHud();
    P('Command bar', 0.95);
    if (setup.headless) {
      Object.assign(this, { ui: setup.headless.ui, cine: setup.headless.cine, cam: setup.headless.cam });
      sidePlayersOf(this);
    } else {
      const assets = await hud;
      if (!assets) throw new Error('the command bar art is missing');
      if (!setup.benchmark && !setup.attract && !setup.net && !setup.shooterNet) {
        P('Preparing unit portraits', .96);
        await prepareBattlePortraits(this);
        if (this.life.signal.aborted) return;
      }
      this.ui = new LandUI(this, assets);
      if (this.warSpec) this.warGame = new GroundWarGame(this, this.warSpec, $('hud'), home);
      if (setup.captureExtract && extractApplies(setup, document.querySelector('meta[name="swr-still-scope"]')?.content === 'stock:stock')) {
        this.extract = installExtract(this, $('hud'));
        if (this.extract) this.noSave = true;
      }
      this.cine = new LandCinematic(this);
      const stock = document.querySelector('meta[name="swr-still-scope"]')?.content === 'stock:stock';
      if (setup.shieldbreaker && shieldbreakerLand(setup, stock)) {
        this.shieldGround = await groundShieldbreaker(this, $('hud'));
        this.noSave = true;
      } else if (setup.defenderPlan && gateApplies(setup, stock) && !this.shooter && !setup.restore && !this.extract) {
        this.defensePlan = setupDefense(this, $('hud'));
      }
      this.cam = await landCamera();
    }
    await destructionReady; // Already loading alongside the map, units and HUD; authored fallback on error.
    if (wantsRamming(setup) && save?.physicsRule && !world.battlePhysicsRule) throw Error('This battle requires the local Rapier simulation rules; it cannot resume with different physics.');
    if (save?.ramContacts && this.loadedLand) world.ramImpacts?.restore(save.ramContacts,this.savedThing(this.loadedLand));
    this.view.dist = this.cam.start;
    if (encounter) {
      const a = spots[0][mixed ? 11 : 1], b = spots[1][mixed ? 11 : 1];
      if (mixed) {
        const tanks = world.units.filter(u => u.side === 1 && u.type.name === 'T2B_Tank');
        this.openingWreck = tanks.sort((l,r)=>Math.hypot(l.x-b.x,l.y-b.y)-Math.hypot(r.x-b.x,r.y-b.y))[0];
        if (this.openingWreck) {
          // Park the disabled tank so its crew's escort and the blast stay in view.
          const tank = this.openingWreck;
          tank.health = Math.min(tank.health,tank.maxHealth*0.12);
          // A stunned unit skips the first locomotion tick that normally sets Z.
          tank.holder.position.z = tank.z = heightAt(this.terrain,tank.x,tank.y) + (tank.lift || 0) + (tank.hoverZ || 0);
          tank.stunUntil = tank.invulnUntil = 3;
        }
      }
      Object.assign(this.view, { x: mixed ? b.x : (a.x + b.x) / 2, y: mixed ? b.y : (a.y + b.y) / 2, dist: infantryEncounter ? 106 : mixed ? 215 : 240, yaw: Math.atan2(b.y-a.y, b.x-a.x) - Math.PI/2, pitch: infantryEncounter ? 0.44 : 0.68 });
      this.paused = true;
    }
    // Open looking from the player's own landing zone toward the enemy side, so the
    // battlefield interior is ahead instead of whatever the last compass heading was.
    // The stored yaw is authored: the chart turn is removed when the diamond bezel is
    // mounted, so the displayed view faces the same world bearing under either chart.
    // A restored view, a staged encounter, a War Game home or the player's own turn
    // afterwards all keep their own heading.
    if (!encounter && !(save && save.view && (!setup.net || setup.restoreSlot === this.me))) {
      const foeSides = sides.filter(o => o !== this.me && !world.ally(o, this.me));
      if (foeSides.length) {
        const yaw = openingView(
          this.view,
          foeSides.flatMap(o => [homeOf(o), ...(spots[o] || [])]),
          { x: (world.n * CELL) / 2, y: (world.n * CELL) / 2 },
          this.ui?.bar?.root?.hasAttribute('data-diamond-radar') === true
        );
        if (yaw !== null && yaw !== undefined) this.view.yaw = yaw;
      }
    }
    this.viewHome = { ...this.view };
    if (!setup.headless) this.bindInput();
    const me = db.faction(this.factions[this.me]);
    const climate = String(db.type(this.map.planet || '')?.str('Terrain') || '').toUpperCase();
    const tracks = tag => {
      const all = me.tuples(tag),
        tu = all.find(x => x[0].toUpperCase() === climate) || all.find(x => x[0].toUpperCase() === 'LAND') || all.find(x => x[0].toUpperCase() !== 'SPACE');
      const ev = tu && db.music.get(tu[1].toUpperCase());
      return ev ? ev.list('Files') : [];
    };
    this.music = { ambient: tracks('Music_Event_List_Ambient'), battle: tracks('Music_Event_List_Battle'), mode: '', fought: -1e9, peace: 15 };
    this.modeMusic = this.music.ambient.length ? this.music.ambient : this.music.battle;
    this.setMusic(this.music.ambient.length ? 'ambient' : 'battle');
    this.audio.audioXml?.().then(x => {
      const m = x && /<Music_Land_Battle_To_Ambient_Peace_Seconds>\s*([\d.]+)/i.exec(x);
      if (m && this.music) this.music.peace = parseFloat(m[1]);
    });

    this.noBatch = q.has('nobatch');
    this.noCull = q.has('nocull');
    this.noLoose = q.has('noloose');
    this.noMerge = q.has('nomerge');
    this.noDepthTwin = q.has('nodepthtwin');
    this.world.interp = !setup.net && !q.has('nofixedstep');
    if (!this.noBatch)
      this.world.prepare = holder => {
        holder.userData.ready = false;
        const job = Promise.resolve(this.renderer.compileAsync(holder, this.camera, shaderScene(this.scene)))
          .catch(() => {})
          .then(() => {
            const props = this.renderer.properties,
              texs = new Set();
            holder.traverse(o => {
              for (const m of [].concat(o.material || [])) {
                if (m.map) texs.add(m.map);
                if (m.uniforms)
                  for (const k in m.uniforms) {
                    const v = m.uniforms[k].value;
                    if (v && v.isTexture) texs.add(v);
                  }
              }
            });
            const todo = [...texs].filter(t => t.version > 0 && props.get(t).__version !== t.version);
            if (!todo.length) {
              holder.userData.ready = true;
              return;
            }
            holder.userData.uploads = todo;
            (this.uploading ||= []).push(holder);
          });
        (this.preparing ||= new Set()).add(job);
        job.then(() => this.preparing.delete(job));
      };
    this.world.poseCache = !this.noBatch && !q.has('nocache');
    if (!q.has('noscripts')) {
      this.scripts = await LandScripts.create(this, scriptInputs).catch(() => null);
      if (this.scripts && !setup.net) this.scripts.host.budgetMs = 4;
      this.savedScripts = this.scripts && this.loadedLand && setup.restore?.battle?.scripts;
      if (this.scripts) {
        if (q.has('noplans')) this.scripts.off = true;
        if (this.savedScripts) await this.scripts.host.compileAll();
        else await this.scripts.host.warm();
      }
      this.freeStores = new Map();
      this.freeStoreJobs = [];
      if (this.scripts && !q.has('nofreestore') && !setup.benchmark)
        this.factions.forEach((f, side) => {
          if (!this.ai || !this.ai[side]) return;
          const human = !!this.players[side]?.human;
          if (human && !setup.net) return;
          this.freeStoreJobs.push(
            aiFreeStore(f)
              .then(fs => {
                if (!fs.land) return;
                const w = this.world,
                  held = () => new Set((this.ai[side].plans || []).flatMap(p => p.force));
                const attach = () =>
                  this.scripts.host.freeStore(
                    w.sidePlayers[side],
                    fs.land,
                    () => {
                      const h = held();
                      return w.squads.filter(
                        s =>
                          s.side === side &&
                          s.members.length &&
                          !s.structure &&
                          !s.arriving &&
                          !s.native &&
                          !s.members[0].inside &&
                          !s.members[0].flies &&
                          !s.aiPlan &&
                          !s.noAI &&
                          !s.mine &&
                          !s.busy &&
                          !s.pending &&
                          !s.entering &&
                          !h.has(s)
                      );
                    },
                    this.scripts.commanders[side]
                  );
                if (human) this.freeStores.set(side, attach);
                else attach();
              })
              .catch(() => {})
          );
        });
    }
    await this.audio.useAudioMode?.('Land');
    this.audio.heightAt = (x, y) => heightAt(this.terrain, x, y);
    const cues = [];
    for (const u of world.units) {
      if (u.dead || u.side < 0) continue;
      for (const weapon of [u.weapon, ...(u.guns || [])]) if (weapon?.proj)
        cues.push(projectileImpactCue(weapon.proj), weaponFireSound(u.type, weapon));
      if (u.side === this.me) for (const key of ['Select', 'Attack', 'Move']) cues.push(u.type.str(`SFXEvent_${key}`));
    }
    if (cues.some(Boolean) && this.audio.ctx) {
      P('Preparing battle sounds', 0.97);
      await this.audio.warmEvents(cues, { signal: this.life.signal });
      if (this.life.signal.aborted) return;
    }
    await TacticalStoryHost.create(this, this.scripts?.host, { restoring: !!this.savedScripts });
    if (this.savedScripts) {
      try {
        restoreBattleScripts(this, this.savedScripts, null, this.savedThing(this.loadedLand));
      } catch (error) {
        console.warn('the saved scripts could not be put back, they start over:', error);
        this.savedScripts = null;
      }
    }
    // Resolve the chosen landscape with the final map placements, before signalling
    // multiplayer readiness or drawing even a warm-up frame. Never time out to a late swap.
    const landscapeReady = this.ground.userData.landscape?.prepare(this);
    if (landscapeReady) {
      P('Preparing remastered landscape', 0.98);
      await landscapeReady;
      if (this.life.signal.aborted) return;
    }
    if (setup.net) await this.prepareLockstep();
    if (setup.shooterNet) {
      this.progress(this.netRole === 'client' ? 'Joining the battle' : 'Opening the battle to other players', 1);
      this.shooterNet = new ShooterNet(this, setup.shooterNet);
      try {
        await this.shooterNet.start();
      } catch (e) {
        console.warn('shooter net', e);
        this.say('Could not open the battle to other players: ' + e.message, 'bad');
      }
    }
    this.fit();
    this.listen('resize', () => this.fit());
    if (this.observer) this.spectatorView = new SpectatorView(this, 'land');
    this.reportView = this.spectatorView || (this.setup.benchmark ? null : new SpectatorView(this, 'land', { quiet: true }));
    if (this.setup.keepReport) {
      this.takeReport(this.setup.keepReport);
      delete this.setup.keepReport;
    }
    window.game = this;
    if (this.setup.benchmark) await this.startBenchmark(this.setup.benchmark);
    if (this.scripts && !setup.net && this.netRole !== 'client' && !q.has('nowarm') && !this.savedScripts)
      await this.scripts.host.settle().catch(e => console.warn('scripts settle', e));
    if (!q.has('nowarm')) await this.warmFrames().catch(e => console.warn('warm frames', e));
    $('loading').classList.add('hidden');
    this.bench?.restart();
    this.last = performance.now();
    mountPauseView(this);
    this.frame(this.last);
    if (this.renderer.isMirror) await this.renderer.idle();
    await endLoadScreen({ direct: setup.benchmark || setup.restore || setup.direct || setup.net || setup.shooterNet, unlock: () => this.audio.unlock?.() });
    if (setup.sandbox) {
      this.say('Sandbox');
      this.sandbox = new Sandbox(this, landSandboxWorld(this));
    } else if (setup.instant) this.say('Instant Battle — eliminate the opposing ground force.');
    else if (!setup.campaign)
      this.say('Take reinforcement points with infantry, build your own command center, destroy the enemy command center.');
  }

  // A map prop: its model placed as the map has it, an idle animation when it has one, and the ground it blocks.
  // Map objects and props the sandbox places both come here; mapIndex is -1 for a sandbox prop. Returns the entry.
  async addProp(o, side = -1, mapIndex = -1) {
    let entry = null;
    const file = o.type.str('Land_Model_Name');
    if (file && !beh(o.type).has('MARKER') && !o.type.bool('Is_Marker')) {
      const inst = await loadModel(file).catch(() => null);
      if (inst) {
        const grp = new THREE.Group();
        grp.add(inst.root);
        grp.position.set(o.pos[0], o.pos[1], o.pos[2]);
        placeRotation(grp, o.rot);
        grp.scale.setScalar(o.type.num('Scale_Factor', 1) * (o.scale || 1));
        this.scene.add(grp);
        grp.userData.casts = true;
        {
          const ghost = inst.meshByName.get('STEALTH');
          if (ghost) ghost.visible = false;
        }
        const idle = beh(o.type).has('IDLE') ? await Promise.resolve(loadALA(animName(file, 'IDLE'))).catch(() => null) : null;
        if (idle) (this.propAnims ||= []).push(this.propEntry(grp, inst, new AnimState(inst, idle, { loop: true, speed: o.type.num('Idle_Anim_00_Rate_Mod', 1) })));
        grp.updateMatrixWorld(true);
        if (!idle) {
          grp.traverse(x => {
            x.matrixAutoUpdate = false;
          });
          grp.matrixWorldAutoUpdate = false;
        }
        entry = { grp, holder: grp, inst, modelFile: file, mapType: o.type.name, surfaceHint: o.type.str('Scenery_Surface'), x: o.pos[0], y: o.pos[1], scriptHidden: false, cells: null, removed: false, type: o.type, rot: [...(o.rot || [0, 0, 0])], scale: o.scale || 1 };
        (this.props ||= []).push(entry);
        this.world.bonusSource(o.type, side);
        if (o.hint) {
          const prop = new TacticalMarker(o, () => this.world.sidePlayers[this.world.wild]);
          prop.members = [entry];
          prop.prop = { grp, inst, file, entry: (this.propAnims || []).find(p => p.grp === grp) || null };
          this.world.mapObjects.set(mapIndex, [prop]);
        }
        if (beh(o.type).has('LAND_OBSTACLE') || beh(o.type).has('WALL')) {
          const cells = [],
            c = this.world.blockObstacle(o, await loadALO(file).catch(() => null), cells);
          entry.cells = cells;
          const prop = this.world.mapObjects.get(mapIndex)?.[0]?.prop;
          if (prop) prop.cells = cells;
          if (c) (this.propBlocks ||= new Map()).set(o.type.name, (this.propBlocks.get(o.type.name) || 0) + c);
        }
      }
    }
    return entry;
  }

  // Moves a prop (sandbox editing): its model to the spot and turn given, and, when block is set, the ground it holds
  // with it. A drag moves only the model and blocks once when it is let go.
  async moveProp(entry, x, y, turn = entry.rot?.[2] ?? 0, block = true) {
    const z = heightAt(this.terrain, x, y);
    entry.x = x;
    entry.y = y;
    entry.rot = [entry.rot?.[0] ?? 0, entry.rot?.[1] ?? 0, turn];
    entry.grp.position.set(x, y, z);
    placeRotation(entry.grp, entry.rot);
    // a still prop keeps its world matrix fixed for drawing; it is worked out again once for the new place
    const fixed = entry.grp.matrixWorldAutoUpdate;
    entry.grp.matrixWorldAutoUpdate = true;
    entry.grp.updateMatrix();
    entry.grp.updateMatrixWorld(true);
    entry.grp.matrixWorldAutoUpdate = fixed;
    if (!block) return;
    if (entry.cells?.length) this.world.vacate(entry.cells);
    entry.cells = [];
    const type = entry.type;
    if (type && (beh(type).has('LAND_OBSTACLE') || beh(type).has('WALL')))
      this.world.blockObstacle({ type, pos: [x, y, z], rot: entry.rot, scale: entry.scale || 1 }, await loadALO(type.str('Land_Model_Name')).catch(() => null), entry.cells);
  }

  removeProp(entry) {
    this.scene.remove(entry.grp);
    if (entry.cells?.length) this.world.vacate(entry.cells);
    entry.cells = [];
    entry.removed = true;
    this.props = (this.props || []).filter(prop => prop !== entry);
    this.propAnims = (this.propAnims || []).filter(anim => anim.grp !== entry.grp);
  }

  landSnapshot(name, { version, build }) {
    const w = this.world,
      s = this.setup,
      r1 = v => Math.round(v * 10) / 10,
      en = u => (u.energy ? { en: [r1(u.energy.value), +u.energy.tick.toFixed(3), +u.energy.every.toFixed(3)] } : {});
    const live = w.squads.filter(q => !q.structure && !q.arriving && q.members.length);
    const { scripts, lost } = trySaveBattleScripts(this, this.thingRef(live));
    return {
      format: 'sw-revival-save',
      version,
      build,
      saved: new Date().toISOString(),
      ...(lost ? { scriptsLost: lost } : {}),
      name:
        name ||
        `${db.t(this.map.textId) || this.map.planet || 'Land skirmish'} — ${Math.floor(w.time / 60)}:${String(Math.floor(w.time % 60)).padStart(2, '0')}`,
      setup: {
        mode: 'land',
        preBuilt: s.preBuilt !== false,
        mapFile: s.mapFile,
        ...(w.signalGate ? { signalGate: true } : {}),
        ...(w.fieldEngineers ? { fieldEngineers: true } : {}),
        credits: s.credits,
        popCap: s.popCap,
        fog: s.fog,
        ...(s.spectate ? { spectate: true } : {}),
        teamFactions: s.teamFactions.slice(),
        players: s.players.map(p => ({ human: !!p.human, team: p.team, ...(p.skirmishFaction ? {skirmishFaction:p.skirmishFaction} : {}), color: p.color, difficulty: p.difficulty, ...(p.human && p.livery ? { livery: p.livery } : {}) }))
      },
      mode: 'land',
      summary: {
        mode: 'land',
        planet: this.map.planet || '',
        factions: s.teamFactions.slice(),
        time: Math.round(w.time),
        units: live.filter(q => q.side === this.me).length
      },
      battle: {
        kind: 'land',
        ...(w.fieldRepairSpent ? { fieldRepairSpent: true } : {}),
        physicsRule: w.battlePhysicsRule || 0,
        ...(w.landingCrushRule ? {landingCrushRule:1} : {}),
        ...(w.formationAvoidance ? { formationAvoidance: w.formationAvoidance } : {}),
        ...this.scars?.save(),
        ...(w.ramImpacts?.held.size ? {ramContacts:w.ramImpacts.snapshot(this.thingRef(live))} : {}),
        environment: this.savedEnvironment ? this.savedEnvironment.index : this.map.activeEnvironment,
        time: r1(w.time),
        speed: this.speed,
        view: {
          x: r1(this.view.x),
          y: r1(this.view.y),
          dist: r1(this.view.dist),
          yaw: +this.view.yaw.toFixed(3),
          pitch: +this.view.pitch.toFixed(3)
        },
        weather: { i: w.weather.i, left: r1(w.weather.left), ...(w.weather.out ? { out: 1 } : {}) },
        captured: w.units
          .filter(u => u.capturable && !u.dead)
          .map(u => ({ pt: w.points.indexOf(u.capturable), hp: r1(u.health), sh: r1(u.shield), ...en(u) })),
        houses: w.units
          .filter(u => u.house && !u.dead)
          .map(u => ({ x: Math.round(u.x), y: Math.round(u.y), hp: r1(u.health), timer: r1(u.house.timer), on: u.house.state })),
        spawnersPaid: [...(w.spawners || [])].filter(([, s]) => s.paid).map(([kind]) => kind),
        queues: w.queues.map(q => ({
          units: q.units.map(x => [x.type.name, r1(x.left)]),
          upgrades: q.upgrades.map(x => [x.type.name, r1(x.left)])
        })),
        owned: w.owned.map(s => [...s]),
        bombard: (w.orbitals || []).map(r =>
          r ? { present: r.present, readyAt: r1(r.readyAt), countdownStart: r1(r.countdownStart), ship: r.ship ? r.ship.name : '' } : null
        ),
        bombRuns: (w.bombRuns || []).map(r =>
          r && r.present ? { type: r.type ? r.type.name : '', interval: r1(r.interval), readyAt: r1(r.running ? w.time + r.interval : r.readyAt), countdownStart: r1(r.running ? w.time : r.countdownStart) } : null
        ),
        credits: w.credits.map(Math.round),
        ready: w.ready.map(l => l.map(t => t.name)),
        // capture points a script made during the battle (the EaW-X field base pads) are not on the map, so a load makes
        // them again before the points and sites, which are kept by their place in the list, are restored
        scriptPoints: (w.scriptPoints || []).map(p => ({ type: p.type.name, x: r1(p.x), y: r1(p.y) })),
        points: w.points.map(p => ({ side: p.side, taker: p.taker, progress: +p.progress.toFixed(3) })),
        sites: w.sites.map(st => ({
          structure:
            st.structure && !st.structure.dead
              ? {
                  uc: st.builtFrom || '',
                  type: st.structure.type.name,
                  side: st.structure.side,
                  hp: r1(st.structure.health),
                  sh: r1(st.structure.shield),
                  ...en(st.structure)
                }
              : null,
          building: st.building ? { uc: st.building.uc.name, side: st.building.side, left: r1(st.building.left) } : null
        })),
        squads: live.map(q => ({
          type: q.type.name,
          side: q.side,
          co: q.company,
          in: q.members[0].inside && q.members[0].inside.site ? w.sites.indexOf(q.members[0].inside.site) : -1,
          home: q.native
            ? (h => (h ? [Math.round(h.x), Math.round(h.y)] : null))(w.units.find(u => u.house && u.house.out.includes(q)))
            : undefined,
          ab: q.abilities.map(a => [
            a.def.kind,
            a.active && a.def.toggle ? 1 : 0,
            Math.round(a.active && !a.def.toggle ? a.def.recharge : Math.max(0, a.cooldown))
          ]),
          members: q.members.map(u => ({
            type: u.type.name,
            x: r1(u.x),
            y: r1(u.y),
            h: +u.heading.toFixed(3),
            hp: r1(u.health),
            sh: r1(u.shield),
            o: [u.off.x, u.off.y],
            ...en(u),
            ...(u.rider ? { rider: u.rider.name } : {}),
            ...(u.limbo ? { limbo: 1 } : {}),
            ...(u.noOpportunity ? { nof: 1 } : {}),
            ...(fl => (fl ? { fl } : {}))(scriptFlags(u, w.time, false))
          })),
          ...(fl => (fl ? { fl } : {}))(scriptFlags(q))
        })),
        // which squads each garrison spawner already has out, so a load neither forgets them nor spawns them again
        garrisons: [...w.garrisons].map(([u, g]) => {
          const site = w.sites.findIndex(st => st.structure === u);
          return {
            ...(site >= 0 ? { site } : { squad: live.indexOf(u.squad) }),
            wait: r1(Math.max(0, g.timer - w.time)),
            out: g.entries.map(e => e.out.map(group => group.map(q => live.indexOf(q)).filter(i => i >= 0)).filter(group => group.length))
          };
        }),
        unloading: w.transports
          .filter(t => t.stage === 'unload' && t.queue?.length)
          .map(t => ({
            type: t.typeName,
            side: t.side,
            x: r1(t.x),
            y: r1(t.y),
            h: +(t.heading || 0).toFixed(3),
            wait: r1(t.wait),
            interval: t.interval,
            held: t.queue
              .filter(u => !u.dead)
              .map(u => {
                const i = live.indexOf(u.squad);
                return i >= 0 ? [i, live[i].members.indexOf(u)] : null;
              })
              .filter(Boolean)
          })),
        landing: w.transports
          .filter(t => t.stage === 'land')
          .map(t => ({
            type: t.typeName,
            side: t.side,
            x: r1(t.x),
            y: r1(t.y),
            ...(this.invasionBook?.transports.has(t) ? { gid: this.invasionBook.transports.get(t) } : {})
          })),
        ...(this.landRetreat
          ? {
              retreat: this.landRetreat.snapshot(u => {
                const i = live.indexOf(u.squad);
                return i >= 0 && !u.dead ? 'q' + i + '.' + live[i].members.indexOf(u) : null;
              })
            }
          : {}),
        ...(scripts ? { scripts } : {})
      },
      ...(s.campaign && this.invasionBook ? { campaign: this.landCampaign(live) } : {})
    };
  }

  landCampaign(live) {
    const w = this.world,
      book = this.invasionBook;
    const sq = q => {
        const i = live.indexOf(q);
        return i >= 0 ? 'q' + i : null;
      },
      st = u => {
        const i = u && !u.dead && u.site ? w.sites.indexOf(u.site) : -1;
        return i >= 0 ? 's' + i : null;
      };
    return {
      setup: campaignSetup(this),
      book: {
        companies: [...book.companies].map(([gid, list]) => [gid, list.map(sq).filter(Boolean)]),
        structures: [...book.structures].map(([gid, list]) => [gid, list.map(st).filter(Boolean)]),
        replacements: [...book.replacements].map(([u, gid]) => [st(u), gid]).filter(([r]) => r),
        proxyStructures: [...book.proxyStructures],
        lostStructures: [...book.lostStructures],
        waiting: book.waiting.map(u => ({ ...u, type: u.type.name })),
        absent: book.absent.slice(),
        contained: [...(book.contained || [])].map(([gid, home]) => [gid, st(home)]),
        persistent: [...book.persistent].map(([key, e]) => [
          key,
          { type: e.type, owner: e.owner, position: e.position, baseLevel: e.baseLevel, unit: st(e.unit) }
        ])
      }
    };
  }

  restoreLandCampaign(c, made) {
    const w = this.world,
      book = this.invasionBook;
    const sq = r => made.squads[+String(r).slice(1)] || null,
      st = r => (r ? w.sites[+String(r).slice(1)]?.structure || null : null);
    book.companies = new Map(c.book.companies.map(([gid, refs]) => [gid, refs.map(sq).filter(Boolean)]));
    (made.landing || []).forEach((q, i) => {
      const gid = made.landingGids[i];
      if (q && gid !== undefined) book.companies.set(gid, q.mates || [q]);
    });
    book.structures = new Map(c.book.structures.map(([gid, refs]) => [gid, refs.map(st).filter(Boolean)]));
    book.replacements = new Map(c.book.replacements.map(([r, gid]) => [st(r), gid]).filter(([u]) => u));
    book.proxyStructures = new Set(c.book.proxyStructures);
    book.lostStructures = new Set(c.book.lostStructures);
    book.waiting = c.book.waiting.map(u => ({ ...u, type: db.type(u.type) })).filter(u => u.type);
    book.absent = c.book.absent.slice();
    if (c.book.contained)
      restoreSheltered(
        w,
        book,
        this.setup.campaign || {},
        c.book.contained.map(([gid, r]) => [gid, st(r)])
      );
    book.transports = new Map();
    book.pending = 0;
    book.persistent = new Map(
      c.book.persistent.map(([key, e]) => {
        const unit = st(e.unit);
        return [key, { ...e, position: e.position.slice(), unit, site: unit?.site || null }];
      })
    );
  }

  thingRef(live) {
    const w = this.world,
      sites = x => w.sites.indexOf(x),
      points = x => w.points.indexOf(x);
    return x => {
      if (!x) return null;
      if (x.isPoint && x.point) {
        const i = points(x.point);
        return i >= 0 ? 'pt' + i : null;
      }
      if (x.isSite && x.site) {
        const i = sites(x.site);
        return i >= 0 ? 'st' + i : null;
      }
      if (x.dead) return null;
      const placed = () => {
        const list = w.mapObjects?.get(x.mapIndex) || [],
          k = list.indexOf(x);
        return k >= 0 ? 'm' + x.mapIndex + (k ? '.' + k : '') : null;
      };
      if (x.members) {
        const i = live.indexOf(x);
        if (i >= 0) return 'q' + i;
        const u = x.members[0],
          si = u && u.site ? sites(u.site) : -1;
        if (si >= 0) return 'sq' + si;
        if (x.mapIndex !== undefined) return placed();
        return x.structure && u ? 'at:' + x.type.name + ':' + Math.round(u.x) + ':' + Math.round(u.y) : null;
      }
      if (x.site) {
        const i = sites(x.site);
        if (i >= 0) return 's' + i;
      }
      if (x.capturable) {
        const i = points(x.capturable);
        if (i >= 0) return 'c' + i;
      }
      if (x.squad) {
        const i = live.indexOf(x.squad);
        if (i >= 0) return 'q' + i + '.' + x.squad.members.indexOf(x);
      }
      if (x.mapIndex !== undefined) return placed();
      return x.structure && x.type ? 'at:' + x.type.name + ':' + Math.round(x.x) + ':' + Math.round(x.y) : null;
    };
  }

  savedThing(made) {
    const w = this.world,
      view = this.scripts?.view;
    return r => {
      const at = /^at:(.+):(-?\d+):(-?\d+)$/.exec(String(r || ''));
      if (at) {
        const near = u => u && !u.dead && Math.abs(u.x - +at[2]) < 2 && Math.abs(u.y - +at[3]) < 2;
        return (
          w.squads.find(q => q.structure && q.type.name === at[1] && near(q.members[0])) ||
          w.units.find(u => u.structure && u.type.name === at[1] && near(u)) ||
          null
        );
      }
      const m = /^(q|sq|s|c|pt|st|m)(\d+)(?:\.(\d+))?$/.exec(String(r || ''));
      if (!m) return null;
      const i = +m[2];
      switch (m[1]) {
        case 'q': {
          const q = made.squads[i];
          return m[3] === undefined ? q || null : q?.members[+m[3]] || null;
        }
        case 'sq':
          return w.sites[i]?.structure?.squad || null;
        case 's':
          return w.sites[i]?.structure || null;
        case 'c':
          return w.units.find(u => !u.dead && u.capturable === w.points[i]) || null;
        case 'pt':
          return w.points[i] && view ? view.point(w.points[i]) : null;
        case 'st':
          return w.sites[i] && view ? view.site(w.sites[i]) : null;
        case 'm': {
          const x = (w.mapObjects?.get(i) || [])[m[3] === undefined ? 0 : +m[3]];
          return x && !x.dead ? x : null;
        }
      }
      return null;
    };
  }

  async landRestore(b) {
    const w = this.world;
    w.time = b.time || 0;
    if (!this.setup.net) this.speed = b.speed || 1;
    if (b.credits) w.credits = b.credits.slice();
    (b.bombard || []).forEach((r, side) => {
      if (!r) return;
      Object.assign(bombardOf(w, side), {
        present: !!r.present,
        readyAt: r.readyAt || 0,
        countdownStart: r.countdownStart || 0,
        ship: db.type(r.ship) || null,
        told: w.time >= (r.readyAt || 0)
      });
    });
    (b.bombRuns || []).forEach((r, side) => {
      if (!r || !db.type(r.type)) return;
      Object.assign(bombRunOf(w, side), {
        present: true,
        type: db.type(r.type),
        interval: r.interval || 0,
        readyAt: r.readyAt || 0,
        countdownStart: r.countdownStart || 0,
        running: false
      });
    });
    (b.owned || []).forEach((l, i) => {
      if (w.owned[i]) for (const n of l) w.owned[i].add(n);
    });
    w.ready = (b.ready || []).map(l => l.map(n => db.type(n)).filter(Boolean));
    while (w.ready.length < this.factions.length) w.ready.push([]);
    const reorder = (side, name, left) => {
      const t = db.type(name);
      if (!t || !w.queues[side]) return;
      const from = w.units.find(u => u.structure && !u.dead && w.ally(u.side, side) && w.productionFor(u, side).includes(t));
      w.queueOf(side, t).push({ type: t, left, total: Math.max(left, timeOf(t) * w.mods[side].build), from, side });
    };
    this.reorder = reorder;
    for (const made of b.scriptPoints || []) {
      const type = db.type(made.type);
      if (type) await w.addCapturePoint({ type, pos: [made.x, made.y, w.groundZ(made.x, made.y)], rot: [0, 0, 0], scale: 1 }, -1, { madeByScript: true });
    }
    (b.points || []).forEach((p, i) => {
      const pt = w.points[i];
      if (!pt) return;
      pt.side = p.side;
      pt.taker = p.taker;
      pt.progress = p.progress || 0;
      w.showOwner(pt);
    });
    this.later = [];
    const energies = [];
    await Promise.all(
      (b.sites || []).map(async (sv, i) => {
        const st = w.sites[i];
        if (!st) return;
        if (st.structure && !sv.structure) {
          const u = st.structure;
          w.unstamp(u);
          u.dead = true;
          u.died = -1e9;
          st.structure = null;
          u.squad.members = [];
        }
        if (sv.structure) {
          if (!st.structure) {
            const t = db.type(sv.structure.uc) || db.type(sv.structure.type);
            if (t) await w.finishSite(st, t, sv.structure.side);
          }
          const u = st.structure;
          if (u) {
            u.health = Math.min(u.maxHealth, sv.structure.hp);
            u.shield = Math.min(u.maxShield, sv.structure.sh || 0);
            if (sv.structure.en) energies.push([u, sv.structure.en]);
            for (const q of sv.structure.queue || []) this.later.push([sv.structure.side, q.type, q.left]);
          }
        }
        if (sv.building) {
          const uc = db.type(sv.building.uc);
          if (uc) st.building = { uc, type: uc, side: sv.building.side, left: sv.building.left, total: timeOf(uc) };
        }
      })
    );
    const raze = u => {
      w.unstamp(u);
      u.dead = true;
      u.died = -1e9;
      if (u.site) u.site.structure = null;
      u.squad.members = [];
    };
    const houseAt = at => at && w.units.find(u => u.house && !u.dead && Math.abs(u.x - at[0]) < 2 && Math.abs(u.y - at[1]) < 2);
    if (b.captured) {
      tickCapturables(w);
      for (const u of w.units.filter(x => x.capturable)) {
        const sv = b.captured.find(c => c.pt === w.points.indexOf(u.capturable));
        if (!sv) {
          raze(u);
          continue;
        }
        u.health = Math.min(u.maxHealth, sv.hp);
        u.shield = Math.min(u.maxShield, sv.sh || 0);
        if (sv.en) energies.push([u, sv.en]);
        for (const q of sv.queue || []) this.later.push([u.side, q.type, q.left]);
      }
    }
    if (b.houses)
      for (const u of w.units.filter(x => x.house)) {
        const sv = b.houses.find(h => Math.abs(h.x - u.x) < 2 && Math.abs(h.y - u.y) < 2);
        if (!sv) raze(u);
        else {
          u.health = Math.min(u.maxHealth, sv.hp);
          u.house.timer = sv.timer ?? u.house.timer;
          if (sv.on !== undefined) u.house.state = sv.on;
        }
      }
    for (const kind of b.spawnersPaid || []) {
      const s = w.spawners?.get(kind);
      if (s) s.paid = true;
    }
    if (b.weather && w.weather.phases.length) {
      const wx = w.weather;
      wx.i = b.weather.i % wx.phases.length;
      w.weatherPhase(wx.phases[wx.i]);
      wx.out = !!b.weather.out;
      if (wx.out) wx.ease = wx.phases[wx.i].ease;
      wx.left = b.weather.left;
    }
    const squads = await Promise.all(
      (b.squads || []).map(q => {
        const m = q.members[0];
        return m
          ? w.spawn(q.type, m.x, m.y, m.h, q.side, q.members).then(sq => {
              sq?.members?.forEach((u, i) => {
                if (q.members[i]?.limbo) u.limbo = true;
                if (q.members[i]?.nof) u.noOpportunity = true;
                if (q.members[i]?.en) energies.push([u, q.members[i].en]);
                applyScriptFlags(u, q.members[i]?.fl);
              });
              if (sq && q.fl) {
                applyScriptFlags(sq, q.fl);
                if (sq.scriptHidden)
                  for (const u of sq.members) {
                    u.scriptHidden = true;
                    if (u.holder) u.holder.visible = false;
                  }
              }
              if (sq && q.co !== undefined) sq.company = 's' + q.co;
              if (sq && q.in >= 0 && w.sites[q.in] && w.sites[q.in].structure) putInside(w, sq, w.sites[q.in].structure);
              if (sq && q.home) {
                sq.native = true;
                for (const u of sq.members) u.captures = false;
                const h = houseAt(q.home);
                if (h) h.house.out.push(sq);
              }
              for (const [kind, on, cd] of (sq && q.ab) || []) {
                const st = sq.abilityState(kind);
                if (!st) continue;
                st.cooldown = cd;
                if (on) w.useAbility(sq, kind);
              }
              return sq;
            })
          : null;
      })
    );
    const landing = await Promise.all((b.landing || []).map(l => w.spawn(l.type, l.x, l.y, 0, l.side)));
    for (const t of b.unloading || []) {
      const units = t.held.map(([i, j]) => squads[i]?.members?.[j]).filter(Boolean);
      if (units.length) await w.reinforce(t.side, t.type, t.x, t.y, t.h, { units, wait: t.wait, interval: t.interval });
    }
    (b.queues || []).forEach((q, side) => {
      for (const [n, left] of q.units || []) reorder(side, n, left);
      for (const [n, left] of q.upgrades || []) reorder(side, n, left);
    });
    for (const [side, n, left] of this.later) reorder(side, n, left);
    for (const [u, [value, tick, every]] of energies) {
      const e = w.energyOf(u);
      if (!e) continue;
      e.value = Math.max(0, Math.min(e.cap, value));
      e.tick = tick || 0;
      if (every > 0) e.every = every;
    }
    adoptGarrisons(w);
    for (const saved of b.garrisons || []) {
      const spawner = saved.site >= 0 ? w.sites[saved.site]?.structure : squads[saved.squad]?.members?.[0],
        g = spawner && w.garrisons.get(spawner);
      if (!g) continue;
      g.timer = w.time + (saved.wait || 0);
      (saved.out || []).forEach((groups, k) => {
        if (g.entries[k]) g.entries[k].out = groups.map(group => group.map(i => squads[i]).filter(Boolean)).filter(group => group.length);
      });
    }
    this.say(`Loaded: ${this.setup.restore.name}`);
    return { squads, landing, landingGids: (b.landing || []).map(l => l.gid) };
  }

  async applyEnvironment(env) {
    this.map.environment = env;
    if (env) {
      setPlanetEnvironment(env);
      const [sun, f1, f2] = env.lights,
        n = v => new THREE.Vector3(...v).normalize();
      lighting.sunDir.value.copy(n(sun.dir));
      lighting.sunColor.value.setRGB(...sun.color.map(c => c * 1.6));
      lighting.sunSpecular.value.setRGB(...(sun.specular || [1, 1, 1]).map(c => c * 2 * (sun.intensity ?? 0.5)));
      lighting.fillDir.value.copy(n(f1.dir).add(n(f2.dir)).normalize());
      lighting.fillColor.value.setRGB(...f1.color.map((c, i) => (c + f2.color[i]) * 0.8));
      lighting.fillColor2.value.setRGB(0, 0, 0);
      lighting.fillWrap.value = 0;
      lighting.ambient.value.setRGB(...env.ambient.map(c => Math.max(c, 0.25)));
    }
    lighting.shadowTint.value.setRGB(-1, -1, -1);

    this.environmentSkies ||= new Map();
    let entry = this.environmentSkies.get(env);
    if (!entry) {
      entry = { sky: new THREE.Scene(), ticks: [], context: weatherContext(env, '', this.map) };
      this.environmentSkies.set(env, entry);
      entry.loadOriginal = async () => {
        for (const type of (env && env.landSkies) || []) {
          const file = type.str('Land_Model_Name'),
            inst = await loadModel(file).catch(() => null);
          if (!inst) continue;
          inst.root.scale.setScalar(type.num('Scale_Factor', 1));
          const [ax, az] = env.skyAngles?.[type.name.toUpperCase()] || [0, 0];
          inst.root.quaternion
            .setFromEuler(new THREE.Euler((ax * Math.PI) / 180, 0, (az * Math.PI) / 180, 'ZYX'))
            .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
          const data = await loadALO(file).catch(() => null);
          const domes = new Map(
            (data ? data.meshes : [])
              .filter(m => /skydome/i.test(m.subs[0]?.material.shader || ''))
              .map(m => [m.name.toUpperCase(), m.subs[0].material.params])
          );
          for (const [name, node] of inst.meshByName)
            node.traverse(o => {
              if (!o.isMesh) return;
              const params = domes.get(name);
              if (params) {
                o.material = skyMaterial(params);
                entry.ticks.push(o.material.userData.tick);
              } else {
                const src = o.material;
                o.material = src.clone();
                if (src.uniforms?.map) o.material.uniforms.map.value = src.uniforms.map.value;
                o.material.depthTest = false;
                o.material.depthWrite = false;
              }
              o.frustumCulled = false;
            });
          entry.sky.add(inst.root);
          break;
        }
        entry.originalReady = true;
      };
    }
    this.skyEntry = entry;
    await this.selectLandSky();
  }
  selectLandSky() {
    const entry = this.skyEntry, landscape = this.ground?.userData;
    const enabled = entry.context && useWeatherLibrary(gfx.immersiveWeather, landscape?.stockDaylight, landscape?.endorLandscape?.active || landscape?.reviewedLandscape?.active);
    if (enabled && !entry.procedural) entry.procedural = proceduralLandSky(entry.context, this.immersiveWeather, lighting.sunDir, this.terrain?.clouds?.drift);
    if (!enabled && !entry.originalReady) {
      entry.loading ||= entry.loadOriginal();
      // Keep this environment's sky visible during an uncached live switch. The async
      // loader only populates its own entry; it cannot overwrite a later environment.
      if (this.activeSky && this.activeSky === entry.procedural) return entry.loading;
    }
    this.activeSky = enabled ? entry.procedural : null;
    this.sky = this.activeSky?.sky || entry.sky;
    this.skyTick = entry.ticks;
    if (!enabled) return entry.loading;
  }
  refreshSkyAtlas(R) {
    const A = (this.skyAtlasState ||= { sky: null, by: null, left: 0, wait: 0 });
    const switched = A.sky !== this.sky || A.by !== R;
    const color = this.immersiveWeather.uniforms.wxZenith.value, time = this.world?.time || 0;
    // Cloud motion is continuous in the visible sky and water. Refresh filtered material
    // probes on significant weather changes, not every frame or while the battle is paused.
    const changed = this.activeSky && !switched && weatherProbeDue(A, color, time, this.world?.weather);
    if (switched || changed) {
      this.landProbe = null;
      this.landFinish?.cancel?.(); this.landFinish?.texture?.dispose(); this.landFinish = null;
      if (switched) clearSkyAtlas();
      A.sky = this.sky; A.by = R; A.left = switched ? (this.activeSky ? 2 : 5) : 1; A.wait = 0;
      (A.color ||= new THREE.Vector4()).copy(color); A.nextSample = time + 4;
    }
    if (A.left <= 0 || performance.now() < A.wait || !this.sky.children.length) return;
    A.left--;
    A.wait = performance.now() + 1000;
    renderSkyAtlas(R, this.sky);
    A.version = (A.version || 0) + 1;
    // The first WebGPU capture can submit an empty pass while the cube pipeline compiles.
    if (this.activeSky && !A.left && R.pendingPipelines?.().includes('land-atmosphere')) A.left = 1;
  }
  // Weather lightning is battle presentation, like the rain particles and the land
  // lightning bolts beside it: advance it on the battle clock so a pause freezes the
  // sky and slow motion slows the flashes instead of leaving them on wall time.
  weatherLightning(L, seconds) {
    const s = (this.lightningNow ||= lightningState()),
      was = !!s.light,
      light = stepLightning(s, L, seconds);
    if (light) {
      const b = light.strength * prefs.stormFlash;
      if (this.bombardLit) lighting.fillColor2.value.setRGB(...lighting.fillColor2.value.toArray().map(c => c + b));
      else {
        lighting.fillDir2.value.set(...light.dir);
        lighting.fillColor2.value.setRGB(b, b, b);
      }
    } else if (was && !this.bombardLit) lighting.fillColor2.value.setRGB(0, 0, 0);
  }
  setEnvironmentIndex(n) {
    const envs = this.map?.environments || [];
    if (!envs.length) return;
    const i = Math.max(0, Math.min(envs.length - 1, n | 0));
    this.map.activeEnvironment = i;
    this.applyEnvironment(envs[i]).catch(error => console.warn('environment', error));
  }
  setCinematicEnvironment(on) {
    const map = this.map,
      cinematic = map.environments?.findIndex(e => e.name === 'Cinematic');
    if (on) {
      if (cinematic === undefined || cinematic < 0 || this.savedEnvironment) return;
      this.savedEnvironment = { environment: map.environment, index: map.activeEnvironment };
      map.activeEnvironment = cinematic;
      this.applyEnvironment(map.environments[cinematic]).catch(error => console.warn('cinematic environment', error));
    } else if (this.savedEnvironment) {
      const saved = this.savedEnvironment;
      this.savedEnvironment = null;
      map.activeEnvironment = saved.index;
      this.applyEnvironment(saved.environment).catch(error => console.warn('cinematic environment', error));
    }
  }

  fit() {
    this.renderer.setPixelRatio((this.ratioWas = pixelRatio()));
    this.renderer.setSize(innerWidth, innerHeight);
    if (this.gpu) {
      this.gpu.setPixelRatio(this.ratioWas);
      this.gpu.setSize(innerWidth, innerHeight);
    }
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  buildHud() {
    if (!document.getElementById('landHudCss')) {
      const st = document.createElement('style');
      st.id = 'landHudCss';
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    const bars = (this.bars = document.createElement('canvas'));
    bars.className = 'overlay';
    $('view').appendChild(bars);
  }

  say(text,cls,color,life,speaker) {
    battleMessage($('messages'),text,cls,color,life,speaker);
  }

  tacticalCredits() {
    const w = this.world,
      out = {};
    (w.tacticalSessions || []).forEach((s, side) => {
      if (!s) return;
      const left = w.credits[side] || 0,
        id = String(this.factions[side]).toUpperCase();
      if (!s.ai) {
        out[id] = { credits: Math.max(0, left), ai: false };
        return;
      }
      const delta = left - s.released;
      out[id] = { credits: Math.max(0, s.reserve + (delta > 0 ? delta * s.adjust : delta)), ai: true, delta, parts: s.parts };
    });
    return out;
  }

  lookAt(p) {
    this.following = null;
    this.view.x = p.x;
    this.view.y = p.y;
  }

  viewYaw() {
    return tacticalViewYaw(this.view.yaw, tacticalBearing(this.ui?.bar?.root, this));
  }

  touchView(dx, dy, turn) {
    if (this.controlsLocked || this.cine.on || this.menus.open) return;
    const v = this.view, yaw = this.viewYaw(),
      k = (v.dist * 1.1) / innerHeight,
      fx = -Math.cos(yaw),
      fy = -Math.sin(yaw),
      f = dy * k,
      r = -dx * k;
    v.x += fx * f + fy * r;
    v.y += fy * f - fx * r;
    v.yaw += turn;
  }

  startTrack(q, whole) {
    this.following = q;
    (this.track ||= new TrackCam(this.renderer.domElement, () => this.endTrack())).start(whole);
  }

  // How far from the look point things are drawn: out to where the top of the view meets the ground, so a low tilt
  // keeps the far hills and mountains it looks at, and everything when the view reaches the horizon.
  // The frustum test still culls what is off screen.
  lookReach(v) {
    const base = v.dist * 2.5 + 300,
      top = v.pitch - ((this.camera?.fov || 55) * DEG) / 2;
    if (top < 0.05) return Infinity;
    return Math.max(base, (Math.sin(v.pitch) * v.dist) / Math.tan(top) - Math.cos(v.pitch) * v.dist + 1000);
  }

  endTrack() {
    if (!this.direct) this.following = null;
    if (!this.track?.on) return;
    this.track.stop();
    if (this.viewDist) this.view.dist = this.viewDist(this.view.dist);
    if (this.viewTilt) this.view.pitch = this.viewTilt(this.view.dist);
  }

  toggleDirect() {
    if (this.direct) return this.releaseDirect();
    if (!globalThis.directControl) return;
    if (this.lock) {
      this.say('Direct control is not available in multiplayer', 'bad');
      return;
    }
    const q = this.ui.selection.find(
      s => !s.dead && s.side === this.me && !s.structure && s.members?.length && s.members[0].x !== undefined && !s.members[0].inside
    );
    if (!q) {
      this.say('Select one of your units to take control of it', 'bad');
      return;
    }
    this.ui.placing = this.ui.armed = this.ui.aiming = null;
    q.foe = null;
    for (const m of q.members) {
      m.path = [];
      m.target = null;
    }
    const D = {
      turn: 0,
      throttle: 0,
      firing: false,
      target: null,
      lead: q.members[0],
      spot: { x: 0, y: 0, z: 0, aimZ: 0, hitRadius: 0, kind: 'INFANTRY', dead: false, side: -1, mvx: 0, mvy: 0, mvz: 0, path: [] }
    };
    D.slots = new Map();
    q.direct = D;
    for (const m of q.members) m.direct = D;
    this.endTrack();
    this.direct = q;
    this.following = q;
    this.ui.select([q]);
    this.directNote(true);
  }

  releaseDirect() {
    const q = this.direct;
    if (!q) return;
    for (const m of q.members) m.direct = null;
    if (q.direct && q.direct.lead) q.direct.lead.direct = null;
    q.direct = null;
    this.direct = null;
    this.following = null;
    this.fireHeld = false;
    this.chase?.exit();
    this.directNote(false);
  }

  toggleChase() {
    const C = (this.chase ||= new ChaseView(this.renderer.domElement));
    C.onLost = () => C.exit();
    if (C.on) {
      C.exit();
      return;
    }
    const q = this.direct,
      u = q.direct?.lead;
    let spread = 0;
    if (u) for (const m of q.members) spread = Math.max(spread, Math.hypot(m.x - u.x, m.y - u.y));
    if (u) C.enter(u.x, u.y, u.z, Math.max(u.hitRadius || 0, u.aimZ || 0, 8), u.heading, 40 + spread * 1.6, u.holder);
  }

  steerDirect() {
    const q = this.direct,
      D = q && q.direct,
      k = this.keys,
      m = this.ui.mouse;
    if (!D) return false;
    if (q.dead || !q.members.length || !globalThis.directControl) {
      this.releaseDirect();
      return false;
    }
    if (q.members[0] !== D.lead) {
      D.lead = q.members[0];
      D.slots.clear();
    }
    for (const m of q.members) m.direct = D;
    D.turn = (held(k, 'SCROLL_RIGHT') ? 1 : 0) - (held(k, 'SCROLL_LEFT') ? 1 : 0);
    D.throttle = (held(k, 'SCROLL_UP') ? 1 : 0) - (held(k, 'SCROLL_DOWN') ? 1 : 0);
    let t = null;
    const C = this.chase;
    if (C && C.on) {
      const L = D.lead,
        W = innerWidth / 2,
        H = innerHeight / 2;
      C.setPivot(L.x, L.y, L.z);
      const u = this.unitAt(W, H);
      if (u && !u.dead && u.side >= 0 && this.world.enemy(L, u)) t = u;
      else {
        const g = this.groundAt(W, H);
        if (g) {
          const s = D.spot;
          s.x = g.x;
          s.y = g.y;
          s.z = heightAt(this.terrain, g.x, g.y);
          t = s;
        }
      }
      D.target = t;
      D.firing = !!this.fireHeld && !!t;
      C.aim(q.members.some(u => this.world.directBears(u, t)) ? 'in' : 'out');
      return true;
    }
    if (m.inside) {
      const u = this.unitAt(m.x, m.y);
      if (u && !u.dead && u.side >= 0 && this.world.enemy(D.lead, u)) t = u;
      else {
        const g = this.groundAt(m.x, m.y);
        if (g) {
          const s = D.spot;
          s.x = g.x;
          s.y = g.y;
          s.z = heightAt(this.terrain, g.x, g.y);
          t = s;
        }
      }
    }
    D.target = t;
    D.firing = !!this.fireHeld && !!t;
    return true;
  }

  directNote(on) {
    if (!this.directEl) {
      const d = (this.directEl = document.createElement('div'));
      d.style.cssText =
        'position:fixed;left:50%;top:56px;transform:translateX(-50%);z-index:50;pointer-events:none;font:13px "Segoe UI",sans-serif;color:#ffd76a;text-shadow:0 0 3px #000,0 0 3px #000';
      document.body.appendChild(d);
    }
    this.directEl.textContent = `Direct control: W A S D to steer, hold the left button to fire, ${keyName(keysOf('DIRECT_VIEW')[0] || null)} for the view behind it, V or Esc to let go`;
    this.directEl.style.display = on ? 'block' : 'none';
  }

  moveLayout(scene) {
    const ui = this.ui,
      dn = this.down,
      m = ui.mouse,
      marks = (this.moveMarks ||= []);
    let A = null;
    const squads =
      dn && dn[2] === 2 && !ui.placing && !ui.armed && globalThis.lineMove !== false ? ui.movers().filter(q => q.members.length) : [];
    const on = squads.length > 1 && Math.hypot(m.x - dn[0], m.y - dn[1]) > 5;
    if (on) {
      const a = this.groundAt(dn[0], dn[1]),
        b = this.groundAt(m.x, m.y);
      if (a && b) {
        const radii = squads.map(q => {
          const c = q.members.reduce((s, u) => [s[0] + u.x / q.members.length, s[1] + u.y / q.members.length], [0, 0]);
          return Math.max(15, ...q.members.map(u => Math.hypot(u.x - c[0], u.y - c[1]) + (u.hitRadius || 5)));
        });
        const L = laidOut(
          squads.map(q => q.type),
          radii,
          this.movePerm || 0,
          r => stretched(r, 12, a, b)
        );
        A = { squads, pts: L.pts, facing: L.facing, radii };
        showHand(
          L.seq.map(i => squads[i].type),
          m.x,
          m.y
        );
      }
    } else this.movePerm = 0;
    if (this.moveDragOn && !on) showHand(null);
    this.moveDragOn = on;
    this.moveAt = A;
    this.moveMat ||= new THREE.MeshBasicMaterial({
      color: 0x6be675,
      transparent: true,
      opacity: 0.55,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.moveRing ||= new THREE.RingGeometry(0.88, 1, 40);
    this.moveTip ||= (() => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([1.05, 0.22, 0, 1.05, -0.22, 0, 1.45, 0, 0], 3));
      return g;
    })();
    this.moveGhostsFor(scene, A);
    const n = A ? A.squads.length : 0;
    while (marks.length < n) {
      const g = new THREE.Group(),
        ring = new THREE.Mesh(this.moveRing, this.moveMat),
        tip = new THREE.Mesh(this.moveTip, this.moveMat);
      ring.renderOrder = tip.renderOrder = 9;
      g.add(ring, tip);
      scene.add(g);
      marks.push(g);
    }
    marks.forEach((g, i) => {
      g.visible = i < n;
      if (i >= n) return;
      const p = A.pts[i],
        r = A.radii[i];
      g.position.set(p.x, p.y, heightAt(this.terrain, p.x, p.y) + 2);
      g.scale.setScalar(r);
      g.rotation.z = A.facing;
    });
  }

  moveGhostsFor(scene, A) {
    const G = this.moveGhosts;
    if (!A) {
      if (G) {
        for (const o of G.list) scene.remove(o.holder);
        this.moveGhosts = null;
      }
      return;
    }
    if (!G || G.squads !== A.squads.map(q => q.id).join()) {
      if (G) for (const o of G.list) scene.remove(o.holder);
      this.ghostMat ||= new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { tint: { value: new THREE.Color(0x55ff77) } },
        vertexShader:
          'varying vec3 vN, vP; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * wp; }',
        fragmentShader:
          'uniform vec3 tint; varying vec3 vN, vP; void main() { float f = abs(dot(normalize(vN), normalize(cameraPosition - vP))); gl_FragColor = vec4(tint * (0.55 + 0.75 * (1.0 - f)), 0.3 + 0.4 * (1.0 - f)); }'
      });
      const mat = this.ghostMat,
        list = [];
      for (const q of A.squads) {
        const m = q.members.filter(u => !u.dead && u.x !== undefined),
          cx = m.reduce((s, u) => s + u.x, 0) / m.length,
          cy = m.reduce((s, u) => s + u.y, 0) / m.length;
        const h = m[0].heading,
          ch = Math.cos(h),
          sh = Math.sin(h);
        for (const u of m) {
          const file = u.type.str('Land_Model_Name');
          if (!file) continue;
          const holder = new THREE.Group();
          holder.visible = false;
          holder.scale.setScalar(u.holder ? u.holder.scale.x : 1);
          scene.add(holder);
          const dx = u.x - cx,
            dy = u.y - cy;
          const entry = {
            q,
            u,
            holder,
            inst: null,
            a: dx * ch + dy * sh,
            c: -dx * sh + dy * ch,
            turn: u.heading - h,
            up: (u.z || 0) - heightAt(this.terrain, u.x, u.y)
          };
          list.push(entry);
          loadModel(file)
            .then(inst => {
              if (!inst || !this.moveGhosts || !this.moveGhosts.list.includes(entry)) return;
              inst.root.traverse(o => {
                if (!o.isMesh) return;
                if (o.material.transparent || o.material.userData?.additive) {
                  o.visible = false;
                  return;
                }
                const gm = this.ghostMaterialOf(o.material);
                o.material = gm;
                o.renderOrder = 7;
                const si = inst.skins ? inst.skins.findIndex(s => s.mesh === o) : -1,
                  src = si >= 0 && u.inst && u.inst.skins ? u.inst.skins[si] : null;
                o.onBeforeRender = src
                  ? () => {
                      if (src.mats) {
                        gm.uniforms.boneMatrices.value = src.mats;
                        gm.uniformsNeedUpdate = true;
                      }
                    }
                  : () => {};
              });
              entry.inst = inst;
              holder.add(inst.root);
            })
            .catch(() => {});
        }
      }
      this.moveGhosts = { squads: A.squads.map(q => q.id).join(), list };
    }
    const ch = Math.cos(A.facing),
      sh = Math.sin(A.facing);
    for (const o of this.moveGhosts.list) {
      const gb = o.inst && o.inst.bones,
        sb = o.u.inst && o.u.inst.bones;
      if (gb && sb && gb.length === sb.length)
        for (let k = 0; k < gb.length; k++) {
          if (gb[k] && sb[k]) {
            gb[k].position.copy(sb[k].position);
            gb[k].quaternion.copy(sb[k].quaternion);
            gb[k].scale.copy(sb[k].scale);
          }
        }
      const i = A.squads.indexOf(o.q),
        p = A.pts[i];
      if (!p) {
        o.holder.visible = false;
        continue;
      }
      const x = p.x + ch * o.a - sh * o.c,
        y = p.y + sh * o.a + ch * o.c;
      o.holder.position.set(x, y, heightAt(this.terrain, x, y) + o.up);
      o.holder.rotation.z = A.facing + o.turn + Math.PI / 2;
      o.holder.visible = true;
    }
  }

  ghostMaterialOf(m) {
    const memo = (this.ghostMats ||= new Map());
    let g = memo.get(m);
    if (g) return g;
    if (!m.isShaderMaterial || !m.uniforms || !('ghost' in m.uniforms)) g = this.ghostMat;
    else {
      g = m.clone();
      g.uniforms = { ...m.uniforms, ghost: { value: 1 }, tint: { value: new THREE.Vector4(0.33, 1, 0.47, 0.7) } };
      if (m.uniforms.boneMatrices) g.uniforms.boneMatrices = { value: m.uniforms.boneMatrices.value };
    }
    memo.set(m, g);
    return g;
  }

  // A unit's own model, for a ghost where it does not come down in a landing craft (sandbox placement).
  ownLook(type) {
    const body = type.has('Land_Model_Name') ? type : db.type(type.list('Company_Units').find(name => db.type(name)?.has('Land_Model_Name')) || '');
    return body ? { file: body.str('Land_Model_Name'), scale: body.num('Scale_Factor', 1) } : null;
  }

  landGhost(type, scene, own = false) {
    this.ghostMat ||= new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { tint: { value: new THREE.Color(0x55ff77) } },
      vertexShader:
        'varying vec3 vN, vP; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader:
        'uniform vec3 tint; varying vec3 vN, vP; void main() { float f = abs(dot(normalize(vN), normalize(cameraPosition - vP))); gl_FragColor = vec4(tint * (0.55 + 0.75 * (1.0 - f)), 0.3 + 0.4 * (1.0 - f)); }'
    });
    const mat = this.ghostMat.clone(),
      c = own ? this.ownLook(type) : this.world.craftOf(type.name),
      holder = new THREE.Group();
    const gh = { type, holder, mat, r: 0 };
    holder.visible = false;
    scene.add(holder);
    if (c) {
      holder.scale.setScalar(c.scale);
      loadModel(c.file)
        .then(inst => {
          inst.root.traverse(o => {
            if (!o.isMesh) return;
            if (o.material.transparent) {
              o.visible = false;
              return;
            }
            o.material = mat;
            o.onBeforeRender = () => {};
            o.renderOrder = 7;
          });
          const b = new THREE.Box3(),
            s = new THREE.Vector3();
          inst.root.updateMatrixWorld(true);
          inst.root.traverse(o => {
            if (o.isMesh && o.visible && o.geometry) {
              o.geometry.computeBoundingBox();
              b.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
            }
          });
          if (!b.isEmpty()) {
            b.getSize(s);
            gh.r = (Math.max(s.x, s.y) / 2) * c.scale;
          }
          holder.add(inst.root);
        })
        .catch(() => {});
    }
    return gh;
  }

  placeSlots(list, x, y, from = null) {
    const w = this.world,
      G = this.ghosts || [],
      h = this.ui.placeTurn || 0,
      radii = list.map((t, i) => Math.max(40, G[i]?.r || 0));
    let L;
    if (from) {
      L = laidOut(list, radii, this.ui.placePerm || 0, r => stretched(r, 20, from, { x, y }));
      this.placeFace = globalThis.reinforceTurn !== false ? L.facing : h;
    } else {
      L = laidOut(list, radii, this.ui.placePerm || 0, r => formation(r, 20).map(o => slotAt(o, x, y, h)));
      this.placeFace = h;
    }
    const pts = L.pts;
    this.placeSeq = L.seq;
    let extra = 0;
    return list.map((t, i) => {
      const p = pts[i];
      p.why = this.ui.placeCustom ? '' : w.cantReinforce(this.me, t.name, p.x, p.y, extra);
      extra += w.popOf(t);
      return p;
    });
  }

  bindInput() {
    const el = this.renderer.domElement,
      // the canvas outlives the battle (three keeps the renderer that drew shared textures): its handlers go with the battle
      elListen = (ev, fn, opts) => el.addEventListener(ev, fn, { ...(typeof opts === 'boolean' ? { capture: opts } : opts), signal: this.life.signal }),
      v = this.view,
      ui = this.ui,
      w = this.world,
      me = this.me;
    this.edgeCursor = edgeCursor(el, this.life.signal);
    const addEventListener = (ev, fn, opts) => this.listen(ev, this.setup.attract && ev !== 'resize' ? () => {} : fn, opts);
    addEventListener('keydown', e => {
      if (e.defaultPrevented) return;
      if (
        e.code === 'Escape' &&
        (this.controlsLocked || this.tacticalCinematics?.on || this.tacticalMovies?.active) &&
        this.scripts?.host.storyEscape()
      ) {
        e.preventDefault();
        return;
      }
      if (this.controlsLocked) return;
      if (this.menus.open || this.menus.openingRetreat) {
        if (this.menus.open && e.code === 'Escape' && !e.repeat) {
          e.preventDefault();
          this.toggleMenu();
        }
        return;
      }
      if (e.code === 'F2' && !this.setup.attract) {
        e.preventDefault();
        this.toggleBenchmark();
        return;
      }
      if (pressed(e, 'PLACE_BEACON') && !this.menus.open) {
        this.ui.bar?.bPing?.click();
        return;
      }
      if (pressed(e, 'REINFORCE') && !this.menus.open) {
        this.ui.bar?.bReinforce?.click();
        return;
      }
      if (pressed(e, 'RETREAT') && !this.menus.open) {
        this.ui.bar?.bRetreat?.click();
        return;
      }
      if (pressed(e, 'DIRECT_CONTROL') && !this.menus.open) {
        this.toggleDirect();
        return;
      }
      if (pressed(e, 'DIRECT_VIEW') && this.direct && !this.menus.open) {
        this.toggleChase();
        return;
      }
      if (pressed(e, 'TOGGLE_HUD') && !this.menus.open) {
        document.body.classList.toggle('hud-hidden');
        return;
      }
      if (e.code === 'Escape' && this.track?.on) {
        this.endTrack();
        return;
      }
      if (e.code === 'Escape' && this.direct) {
        this.releaseDirect();
        return;
      }
      const home = pressed(e, 'CAMERA_HOME');
      if ((home || pressed(e, 'CAMERA_RESET')) && !this.menus.open && !this.controlsLocked && !this.cine.on && this.viewHome) {
        e.preventDefault();
        const h = this.viewHome,
          v = this.view;
        if (home) {
          this.following = null;
          v.x = h.x;
          v.y = h.y;
        }
        v.dist = h.dist;
        v.yaw = h.yaw;
        v.pitch = h.pitch;
        return;
      }
      if ((pressed(e, 'DROID_ADVISOR') || pressed(e, 'MISSION_HOLOCRON')) && !this.menus.open) {
        e.preventDefault();
        if (pressed(e, 'DROID_ADVISOR')) this.advisor?.openLog();
        else this.advisor?.openHolocron();
        return;
      }
      const squadCam = pressed(e, 'SQUAD_CAM');
      if ((squadCam || pressed(e, 'BATTLE_CAM')) && !this.menus.open) {
        e.preventDefault();
        const pick = ui.selection.find(s => !s.dead && s.members?.length);
        if (this.track?.on && this.track.whole !== squadCam) this.track.start(squadCam);
        else if (!this.cine.on && (this.following || pick)) {
          if (this.following) this.endTrack();
          else this.startTrack(pick, squadCam);
        } else if (!squadCam) this.cine.toggle();
        return;
      }
      if (this.cine.on) {
        if (e.code === 'Escape') this.cine.stop();
        else if (pressed(e, 'PAUSE')) this.togglePause();
        return;
      }
      if (e.code === 'Escape') {
        if (ui.placing || ui.armed) {
          ui.cancelPlacing();
          ui.armed = ui.aiming = null;
        } else this.toggleMenu();
        return;
      }
      if (e.target?.closest?.('input,select,textarea,[contenteditable="true"]')) return;
      if (this.lock && pressed(e, 'INITIATE_CHAT')) {
        e.preventDefault();
        this.openChat();
        return;
      }
      if (pressed(e, 'PAUSE')) this.togglePause();
      const faster = pressed(e, 'SPEED_UP');
      if (faster || pressed(e, 'SPEED_DOWN')) {
        e.preventDefault();
        this.setSpeed(faster ? FAST_FORWARD : 1);
        return;
      }
      const group = groupKey(e);
      if (group) {
        e.preventDefault();
        if (!e.repeat) ui.controlGroup(group.n, group.assign);
        return;
      }
      const order = [
        ['ATTACK', 'attack'],
        ['ATTACK_MOVE', 'attackmove'],
        ['MOVE', 'move'],
        ['GUARD', 'guard']
      ].find(([id]) => pressed(e, id))?.[1];
      if (order && ui.movers().length) ui.arm(order);
      if (pressed(e, 'SELECT_ALL')) {
        e.preventDefault();
        ui.select(this.ownSquads());
      }
      if (pressed(e, 'SELECT_LIKE')) {
        e.preventDefault();
        const h = ui.hover;
        if (h && !h.dead && !h.isPad && h.side === this.me)
          ui.select(
            this.ownSquads(q => q.type === h.type && this.onScreen(q)),
            true
          );
      }
      if (pressed(e, 'STOP')) ui.stop();
      for (let n = 1; n <= 5; n++)
        if (pressed(e, 'ABILITY_' + n)) {
          const a = ui.bar?.abilityAt(n);
          if (a) ui.useAbility(a.kind, a.units);
        }
      this.keys.add(e.code);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    const k = this.cam.steps,
      far = k[k.length - 1],
      near = this.setup.instant?.physicsEncounter === 'infantry' ? Math.min(80, k[0][0]) : k[0][0];
    const tilt = d => {
      for (let i = 1; i < k.length; i++)
        if (d <= k[i][0]) return (k[i - 1][1] + ((k[i][1] - k[i - 1][1]) * Math.max(0, d - k[i - 1][0])) / (k[i][0] - k[i - 1][0])) * DEG;
      return far[1] * DEG;
    };
    // Allow free zoom past the authored spline while preserving the encounter's initial framing.
    const distLo = near * 0.25,
      distHi = far[0] * 3;
    v.dist = Math.min(far[0], Math.max(near, v.dist));
    v.pitch = tilt(v.dist);
    this.viewTilt = tilt;
    this.viewDist = d => Math.min(distHi, Math.max(distLo, d));
    // The player's own tilt (Tilt Camera Up / Down keys, or the turn / tilt drag) rides on top of the zoom's pitch
    // and runs from just above the horizon to straight down, whatever the zoom.
    const pitchLo = 3 * DEG,
      pitchHi = 89 * DEG;
    const pitchOf = p => Math.min(pitchHi, Math.max(pitchLo, p));
    this.viewPitch = pitchOf;
    const zoomTo = d => {
      const off = v.pitch - tilt(v.dist);
      v.dist = d;
      v.pitch = pitchOf(tilt(d) + off);
    };
    elListen(
      'wheel',
      e => {
        if (this.controlsLocked || this.setup.attract) return;
        const dn = this.down,
          dragged = dn && Math.hypot(ui.mouse.x - dn[0], ui.mouse.y - dn[1]) > 5;
        if (this.moveDragOn) {
          this.movePerm = (this.movePerm || 0) + Math.sign(e.deltaY);
          return;
        }
        if (ui.placing && (e.shiftKey || (dragged && dn[2] === 0 && (ui.placeList || []).length > 1))) {
          ui.placePerm = (ui.placePerm || 0) + Math.sign(e.deltaY);
          return;
        }
        if (this.chase?.on) {
          this.chase.wheel(tacticalWheel(e.deltaY) / 100);
          return;
        }
        if (this.track?.on) {
          v.dist = this.viewDist(v.dist * Math.exp(tacticalWheel(e.deltaY) * 0.0011));
          return;
        }
        if (ui.placing && globalThis.reinforceTurn !== false) {
          ui.placeTurn = (ui.placeTurn || 0) + Math.sign(e.deltaY) * WHEEL_TURN;
          return;
        }
        zoomTo(this.viewDist(v.dist * landZoomStep(e.deltaY)));
      },
      { passive: true }
    );
    elListen('contextmenu', e => e.preventDefault());
    document.documentElement.addEventListener('mouseleave', () => (ui.mouse.gone = true), { signal: this.life.signal });
    addEventListener('mouseup', e => (ui.mouse.buttons = e.buttons));
    addEventListener('mousemove', e => {
      ui.mouse.x = e.clientX;
      ui.mouse.y = e.clientY;
      ui.mouse.inside = e.target === el;
      ui.mouse.moved = true;
      ui.mouse.gone = false;
      ui.mouse.buttons = e.buttons;
      if (ui.bribeTip && !ui.bribeTip.hidden) {
        ui.bribeTip.style.left = e.clientX + 'px';
        ui.bribeTip.style.top = e.clientY + 'px';
      }
      if (this.chase?.on) {
        if (!this.controlsLocked) this.chase.look(e.movementX || 0, e.movementY || 0);
        return;
      }
      if (this.track?.on) {
        if (this.controlsLocked) return;
        const k = TRACK_LOOK * prefs.orbitLook;
        v.yaw -= (e.movementX || 0) * k;
        v.pitch = Math.min(1.5, Math.max(0.02, v.pitch + (e.movementY || 0) * k * (prefs.orbitInvert ? -1 : 1)));
        return;
      }
      if (
        this.ctrlTurn &&
        !this.turnDrag &&
        e.buttons & this.ctrlTurn[2] &&
        Math.abs(e.clientX - this.ctrlTurn[0]) + Math.abs(e.clientY - this.ctrlTurn[1]) > 5
      ) {
        this.turnDrag = 'tilt';
        this.tiltDrag = this.ctrlTurn;
        this.down = null;
      }
      const tilting = this.turnDrag === 'tilt' && e.buttons & this.tiltDrag[2];
      // a plain middle drag moves the camera with the cursor
      if (this.midPan && e.buttons & 4 && !tilting && (e.movementX || e.movementY)) {
        this.following = null;
        this.touchView(e.movementX || 0, e.movementY || 0, 0);
      }
      if (!this.controlsLocked && (tilting || (this.turnDrag === true && e.buttons & 3))) v.yaw -= e.movementX * 0.005 * prefs.turn;
      if (!this.controlsLocked && tilting)
        v.pitch = pitchOf(v.pitch + e.movementY * 0.005 * prefs.turn);
    });
    const send = (x, y, mode = '', twice = false) => {
      if (this.controlsLocked) return;
      issue(this.unitAt(x, y), this.groundAt(x, y), mode, twice);
    };
    const rightTwice = new DoubleClick();
    const midTwice = new DoubleClick();
    // A right click on the minimap (or a click there with a move order armed) sends the selection to that spot of the map,
    // the way a right click on the ground does.
    this.mapOrder = (x, y, mode = '', twice = false) => {
      if (this.controlsLocked || this.setup.attract || this.cine.on || this.direct) return false;
      const lo = this.map.playMin || [0, 0],
        hi = this.map.playMax || lo;
      x = Math.min(hi[0], Math.max(lo[0], x));
      y = Math.min(hi[1], Math.max(lo[1], y));
      const armed = ARMED_ORDERS.has(ui.armed) && !ui.placing && !ui.aiming ? ui.armed : null;
      issue(null, { x, y }, armed || mode, twice && !armed);
      if (armed && armed !== 'attackmove') ui.armed = null;
      this.hudTimer = 0;
      return true;
    };
    const issue = (foe, g, mode = '', twice = false) => {
      const attack = foe && !w.ally(foe.side, this.me) && !foe.dead;
      // A double right-click on the ground sends every squad at its own top speed, not the group's shared pace.
      twice = twice && !attack && !mode && !!g;
      let spoke = false;
      const sel = ui.movers();
      if (!sel.length || (!attack && !g)) return;
      const r = this.command({ c: 'move', u: sel.map(q => q.id), mode, t: attack ? foe.squad.id : 0, ...(g ? { x: g.x, y: g.y } : {}), ...(twice ? { max: true } : {}) });
      if (!attack && g) ui.radar?.click(g.x, g.y, mode === 'attack', twice);
      const at = r?.at || new Map();
      for (const q of sel) {
        if (!attack && g && mode === 'attack' && q.members.some(u => u.needsDeploy && u.weapon)) {
          (this.pings ||= []).push({ x: g.x, y: g.y, t: 0, color: '#ff5544' });
          continue;
        }
        if (g || attack)
          (this.pings ||= []).push({
            x: attack ? foe.x : (at.get(q) || g).x,
            y: attack ? foe.y : (at.get(q) || g).y,
            t: 0,
            color: attack
              ? '#ff5544'
              : mode === 'attackmove'
                ? '#ffb347'
                : mode === 'waypoint'
                  ? '#7fd4ff'
                  : mode === 'guard'
                    ? '#4fb3ff'
                    : twice
                      ? '#d8ffd8'
                      : '#6be675'
          });
        if (!spoke) spoke = !!this.audio.playVoice(q.members[0], q.members[0].type.str(attack ? 'SFXEvent_Attack' : 'SFXEvent_Move'));
      }
    };
    const place = (sx, sy, ex, ey) => {
      const list = ui.placeList || [ui.placing],
        from = ex !== undefined ? this.groundAt(sx, sy) : null;
      const g = ex !== undefined ? this.groundAt(ex, ey) : this.groundAt(sx, sy),
        at = g && (ex === undefined || from) && this.placeSlots(list, g.x, g.y, from);
      const why = !g ? 'Not on the map' : at.find(p => p.why)?.why;
      if (why) {
        this.say(why, 'bad');
        this.audio.play('GUI_Bad_Sound');
        ui.cancelPlacing();
        return;
      }
      // A sandbox placement hands the spots over, and stays on for another click when it says so.
      if (ui.placeCustom) {
        const keep = ui.placeCustom.onPlace(
          list.map((type, i) => ({ type, x: at[i].x, y: at[i].y })),
          this.placeFace || 0
        );
        if (!keep) ui.placing = ui.placeList = ui.placeCustom = null;
        return;
      }
      list.forEach((t, i) => this.command({ c: 'reinforce', type: t.name, x: at[i].x, y: at[i].y, h: this.placeFace || 0 }));
      ui.cancelPlacing();
    };
    elListen('mousedown', e => {
      if (this.setup.attract) return;
      this.audio.unlock && this.audio.unlock();
      if (this.controlsLocked) {
        this.down = null;
        return;
      }
      if (this.cine.on) {
        this.cine.stop();
        this.down = null;
        return;
      }
      if (this.direct) {
        if (e.button === 0) this.fireHeld = true;
        this.down = null;
        return;
      }
      if (this.track?.on) {
        this.track.relock();
        this.down = null;
        return;
      }
      if (this.mapIntent && e.button === 0 && !this.menus.open) {
        const at = this.groundAt(e.clientX, e.clientY), mode = this.mapIntent;
        this.mapIntent = null;
        this.down = null;
        if (!at) return;
        if (mode === 'defender-deployment') placeDefense(this, at);
        else if (mode === 'fire-preview') this.firePreviewAim = { x: at.x, y: at.y, z: this.world.groundZ(at.x, at.y) + 3 };
        else if (mode.startsWith('doctrine:')) this.command({c:'doctrine',kind:mode.slice(9),u:this.ui.selection.map(q=>q.id),x:at.x,y:at.y});
        else this.command({ c: 'pickup', u: this.ui.selection.map(q => q.id), x: at.x, y: at.y });
        return;
      }
      if (this.mapIntent && e.button === 2) { this.mapIntent = null; this.down = null; return; }
      // The camera turn / tilt drag (Ctrl + middle by default) only takes over once the mouse moves.
      const orbit = ui.placing ? 0 : mouseBind(e, 'CAMERA_ORBIT');
      this.ctrlTurn = orbit ? [e.clientX, e.clientY, orbit, e.button] : null;
      if (e.button === 1) {
        e.preventDefault();
        // A double tap of the middle button puts the camera back to its starting angle, as in the original game.
        if (midTwice.hit(e.clientX, e.clientY) && this.viewHome) {
          v.yaw = this.viewHome.yaw;
          v.pitch = tilt(v.dist);
          this.ctrlTurn = null;
          this.turnDrag = false;
          this.midPan = false;
          this.down = null;
          return;
        }
        this.midPan = !orbit && !ui.placing;
      }
      if (bothButtonsRotate() && (e.buttons & 3) === 3 && !ui.placing) {
        this.turnDrag = true;
        this.down = null;
        return;
      }
      this.down = [e.clientX, e.clientY, e.button];
    });
    addEventListener('mouseup', e => {
      if (e.button === 1) this.midPan = false;
      if (this.controlsLocked) {
        this.down = null;
        return;
      }
      if (e.button === 0 && this.fireHeld) {
        this.fireHeld = false;
        return;
      }
      if (e.button === this.ctrlTurn?.[3]) this.ctrlTurn = null;
      if (this.turnDrag === 'tilt' ? e.button === this.tiltDrag[3] : (e.button === 0 || e.button === 2) && this.turnDrag) {
        this.turnDrag = false;
        return;
      }
      const down = this.down;
      this.down = null;
      if (e.button === 0 && ui.placing && ui.dragPlace) {
        ui.dragPlace = false;
        if (e.target === el) place(e.clientX, e.clientY);
        return;
      }
      if (this.over || !down || e.button !== down[2]) return;
      const dragged = Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5;
      if (e.button === 0 && dragged && !ui.placing && !ui.armed) {
        const x0 = Math.min(down[0], e.clientX),
          x1 = Math.max(down[0], e.clientX),
          y0 = Math.min(down[1], e.clientY),
          y1 = Math.max(down[1], e.clientY);
        const p = this.proj || (this.proj = new THREE.Vector3()),
          hit = new Set();
        for (const u of w.units) {
          if (u.dead || u.side !== this.me || u.structure || u.inside || u.squad.native || u.squad.selectable === false) continue;
          p.set(u.x, u.y, u.z + 4).project(this.camera);
          const sx = ((p.x + 1) / 2) * innerWidth,
            sy = ((1 - p.y) / 2) * innerHeight;
          if (p.z < 1 && sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) hit.add(u.squad);
        }
        ui.select([...hit], e.shiftKey);
        return;
      }
      if (e.target !== el && !dragged) return;
      if (e.target !== el && document.elementFromPoint(down[0], down[1]) !== el) return;
      const cx = down[0],
        cy = down[1];
      if (e.button === 0 && ui.placing) {
        if (dragged && (ui.placeList || []).length > 1) place(cx, cy, e.clientX, e.clientY);
        else place(cx, cy);
      } else if (e.button === 0 && ui.armed === 'beacon') {
        const g = this.groundAt(cx, cy);
        if (g && this.beaconReady()) this.command({ c: 'beacon', x: g.x, y: g.y, z: g.z || 0 });
        ui.armed = null;
      } else if (e.button === 0 && ui.armed === 'bombing') {
        ui.bombAt(this.groundAt(cx, cy));
      } else if (e.button === 0 && ui.armed === 'orbital') {
        ui.orbitalAt(this.groundAt(cx, cy));
      } else if (e.button === 0 && ui.aiming) {
        ui.aimAt(this.unitAt(cx, cy), this.groundAt(cx, cy));
      } else if (e.button === 0 && ui.armed === 'waypoint') {
        send(cx, cy, ui.armed);
        this.hudTimer = 0;
      } else if (e.button === 0 && ui.armed) {
        if (ui.armed !== 'guard') ui.armed = null;
        this.hudTimer = 0;
      } else if (e.button === 0) {
        let u = this.unitAt(cx, cy);
        const g = this.groundAt(cx, cy),
          built = u && u.padSite && u.padSite.mdu === u ? u.padSite.structure : null;
        if (built && !built.dead) u = built;
        const pad = !u && g ? ui.padAt(g.x, g.y) : null;
        if (u && !u.dead && !u.squad.craft) {
          const now = performance.now(),
            twice = this.lastPick && now - this.lastPick.t < 400 * prefs.multiClick && this.lastPick.type === u.squad.type && u.side === me && !u.structure;
          this.lastPick = { t: now, type: u.squad.type };
          if (twice) {
            ui.select(
              this.ownSquads(q => q.type === u.squad.type && this.onScreen(q)),
              e.shiftKey
            );
          } else if (u.side === me || (u.structure && w.ally(u.side, me))) {
            ui.select([u.squad], e.shiftKey && ui.mine().length === ui.selection.length);
            this.audio.playVoice(u, u.type.str('SFXEvent_Select'));
          } else if (u.side < 0 || w.ally(u.side, me)) ui.select([u.squad]);
        } else if (pad) ui.select([pad]);
        else if (!e.shiftKey) ui.select([]);
      } else if (e.button === 2) {
        if (!ui.placing && !ui.aiming && ARMED_ORDERS.has(ui.armed)) {
          send(cx, cy, ui.armed);
          if (ui.armed !== 'attackmove') ui.armed = null;
          this.hudTimer = 0;
        } else if (ui.placing || ui.armed) {
          ui.cancelPlacing();
          ui.armed = ui.aiming = null;
          this.hudTimer = 0;
        } else if (dragged && this.moveDragOn && this.moveAt) {
          const A = this.moveAt;
          this.command({
            c: 'formmove',
            p: A.squads.map((q, i) => [q.id, A.pts[i].x, A.pts[i].y]),
            h: A.facing,
            mode: e.ctrlKey ? 'attackmove' : ''
          });
          for (const p of A.pts) (this.pings ||= []).push({ x: p.x, y: p.y, t: 0, color: e.ctrlKey ? '#ffb347' : '#6be675' });
          this.audio.playVoice(A.squads[0].members[0], A.squads[0].members[0]?.type.str('SFXEvent_Move'));
        } else {
          const on = this.unitAt(cx, cy),
            g = this.groundAt(cx, cy);
          if (on && ui.canLeave(on)) {
            if (w.canExit(on)) ui.leave(on);
            else this.audio.play('GUI_Bad_Sound');
          } else if (on && w.ally(on.side, this.me) && on.slots && ui.movers().length) ui.enter(on);
          else send(cx, cy, '', rightTwice.hit(e.clientX, e.clientY));
        }
      }
    });
  }

  ownSquads(keep = () => true) {
    return this.world.squads.filter(
      q =>
        q.side === this.me &&
        q.members.length &&
        !q.arriving &&
        !q.structure &&
        !q.native &&
        !q.craft &&
        q.selectable !== false &&
        !q.members[0].inside &&
        keep(q)
    );
  }

  onScreen(q) {
    const pr = (this.proj ||= new THREE.Vector3());
    return q.members.some(m => {
      pr.set(m.x, m.y, m.z + 4).project(this.camera);
      return pr.z < 1 && Math.abs(pr.x) <= 1 && Math.abs(pr.y) <= 1;
    });
  }

  groundAt(sx, sy) {
    const ray = this.ray || (this.ray = new THREE.Raycaster());
    ray.setFromCamera(new THREE.Vector2((sx / innerWidth) * 2 - 1, -(sy / innerHeight) * 2 + 1), this.camera);
    const o = ray.ray.origin,
      d = ray.ray.direction;
    let prev = 0;
    for (let t = 10; t < 12000; t += 8) {
      const x = o.x + d.x * t,
        y = o.y + d.y * t,
        z = o.z + d.z * t;
      if (z <= heightAt(this.terrain, x, y)) {
        const m = (prev + t) / 2;
        return { x: o.x + d.x * m, y: o.y + d.y * m };
      }
      prev = t;
    }
    return null;
  }

  // How far the screen point is from a unit standing on the ground, in its own half widths (under 1 is on it):
  // the distance to the segment from its feet to its head as the camera sees it. Infinity when off screen.
  standHit(u, sx, sy) {
    const p = this.proj || (this.proj = new THREE.Vector3()),
      W = innerWidth,
      H = innerHeight;
    p.set(u.x, u.y, u.z).project(this.camera);
    if (p.z >= 1) return Infinity;
    const x0 = ((p.x + 1) / 2) * W,
      y0 = ((1 - p.y) / 2) * H;
    const tall = Math.max(8, (u.aimZ || 6) * 2.1);
    p.set(u.x, u.y, u.z + tall).project(this.camera);
    if (p.z >= 1) return Infinity;
    const x1 = ((p.x + 1) / 2) * W,
      y1 = ((1 - p.y) / 2) * H;
    if (
      (x0 < -W / 4 && x1 < -W / 4) ||
      (x0 > W * 1.25 && x1 > W * 1.25) ||
      (y0 < -H / 4 && y1 < -H / 4) ||
      (y0 > H * 1.25 && y1 > H * 1.25)
    )
      return Infinity;
    const len = Math.hypot(x1 - x0, y1 - y0) || 1,
      ppu = len / tall;
    const t = Math.max(0, Math.min(1, ((sx - x0) * (x1 - x0) + (sy - y0) * (y1 - y0)) / (len * len)));
    const d = Math.hypot(sx - (x0 + (x1 - x0) * t), sy - (y0 + (y1 - y0) * t));
    const half = Math.max(u.structure ? 30 : 12, (u.structure ? u.hitRadius : u.body || u.hitRadius || 6) * ppu * 1.15);
    return d / half;
  }

  markerAt(sx, sy) {
    const hits = this.iconHits;
    let best = null, distance = Infinity;
    // Match the center the player points at. At equal distance prefer the
    // topmost marker, which was drawn last.
    for (let i = (hits?.length || 0) - 1; i >= 0; i--) {
      const { x, y, r, u } = hits[i];
      if (!u || !markOnField(u, this.world, this.me)) continue;
      const dx = sx - x, dy = sy - y;
      if (Math.abs(dx) > r || Math.abs(dy) > r) continue;
      const d = dx * dx + dy * dy;
      if (d < distance) { best = u; distance = d; }
    }
    return best;
  }

  // Whether the screen point is still on a member of this squad: its icon, or the member itself.
  squadUnder(squad, sx, sy) {
    if (!squad || squad.dead || squad.scriptHidden) return false;
    const marker = this.markerAt(sx, sy);
    if (marker) return marker.squad === squad;
    for (const u of squad.members || [])
      if (markOnField(u, this.world, this.me) && !u.structure && this.standHit(u, sx, sy) < 1) return true;
    return false;
  }

  unitAt(sx, sy) {
    const marker = this.markerAt(sx, sy);
    if (marker) return marker;
    const p = this.proj || (this.proj = new THREE.Vector3()),
      W = innerWidth,
      H = innerHeight;
    let best = null,
      bd = 1;
    const boxedBuilding = u => u.structure && u.inst && u.inst.box && !u.inst.box.isEmpty() && u.holder;
    for (const u of this.world.units) {
      if (!markOnField(u, this.world, this.me)) continue;
      if (boxedBuilding(u)) continue;
      const score = this.standHit(u, sx, sy);
      if (score < bd) {
        bd = score;
        best = u;
      }
    }
    let boxed = null,
      area = Infinity;
    for (const u of this.world.units) {
      if (!markOnField(u, this.world, this.me) || u.structure || !u.inView || !u.inst?.box || u.inst.box.isEmpty()) continue;
      const b = u.inst.box,
        m = u.holder.matrixWorld;
      let x0 = Infinity,
        x1 = -Infinity,
        y0 = Infinity,
        y1 = -Infinity,
        behind = false;
      for (let i = 0; i < 8; i++) {
        p.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z)
          .applyMatrix4(m)
          .project(this.camera);
        if (p.z >= 1) {
          behind = true;
          break;
        }
        const x = ((p.x + 1) / 2) * W,
          y = ((1 - p.y) / 2) * H;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      if (behind) continue;
      const gx = (x1 - x0) * 0.08,
        gy = (y1 - y0) * 0.08;
      if (sx < x0 + gx || sx > x1 - gx || sy < y0 + gy || sy > y1 - gy) continue;
      const ar = (x1 - x0) * (y1 - y0);
      if (ar < area) {
        area = ar;
        boxed = u;
      }
    }
    if (boxed && (!best || best.structure || bd > 0.6 || boxed === best)) return boxed;
    if (best) return best;
    const ray = (this.pickRay ||= new THREE.Raycaster()),
      inv = (this.pickInv ||= new THREE.Matrix4()),
      hit = (this.pickHit ||= new THREE.Vector3());
    ray.setFromCamera({ x: (sx / W) * 2 - 1, y: 1 - (sy / H) * 2 }, this.camera);
    const r0 = ray.ray.clone();
    let near = null,
      nd = Infinity;
    for (const u of this.world.units) {
      if (!markOnField(u, this.world, this.me) || !boxedBuilding(u)) continue;
      inv.copy(u.holder.matrixWorld).invert();
      const r = ray.ray.copy(r0).applyMatrix4(inv);
      if (!r.intersectBox(u.inst.box, hit)) continue;
      const d = hit.applyMatrix4(u.holder.matrixWorld).distanceTo(r0.origin);
      if (d < nd) {
        nd = d;
        near = u;
      }
    }
    ray.ray.copy(r0);
    if (near) return near;
    const g = this.groundAt(sx, sy);
    if (g)
      for (const u of this.world.units)
        if (u.structure && markOnField(u, this.world, this.me) && !boxedBuilding(u) && Math.hypot(u.x - g.x, u.y - g.y) < u.hitRadius * 2.2)
          return u;
    return best;
  }

  think(side, army = true) {
    const w = this.world,
      ai = this.ai[side];
    const mine = w.units.filter(u => u.structure && w.ally(u.side, side) && !u.dead);
    const going = w.sites.some(s => s.building && s.building.side === side);
    const brain = this.brains[side] || null;
    const mind = brain ? new Mind(brain, w, side, { difficulty: this.players[side].difficulty || 'Normal' }) : null;
    // A detachment faction with no brain still needs a first site when nothing can produce companies.
    if(!going && !mind && db.faction(this.factions[side])?.detachment && !mine.some(u=>w.productionFor(u,side).some(t=>t.has('Company_Units')))) {
      const site=w.sites.find(s=>s.base && w.ally(s.side,side) && w.siteOptions(s,side).length);
      if(site)w.startSite(site,w.siteOptions(site,side)[0],side);
    }
    // In the shooter soldiers take the posts: the side's AI does not build on them.
    if (!going && mind && !ai.led && !this.shooter) {
      let best = null;
      for (const s of w.sites)
        for (const uc of w.siteOptions(s, side)) {
          const d = mind.desire(buildGoal(uc), target.site(s, s.base ? s.pad : s.point && s.point.type));
          if (d > 0 && (!best || d > best.d)) best = { d, s, uc };
        }
      const cs = best && this.scripts && !this.scripts.off ? this.scripts.commanders[side] : null;
      if (cs && !cs.mind) cs.look(mind, []);
      if (cs && cs.plan(buildGoal(best.uc), this.scripts.view.site(best.s))) {
      } else if (best && w.credits[side] >= costOf(best.uc)) w.startSite(best.s, best.uc, side);
      ai.building = best ? [best.uc.name, +best.d.toFixed(1)] : null;
    }
    const wants = mind
      ? {
          units: Math.max(
            mind.desire('Tactical_Multiplayer_Build_Land_Units_Generic'),
            mind.desire('Tactical_Multiplayer_Build_Infantry_Emergency'),
            mind.desire('Burn_Units_Land')
          ),
          tech: mind.desire('Tech_Upgrade_Emergency'),
          upgrades: Math.max(mind.desire('Purchase_Land_Upgrades_Generic'), mind.desire('Purchase_Early_Land_Upgrades'))
        }
      : { units: 1, tech: 1, upgrades: 1 };
    if (mind && !w.points.some(p => /MINERAL|MINING/i.test(p.type.name))) wants.units = Math.max(wants.units, 1);
    ai.wantsTo = wants;
    let scripted = false;
    const cmdr = mind && this.scripts && !this.scripts.off ? this.scripts.commanders[side] : null;
    if (ai.led) scripted = true;
    else if (cmdr && this.scripts.host.plans.ready) {
      const P = this.scripts.host.plans,
        goals = [
          'Tech_Upgrade_Emergency',
          'Tactical_Multiplayer_Build_Land_Units_Generic',
          'Tactical_Multiplayer_Build_Infantry_Emergency',
          'Purchase_Land_Upgrades_Generic',
          'Purchase_Early_Land_Upgrades'
        ];
      const order = goals
        .map(g => [
          g,
          g === 'Tactical_Multiplayer_Build_Land_Units_Generic'
            ? Math.max(
                mind.desire(g),
                wants.units > 0 && mind.desire(g) <= 0 && mind.desire('Tactical_Multiplayer_Build_Infantry_Emergency') <= 0
                  ? wants.units
                  : 0
              )
            : mind.desire(g)
        ])
        .filter(x => x[1] > 0)
        .sort((a, b) => b[1] - a[1]);
      if (order.length && order.every(([g]) => P.can(g))) {
        if (!cmdr.mind) cmdr.look(mind, []);
        for (const [g] of order) if (!P.count(cmdr, g) && P.canBegin(cmdr, g)) cmdr.plan(g);
        scripted = order.some(([g]) => P.count(cmdr, g) > 0);
      }
    }
    const tech = [...w.owned[side]].filter(n => /TECH/i.test(n) && /LEVEL/i.test(n)).length;
    if (ai.wait && (w.credits[side] >= ai.wait.credits || w.time >= ai.wait.until)) {
      ai.next = w.time + ai.sleep;
      ai.wait = null;
    }
    if (!scripted && !ai.wait && w.time >= (ai.next || 0) && !w.queues[side].units.length) {
      const sold = [];
      for (const u of mine)
        for (const t of w.productionFor(u, side)) sold.push([u, t]);
      const pick = (test, most) => {
        let n = Math.floor(simRandom() * (most + 1));
        const can = () => sold.filter(([u, t]) => test(t) && !w.cantBuy(u, t, side));
        for (let list = can(); n > 0 && list.length; n--, list = can()) {
          const [u, t] = list[Math.floor(simRandom() * list.length)];
          w.buy(u, t, side);
        }
      };
      const hero = t => /HERO/i.test(t.tag) || t.list('Company_Units').some(n => /HERO/i.test(db.type(n)?.str('CategoryMask') || ''));
      if (wants.tech > 0) pick(t => isUpgrade(t) && /TECH/i.test(t.name) && /LEVEL/i.test(t.name), 1);
      if (wants.upgrades > 0) pick(t => isUpgrade(t) && !(/TECH/i.test(t.name) && /LEVEL/i.test(t.name)), 1);
      if (wants.units > 0) {
        pick(t => !isUpgrade(t) && hero(t), 1);
        pick(t => !isUpgrade(t) && !hero(t), 3);
      }
      ai.wait = { credits: [2000, 3000, 4000][Math.min(2, tech)], until: w.time + [30, 45, 60][Math.min(2, tech)] };
    }
    const home = w.points.find(p => p.reinforce && p.side >= 0 && w.ally(p.side, side)) || this.shooter?.home(side) || null;
    if (
      home &&
      w.ready[side].length &&
      !ai.led &&
      this.reinforcementsEnabled?.[String(this.factions[side] || '').toUpperCase()] !== false
    ) {
      // in the shooter the field cap holds back soldier companies, but not heroes, so heroes go first
      const t = (this.shooter && w.ready[side].find(k => this.shooter.passesFieldCap(k))) || w.ready[side][0],
        o = w.nearestOpen(home.x + 40 + simRandom() * 80, home.y - 60 + simRandom() * 120);
      if (o && !w.cantReinforce(side, t.name, o.x, o.y)) {
        w.ready[side].splice(w.ready[side].indexOf(t), 1);
        w.reinforce(side, t.name, o.x, o.y, 0);
      }
    }
    for (const q of w.squads)
      if (q.side === side && q.members.length && !q.structure && !q.arriving && !q.native && q.abilities.length && !this.shooter?.playerHeld(q))
        aiAbilities(w, q, mind && mind.b.eq.has('BRIBE_TARGET_SCORE') ? u => mind.fn('BRIBE_TARGET_SCORE', target.unit(u)) : null);
    if (army && !ai.led) commandArmy(this, side);
  }

  stepCommanders(dt) {
    const w = this.world;
    if (this.setup.benchmark && !this.shooter) this.benchOrders(dt);
    this.shooter?.tick(dt);
    this.players.forEach((p, i) => {
      if ((p.human && !(this.shooter && i === this.me)) || w.aiSuspended || w.beaten.has(this.teams[i]) || this.setup.benchmark) return;
      if (this.sandbox?.commanderIdle(i)) return;
      const ai = this.ai[i];
      const led = this.goals && !db.faction(this.factions[i])?.detachment ? this.goals.tick(i, dt) : false;
      ai.led = led;
      if (ai.armyDue) {
        ai.armyDue = false;
        if (!led) commandArmy(this, i);
      } else if ((ai.timer -= dt) <= 0) {
        ai.timer = 3;
        this.think(i, false);
        ai.armyDue = true;
      }
    });
  }

  dominationCheck(side) {
    const w = this.world,
      relevant = w.points.filter(p => p.type?.bool?.('Control_Point_Domination_Condition_Relevant'));
    const playable = side >= 0 && !!db.faction(this.factions[side])?.bool('Is_Playable');
    if (playable && relevant.length && relevant.every(p => p.side >= 0 && (p.side === side || w.ally(p.side, side))))
      this.domination = { side, left: db.constants.num('Control_Point_Domination_Victory_Time_In_Secs', 30) };
    else this.domination = null;
  }

  dominationStep(dt) {
    const d = this.domination;
    if (!d || this.over) return;
    const was = d.left;
    d.left -= dt;
    const f = db.faction(this.factions[this.me]),
      whose = d.side === this.me ? 'Owned' : this.world.ally(d.side, this.me) ? 'Ally_Owned' : 'Enemy_Owned';
    for (const mark of [60, 30, 15, 5])
      if (was > mark && d.left <= mark && f) this.audio.play(f.str(`SFXEvent_HUD_Reinforcement_Point_${whose}_${String(mark).padStart(2, '0')}_Seconds`));
    if (d.left <= 0) {
      this.domination = null;
      this.world.winner = this.teams[d.side];
      this.end(this.world.winner === this.myTeam);
    }
  }

  stepEnd(dt) {
    const w = this.world;
    stepPickup(this);
    tickGarrisons(w).catch(e => console.error('garrison', e));
    if (this.openingWreck && w.time >= 3.0) {
      const tank = this.openingWreck;
      this.openingWreck = null;
      if (!tank.dead) {
        // In the offensive vignette the nearest exposed escort is caught in the
        // staged opening loss. No extra splash damage is added to ordinary battles.
        if (this.setup.instant?.physicsEncounter==='offensive') {
          let nearest=null, range=60;
          for(const u of w.units) if(u.foot && !u.dead && !u.inside && u.side===tank.side) {
            const d=Math.hypot(u.x-tank.x,u.y-tank.y); if(d<range){range=d;nearest=u;}
          }
          if(nearest) w.hurt(nearest,1e9,null);
        }
        w.hurt(tank,1e9,null);
      }
    }
    if (this.warGame) { if (!this.over) this.warGame.step(dt); return; }
    if (this.shieldGround && !this.over) { groundShieldStep(this); return; }
    if (this.extract && !this.over) {
      const side = tickExtract(this);
      if (side !== null || w.time >= 300) {
        w.winner = this.teams[side ?? (this.me === 0 ? 1 : 0)];
        this.end(w.winner === this.myTeam);
      }
      return;
    }
    if (this.setup.instant && !this.over) w.winner = landInstantWinner(w);
    if (this.setup.type === 'control') this.dominationStep(dt);
    if (this.invasionVictory && !this.over) {
      this.invasionVictory.left -= dt;
      if (this.invasionVictory.left <= 0 && !this.invasionBook.pending && !w.garrisonBusy && !this.tacticalStory?.disableDepth) {
        this.over = true;
        this.invasionVictory.finish();
        this.invasionVictory = null;
      }
    } else if (this.invasionBook && !this.over) {
      const winner = invasionWinner(w, this.invasionBook, this.setup.campaign);
      if (winner !== null && !this.shooter?.conquestHolds(winner)) {
        w.winner = this.teams[winner];
        this.end(w.winner === this.myTeam);
      }
    } else if (this.observer) {
      if (!this.over && w.winner !== undefined) {
        this.spectatorView?.followTeam(w.winner);
        this.spectatorView?.finished(w.winner);
        this.end(true);
      }
    } else if (!this.over && !this.sandbox && (w.beaten.has(this.myTeam) || w.winner !== undefined)) {
      if (this.lock && w.winner === undefined) this.knockedOut();
      else this.end(w.winner === this.myTeam);
    }
  }

  frame(now) {
    this.pauseView?.sync();
    if (this.modeSuspended) return;
    if (!this.warming) requestAnimationFrame(this.frame);
    // a battle draws at most the frame cap (the menu backdrop at most MENU_FPS); warm-up and the benchmark are uncapped
    const gate = (this.frameGate ||= new FrameGate(this.setup.benchmark ? 0 : this.setup.attract ? menuFrameCap : frameCap));
    if (!this.warming && gate.skip(now)) return;
    const raw = this.last === undefined ? 0 : now - this.last,
      real = Math.max(0, Math.min(0.1, raw / 1000));
    this.last = now;
    const w = this.world,
      v = this.view,
      k = this.keys,
      dt = this.warming || this.paused || this.defensePlan || this.over || this.tacticalMovies?.pausesMode ? 0 : real * this.speed;
    // One presentation clock for world-space effects, advanced before this frame's world step so a
    // blast born below starts at full strength. It freezes with a paused battle and follows the speed
    // setting, so a blast light cannot outlive (or out-fade) the explosion it belongs to.
    this.presentClock = (this.presentClock || 0) + dt;
    if (!this.menus.open && !this.controlsLocked) {
      const sp = v.dist * 1.1 * real * scrollScale() * prefs.pan * (k.has('ShiftLeft') || k.has('ShiftRight') ? 2.6 : 1),
        yaw = this.viewYaw(),
        fx = -Math.cos(yaw),
        fy = -Math.sin(yaw);
      const steer = !!this.direct && this.steerDirect(),
        // a story's SCROLL_LOCK holds the camera still
        lock = !!this.scrollLocked;
      const free = !lock && !steer && (!this.shooter || this.shooter.state === 'command') && !this.setup.attract && !this.warming && !this.over &&
        !this.down && !this.turnDrag && !this.moveDragOn && !this.chase?.on && !this.track?.on && !this.cine?.on &&
        !this.tacticalCinematics?.on && !this.tacticalMovies?.active && !this.chatDlg;
      const edge = free && this.edgeCursor?.();
      const f = free ? panAxis(k, 'SCROLL_UP', 'SCROLL_DOWN', edge?.forward) : 0;
      const r = free ? panAxis(k, 'SCROLL_RIGHT', 'SCROLL_LEFT', edge?.right) : 0;
      v.x += (fx * f + fy * r) * sp;
      v.y += (fy * f - fx * r) * sp;
      if (held(k, 'ROTATE_LEFT')) v.yaw -= real * 1.2 * prefs.turn;
      if (held(k, 'ROTATE_RIGHT')) v.yaw += real * 1.2 * prefs.turn;
      if (this.viewPitch && !this.track?.on && !this.chase?.on) {
        const t = (held(k, 'TILT_DOWN') ? 1 : 0) - (held(k, 'TILT_UP') ? 1 : 0);
        if (t) v.pitch = this.viewPitch(v.pitch + t * real * 0.9 * prefs.turn);
      }
      const fq = this.following;
      if (fq && (fq.dead || !fq.members?.length || f || r)) this.following = null;
      else if (fq) {
        v.x = fq.x;
        v.y = fq.y;
      }
    }
    {
      const lo = this.map.playMin || [0, 0],
        hi = this.map.playMax || [(this.terrain.size - 1) * 20, (this.terrain.size - 1) * 20];
      v.x = Math.min(hi[0], Math.max(lo[0], v.x));
      v.y = Math.min(hi[1], Math.max(lo[1], v.y));
    }
    w.look =
      this.warming || this.tacticalCinematics?.on || this.cine?.on
        ? null
        : { x: v.x, y: v.y, r: this.lookReach(v) + (this.chase?.active ? 3000 : 0) };
    if (w.look && !this.noCull) w.look.see = viewTest(this.camera);
    w.lerpOut();
    if (this.lock) this.lockFrame(real);
    else if (this.netRole === 'client') {
      if (dt > 0) this.shooterNet?.clientStep(dt);
    } else if (dt > 0 && w.interp) {
      this.acc = Math.min((this.acc || 0) + dt, 0.1 * (this.speed || 1) + LAND_TICK);
      while (this.acc >= LAND_TICK && !this.over) {
        w.update(LAND_TICK);
        this.cinematicTransports?.update();
        if (this.scripts) this.scripts.update(LAND_TICK);
        this.landRetreat?.step(LAND_TICK);
        this.stepCommanders(LAND_TICK);
        this.stepEnd(LAND_TICK);
        this.acc -= LAND_TICK;
      }
    } else if (dt > 0) {
      for (let left = dt; left > 1e-5; left -= 1 / 30) {
        w.update(Math.min(left, 1 / 30));
        this.cinematicTransports?.update();
        if (this.scripts) this.scripts.update(Math.min(left, 1 / 30));
        this.landRetreat?.step(Math.min(left, 1 / 30));
      }
      this.stepCommanders(dt);
      this.stepEnd(dt);
    }
    if (this.netRole === 'host') this.shooterNet?.hostStep();
    if (!w.interp) w.poseQueued();
    if (!this.lock) this.scripts?.host.updateStory(dt);
    this.tacticalMovies?.update(real, !!this.paused || !!this.menus?.open);
    this.movies?.update(real);
    this.tacticalStory?.update();
    tacticalIntro(this);
    stepTacticalSpeech(this, real);
    if (this.tutorialFx || this.dualFlash) {
      stepDualFlash(this, real);
      this.tutorialFx?.update(real);
    }
    for (const pt of w.points) if (pt.anim) pt.anim.step(this.paused ? 0 : real * (this.speed || 1));
    for (const p of this.propAnims || []) {
      if (p.grp.visible && p.anim) p.anim.step(this.paused ? 0 : real * (this.speed || 1));
      if (p.proxies?.length) this.stepPropProxies(p);
    }
    if (this.unitProxyFx?.length) this.stepUnitProxyFx(this.paused ? 0 : real * (this.speed || 1));
    this.linkedPresentation?.update(real, !!this.menus?.open);
    this.linkedPresentation?.paint();
    if ((this.hudTimer -= real) <= 0) {
      this.hudTimer = 0.25;
      this.ui.refresh();
      if (this.setup.fog !== false && !this.reveal && !this.tacticalCinematics?.on) {
        w.updateSight(this.me);
        for (const u of w.units) u.holder.visible = !u.inside && landContactVisible(w, this.me, u) && !this.vehicleWrecks?.replaced.has(u);
        paintFog(this.terrain, w.eyes, true, this.paused ? 0 : 0.25 * (this.speed || 1), db.constants.num('LandFOWRegrowTime', 6));
        for (const p of this.props || []) p.grp.visible = !p.scriptHidden;
      } else {
        w.viewSide = undefined;
        for (const u of w.units) {
          u.seen = true;
          u.holder.visible = !u.inside && !u.scriptHidden && !u.netHidden && !this.vehicleWrecks?.replaced.has(u);
        }
        for (const prop of this.props || []) prop.grp.visible = !prop.scriptHidden;
        paintFog(this.terrain, null, false);
      }
    }
    // Let the final wreck settle after the victory clock stops, but never while paused.
    if (this.armorDamage?.rows.size) this.armorDamage.update();
    this.vehicleWrecks?.step(this.over && !this.paused && !this.menus.open ? real : dt, w.units);
    this.crushedRemains?.step(dt);
    this.infantryBlast?.step(dt);
    this.ui.drawRadar(now);
    this.fogFade(real);
    if (w.interp) {
      w.lerpIn((this.acc || 0) / LAND_TICK);
      w.poseQueued(dt);
    }
    {
      const fq = this.following,
        lo = this.map.playMin || [0, 0],
        hi = this.map.playMax || [(this.terrain.size - 1) * 20, (this.terrain.size - 1) * 20];
      if (this.track?.on && (!fq || fq.dead || !fq.members?.length)) this.endTrack();
      if (fq && !fq.dead && fq.members?.length) {
        const c = this.track?.on ? this.track.focus(fq) : fq;
        v.x = Math.min(hi[0], Math.max(lo[0], c.x));
        v.y = Math.min(hi[1], Math.max(lo[1], c.y));
      }
      const lead = this.direct?.direct?.lead;
      if (lead && this.chase?.on) this.chase.setPivot(lead.x, lead.y, lead.z);
    }
    const z =
        this.track?.on && this.following
          ? Math.max(heightAt(this.terrain, v.x, v.y), this.track.focus(this.following).z)
          : heightAt(this.terrain, v.x, v.y),
      cp = Math.cos(v.pitch),
      cam = this.camera;
    if (this.cine && this.cine.on) this.cine.frame(real);
    else {
      const yaw = this.viewYaw(),
        cx = v.x + Math.cos(yaw) * cp * v.dist,
        cy = v.y + Math.sin(yaw) * cp * v.dist;
      cam.position.set(cx, cy, Math.max(z + Math.sin(v.pitch) * v.dist, heightAt(this.terrain, cx, cy) + 8));
      cam.lookAt(v.x, v.y, z);
      if (this.chase && this.chase.active) this.chase.frame(cam, v.x, v.y, z, (x, y) => heightAt(this.terrain, x, y) + 3);
      if (this.shooter) this.shooter.frame(real, cam);
    }
    this.tacticalCinematics?.update(dt);
    this.tacticalCinematics?.paint();
    this.drawMarks();
    planetClock.value += dt;
    // Follow the battle presentation clock, not wall time. Keep weather history when the
    // setting is hidden/off so switching it on mid-shower gives the correct comparison.
    const saturation = this.groundRain.update(w.weather, dt);
    if(this.ground.userData.endorLandscape) this.forestSky.update(w.weather,dt,saturation);
    this.decals.groundWet = this.ground.material.uniforms.groundWet.value = battlePrefs(gfx).rainSurfaces ? saturation : 0;
    if (dt > 0 && (this.trailTimer = (this.trailTimer || 0) - real) <= 0) {
      this.trailTimer = 0.1;
      this.decals.trail(w.units, w.look, this.audio, (name, x, y, emit) => w.onFx && w.onFx(name, x, y, heightAt(this.terrain, x, y) + 1, emit));
      this.decals.update();
    }
    {
      const F = this.map.environment && this.map.environment.fog,
        a = w.weather.fog || 0;
      if (this.environmentFogEnabled !== false && F && F.on && F.end > 0) {
        lighting.fogTint.value.setRGB(...F.color);
        // For the reviewed forest, raising a tactical camera above its own subject is not
        // another kilometre of lowland mist. Keep distant scenery and authored weather fog.
        const clearColumn = this.ground.userData.endorLandscape?.active
          ? Math.max(0,this.view.dist*Math.sin(this.view.pitch)-120)*.85*(1-a) : 0;
        // Zoomed out past the map's farthest camera step, the fog moves out with the camera, so the far view
        // looks the way the farthest zoom does instead of fading into a flat sheet.
        const st = this.cam?.steps,
          s = st && !this.cine?.on ? Math.max(1, this.view.dist / st[st.length - 1][0]) : 1;
        lighting.fogRange.value.set(((1 - a) * F.start + a * (F.end - 0.0001)) * s + clearColumn, F.end * s + clearColumn);
      } else lighting.fogRange.value.set(0, 0);
    }
    {
      const L = bombardLightsNow(w, this.view.x, this.view.y),
        base = (this.ambientBase ||= new THREE.Color());
      if (!this.bombardLit) base.copy(lighting.ambient.value);
      if (L && prefs.bombardFlash > 0) {
        const k = prefs.bombardFlash;
        this.bombardLit = true;
        lighting.fillDir2.value.set(...L.dir);
        lighting.fillColor2.value.setRGB(k * L.color[0], k * L.color[1], k * L.color[2]);
        lighting.ambient.value.setRGB(base.r + 0.4 * k * L.color[0], base.g + 0.4 * k * L.color[1], base.b + 0.4 * k * L.color[2]);
      } else if (this.bombardLit) {
        this.bombardLit = false;
        lighting.fillColor2.value.setRGB(0, 0, 0);
        lighting.ambient.value.copy(base);
      }
    }
    if (dt > 0) this.wildlife.update(dt, w.look);
    this.lightning.update(dt, w, w.tables && w.tables.lightning, cam);
    const wx = w.weather;
    if (wx.emitter && wx.level > 0.01 && !this.wxFx)
      this.wxFx = this.fx.spawn(wx.emitter, f => {
        const c = this.camera,
          d = c.getWorldDirection((this.wxDir ||= new THREE.Vector3()));
        f.x = c.position.x;
        f.y = c.position.y;
        f.z = c.position.z;
        f.dx = d.x;
        f.dy = d.y;
        f.dz = d.z;
        f.rot = 0;
        f.scale = 1;
        f.vx = f.vy = 0;
        f.energy = Math.min(1, w.weather.level);
      }, { forecastDust: /^p_dust_storm\.alo$/i.test(wx.emitter) });
    else if (this.wxFx && (wx.level <= 0.01 || this.wxFx.dead)) {
      this.wxFx.stop();
      this.wxFx = null;
    }
    const WA = w.tables && w.tables.weatherAudio;
    if (WA && dt > 0 && !this.weatherAudioPaused) {
      const at = list => list.filter(e => e.weather === wx.name && wx.level >= e.from).sort((a, b) => b.from - a.from)[0];
      const loop = at(WA.loops),
        now = at(WA.now);
      this.wxLoop = loop ? loop.event : '';
      if (now && (this.wxNext = (this.wxNext ?? now.lo + Math.random() * (now.hi - now.lo)) - real) <= 0) {
        this.audio.play(now.event);
        this.wxNext = now.lo + Math.random() * (now.hi - now.lo);
      }
    }
    this.weatherLightning(wx.lightning || 0, dt);
    const fieldPrefs=battlePrefs(gfx, !this.setup.attract);
    this.fx.breeze = fieldPrefs.sharedWind ? windVector(this.terrain.clouds,w.time,w.weather,this.fieldBreeze ||= new Float32Array(4)) : null;
    this.fx.wind = windDisturbances(w, dt, this.fx.wind || []);
    this.fx.update(dt);
    const L = this.audio.listener;
    const cineLook = this.tacticalCinematics?.on ? this.tacticalCinematics.evaluate('target') : null;
    if (L && cineLook) {
      L.x = cineLook.x;
      L.y = cineLook.y;
      L.dist = Math.max(100, Math.hypot(cam.position.x - cineLook.x, cam.position.y - cineLook.y, cam.position.z - (cineLook.z || 0)));
      L.cx = cam.position.x;
      L.cy = cam.position.y;
      L.cz = cam.position.z;
    } else if (L) {
      L.x = v.x;
      L.y = v.y;
      L.dist = v.dist;
      L.cx = cam.position.x;
      L.cy = cam.position.y;
      L.cz = cam.position.z;
    }
    this.audio.listenFrom?.(cam);
    if (L && this.shooter) this.shooter.listen(L, cam);
    this.updateMusic();
    if (this.audio.setLoops && (this.loopTimer = (this.loopTimer || 0) - real) <= 0) {
      this.loopTimer = 0.25;
      const ear = cineLook && L ? L : v,
        em = [],
        reach2 = (ear.dist * 1.6 + 200) ** 2;
      if (!this.paused && !this.over)
        for (const u of w.units) {
          if (u.dead || u.inside || u.scriptHidden || u.seen === false || (u.x - ear.x) ** 2 + (u.y - ear.y) ** 2 > reach2) continue;
          if (u.loops === undefined)
            u.loops = [
              u.type.str('SFXEvent_Engine_Idle_Loop') || u.type.str('SFXEvent_Ambient_Loop') || u.type.str('SFXEvent_Powered_Active_Loop'),
              u.type.str('SFXEvent_Engine_Moving_Loop')
            ];
          if (u.holstered) continue;
          const ev = (u.path && u.path.length && u.loops[1]) || u.loops[0];
          if (ev) em.push({ id: u, event: ev, x: u.x, y: u.y });
        }
      if (this.wxLoop && !this.paused && !this.weatherAudioPaused) em.push({ id: 'weather', event: this.wxLoop, x: ear.x, y: ear.y });
      this.audio.setLoops(em);
    }
    if (this.water) this.water.userData.tick(dt);
    this.ground.userData.tick(dt);
    this.scars?.update();
    this.ground.userData.landscape?.(this);
    this.craters?.sync(); // terrain painting/material switches are now complete
    this.selectLandSky();
    for (const f of this.skyTick) f(dt);
    if (this.activeSky) {
      this.immersiveWeather.sample(this.skyEntry.context, w.weather, w.time);
      this.activeSky.update(w.time);
    }
    const R = this.gpuOn ? this.gpu : this.renderer;
    const skip = R.isMirror && R.behind(), universal = gfx.battleRealism === 'on';
    const atmosphere = !this.setup.attract && hasBattleAtmosphere(gfx), look = battlePrefs(gfx, atmosphere);
    const contactLight = !this.setup.attract && !this.shooter && gfx.battleContactLight === true;
    const impacts = !this.setup.attract && impactFxOn(gfx);
    if (!impacts && this.impactFx) { this.impactFx.clear(); this.impactFx = null; }
    this.impactFx?.hide(); // Keep the rings out of the water mirror and sun maps.
    if (this.blastSmoke && gfx.battleSmokeDepth !== true) { this.blastSmoke.dispose(); this.blastSmoke = null; }
    this.blastSmoke?.hide();
    if (this.blastField) {
      this.blastField.advance(dt);
      if ((!universal && !look.litPuffs && !impacts) || !this.blastField.events.length) this.blastField = null;
    }
    if (!skip) this.refreshSkyAtlas(R);
    refreshModEffects();
    R.autoClear = false;
    let nearShadow;
    const draw = (eye, main = false) => {
      for (const d of this.sky.children) d.position.setFromMatrixPosition(eye.matrixWorld);
      const fused = main && this.remasteredGround && this.activeSky?.sky === this.sky && R.renderWithBackdrop && !nearShadow && !eye.userData.plain;
      if (!fused) {
      const field=lighting.fieldLook.value, density=field.x, filter=field.z;
      const mode=lighting.receiverMode.value,coord=lighting.receiverMap.value,skyMode=this.skyMode ||= new THREE.Vector4(),skyCoord=this.skyCoord ||= new THREE.Vector4();
      skyMode.copy(mode);skyCoord.copy(coord);mode.set(0,0,0,0);coord.set(0,0,0,0);
      field.x=field.z=0; // The backdrop supplies the environment; it does not receive it.
      try { drawSky(R, this.sky, eye); } finally { field.x=density; field.z=filter;mode.copy(skyMode);coord.copy(skyCoord); }
      R.clearDepth();
      }
      if (main && this.blastField) this.blastField.bind(blastLights, w, eye);
      // Only the player's tactical colour draw. Reflections and sun maps should
      // still see the real stand. Use the actual target, including supersampling.
      const canopy = lighting.canopyView.value, origin = lighting.canopyCenter.value;
      const selected = this.ui?.tacticalDesk?.canopy?.checked && this.ui.tacticalDesk.live()
        ? this.ui.tacticalDesk.units()[0]?.members.find(u => !u.dead && !u.inside) : null;
      if (main && (gfx.canopyFade > 0 || selected) && !this.shooter && !this.cine?.on && !this.tacticalCinematics?.on && !this.chase?.active) {
        const target = R.getRenderTarget(), size = target || R.domElement;
        let distance = Math.max(1, Math.hypot(eye.position.x-v.x,eye.position.y-v.y,eye.position.z-z)), strength = gfx.canopyFade;
        if (selected) {
          const project = (this.canopyAt ||= new THREE.Vector3()).set(selected.x,selected.y,selected.z + 3);
          const depth = -project.applyMatrix4(eye.matrixWorldInverse).z;
          project.applyMatrix4(eye.projectionMatrix);
          if (depth > 0 && Math.abs(project.x) <= 1 && Math.abs(project.y) <= 1 && project.z < 1) {
            origin.set(project.x,project.y);
            distance = depth;
            strength = Math.max(strength,.78);
          }
        }
        canopy.set(2/size.width, 2/size.height, distance, Math.min(1,strength));
      }
      try {
        if (fused) R.renderWithBackdrop(this.scene, eye, this.sky);
        else if (main && nearShadow) this.closeShadow.renderScene(R, this.scene, eye, lighting);
        else R.render(this.scene, eye);
      } finally { canopy.w = 0; origin.set(0,0); blastLights.blastCount.value = 0; }
    };
    cam.updateMatrixWorld();
    this.sendTextures();
    const B = this.noBatch ? null : (this.batches ||= new LandInstances(this.scene, this.renderer, this.camera));
    const scenery = this.scenery ||= new LandScenery();
    scenery.register(this.props, this.remasteredGround);
    const displayHeight = this.renderer.domElement.clientHeight || cam.viewport?.height || innerHeight;
    const detail = gfx.modelLod !== false ? (this.modelDetail ||= new ModelDetail()) : null;
    scenery.detailEnabled = !!detail;
    if (!B && scenery.active) for (const p of this.props || []) scenery.select(p.grp,cam,displayHeight);
    if (B) {
      B.scenery = scenery.active ? scenery : null;
      B.displayHeight = displayHeight;
      B.detail = detail;
      B.poseNow ||= u => w.pose(u, 0);
      B.noGL = R === this.gpu;
      B.noMerge = this.noMerge;
    }
    if (w.look && w.look.see) {
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      w.look.see = viewTest(cam);
    }
    // Suppress the local avatar for drawing only. The simulated unit retains its
    // real pose, visibility and muzzle for AI, projectiles and network updates.
    const kit = this.shooter?.firstPerson && !this.cine?.on && !this.tacticalCinematics?.on ? this.shooter.viewKit : null;
    const hiddenBody = kit && this.shooter.body?.holder.visible ? this.shooter.body.holder : null;
    if (hiddenBody) hiddenBody.visible = false;
    const sh = this.shooter;
    const tumble = sh?.state === 'alive' && sh.body?.holder.visible && !sh.body.dead && sh.third && sh.P.dash && !sh.seatOf() && !sh.big &&
      !this.cine?.on && !this.tacticalCinematics?.on && (this.rollPose ||= new RollPose());
    if (tumble) tumble.apply(sh.body.holder, sh.P.dash, sh.eye / .9);
    try {
    if (!skip) this.infantryBlast?.apply(sh?.body);
    const near = !skip && universal && (this.closeSubject ||= new CloseSubject()).pick(w, cam, this.flybySubject);
    const groundStrategy=(contactLight || look.groundDaylight===true) && !this.shooter && !this.cine?.on && !this.tacticalCinematics?.on;
    nearShadow = !groundStrategy && near && gfx.shadows && (this.closeShadow ||= new HullShadow()).draw(R, near, null, lighting, depthMaterial);
    if (!nearShadow && this.closeShadow?.focus) this.closeShadow.park();
    if (!universal && this.closeSubject) this.closeSubject.last = null;
    if (B) {
      const loose = (this.looseList ||= []);
      loose.length = 0;
      if (!this.noLoose) {
        for (const p of this.props || []) loose.push(p.grp);
        for (const it of this.shotLooks.live.values()) if (it.holder) loose.push(it.holder);
      }
      B.collect(w.units, w.look, [this.wildlife ? this.wildlife.list : [], w.points, this.props || []], cam.position, loose);
      this.scene.matrixWorldAutoUpdate = false;
    }
    if (!skip) {
      const faces = universal && !look.groundDaylight ? landSkyFaces(this, R) : null;
      if (faces) bindSkyFaces(lighting, faces);
      // A ground battlefield has atmospheric fill. Never apply the vacuum exposure to it.
      const strategy = !this.setup.attract && !this.shooter;
      setBattleSurface(true, look, universal ? (faces ? 3 : 2) : 0, !!R.hdrPass, look, strategy);
      const unitInterval = v => Math.max(0, Math.min(1, +v || 0));
      lighting.landStyle.value.set(unitInterval(gfx.endorShade), unitInterval(gfx.endorMist), this.view.dist, unitInterval(gfx.landHighlightProtect));
      if (!this.shooter) this.extraBolts(cam);
      const groundLight=contactLight || look.groundDaylight===true;
      if(look.aerialDepth && this.environmentFogEnabled!==false){
        lighting.fieldLook.value.x=airDensity(this.map.environment?.fog,w.weather.level);
        lighting.fieldLook.value.y=this.ground.userData.lowland;
        lighting.fieldLook.value.w=this.map.environment?.fog?.start || 0;
        lighting.fieldAtmosphere.value = atmosphere ? 1 : 0;
      }
      if(this.fx.breeze)lighting.fieldWind.value.fromArray(this.fx.breeze);
      const U=this.ground.material.uniforms, daylight=groundLight && this.ground.userData.stockDaylight;
      const atlas=(look.mapReflections || daylight) && landFinish(this,R,look.mapReflections),cloud=look.cloudReceivers && !!this.terrain.clouds?.texture;
      const bounce = contactLight || look.localSoil;
      const grid=(bounce || atlas) && (this.terrain.paint.soilGrid ||= this.ground.userData.makeSoilGrid());
      lighting.receiverMap.value.set(U.cloudAt.value.x,U.cloudAt.value.y,cloud?U.cloudAt.value.z:0,bounce?grid.scale:0);
      lighting.receiverMode.value.set(impacts ? 1 : look.litPuffs ? (universal ? 1 : 2) : 0,+!!look.leafLight,atlas?-grid.scale:0,look.waterOptics?unitInterval(gfx.landWaterClarity):0);
      if(cloud)lighting.fieldCloud.value=U.clouds.value;if(grid)lighting.fieldSoil.value=grid.tex;if(atlas)lighting.fieldSky.value=atlas;
      if(daylight && this.landFinish?.sky===this.sky && this.landFinish.r===R && this.landFinish.daylight){
        bindSkyFaces(lighting,this.landFinish.daylight); lighting.landProbeOn.value=1;
      }
      if(groundLight)lighting.landGround.value.set(...this.ground.userData.soil,1);
      lighting.sceneryWet.value = this.ground.material.uniforms.groundWet.value;
      const forestOn=this.ground.userData.endorLandscape?.active && gfx.endorWeather!==false;
      const immersive = this.activeSky && this.immersiveWeather.bind(lighting);
      if(forestOn)this.forestSky.begin(lighting,1,this.environmentFogEnabled!==false && gfx.texMip<2,look.rainSurfaces,!immersive);
      try {
      this.castShadows(groundStrategy && shadowSize()>=1024);
      if (this.water) this.water.userData.mirror(R, cam, eye => this.mirrorCards(() => draw(eye)));
      this.impactFx?.frame(dt, cam, w);
      this.blastSmoke?.frame(dt, cam, w, lighting.sunDir.value);
      // Keep land on the legacy target on WebGL: on some drivers the blend/depth
      // stack fails on a half-float land target even with EXT_color_buffer_float.
      const linearLand = strategy && gfx.landSceneLight === true && R === this.gpu;
      const steadyBattle = strategy && gfx.battleSteady === true;
      const sunContact = contactLight && gfx.shadows !== false;
      const fx = this.shooter ? this.shooter.postFor(R) : this.extraPost(R, atmosphere, linearLand, steadyBattle, sunContact);
      // The first-person kit clears world depth; never shade the world from a weapon-only depth buffer.
      if (fx) {
        fx.atmosphere = atmosphere;
        fx.linearLand = linearLand;
        fx.steadyBattle = steadyBattle;
        fx.terrainContactMask = true;
        fx.compactGroundContact = this.remasteredGround;
        fx.waterLevel = this.terrain.water?.mode === 1 ? this.terrain.water.level : null;
        fx.contact = kit?.root ? 0 : look.contactShade;
        fx.contactSun = sunContact ? lighting.sunDir.value : null;
        fx.glare = look.lensStreaks;
        fx.closeNear = !!near;
        fx.fleetBattle = universal;
      }
      const off = fx ? fx.begin() : false;
      R.clear();
      // Only the offscreen main colour pass carries the heightfield coverage in alpha.
      // Reflections, cast shadow maps and direct-to-canvas draws keep opaque ground.
      U.terrainContactMask.value = off && fx.targets.scene.depthTexture ? 1 : 0;
      try {
        if (detail) {
          if (!B) this.scene.updateMatrixWorld();
          detail.draw(this.scene,cam,displayHeight,() => draw(cam,true));
        } else draw(cam,true);
      } finally { U.terrainContactMask.value = 0; }
      if (kit?.root) {
        lighting.fieldLook.value.x=lighting.fieldLook.value.z=0;
        lighting.receiverMap.value.set(0,0,0,0);lighting.receiverMode.value.set(0,0,0,0);
        R.clearDepth();
        R.render(kit.scene, cam);
      }
      if (off) fx.end(cam);
      if (R === this.gpu) R.endFrame();
      if (this.sameFrame) this.sameFrame(cam);
      if(lighting.landGround.value.w>1.5){lighting.hullShadowParams.value.x=0;lighting.hullShadowMap.value=this.noShadow;}
      } finally {
        if(forestOn)this.forestSky.end(lighting);
        if(immersive)this.immersiveWeather.end(lighting);
        setBattleSurface(false);
      }
    }
    if (B) {
      this.scene.matrixWorldAutoUpdate = true;
      B.restore();
    }
    } finally { this.infantryBlast?.restore(); }
    if (tumble) tumble.restore();
    if (hiddenBody) hiddenBody.visible = true;
    if (!skip) {
      this.drawBars();
      this.shooter?.ov?.paint();
    }
    w.lerpOut();
    if (R.isMirror) {
      this.skipped = (this.skipped || 0) + raw;
      if (skip) {
        R.skip();
        return;
      }
      R.flush();
      if (this.bench) this.bench.tick(this.skipped, performance.now());
      this.skipped = 0;
      return;
    }
    if (this.bench) this.bench.tick(raw, performance.now());
  }

  benchOrders(dt) {
    const w = this.world,
      sides = [this.teams.indexOf(0), this.teams.indexOf(1)],
      all = w.squads,
      n = all.length;
    if (!n) return;
    this.benchOwed = Math.min(n, (this.benchOwed || 0) + n * dt);
    let k = Math.floor(this.benchOwed),
      at = this.benchAt || 0;
    this.benchOwed -= k;
    const batch = [];
    while (k-- > 0) {
      if (at >= n) at = 0;
      batch.push(all[at++]);
    }
    this.benchAt = at;
    const live = q => q.members.length && !q.structure && !q.native && !q.members[0].inside && q.members.some(u => u.speed > 0);
    for (const q of batch) {
      if (!sides.includes(q.side) || !live(q) || q.foe || q.busy || q.entering || q.arriving || q.box?.path?.length) continue;
      if (q.march && q.members.some(u => u.path.length || u.v > 0.5)) continue;
      if (q.members.some(u => u.path.length || u.v > 0.5 || u.target)) continue;
      let best = null,
        bd = Infinity;
      for (const e of w.squads) {
        if (!e.members.length || !sides.includes(e.side) || this.teams[e.side] === this.teams[q.side] || e.members[0].inside) continue;
        const d = Math.hypot(e.x - q.x, e.y - q.y) + (e.structure ? 1e5 : 0);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      if (!best) continue;
      const need = Math.max(1, ...q.members.map(u => u.need || 1)),
        o = w.nearestOpen(best.x, best.y, need) || w.nearestOpen(best.x, best.y);
      if (!o || Math.hypot(o.x - q.x, o.y - q.y) < 40) continue;
      w.order(q, o.x, o.y);
      q.march = { x: o.x, y: o.y };
    }
  }

  async startBenchmark(n) {
    if (this.shooter) {
      this.bench = this.benchOverlay(`${n} v ${n} soldiers, shooter`, { shooter: `${n} vs ${n}` });
      return;
    }
    const w = this.world,
      m = this.map,
      lo = m.playMin || [0, 0],
      hi = m.playMax || [(this.terrain.size - 1) * 20, (this.terrain.size - 1) * 20];
    const cx = (lo[0] + hi[0]) / 2,
      cy = (lo[1] + hi[1]) / 2;
    const sides = [this.teams.indexOf(0), this.teams.indexOf(1)];
    const kinds = side => {
      const out = new Set();
      for (const q of w.squads)
        if (q.side >= 0 && this.teams[q.side] === this.teams[side] && q.structure && q.members[0])
          for (const t of buildsFor(q.members[0].type, this.factions[side])) if (t.has('Company_Units') && !/HERO/i.test(t.tag)) out.add(t);
      return [...out].sort((a, b) => (a.name < b.name ? -1 : 1));
    };
    const cols = Math.ceil(Math.sqrt(n)),
      gap = 90,
      all = [];
    await Promise.all(
      sides.map((side, k) => {
        const list = kinds(side),
          dir = k ? 1 : -1;
        if (!list.length || side < 0) return null;
        const jobs = [];
        for (let i = 0; i < n; i++) {
          const row = Math.floor(i / cols),
            col = i % cols;
          const o = w.nearestOpen(cx + dir * (350 + row * gap), cy + (col - (cols - 1) / 2) * gap) || { x: cx + dir * 350, y: cy };
          jobs.push(
            w
              .spawn(list[i % list.length].name, o.x, o.y, dir > 0 ? Math.PI : 0, side)
              .then(q => {
                if (q) all.push([q, -dir]);
              })
              .catch(() => {})
          );
        }
        return Promise.all(jobs);
      })
    );
    for (const [q, dir] of all) {
      const o = w.nearestOpen(cx + dir * 300, q.members[0] ? q.members[0].y : cy) || { x: cx, y: cy };
      w.order(q, o.x, o.y);
      q.march = { x: o.x, y: o.y };
    }
    const v = this.view;
    v.x = cx;
    v.y = cy;
    v.dist = 900;
    this.bench = this.benchOverlay(`${n} v ${n} companies`, { companies: `${n} vs ${n}` });
  }

  async loadWait(job, step) {
    const limit = this.loadSlow ? LOAD_WAIT.after : LOAD_WAIT.first;
    let timer = 0;
    const late = new Promise(resolve => {
      timer = setTimeout(() => resolve(LOAD_LATE), limit);
    });
    const result = await Promise.race([Promise.resolve(job).catch(() => null), late]);
    clearTimeout(timer);
    if (result !== LOAD_LATE) return result;
    this.loadSlow = true;
    const stuck = this.gpuOn ? this.gpu.pendingPipelines() : [];
    console.warn(`land load: ${step} not finished after ${limit} ms, starting anyway`, stuck.length ? stuck : '');
    return null;
  }

  async warmFrames() {
    if (this.preparing) await this.loadWait(Promise.all([...this.preparing]), 'model preparation');
    this.sendTextures(Infinity);
    const v = this.view,
      keep = { x: v.x, y: v.y, dist: v.dist },
      reveal = this.reveal,
      m = this.map;
    const lo = m.playMin || [0, 0],
      hi = m.playMax || [(this.terrain.size - 1) * 20, (this.terrain.size - 1) * 20];
    const next = async () => {
      await new Promise(r => {
        requestAnimationFrame(() => r());
        setTimeout(r, 100);
      });
      if (this.gpuOn) await this.loadWait(this.gpu.settle(), 'graphics pipelines');
    };
    const drawn = this.renderer.isMirror ? () => this.loadWait(this.renderer.idle(), 'render worker') : () => null;
    this.warming = true;
    if (!this.noBatch) (this.batches ||= new LandInstances(this.scene, this.renderer, this.camera)).warm = true;
    this.warmGround();
    const effects = this.warmEffects((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2).catch(e => {
        console.warn('warm effects', e);
        return () => {};
      }),
      putAway = (await this.loadWait(effects, 'effect warm-up')) || (() => effects.then(late => late?.()));
    try {
      v.x = (lo[0] + hi[0]) / 2;
      v.y = (lo[1] + hi[1]) / 2;
      v.dist = Math.max(hi[0] - lo[0], hi[1] - lo[1]) * 0.9;
      this.reveal = true;
      this.hudTimer = 0;
      this.frame(performance.now());
      await drawn();
      await next();
      if (this.batches) {
        this.batches.readyAll();
        this.frame(performance.now());
        await drawn();
        await next();
      }
      Object.assign(v, keep);
      this.reveal = reveal;
      this.hudTimer = 0;
      for (let i = 0; i < 2; i++) {
        this.frame(performance.now());
        await drawn();
        await next();
      }
      if (this.gpuOn || this.renderer.webgpu)
        for (let i = 0; i < 2; i++) {
          this.frame(performance.now());
          await drawn();
          await next();
        }
    } finally {
      this.warming = false;
      Object.assign(v, keep);
      this.reveal = reveal;
      this.hudTimer = 0;
      if (this.batches) this.batches.warm = false;
      putAway();
    }
  }

  warmGround() {
    const w = this.world,
      done = new Set();
    for (const u of w.units) {
      if (u.dead) continue;
      const need = u.need || 1;
      for (const nd of [need, (need & ~3) | 1, u.need || 2]) {
        if (done.has(nd)) continue;
        done.add(nd);
        w.openness(w.rooms(nd), nd & 3);
      }
    }
    const B = this.batches;
    if (B)
      for (const list of [this.props || [], this.wildlife ? this.wildlife.list : [], w.points])
        for (const e of list) {
          const h = e.holder || e.grp;
          if (h) B.reachOf(h);
        }
  }

  async warmEffects(x, y) {
    const w = this.world,
      fx = this.fx,
      L = this.shotLooks;
    if (!fx || !L) return () => {};
    const z = heightAt(this.terrain, x, y) + 30;
    const particle = name => {
      const t = db.type(name);
      return (t ? t.str('Land_Model_Name') || t.str('Space_Model_Name') : name) || '';
    };
    const projs = new Set(),
      effects = new Set(),
      models = new Set(),
      undo = [];
    for (const u of w.units) {
      for (const W of [u.weapon, ...(u.weapons || []), ...(u.guns || [])]) if (W && W.proj) projs.add(W.proj);
      for (const n of u.type.list('Death_Explosions')) effects.add(particle(n));
      if (u.inst)
        for (const [k, g] of u.inst.meshByName)
          if (/_FLASH/.test(k) && !g.visible) {
            g.visible = true;
            undo.push(() => {
              g.visible = false;
            });
          }
    }
    for (const P of projs) {
      for (const k of [
        'Projectile_Object_Creation_Particle',
        'Projectile_Ground_Detonation_Particle',
        'Projectile_Object_Detonation_Particle',
        'Projectile_Lifetime_Detonation_Particle'
      ])
        if (P.str(k)) effects.add(particle(P.str(k)));
      const look = L.lookOf(P);
      if (look.kind === 'fx') effects.add(look.file);
      else if (look.kind === 'model') models.add(look.file);
    }
    effects.delete('');
    await Promise.all([...effects].map(n => Promise.resolve(loadParticles(n)).catch(() => null)));
    const bursts = [...effects].map(n => fx.burst(n, x, y, z)).filter(Boolean);
    fx.update(LAND_TICK);
    const holders = (await Promise.all([...models].map(f => loadModel(f).catch(() => null)))).filter(Boolean).map(inst => {
      const h = new THREE.Group();
      h.add(inst.root);
      h.position.set(x, y, z);
      this.scene.add(h);
      return h;
    });
    const D = this.decals;
    if (D) D.put(x, y, 8, 8, 0, { uv: [0, 0, 0.01, 0.01], strength: 0 }, { born: w.time, seconds: 1, keeps: false });
    this.warmDomes = true;
    return () => {
      for (const h of bursts) h.dead = true;
      for (const h of holders) this.scene.remove(h);
      for (const f of undo) f();
      if (D) {
        D.mesh.count = 0;
        D.next = 0;
        D.marks.length = 0;
      }
      this.warmDomes = false;
    };
  }

  sendTextures(budget = 2) {
    const list = this.uploading;
    if (!list || !list.length) return;
    const R = this.renderer,
      props = R.properties;
    while (list.length && budget > 0) {
      const h = list[0],
        todo = h.userData.uploads;
      const t = todo.pop();
      if (this.gpuOn) {
        if (t && t.version > 0 && this.gpu.sent(t)) budget--;
      } else if (t && t.version > 0 && props.get(t).__version !== t.version) {
        R.initTexture(t);
        budget--;
      }
      if (!todo.length) {
        list.shift();
        h.userData.uploads = null;
        h.userData.ready = true;
      }
    }
  }

  benchOverlay(label, result, seconds = 60) {
    return new BenchOverlay({
      label,
      result,
      seconds,
      renderer: this.gpuOn ? this.gpu : this.renderer,
      parent: document.getElementById('hud') || document.body,
      net: this.lock ? () => this.lock.netStats(LAND_TICK) : null,
      count: () => ({ units: this.world.units.filter(u => !u.dead && u.side >= 0 && !u.structure).length, shots: this.world.shots.length })
    });
  }

  toggleBenchmark() {
    if (this.setup.benchmark) return;
    if (this.bench) {
      this.bench.dispose();
      this.bench = null;
      return;
    }
    this.bench = this.benchOverlay('live battle', { battle: 'live' }, Infinity);
  }

  async startGPU() {
    gpuEnv.programSources = programSources;
    gpuEnv.lighting = lighting;
    const { GPURenderer } = await import('../gpu/renderer.js');
    const gpu = await GPURenderer.create().catch(e => {
      console.warn('webgpu', e);
      return null;
    });
    if (!gpu) {
      console.warn('webgpu: not available here, drawn with WebGL');
      return;
    }
    this.gpu = gpu;
    this.gpuOn = true;
    gpu.domElement.style.pointerEvents = 'none';
    this.renderer.domElement.after(gpu.domElement);
    gammaOn(gpu.domElement);
    gpu.setPixelRatio(this.renderer.getPixelRatio());
    gpu.setSize(innerWidth, innerHeight);
  }

  async gpuCompare() {
    if (!this.gpu) return null;
    const was = { paused: this.paused, on: this.gpuOn, raf: window.requestAnimationFrame },
      gl = this.renderer.getContext();
    this.paused = true;
    const W = gl.drawingBufferWidth,
      H = gl.drawingBufferHeight;
    const readGL = () => {
      const px = new Uint8Array(W * H * 4),
        out = new Uint8Array(W * H * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let y = 0; y < H; y++) out.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
      return { width: W, height: H, data: out };
    };
    const draw = on => {
      this.gpuOn = on;
      if (this.cast) this.cast.frame = 0;
      window.requestAnimationFrame = () => 0;
      try {
        this.frame(this.last);
      } finally {
        window.requestAnimationFrame = was.raf;
      }
    };
    const both = () => {
      let gl = null,
        shot = null;
      this.sameFrame = cam => {
        this.sameFrame = null;
        gl = readGL();
        const G = this.gpu;
        this.gpuOn = true;
        try {
          if (this.cast) this.cast.frame = 0;
          this.castShadows();
          G.autoClear = false;
          const drawG = eye => {
            for (const d of this.sky.children) d.position.setFromMatrixPosition(eye.matrixWorld);
            drawSky(G, this.sky, eye);
            G.clearDepth();
            G.render(this.scene, eye);
          };
          if (this.water) this.water.userData.mirror(G, cam, eye => this.mirrorCards(() => drawG(eye)));
          G.clear();
          drawG(cam);
          shot = G.readNext();
          G.endFrame();
        } finally {
          this.gpuOn = false;
        }
      };
      draw(false);
      return shot.then(gpu => [gl, gpu]);
    };
    let a, b, c;
    try {
      draw(false);
      draw(false);
      [a, b] = await both();
      draw(false);
      [c] = await both();
    } finally {
      this.paused = was.paused;
      this.gpuOn = was.on;
      this.sameFrame = null;
    }
    const diff = (p, q) => {
      if (p.width !== q.width || p.height !== q.height) return { size: [p.width, p.height, q.width, q.height] };
      let n = 0,
        max = 0,
        sum = 0;
      const hist = new Array(9).fill(0),
        img = new Uint8ClampedArray(p.data.length);
      for (let i = 0; i < p.data.length; i += 4) {
        const d = Math.max(
          Math.abs(p.data[i] - q.data[i]),
          Math.abs(p.data[i + 1] - q.data[i + 1]),
          Math.abs(p.data[i + 2] - q.data[i + 2])
        );
        img[i + 3] = 255;
        if (!d) continue;
        n++;
        sum += d;
        if (d > max) max = d;
        hist[Math.min(8, Math.ceil(Math.log2(d + 1)))]++;
        img[i] = Math.min(255, 64 + d * 8);
        img[i + 1] = d > 8 ? 0 : 255;
      }
      return { pixels: p.data.length / 4, differ: n, share: n / (p.data.length / 4), max, mean: n ? sum / n : 0, hist, img };
    };
    const ab = diff(a, b),
      ac = diff(a, c);
    window.GPU_COMPARE = { webgl: a, webgpu: b, webglAgain: c, diff: ab, control: ac };
    const brief = d =>
      d.img ? { differ: d.differ, share: +d.share.toFixed(5), max: d.max, mean: +d.mean.toFixed(2), hist: d.hist.join(' ') } : d;
    return { size: [W, H], webglVsWebgpu: brief(ab), webglVsWebgl: brief(ac), unsupported: Object.fromEntries(this.gpu.unsupported) };
  }

  groundGlow() {
    const list = [];
    this.ground?.traverse?.(o => {
      const U = o.material && o.material.uniforms;
      if (U && U.glowAt) list.push(U);
    });
    for (let i = 1; i < list.length; i++) {
      list[i].glowAt.value = list[0].glowAt.value;
      list[i].glowTint.value = list[0].glowTint.value;
    }
    return list[0] || null;
  }

  blastAt(s) {
    const c = s.w && s.w.proj ? categoryOf(s.w.proj) : -1;
    if (c !== CAT.ROCKET && c !== CAT.MPTL_ROCKET && c !== CAT.MISSILE && c !== CAT.GRENADE && c !== CAT.BOMB) return;
    const list = (this.blasts ||= []);
    list.push({ x: s.ax ?? s.x, y: s.ay ?? s.y, z: (s.z ?? heightAt(this.terrain, s.ax ?? s.x, s.ay ?? s.y)) + 6, born: this.presentClock || 0 });
    if (list.length > 6) list.shift();
  }

  extraBolts(cam) {
    const w = this.world,
      U = this.groundU === undefined ? (this.groundU = this.groundGlow()) : this.groundU;
    if (!extraFxOn() || !w) {
      if (this.boltsWere) clearBolts(U);
      this.boltsWere = false;
      return;
    }
    this.boltsWere = true;
    const F = (this.boltFeed ||= new BoltFeed(8)),
      fr = (this.boltFrustum ||= new THREE.Frustum()),
      at = (this.boltAt ||= new THREE.Vector3()),
      clock = this.presentClock || 0;
    fr.setFromProjectionMatrix((this.boltPm ||= new THREE.Matrix4()).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    F.begin(cam.position.x, cam.position.y, cam.position.z);
    if (this.blasts) {
      this.blasts = this.blasts.filter(b => clock - b.born < LAND_BOLT.blastTime);
      for (const b of this.blasts)
        F.add(b.x, b.y, b.z, LAND_BOLT.blast, 1, 0.7, 0.35, LAND_BOLT.blastPower * Math.max(0, 1 - (clock - b.born) / LAND_BOLT.blastTime));
    }
    for (const s of w.shots) {
      if (s.done || s.hidden || !s.w || !s.w.proj) continue;
      const z = s.z ?? heightAt(this.terrain, s.x, s.y) + 6;
      if (!fr.containsPoint(at.set(s.x, s.y, z))) continue;
      const t = boltTint(s.w.proj);
      F.add(s.x, s.y, z, LAND_BOLT.radius, t[0], t[1], t[2], LAND_BOLT.power);
    }
    F.end(U);
  }

  extraPost(R, atmosphere = false, linearLand = false, steadyBattle = false, sunContact = false) {
    const cinematic = extraFxOn(), look = battlePrefs(gfx, atmosphere);
    const fiberAA = R.isFiberRenderer && gfx.aa !== false;
    if (!fiberAA && !sunContact && !linearLand && !steadyBattle && !atmosphere && !cinematic && gfx.battleRealism !== 'on' && !(look.lensStreaks > 0) && !(look.contactShade > 0) && !imagePostNeeded(gfx)) {
      const P = this.extraFx;
      if (P?.targets && (P.targets.upInput || P.targets.resolved || P.incident || P.contactSun || R.isFiberRenderer && P.targets.scene.samples > 0))
        P.resize(P.w, P.h);
      if (P) {
        P.linearLand = P.incident = P.steadyBattle = false;
        P.contactSun = null;
      }
      return null;
    }
    if (this.gpuOn && !this.extraGpu) {
      this.extraGpuLoad ||= Promise.all([import('../gpu/programs-space.js'), import('../gpu/programs-lens.js')]).then(
        () => (this.extraGpu = true),
        () => {}
      );
      return null;
    }
    let P = this.extraFx;
    if (!P) {
      P = this.extraFx = new PostFX(R);
      P.strength = GRADE.bloom;
      P.mBright.uniforms.cutoff.value = GRADE.cutoff;
      useGrade(P, cinematic);
      this.extraCompiled = !R.compileAsync || !!R.isMirror || R === this.gpu;
      if (!this.extraCompiled)
        (async () => {
          for (const m of [P.mBright, P.mBlur, P.mCombine, P.extraLens].filter(Boolean)) {
            P.quad.material = m;
            await Promise.resolve(R.compileAsync(P.quad, P.quadCam, P.quadScene)).catch(() => {});
          }
          this.extraCompiled = true;
        })();
    }
    if (!this.extraCompiled) return null;
    useGrade(P, cinematic);
    P.glare = look.lensStreaks;
    P.r = R;
    if (P.w !== innerWidth || P.h !== innerHeight || P.pr !== R.getPixelRatio()) {
      P.resize(innerWidth, innerHeight);
      P.pr = R.getPixelRatio();
    }
    P.bloom = (cinematic || atmosphere || linearLand) && !!gfx.bloom;
    return P;
  }

  dropGroundShadow(){
    const near=this.groundNear;if(!near)return;
    near.renderer.releaseTarget?.(near.target);near.target.depthTexture.dispose();near.target.dispose();this.groundNear=null;
  }
  get remasteredGround() {
    const data = this.ground?.userData;
    return !!(data?.endorLandscape?.active || data?.reviewedLandscape?.active);
  }
  castShadows(fine=false) {
    const backend=this.gpuOn ? this.gpu : this.renderer;
    if(this.groundNear && (!fine || !gfx.shadows || this.groundNear.target.width!==Math.min(shadowSize(),1024) || this.groundNear.renderer!==backend))this.dropGroundShadow();
    this.castOn = !!gfx.shadows;
    if (this.ratioWas !== pixelRatio()) this.fit();
    const wideSize=fine ? shadowSize()/2 : shadowSize();
    if (this.cast && this.cast.size !== wideSize) {
      backend.releaseTarget?.(this.cast.target);
      this.cast.target.depthTexture.dispose();
      this.cast.target.dispose();
      this.cast = null;
    }
    this.noShadow ||= lighting.shadowMap.value;
    if (!this.castOn) {
      lighting.shadowOn.value = 0;
      lighting.shadowMap.value = this.noShadow;
      return;
    }
    let S = this.cast;
    if (!S) {
      const size = wideSize,
        target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
      target.depthTexture = new THREE.DepthTexture(size, size);
      target.depthTexture.type = THREE.UnsignedIntType;
      target.depthTexture.compareFunction = THREE.LessEqualCompare;
      target.depthTexture.magFilter = target.depthTexture.minFilter = THREE.LinearFilter;
      S = this.cast = {
        target, renderer:backend,
        camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2),
        frame: 0,
        size,
        bias: new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      };
    }
    const box = this.shooter ? this.shooter.shadowBox(S.size) : null;
    const remaster = this.remasteredGround, canopy = remaster || lighting.receiverMode.value.y > 0;
    // A remaster streams replacement foliage alongside moving units. Both cascades must see
    // the same pose as the colour frame, including when the active recipe changes mid-battle.
    const changed = S.remaster !== remaster || S.fine !== fine || S.canopy !== canopy;
    if (S.frame++ % 2 === 0 || remaster || changed || box?.every || (fine && !this.groundNear)) {
      const refreshWide = remaster || changed || !fine || !this.groundNear || !S.wideMatrix || S.frame % 4 === 1;
      S.remaster = remaster; S.fine = fine; S.canopy = canopy;
      const look = this.tacticalCinematics?.on ? this.tacticalCinematics.evaluate('target') : null,
        eye = this.camera.position;
      const v = look ? { x: look.x, y: look.y, dist: Math.hypot(eye.x - look.x, eye.y - look.y, eye.z - (look.z || 0)) } : this.view;
      const R = this.gpuOn ? this.gpu : this.renderer,
        cam = S.camera,
        cx = box ? box.x : v.x,
        cy = box ? box.y : v.y,
        half = box ? box.half : Math.max(350, v.dist * 1.25) * shadowReach(),
        far = box?.far || half * 3,
        dir = box?.dir || lighting.sunDir.value,
        z0 = box && box.z !== undefined ? box.z : heightAt(this.terrain, cx, cy);
      const dz = remaster ? dir.z : Math.max(fine ? .025 : .3, dir.z);
      const k = 1 / (Math.hypot(dir.x, dir.y, dz) || 1);
      cam.left = cam.bottom = -half;
      cam.right = cam.top = half;
      cam.near = 1;
      cam.far = far * 2;
      cam.position.set(cx + dir.x * k * far, cy + dir.y * k * far, z0 + dz * k * far);
      cam.up.set(0, 0, 1);
      cam.lookAt(cx, cy, z0);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      if (!box) fitShadowToView(this.camera, cam, cx, cy, z0, half);
      if (!box && (remaster || lighting.landGround.value.w > 0)) snapGroundGrid(cam, S.size);
      const hidden = [],
        L = cam.layers,
        swapped = (this.depthSwaps ||= []);
      const twin = (o, replacement = null) => {
        const m = o.material,
          d = replacement || (this.noDepthTwin || Array.isArray(m) ? null : depthMaterial(m));
        if (!d) return;
        // Compiling on GL tells us nothing about the active WebGPU pipeline. In particular,
        // don't switch an animated unit to a cold depth program halfway through its movement.
        if (remaster && R === this.gpu) {
          swapped.push(o, m);
          o.material = d;
          return;
        }
        const st = Array.isArray(d) ? (d.depthReady ||= {}) : d.userData,
          kind = o.isInstancedMesh ? 'inst' : 'one';
        if (st[kind] === true) {
          o.material = d;
          swapped.push(o, m);
          return;
        }
        if (st[kind]) return;
        st[kind] = 'making';
        o.material = d;
        const job = this.renderer.compileAsync(o, cam, shaderScene(this.scene));
        o.material = m;
        Promise.resolve(job).then(
          () => {
            st[kind] = true;
          },
          () => {
            st[kind] = 'failed';
          }
        );
      };
      const writes = o => {
        if (!o.visible) return 0;
        let n = 0;
        const leaf = canopy && o.isMesh && o.layers.test(L) && groundLeafDepth(o.material, remaster);
        if (leaf) {
          // GL's ready-only renderer compiles deferred draws. Start compilation while the
          // temporary depth material is still attached, not after restoring the colour pass.
          if (R === this.gpu) { swapped.push(o, o.material); o.material = leaf; }
          else twin(o, leaf);
          n++;
        }
        else if (
          o.isMesh &&
          o.layers.test(L) &&
          (Array.isArray(o.material) ? o.material.some(m => m.depthWrite !== false) : o.material.depthWrite !== false)
        ) {
          n++;
          twin(o);
        }
        for (const c of o.children) n += writes(c);
        return n;
      };
      // Forest shadow proxies are never visible to the player, water reflection or picking.
      const forestCasters=this.scene.children.find(c=>c.userData.forestCaster);
      if(forestCasters)forestCasters.visible=true;
      for (const c of this.scene.children)
        if (c.visible && (!c.userData.casts || (c!==forestCasters && !writes(c)))) {
          c.visible = false;
          hidden.push(c);
        }
      lighting.shadowOn.value = 0;
      lighting.shadowMap.value = this.noShadow;
      const was = R.getRenderTarget();
      try {
        this.shooter?.shadowPass(true);
        if (refreshWide) {
          R.setRenderTarget(S.target);
          R.clear();
          R.render(this.scene, cam);
          const pitch = Math.max(cam.right - cam.left, cam.top - cam.bottom) / S.size;
          (S.wideParams ||= new THREE.Vector3()).set(pitch, pitch / (cam.far - cam.near), 1 / S.size);
          (S.wideMatrix ||= new THREE.Matrix4()).copy(S.bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
        }
        if(fine){
          const layer=this.groundNear ||= nearGroundTarget(shadowSize());layer.renderer=R;
          nearGroundFit(layer,cam,cx,cy,z0,S.bias,v.dist);
          R.setRenderTarget(layer.target);R.clear();R.render(this.scene,layer.cam);
        }
      } finally {
        R.setRenderTarget(was);
        this.shooter?.shadowPass(false);
        if(forestCasters)forestCasters.visible=false;
        for (let i = 0; i < swapped.length; i += 2) swapped[i].material = swapped[i + 1];
        swapped.length = 0;
        for (const c of hidden) c.visible = true;
      }
      lighting.shadowMatrix.value.copy(S.wideMatrix);
    }
    // A constant fraction of the full depth range can exceed the height of an infantryman.
    if (remaster || lighting.landGround.value.w > 0) lighting.wideShadow.value.copy(S.wideParams);
    lighting.shadowMap.value = S.target.depthTexture;
    lighting.shadowTexel.value = 1 / S.size;
    lighting.shadowOn.value = 1;
    if (fine && this.groundNear) {
      const n = this.groundNear;
      lighting.landGround.value.w = remaster ? 3 : 2; // mode 3: filter on the actual receiving triangle
      lighting.hullShadowMap.value = n.target.depthTexture;
      lighting.hullShadowMatrix.value.copy(n.matrix);
      lighting.hullShadowParams.value.copy(n.params);
    }
  }

  canRetreat() {
    return !!this.invasionBook && !this.spectator && !this.over && this.tacticalWinner === undefined;
  }
  retreatWarning() {
    if (!this.canRetreat() || this.landRetreat?.active?.player === this.me) return '';
    return evacuationWarning(this.landRetreat, this.me);
  }
  retreatClicked() {
    if (!this.canRetreat()) return;
    if (this.lock) {
      this.command({ c: 'retreat' });
      return;
    }
    const retreat = (this.landRetreat ||= this.makeRetreat());
    if (retreat.active?.player === this.me) {
      retreat.cancel();
      return;
    }
    if (!checkRetreat(this, retreat, this.me)) return;
    const go = () => {
      if (!this.canRetreat() || !checkRetreat(this, retreat, this.me)) return;
      const warning = this.ui?.bar?.root?.hasAttribute('data-battle-line') && this.retreatWarning();
      if (warning) this.message(warning, 'bad');
      retreat.request(this.me);
    };
    if (this.setup.campaign.autoResolve?.allowed) openRetreatDialog(this, { retreat: go, autoResolve: () => this.autoResolveNow() });
    else go();
  }
  makeRetreat() {
    const w = this.world,
      cb = this.setup.campaign,
      sides = [cb.attacker.side, cb.defender.side],
      game = this;
    const mine = side => w.units.filter(u => !u.dead && u.side === side);
    return new RetreatCoordinator({
      prefix: 'Land',
      campaign: !!this.invasionBook,
      skirmishRules: () => !!cb?.skirmishRules || !!this.skirmishRules,
      principals: cb?.sides || null,
      time: () => w.time,
      generic: name => this.tacticalStory?.generic(name),
      players: () => this.players.map((_, i) => i),
      factionOf: s => this.factions[s],
      teamOf: s => this.teams[s],
      isSide: s => sides.includes(s),
      units: s => mine(s).filter(u => !u.structure),
      everything: mine,
      blocker: s => (mine(s).some(u => hasRetreatPrevention(u.type)) ? 4 : 0),
      retreatReachable: s =>
        w.points.some(p => p.side >= 0 && w.ally(p.side, s) && p.type?.num('Reinforcement_Enabling_Radius', 0) > 0) ||
        w.units.some(u => !u.dead && w.ally(u.side, s) && u.type.num('Reinforcement_Enabling_Radius', 0) > 0),
      keptAnyway: u => !!u.type?.behaviors?.().has('TRANSPORT'),
      blockaded: s => (cb.orbitOwners || []).some(o => String(o).toUpperCase() !== String(this.factions[s]).toUpperCase()),
      isLocal: s => (this.setup.net ? !!this.players[s]?.human : s === this.me),
      begin: state => {
        w.retreatState = state;
        for (const u of state.list) {
          u.retreating = true;
          u.path = [];
          u.target = null;
          if (u.squad) w.stop(u.squad);
        }
      },
      cancelled: state => {
        for (const u of state.list) u.retreating = false;
        w.retreatState = null;
      },
      flightStart: state => {
        for (const u of state.list) u.retreating = true;
      },
      flightEnd: () => {
        w.retreatState = null;
      },
      remove: (u, lost) => {
        if (lost && !u.structure) {
          w.hurt(u, 1e9, null);
          return;
        }
        u.dead = true;
        u.path = [];
        u.target = null;
        u.died = -1e9;
        if (!lost) u.retreated = true;
      },
      end: enemy => {
        w.winner = this.teams[enemy];
        this.end(w.winner === this.myTeam);
      },
      play: (sfx, s) => {
        if (s === this.me && sfx) game.audio.play(sfx);
      },
      show: showRetreatLine
    });
  }
  autoResolveNow() {
    const w = this.world,
      cb = this.setup.campaign;
    if (!this.canRetreat()) return;
    const retreat = (this.landRetreat ||= this.makeRetreat());
    if (!checkRetreat(this, retreat, this.me)) return;
    if (this.paused) this.togglePause();
    const book = this.invasionBook,
      sides = [cb.attacker.side, cb.defender.side],
      rosters = landRosters(w, this.factions, sides, book?.waiting || []),
      { winner, doomed } = resolveTactical(rosters, cb, { space: false });
    const lose = e => {
      if (e.waiting) {
        e.dead = true;
        const at = book.waiting.indexOf(e.waiting),
          ready = w.ready[e.waiting.side],
          t = ready ? ready.indexOf(e.waiting.type) : -1;
        if (at >= 0) book.waiting.splice(at, 1);
        if (t >= 0) ready.splice(t, 1);
      } else if (!e.dead) w.hurt(e, 1e9, null);
    };
    for (const e of doomed) lose(e);
    const lost = sides[1 - winner];
    if (retreat.canRetreat(lost) !== 0) for (const c of rosters[1 - winner]) lose(c.entity);
    const side = sides[winner];
    w.winner = this.teams[side];
    this.end(w.winner === this.myTeam);
  }

  storyTacticalVictory(owner, suppress) {
    const side = this.factions.findIndex(f => f.toUpperCase() === String(owner).toUpperCase());
    if (side < 0) return false;
    this.tacticalStory.disableDepth = 0;
    if (this.tacticalWinner !== undefined) return true;
    this.world.winner = this.teams[side];
    this.end(this.world.winner === this.myTeam, { frames: suppress ? 30 : 210, suppress });
    return true;
  }

  async playPropAnimation(prop, kind, loop, index = 0) {
    const P = prop.prop;
    if (!P) return;
    const ask = (P.asked = (P.asked || 0) + 1);
    const load = n =>
      Promise.resolve()
        .then(() => loadALA(n))
        .catch(() => null);
    const a = (await load(animName(P.file, kind, index))) || (index ? await load(animName(P.file, kind, 0)) : null);
    if (!a || ask !== P.asked) return;
    if (!P.entry) {
      P.entry = this.propEntry(P.grp, P.inst, null);
      (this.propAnims ||= []).push(P.entry);
      P.grp.traverse(x => {
        if (x !== P.grp) x.matrixAutoUpdate = true;
      });
      P.grp.matrixWorldAutoUpdate = true;
    }
    P.entry.anim = new AnimState(P.inst, a, { loop: !!loop });
  }

  propEntry(grp, inst, anim) {
    const proxies = (inst.proxies || [])
      .filter(p => !/engine/i.test(p.name))
      .map(p => ({ name: p.name, bone: p.bone, on: false, sys: null }));
    for (const p of proxies) this.fx?.state(p.name);
    return { grp, inst, anim, proxies };
  }
  // Runs a particle proxy of a unit's own model (such as a flame thrower emitter on a hand bone) while the
  // ability that asked for it is running, then stops its emission so the last particles burn out. A system keeps
  // the orientation it was made with, so when the bone turns further than PROXY_FX_REAIM_COS allows (the unit
  // turns or the animation moves the arm) a fresh system takes over and the old particles burn out.
  stepUnitProxyFx(dt) {
    this.unitProxyFx = this.unitProxyFx.filter(entry => {
      const unit = entry.unit;
      if (!entry.running()) {
        entry.sys?.release();
        return false;
      }
      if (!unit.inst || !unit.holder) return true;
      const proxy = unit.inst.proxies?.find(p => p.name.toUpperCase() === entry.name);
      if (!proxy) return false;
      entry.wait -= dt;
      const posing = unit.animKind === '~cast' && unit.anim ? unit.anim.time < PROXY_FX_BLEND_SECONDS : entry.wait > 0;
      if (posing || this.fx.state(proxy.name) !== 'ready') return true;
      const bone = proxy.bone;
      bone.updateWorldMatrix(true, false);
      const basis = basisOf(bone.matrixWorld.elements);
      if (entry.sys && !entry.sys.dead && proxyAxisCos(basis, entry.basis) >= PROXY_FX_REAIM_COS) return true;
      if (!entry.sys && this.fx.systems.length >= 300) return true;
      entry.sys?.release();
      entry.basis = basis;
      const at = new THREE.Vector3();
      entry.sys = this.fx.spawn(
        proxy.name,
        f => {
          bone.getWorldPosition(at);
          f.x = at.x;
          f.y = at.y;
          f.z = at.z;
          f.rot = 0;
          f.scale = 1;
          f.vx = f.vy = 0;
          return unit.holder.visible !== false;
        },
        { scale: unit.holder.scale.x, basis }
      );
      return true;
    });
  }

  stepPropProxies(e) {
    for (const p of e.proxies) {
      let on = e.grp.visible;
      for (let b = p.bone; on && b && b !== e.inst.root; b = b.parent) if (!b.visible) on = false;
      if (on && !p.on) {
        const bone = p.bone,
          at = new THREE.Vector3();
        bone.updateWorldMatrix(true, false);
        p.sys = this.fx.spawn(
          p.name,
          f => {
            bone.getWorldPosition(at);
            f.x = at.x;
            f.y = at.y;
            f.z = at.z;
            f.rot = 0;
            f.scale = 1;
            f.vx = f.vy = 0;
          },
          { scale: e.grp.scale.x, basis: basisOf(bone.matrixWorld.elements) }
        );
        if (!p.sys && this.fx.state(p.name) === 'loading') continue;
      } else if (!on && p.on && p.sys) {
        p.sys.stop();
        p.sys = null;
      }
      p.on = on;
    }
  }

  knockedOut() {
    if (this.watching) return;
    this.watching = true;
    this.spectator = true;
    this.reveal = true;
    this.hudTimer = 0;
    this.say('You are out of the battle. You are watching the rest of it with full vision.', 'bad');
  }

  end(won, { frames = 210, suppress = false } = {}) {
    if (this.tacticalWinner !== undefined || this.tacticalStory?.disableDepth) return;
    if (!won && this.useRetry) {
      if (this.retryPending) return;
      this.retryPending = true;
      const d = document.createElement('div');
      d.id = 'landend';
      d.textContent = db.t('TEXT_LOSE_TACTICAL') || db.t('TEXT_DEFEAT') || 'Defeat';
      if (!suppress) document.body.appendChild(d);
      const f = db.faction(this.factions[this.me]);
      if (!suppress) this.audio.play(f.str('SFXEvent_HUD_Lost_Land_Battle'));
      setTimeout(
        () => {
          d.remove();
          openRetryDialog(this);
        },
        (frames / 30) * 1000
      );
      return;
    }
    this.tacticalWinner = this.teams.includes(this.world.winner)
      ? this.world.winner
      : won
        ? this.myTeam
        : this.teams.find(t => t !== this.myTeam);
    const winner = this.players.find(p => p.team === this.tacticalWinner);
    if (winner) {
      const faction = this.factions[this.players.indexOf(winner)];
      this.tacticalStory?.signal('STORY_VICTORY', faction);
      reportLinkedVictory(this, faction);
    }
    this.over = !this.invasionBook;
    this.setup.net?.rankedFinish?.(this.world.winner);
    this.reportView?.finished(this.tacticalWinner);
    const d = document.createElement('div');
    d.id = 'landend';
    d.textContent = this.observer
      ? this.spectatorView?.winnerTitle(this.tacticalWinner) || 'Battle over'
      : won
        ? db.t('TEXT_WIN_TACTICAL') || db.t('TEXT_VICTORY') || 'Victory'
        : db.t('TEXT_LOSE_TACTICAL') || db.t('TEXT_DEFEAT') || 'Defeat';
    const ownEnd = !!this.shooter;
    if (!suppress && !ownEnd) document.body.appendChild(d);
    const f = db.faction(this.factions[this.me]);
    if (!suppress) this.audio.play(f.str(won ? 'SFXEvent_HUD_Won_Land_Battle' : 'SFXEvent_HUD_Lost_Land_Battle'));
    const ev = db.music.get(f.str(won ? 'Music_Event_Tactical_Win' : 'Music_Event_Tactical_Lose').toUpperCase());
    if (ev && this.audio.setPlaylist) this.audio.setPlaylist(ev.list('Files'), true, true);
    if (this.scripts) this.scripts.view.onEvent('gameover', {});
    if (this.warGame) { d.remove(); return; }
    const finish = () => {
      if (this.invasionBook)
        this.campaignOutcome = landInvasionResult(
          this.world,
          this.invasionBook,
          this.setup.campaign,
          won ? this.me : this.players.findIndex(p => p.team !== this.myTeam)
        );
      if (this.campaignOutcome && this.world.tacticalSessions) this.campaignOutcome.credits = this.tacticalCredits();
      if (this.campaignOutcome) this.campaignOutcome.globalValues = plainGlobalValues(this.scripts?.host?.values);
      if (this.campaignOutcome && this.world.powerOverrides) this.campaignOutcome.powers = this.world.powerOverrides;
      if (this.campaignOutcome && this.tacticalStory?.galaxyRewards?.length) this.campaignOutcome.galaxyRewards = this.tacticalStory.galaxyRewards.slice();
      if (this.campaignOutcome && this.world.builtUpgrades?.length) this.campaignOutcome.upgradesBuilt = this.world.builtUpgrades.slice();
      if (this.campaignOutcome && this.shooter) this.shooter.conquestOutcome(this.campaignOutcome);
      if (ownEnd) {
        this.over = true;
        if (this.netRole === 'host' && this.campaignOutcome && mpBattleParent())
          setTimeout(() => {
            if (!this.returned) this.returnToGalaxy();
          }, 15000);
        return;
      }
      showSummary(this, won, this.myTeam).then(shown => {
        if (shown) d.remove();
      });
    };
    if (this.invasionBook) this.invasionVictory = { left: frames / 30, finish };
    else setTimeout(finish, 2500);
  }

  returnToGalaxy() {
    const cb = this.setup.campaign;
    if (linkedParent(this)) {
      linkedParent(this).returnLinkedTactical({ ...this.campaignOutcome, storyFlags: this.tacticalStory?.flags.snapshot() });
      return;
    }
    if (mpBattleParent()) {
      if (this.netRole === 'client') {
        this.say?.('Waiting for the host to close the battle', 'info');
        return;
      }
      this.returned = true;
      mpBattleParent().mpBattles.returned(
        this.campaignOutcome && {
          ...this.campaignOutcome,
          storyDelayed: this.storyDelayed || [],
          ...(this.setup.linkedTactical ? { storyFlags: this.tacticalStory?.flags?.snapshot?.() || [] } : {})
        }
      );
      return;
    }
    if (this.tacticalStory) cb.galaxy.storyFlags = this.tacticalStory.flags.snapshot();
    stageStart({
      mode: 'galactic',
      players: [],
      teamFactions: [],
      campaign: cb.campaignName,
      restore: cb.galaxy,
      result: this.campaignOutcome && { ...this.campaignOutcome, storyDelayed: this.storyDelayed || [] }
    });
  }

  mirrorCards(drawIt) {
    const props = this.props || [];
    if (!this.cardMats || this.cardCount !== props.length) {
      const set = new Set();
      for (const p of props)
        if (p.inst && p.inst.billboards && p.inst.billboards.length)
          p.inst.root.traverse(o => {
            if (o.isMesh) for (const m of [].concat(o.material)) if (m.side === THREE.FrontSide) set.add(m);
          });
      this.cardMats = [...set];
      this.cardCount = props.length;
    }
    for (const m of this.cardMats) m.side = THREE.DoubleSide;
    try {
      drawIt();
    } finally {
      for (const m of this.cardMats) m.side = THREE.FrontSide;
    }
  }

  teamMark(q) {
    if (!q || q.structure) return null;
    const T =
      q._teamType !== undefined
        ? q._teamType
        : (q._teamType = (() => {
            const t = db.type(q.type.str('Create_Team_Type'));
            return t && t.behaviors && [...t.list('Behavior'), ...t.list('LandBehavior')].some(b => b.toUpperCase() === 'SELECTABLE')
              ? t
              : null;
          })());
    if (!T) return null;
    let x = 0,
      y = 0,
      z = 0,
      n = 0,
      top = 0;
    for (const m of q.members)
      if (markOnField(m, this.world, this.me)) {
        x += m.x;
        y += m.y;
        z += m.z;
        n++;
        top = Math.max(top, m.aimZ || 0);
      }
    if (!n) return null;
    return { x: x / n, y: y / n, z: z / n, top, size: T.num('Select_Box_Scale', 50) || 50, type: T };
  }

  // Every unit of the player's side of a type with a Highlight_Blob_Material_Name carries that mark on the ground under
  // it, selected or not, turned with the unit, as large as its shadow blob and as flat on the ground; enemies show none,
  // as in the original game.
  drawHighlights(rings) {
    const w = this.world,
      me = this.me;
    for (const u of w.units) {
      if (u.dead || u.inside || u.seen === false || u.side < 0 || !w.ally(u.side, me) || (u.holder && !u.holder.visible)) continue;
      const name = (u.type._highlight ??= u.type.str('Highlight_Blob_Material_Name').trim().toUpperCase());
      if (!name || !u.shadow) continue;
      rings.addHighlight(name, u.x, u.y, heightAt(this.terrain, u.x, u.y), Math.max(u.shadow[0], u.shadow[1]), u.heading || 0);
    }
  }

  // A team draws one ring about its members when the team itself has a Select_Box_Scale (Thrawn's Revenge's and the
  // base game's infantry squads); a team without one shows each member's own ring (Awakening of the Rebellion's), as
  // seen in the original game.
  teamRing(q) {
    const tm = this.teamMark(q);
    return tm && tm.type.num('Select_Box_Scale', 0) > 0 ? tm : null;
  }

  // A selected unit of the player's side that heals others shows each Force_Healing_Ability's
  // Heal_Range_Blob_Material over the area it mends, as wide as twice its Heal_Range.
  drawHealRanges(rings) {
    const me = this.me;
    for (const u of this.world.units) {
      if (!u.squad.selected || u.dead || u.inside || u.side !== me) continue;
      const ranges = (u.type._healRanges ??= (u.type.sub ? u.type.sub('Abilities').flatMap(a => a.all('Force_Healing_Ability')) : [])
        .map(a => ({ blob: a.val('Heal_Range_Blob_Material').trim().toUpperCase(), range: a.num('Heal_Range', 0) }))
        .filter(h => h.blob && h.range > 0));
      for (const h of ranges) rings.addBlob(h.blob, u.x, u.y, heightAt(this.terrain, u.x, u.y) + 0.6, h.range * 2);
    }
  }

  drawMarks() {
    const w = this.world,
      scene = this.scene,
      me = this.me;
    const R = (this.selRings ||= (() => {
      const f = db.faction(this.factions[me]);
      return f ? new SelectionRings(scene, f, true, (x, y) => heightAt(this.terrain, x, y)) : null;
    })());
    if (R) {
      R.begin();
      const teams = new Set();
      for (const u of this.endScreen || this.track?.on ? [] : w.units) {
        if (!u.squad.selected || !markOnField(u, w, me)) continue;
        const own = u.side === me;
        const tm = this.teamRing(u.squad);
        if (tm) {
          if (!teams.has(u.squad)) {
            teams.add(u.squad);
            R.add(tm.x, tm.y, heightAt(this.terrain, tm.x, tm.y), tm.size, 0, own, tm.type, u.side);
          }
          continue;
        }
        const t = u.type,
          size =
            t.num('Select_Box_Scale', 0) ||
            (u.inst && u.inst.radius ? u.inst.radius * (u.holder ? u.holder.scale.x : 1) * 2.2 : u.foot ? 12 : 44);
        // on land a selection ring is a mark on the ground under the unit, like its highlight mark
        R.add(u.x, u.y, heightAt(this.terrain, u.x, u.y), size, u.heading || 0, own, t, u.side);
      }
      if (!this.endScreen && !this.track?.on) {
        this.drawHighlights(R);
        this.drawHealRanges(R);
      }
      R.end();
    }
    this.boltGeo ||= new THREE.BoxGeometry(1, 1, 1);
    const mat = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.boltMats ||= { red: mat(0xff3a2a), green: mat(0x4dff5a), other: mat(0xffd070) };
    this.shotLooks.update(w.shots, this.camera, w.look, this.shooter?.shotSource);
    if (!this.shadows) {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      const c2 = cv.getContext('2d'),
        gr = c2.createRadialGradient(32, 32, 2, 32, 32, 31);
      gr.addColorStop(0, 'rgba(0,0,0,0.42)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      c2.fillStyle = gr;
      c2.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(cv);
      this.shadows = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3
        }),
        600
      );
      this.shadows.frustumCulled = false;
      this.shadows.renderOrder = 1;
      scene.add(this.shadows);
      this.shadowM = new THREE.Matrix4();
      this.shadowQ = new THREE.Quaternion();
      this.shadowS = new THREE.Vector3();
      this.shadowP = new THREE.Vector3();
      this.contactUp=new THREE.Vector3();this.contactTilt=new THREE.Quaternion();
    }
    if (this.remasteredGround) {
      // A flat blob at the simulation height cuts through the remaster's displaced ground.
      // Let the rendered surface itself receive the unit silhouette; Shadows off leaves neither.
      this.shadows.count = 0;
    } else {
      const L = w.look,
        r2 = L ? Math.min(L.r, 1600) ** 2 : 1e12,
        Z = new THREE.Vector3(0, 0, 1);
      const contact=!!(battlePrefs(gfx, !this.setup.attract).groundDaylight && gfx.shadows && !this.shooter);
      this.shadows.material.opacity=contact ? .46 : 1;
      let n = 0;
      for (const u of w.units) {
        if (n >= 600) break;
        if(contact && (u.air || u.scriptHidden || !u.holder?.visible || (u.lift||0)>3))continue;
        if ((!contact && u.structure) || !markOnField(u, w, this.me) || (L && (u.x - L.x) ** 2 + (u.y - L.y) ** 2 > r2)) continue;
        if (u.shadow === undefined) {
          const sc = u.type
            .str('Blob_Shadow_Scale')
            .split(/[\s,]+/)
            .map(Number)
            .filter(Number.isFinite);
          u.shadow = sc.length
            ? [sc[0] * (u.foot ? 2 : 1), (sc[1] ?? sc[0]) * (u.foot ? 2 : 1)]
            : [u.foot ? 9 : u.body * 2, u.foot ? 9 : u.body * 2];
        }
        const footprint=u.structure ? Math.min(220,2.1*(u.hitRadius||u.body||12)) : u.foot ? 9 : 2*(u.body||12);
        const width=contact ? Math.max(footprint,u.shadow[0]||0) : u.shadow[0],height=contact ? Math.max(footprint,u.shadow[1]||0) : u.shadow[1];
        this.shadowS.set(width,height,1);
        this.shadowP.set(u.x, u.y, heightAt(this.terrain, u.x, u.y) + 0.5);
        this.shadowQ.setFromAxisAngle(Z,u.heading);
        if(contact){
          // Follow the local ground plane; keep the soft patch short at a cliff or platform edge.
          const d=Math.min(8,Math.max(2,width*.12)),h=this.shadowP.z-.5;
          const up=this.contactUp.set(h-heightAt(this.terrain,u.x+d,u.y),h-heightAt(this.terrain,u.x,u.y+d),d).normalize();
          if(up.z<.65)continue;
          this.shadowQ.premultiply(this.contactTilt.setFromUnitVectors(Z,up));
        }
        this.shadows.setMatrixAt(n++, this.shadowM.compose(this.shadowP,this.shadowQ,this.shadowS));
      }
      this.shadows.count = !contact && lighting.shadowOn.value > 0.5 ? 0 : n;
      this.shadows.instanceMatrix.needsUpdate = true;
    }
    this.beams ||= [];
    this.beamMats ||= new Map();
    let k = 0;
    for (const bm of w.beams) {
      const a = bm.a,
        b2 = bm.b;
      if (a.dead || b2.dead) continue;
      const m = this.beams[k] || (this.beams[k] = new THREE.Mesh(this.boltGeo, this.boltMats.other));
      if (m.parent !== scene) scene.add(m);
      if (!this.beamMats.has(bm.color)) this.beamMats.set(bm.color, mat(bm.color));
      m.material = this.beamMats.get(bm.color);
      const az = a.aimZ !== undefined ? a.z + a.aimZ : a.z,
        bz = b2.aimZ !== undefined ? b2.z + b2.aimZ : b2.z;
      const dx = b2.x - a.x,
        dy = b2.y - a.y,
        dz = bz - az,
        len = Math.hypot(dx, dy, dz) || 1,
        j = () => (Math.random() - 0.5) * 2.5;
      m.position.set((a.x + b2.x) / 2 + j(), (a.y + b2.y) / 2 + j(), (az + bz) / 2 + j());
      m.scale.set(len, 0.35 + Math.random() * 0.5, 0.35 + Math.random() * 0.5);
      m.rotation.set(0, -Math.asin(Math.max(-1, Math.min(1, dz / len))), Math.atan2(dy, dx), 'ZYX');
      m.visible = true;
      k++;
    }
    for (; k < this.beams.length; k++) this.beams[k].visible = false;
    {
      const ui = this.ui,
        m = ui.mouse,
        dn = this.down,
        h = ui.hover,
        k = this.keys,
        sel = ui.selection.filter(s => !s.dead && !s.isPad && s.side === this.me),
        hu = h && m.inside && !ui.armed && !ui.placing ? this.unitAt(m.x, m.y) : null;
      (this.pointers ||= new Pointers(this.renderer.domElement)).set(
        tacticalPointer({
          land: true,
          turning: !!this.turnDrag,
          direct: this.direct ? (this.direct.members.some(m => w.directBears(m, this.direct.direct?.target)) ? 'in' : 'out') : null,
          box: dn && dn[2] === 0 && !ui.placing && !ui.armed && Math.hypot(m.x - dn[0], m.y - dn[1]) > 5,
          armed: ui.armed,
          placing: ui.placing,
          garrison: hu && ui.canLeave(hu) ? 'out' : hu && w.ally(hu.side, this.me) && ui.canEnter(hu) ? 'in' : null,
          hover: !h ? null : h.side === this.me ? 'own' : h.side >= 0 && !w.ally(h.side, this.me) ? 'enemy' : 'other',
          act: sel.length > 0,
          attack: sel.length > 0,
          force: !!(k && (k.has('ControlLeft') || k.has('ControlRight')))
        })
      );
    }
    {
      const q = this.direct,
        D = q && q.direct,
        out = (this.arcs ||= []);
      out.length = 0;
      if (D) for (const m of q.members) out.push(...w.directArcs(m, (this.arcOne ||= [])));
      (this.arcView ||= new ArcView(scene)).update(out, (x, y) => heightAt(this.terrain, x, y) + 2);
    }
    this.moveLayout(scene);
    {
      const ui = this.ui,
        g = ui.armed === 'orbital' && ui.mouse.inside ? this.groundAt(ui.mouse.x, ui.mouse.y) : null,
        F = db.faction(this.factions[this.me]);
      const B = F ? (this.orbitalBlob ||= new SelectionRings(scene, F, true, (x, y) => heightAt(this.terrain, x, y))) : null;
      if (B) {
        const b = B.batch(F.str('Bombardment_Shadow_Blob_Material_Name').trim().toUpperCase(), false, true);
        B.begin();
        if (b && g) {
          b.mesh.material.color.set(ui.orbitalWhy(g) ? 0xff0000 : 0x00ff00);
          b.add(g.x, g.y, heightAt(this.terrain, g.x, g.y) + 0.6, 2 * F.num('Bombardment_Blob_Size', 200), 0);
        }
        B.end();
      }
    }
    {
      const ui = this.ui,
        list = ui.placing ? ui.placeList || [ui.placing] : [],
        G = (this.ghosts ||= []);
      while (G.length > list.length) scene.remove(G.pop().holder);
      for (let i = 0; i < list.length; i++)
        if (!G[i] || G[i].type !== list[i]) {
          if (G[i]) scene.remove(G[i].holder);
          G[i] = this.landGhost(list[i], scene, !!ui.placeCustom);
        }
      const m = ui.mouse,
        g2 = list.length && (m.inside || ui.dragPlace) ? this.groundAt(m.x, m.y) : null;
      const dn = this.down,
        from = g2 && dn && dn[2] === 0 && list.length > 1 && Math.hypot(m.x - dn[0], m.y - dn[1]) > 5 ? this.groundAt(dn[0], dn[1]) : null;
      const at = g2 ? this.placeSlots(list, g2.x, g2.y, from) : null;
      if (!this.moveDragOn)
        showHand(list.length && !ui.dragPlace ? (at && this.placeSeq ? this.placeSeq.map(i => list[i]) : list) : null, m.x, m.y);
      G.forEach((gh, i) => {
        gh.holder.visible = !!at;
        if (!at) return;
        const p = at[i];
        gh.holder.position.set(p.x, p.y, heightAt(this.terrain, p.x, p.y));
        gh.holder.rotation.z = (this.placeFace ?? ui.placeTurn ?? 0) + Math.PI / 2;
        gh.mat.uniforms.tint.value.setHex(p.why ? 0xff5544 : 0x55ff77);
      });
    }
    this.domes ||= new Map();
    for (const u of w.units) {
      if (!u.dome) continue;
      if (u.holder && u.holder.children.length && u.dome.meshes === undefined) {
        const own = [];
        u.holder.updateMatrixWorld(true);
        u.holder.traverse(o => {
          const m = o.isMesh && o.material;
          if (!m || Array.isArray(m) || !m.userData.shield) return;
          const c = m.clone();
          for (const k of ['time', 'map', 'waveMap', 'distortMap']) c.uniforms[k] = m.uniforms[k];
          if (c.uniforms.steady) c.uniforms.steady.value = 1;
          c.userData = { ...m.userData };
          const d = new THREE.Mesh(o.geometry, c);
          d.matrixAutoUpdate = false;
          d.matrix.copy(o.matrixWorld);
          d.matrixWorld.copy(o.matrixWorld);
          d.renderOrder = 5;
          d.frustumCulled = false;
          d.visible = false;
          d.userData.src = o;
          scene.add(d);
          own.push(d);
        });
        u.dome.meshes = own.length ? own : null;
      }
      if (u.dome.meshes) {
        const on = !u.dead && !!u.dome.on;
        const c = u.dome.color.split(/[\s,]+/).map(Number);
        for (const o of u.dome.meshes) {
          o.visible = (on || !!this.warmDomes) && landContactVisible(w, this.me, u);
          (o.material.uniforms.tint || o.material.uniforms.shieldColor)?.value.setRGB(c[0] || 0.2, c[1] || 0.2, c[2] ?? 0.8);
          if (o.visible) {
            const s = o.userData.src;
            s.updateWorldMatrix(true, false);
            o.matrix.copy(s.matrixWorld);
            o.matrixWorld.copy(s.matrixWorld);
          }
        }
        continue;
      }
      let d = this.domes.get(u);
      if (!d) {
        const c = u.dome.color.split(/[\s,]+/).map(Number);
        d = new THREE.Mesh(
          new THREE.SphereGeometry(u.dome.r, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(c[0] || 0.2, c[1] || 0.2, c[2] ?? 0.8),
            transparent: true,
            opacity: 0.09,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide
          })
        );
        d.rotation.x = Math.PI / 2;
        d.position.set(u.x, u.y, u.z - 20);
        d.renderOrder = 5;
        scene.add(d);
        this.domes.set(u, d);
      }
      d.visible = !u.dead && (!!u.dome.on || !!this.warmDomes) && landContactVisible(w, this.me, u);
      if (d.userData.color !== u.dome.color) {
        d.userData.color = u.dome.color;
        const c = u.dome.color.split(/[\s,]+/).map(Number);
        d.material.color.setRGB(c[0] || 0.2, c[1] || 0.2, c[2] ?? 0.8);
      }
    }
    this.zoneGeo ||= new THREE.RingGeometry(0.985, 1, 64);
    this.zoneMat ||= new THREE.MeshBasicMaterial({ color: 0xffd421, transparent: true, opacity: 0.8, depthTest: false });
    k = 0;
    if (this.ui.placing && !this.ui.placeCustom)
      for (const p of w.points) {
        if (!(p.side >= 0 && w.ally(p.side, me)) || !p.reinforce) continue;
        const z = this.zones[k] || (this.zones[k] = new THREE.Mesh(this.zoneGeo, this.zoneMat));
        if (z.parent !== scene) scene.add(z);
        z.scale.setScalar(p.enable);
        z.position.set(p.x, p.y, p.z + 2);
        z.visible = true;
        z.renderOrder = 6;
        k++;
      }
    for (; k < this.zones.length; k++) this.zones[k].visible = false;
  }

  fogFade(dt) {
    const w = this.world,
      on = this.setup.fog !== false && !this.reveal && !this.tacticalCinematics?.on,
      k = 8,
      x = k * Math.min(dt, 0.1),
      e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    for (const u of w.units) {
      if (u.dead || u.inside || u.scriptHidden || !u.holder) continue;
      const want = !on || landContactVisible(w, this.me, u) ? 1 : 0;
      if (u.fogA === undefined) {
        u.fogA = want;
        u.fogV = 0;
      }
      if (u.fogA !== want) {
        const t = (u.fogV + k * (u.fogA - want)) * dt;
        u.fogA = want + (u.fogA - want + t) * e;
        u.fogV = (u.fogV - k * t) * e;
        if (Math.abs(u.fogA - want) < 1e-4) {
          u.fogA = want;
          u.fogV = 0;
        }
      }
      u.holder.visible = u.fogA > 0.025 && !u.netHidden;
      if (u.cloakFade || (u.fogA >= 1 && !u.fogFading)) continue;
      u.fogFading = u.fogA < 1;
      w.skin(u).fade = u.fogFading ? 1 - u.fogA : -1;
    }
  }

  garrisonPips(g, u, x, y) {
    const img = name => {
      const c = (this.pipImages ||= new Map());
      if (!c.has(name)) {
        const im = new Image();
        const url = iconUrl(name);
        if (url) im.src = url;
        c.set(name, im);
      }
      return c.get(name);
    };
    const c = this.ui.bar?.comp('garrison_slot_icon'),
      on = img(c?.val('Icon_Alternate_Texture_Name') || 'i_dialogue_radio_on.tga'),
      off = img(c?.val('Icon_Texture_Name') || 'i_dialogue_radio_off.tga');
    if (!off.complete || !off.naturalWidth) return;
    const k = (c ? c.num('Scale', 1) : 0.5) * Math.min(innerHeight / 768, innerWidth / 1024),
      pw = off.naturalWidth * k,
      ph = off.naturalHeight * k,
      used = usedOf(u),
      n = u.slots;
    let px = x - ((n - 1) * pw) / 2 - pw / 2;
    for (let i = 0; i < n; i++, px += pw) g.drawImage(i < used && on.naturalWidth ? on : off, px, y - ph, pw, ph);
  }

  drawBars() {
    const c = this.bars,
      w = this.world,
      me = this.me,
      cam = this.camera,
      p = this.proj || (this.proj = new THREE.Vector3());
    if (c.width !== innerWidth || c.height !== innerHeight) {
      c.width = innerWidth;
      c.height = innerHeight;
    }
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    if (this.endScreen) return;
    const at = (x, y, z) => {
      p.set(x, y, z).project(cam);
      return p.z < 1 ? [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight] : null;
    };
    if (this.previewGroundRoute) paintGroundRoute(g, this, at);
    if (this.firePreviewAim) paintFirePreview(this, g, at);
    if (w.tacticalDoctrine) paintLandDoctrine(this,g,at);
    if (this.extract) paintExtract(this, g, at);
    this.warGame?.paint(g, (x, y) => at(x, y, w.groundZ(x, y) + 6));
    if (this.defensePlan) drawDefense(g, this.defensePlan, this, at);
    const atlas = iconAtlas(),
      iz = Math.max(18, Math.round(24 * Math.min(innerHeight / 768, innerWidth / 1024)));
    const abilityMark = (q, x, y) => {
      if (!atlas || !q || q.side < 0 || !w.ally(q.side, me)) return;
      const a = shownAbility(q.abilities),
        name = a && abilityIconName(a.def.kind, a.def.icon),
        rect = name && iconCanvasRect(name);
      if (rect) g.drawImage(atlas, rect.x, rect.y, rect.w, rect.h, Math.round(x - iz / 2), Math.round(y - iz - 4), iz, iz);
    };
    const uiScale = Math.min(innerHeight / 768, innerWidth / 1024);
    const surfaceMark = (icon, x, y, wd) => {
      const rect = atlas && icon && iconCanvasRect(icon);
      if (!rect) return;
      const iw = Math.max(1, Math.round(rect.w * uiScale)),
        ih = Math.max(1, Math.round(rect.h * uiScale));
      g.drawImage(atlas, rect.x, rect.y, rect.w, rect.h, Math.round(x - wd / 2 - 1 - iw), Math.round(y + 1.5 - ih / 2), iw, ih);
    };
    const vitals = (x, y, width, frac, side, shield = null) => {
      const wd = width * prefs.barWidth, left = x - wd / 2;
      g.fillStyle = 'rgba(0,0,0,.7)';
      g.fillRect(left - 1, y - 1, wd + 2, shield === null ? 5 : 8);
      g.fillStyle = w.ally(side, me) ? (frac > 0.5 ? '#35e04a' : frac > 0.25 ? '#e0c435' : '#e04535') : '#e04535';
      g.fillRect(left, y, wd * frac, 3);
      if (shield !== null) {
        g.fillStyle = '#4aa8ff';
        g.fillRect(left, y + 4, wd * shield, 2);
      }
    };
    // The drawn badge owns the vitals for its subject; units without an
    // on-screen badge still get the existing standalone health display.
    const badges = this.drawHeroIcons(g, at);
    const teamBars = new Set();
    for (const u of w.units) {
      if (!markOnField(u, w, me)) continue;
      const tm = this.teamMark(u.squad);
      if (tm) {
        if (teamBars.has(u.squad)) continue;
        teamBars.add(u.squad);
        const f = u.squad.healthFrac, native = u.squad.selected || f < 1;
        const show = showUnitVitals(native, u.squad.selected || this.ui.hover === u.squad, f < 1);
        if (!native && !show) continue;
        const s = at(tm.x, tm.y, tm.z + tm.top * 2.2 + 8);
        if (!s) continue;
        const wd = 44;
        const badge = badges.get(u.squad) || (u.squad.members.length === 1 ? badges.get(u) : null);
        if (show && !badge?.vitals) vitals(s[0], s[1], wd, f, u.side);
        if (native) {
          surfaceMark(u.squad.members.find(m => !m.dead && m.surfaceIcon)?.surfaceIcon, s[0], s[1], show ? wd * prefs.barWidth : wd);
          abilityMark(u.squad, badge?.x ?? s[0], badge?.abilityY ?? s[1]);
        }
        continue;
      }
      const pips = u.slots > 0 && (u.squad.selected || this.ui.hover === u.squad);
      const damaged = !(u.health >= u.maxHealth && u.shield >= u.maxShield), native = u.squad.selected || damaged;
      const show = showUnitVitals(native, u.squad.selected || this.ui.hover === u.squad, damaged);
      if (!pips && !native && !show) continue;
      const s = at(u.x, u.y, u.z + u.aimZ * 2.2 + 4);
      if (!s) continue;
      if (pips) this.garrisonPips(g, u, s[0], s[1] - 2);
      const wd = landBarWidth(u);
      const badge = badges.get(u) || badges.get(u.squad);
      if (show && !badge?.vitals) vitals(s[0], s[1], wd, Math.max(0, u.health / u.maxHealth), u.side,
        u.maxShield && prefs.barShields ? Math.max(0, u.shield / u.maxShield) : null);
      if (native) {
        surfaceMark(u.surfaceIcon, s[0], s[1], show ? wd * prefs.barWidth : wd);
        if (u.squad.members.find(m => !m.dead && !m.inside) === u) abilityMark(u.squad, badge?.x ?? s[0], badge?.abilityY ?? s[1]);
      }
    }
    const universalLand = (this.universalCommandCues ??= !!document.querySelector('meta[name="swr-universal"], meta[name="swr-universal-playset"]'));
    if (universalLand && prefs.landCommandCues && !this.setup.net && !this.setup.campaign && !this.setup.instant && !this.setup.attract &&
      !this.setup.spectate && !this.shooter && !this.direct && !this.track?.on && !this.controlsLocked) {
      const cues = (this.landCommandCues ||= new LandCommandCues());
      if (!Number.isFinite(cues.at) || w.time < cues.at - 1 || w.time >= cues.at) {
        cues.at = w.time + 0.2;
        cues.update(this);
      }
      cues.draw(g, at, this, heightAt);
    }
    const hv = this.ui.hover,
      lead = hv && hv.members && hv.members.find(m => !m.dead);
    if (this.lock && lead && hv.side >= 0 && hv.side !== me && lead.seen !== false) {
      const s = at(lead.x, lead.y, lead.z + (lead.aimZ || 6) * 2.2 + 16),
        pl = this.netPlayer(hv.side);
      if (s && pl && pl.name) {
        g.font = 'bold 12px "Segoe UI", sans-serif';
        g.textAlign = 'center';
        const tw = g.measureText(pl.name).width,
          col = w.ally(hv.side, me) ? '#35e04a' : '#e04535';
        g.fillStyle = 'rgba(0,0,0,0.7)';
        g.fillRect(s[0] - tw / 2 - 4, s[1] - 12, tw + 8, 16);
        g.fillStyle = col;
        g.fillText(pl.name, s[0], s[1]);
      }
    }
    const bar = (x, y, z, f, col) => {
      const s = at(x, y, z);
      if (!s) return;
      g.fillStyle = 'rgba(0,0,0,.75)';
      g.fillRect(s[0] - 41, s[1] - 1, 82, 8);
      g.fillStyle = col;
      g.fillRect(s[0] - 40, s[1], 80 * f, 6);
    };
    if (globalThis.showCaptureBars)
      for (const pt of w.points)
        if (pt.taker !== -1)
          bar(pt.x, pt.y, pt.z + 60, pt.progress, (pt.taker >= 0 ? w.ally(pt.taker, me) : !w.ally(pt.side, me)) ? '#35e04a' : '#e04535');
    for (const s of w.sites)
      if (s.building) bar(s.x, s.y, s.z + 40, 1 - s.building.left / s.building.total, w.ally(s.building.side, me) ? '#ffd421' : '#e08a35');
    if (this.pings && this.pings.length) {
      let n = 0;
      for (const pg of this.pings) {
        pg.t += 0.016;
        if (pg.t > 0.6) continue;
        const s2 = at(pg.x, pg.y, heightAt(this.terrain, pg.x, pg.y) + 1);
        if (s2) {
          g.strokeStyle = pg.color;
          g.globalAlpha = 1 - pg.t / 0.6;
          g.lineWidth = 2;
          g.beginPath();
          g.ellipse(s2[0], s2[1], 8 + pg.t * 40, (8 + pg.t * 40) * 0.6, 0, 0, 6.283);
          g.stroke();
        }
        this.pings[n++] = pg;
      }
      this.pings.length = n;
      g.globalAlpha = 1;
    }
    if (this.floats && this.floats.length) {
      const now = performance.now();
      let n = 0;
      g.font = 'bold 13px "Segoe UI", sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#ffe27a';
      for (const t of this.floats) {
        const age = (now - t.at) / 1000;
        if (age > 1.6) continue;
        const s2 = at(t.x, t.y, t.z);
        if (s2) {
          g.globalAlpha = 1 - age / 1.6;
          g.fillText(t.text, s2[0], s2[1] - 20 - age * 22);
        }
        this.floats[n++] = t;
      }
      this.floats.length = n;
      g.globalAlpha = 1;
    }
    const dn = this.down,
      m = this.ui.mouse;
    if (dn && dn[2] === 0 && !this.ui.placing && !this.ui.armed && Math.hypot(m.x - dn[0], m.y - dn[1]) > 5) {
      const tone = (this.boxTone ||= selectionBoxColors(this.factions?.[this.me]));
      g.strokeStyle = tone.stroke;
      g.lineWidth = 3;
      g.fillStyle = tone.fill;
      g.fillRect(dn[0], dn[1], m.x - dn[0], m.y - dn[1]);
      g.strokeRect(dn[0] + 0.5, dn[1] + 0.5, m.x - dn[0], m.y - dn[1]);
    }
  }

  drawHeroIcons(g, at) {
    const w = this.world,
      me = this.me,
      hits = (this.iconHits ||= []),
      atlas = iconAtlas();
    hits.length = 0;
    const shown = (this.shownUnitBadges ||= new Map());
    shown.clear();
    const modern = remasteredUnitBadges();
    // The Battle line deck opts into the square class marker; the Compact deck
    // and the original Mod interface keep the portrait badge.
    const line = modern && battleLineMarkers(this.ui?.bar);
    const badges = modern ? (this.unitBadges ||= new BattleUnitBadges(this.portraitPrep, true)) : null;
    const size = Math.max(22, Math.round(28 * Math.min(innerHeight / 768, innerWidth / 1024))),
      step = size + 2;
    const heroes = (this.heroTypes ||= new Map());
    const heroOf = u => {
      let r = heroes.get(u.type);
      if (r === undefined) {
        const t = u.type;
        heroes.set(t, (r = !!t && (t.bool('Is_Named_Hero') || t.bool('Is_Generic_Hero'))));
      }
      return r;
    };
    const groups = (this.iconGroups ||= new Map());
    groups.clear();
    const all = globalThis.showAllLandUnitIcons !== false && !this.shooter,
      icons = (this.unitIconRects ||= new Map()),
      done = (this.iconSquads ||= new Set());
    const iconOf = t => {
      let r = icons.get(t);
      if (r === undefined) {
        const name = t && iconNameFor(t);
        icons.set(t, (r = (atlas && name && visibleIconRect(name)) || null));
      }
      return r;
    };
    done.clear();
    const add = (host, e) => {
      let list = groups.get(host);
      if (!list) groups.set(host, (list = []));
      list.push(e);
    };
    for (const u of w.units) {
      if (u.dead || u.seen === false || u.scriptHidden || u.netHidden || u.cinematicTransport) continue;
      if (!w.ally(u.side, me) && w.viewFogged(u.x, u.y)) continue;
      if (heroOf(u)) {
        add(u.inside && !u.inside.away ? u.inside : u.squad && u.squad.members.length > 1 ? u.squad : u, { u, rect: iconOf(u.type) });
        continue;
      }
      const q = u.squad;
      if (!all || u.side < 0 || u.structure || u.inside || !q || done.has(q)) continue;
      done.add(q);
      if (q.spot || q.members.some(heroOf)) continue;
      const own = iconOf(q.type) || iconOf(u.type);
      const grouped = q.members.length > 1;
      add(grouped ? q : u, { u, type: q.type || u.type, rect: own, aggregate: grouped });
    }
    for (const [host, list] of groups) {
      let x = 0,
        y = 0,
        z = 0,
        n = 0,
        top = 0;
      if (host.members) {
        for (const m of host.members)
          if (markOnField(m, w, me)) {
            x += m.x;
            y += m.y;
            z += m.z;
            n++;
            top = Math.max(top, m.aimZ || 0);
          }
        if (!n) continue;
        x /= n;
        y /= n;
        z /= n;
      } else {
        x = host.x;
        y = host.y;
        z = host.z;
        top = host.aimZ || 0;
      }
      const s = at(x, y, z + top * 2.2 + 4);
      if (!s || s[0] < -size || s[0] > innerWidth + size || s[1] < -size || s[1] > innerHeight + size * 2) continue;
      list.forEach(({ u, type = u.type, rect, aggregate }, i) => {
        const cx = s[0] - ((list.length - 1) * step) / 2 + i * step,
          cy = s[1] - size / 2 - 8;
        const selected = !!u.squad?.selected && u.side === me,
          enemy = !w.ally(u.side, me),
          focus = u.squad?.selected || this.ui.hover === u.squad || (host.squad && this.ui.hover === host.squad);
        const health = Math.max(0, Math.min(1, aggregate ? u.squad.healthFrac : u.health / u.maxHealth));
        const subject = aggregate ? u.squad : u;
        const maxShield = subject.maxShield;
        const shield = maxShield > 0 ? Math.max(0, subject.shield / maxShield) : null;
        const width = Math.min(size * prefs.barWidth, list.length > 1 ? step - 2 : Infinity);
        let painted;
        if (modern) {
          const color = w.colors[u.side];
          painted = badges.paint(g, {
            type, body: u.type, faction: u.side >= 0 ? db.faction(w.factions[u.side]) : null,
            x: cx, y: cy, size, color: color ? `#${color.getHexString()}` : '#a7b8c9',
            selected, focus, atlas, rect, health, shield, width, compact: line
          });
        } else {
          const ix = Math.round(cx - size / 2), iy = Math.round(cy - size / 2);
          g.fillStyle = 'rgba(4,10,20,0.55)';
          g.fillRect(ix, iy, size, size);
          if (rect) g.drawImage(atlas, rect.x, rect.y, rect.w, rect.h, ix, iy, size, size);
          else g.drawImage(fallbackPortrait(type), ix, iy, size, size);
          paintPortraitBadge(g, type, ix, iy, size);
          g.strokeStyle = selected ? '#ffd421' : enemy ? '#ff4d3d' : '#35e04a';
          g.lineWidth = selected ? 2.5 : 1.75;
          g.beginPath();
          g.roundRect(ix - 0.5, iy - 0.5, size + 1, size + 1, 3.5);
          g.stroke();
          painted = showUnitVitals(true, focus, health < 1 || (shield != null && shield < 1));
          if (painted) {
            const left = ix + (size - width) / 2, barY = iy + size + 3, shields = shield != null && prefs.barShields;
            g.fillStyle = 'rgba(0,0,0,.7)';
            g.fillRect(left - 1, barY - 1, width + 2, shields ? 8 : 5);
            g.fillStyle = enemy ? '#e04535' : health > 0.5 ? '#35e04a' : health > 0.25 ? '#e0c435' : '#e04535';
            g.fillRect(left, barY, width * health, 3);
            if (shields) {
              g.fillStyle = '#4aa8ff';
              g.fillRect(left, barY + 4, width * shield, 2);
            }
          }
        }
        if (!u.inside) shown.set(subject, { vitals: painted, x: cx, abilityY: modern ? unitBadgeTop(cy, size, line) : s[1] });
        hits.push({ x: cx, y: cy, r: size / 2 + 2, u: u.inside && !u.inside.away ? u.inside : u });
      });
    }
    return shown;
  }
}
