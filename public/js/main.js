import { viewOptions as viewPrefs } from './game/viewpreferences.js';
import { battleMessage } from './game/battlemessages.js';
import { tacticalIntro } from './game/tacticalintro.js';
import { TacticalMarker } from './game/tacticalobjects.js';
import { initCursorLock } from './cursorlock.js';
import { initSoftCursor } from './softcursor.js';
import { discordSetting, setDiscord, initDiscord } from './discordpresence.js';
import { inApp, topFrame } from './platform.js';
import { colorizes } from './game/teamcolor.js';
import { applySetupLiveries, slotLivery } from './game/liverytransport.js';
import { setTacticalRules, setSkirmishRules } from './game/tacticalrules.js';
import { linkedParent, authoredMapOwner, ensureMissionPlayers, reportLinkedVictory } from './game/linktactical.js';
import { StoryFlags } from './game/storyflags.js';
import { missionAudio } from './game/tacticalmission.js';
import { mpBattleParent } from './game/galacticmpbattle.js';
import { startGalaxyFrame, galaxyFrameSetup } from './game/mpgalaxyframe.js';
import { restoreFullscreen } from './pointertrap.js';
import { warnSlowGpu } from './gpucheck.js';
import './touch.js';
import * as THREE from 'three';
import { prepareDetachments } from './game/skirmishdetachments.js';
import { prepareBattlePortraits } from './game/tactical-portrait.js';
import { db, loadGameData, skirmishStation, skirmishFactions, autoColors, switchLanguage } from './gamedata.js';
import { findFiles, fetchText, fromInstall, pendingFiles } from './vfs.js';
import { gfx, storeGfx, pixelRatio, frameCap, menuFrameCap, FrameGate } from './gfx.js';
import { endorPreview,yavinPreview,tatooinePreview,hothPreview,geonosisPreview,nabooPreview,utapauPreview,dantooinePreview,landPreview,wreckBattle } from './endor-preview.js';
import { loadMap, loadMapHeader, startEnvironment, skirmishMaps, mapTitle } from './ted.js';
import { wreckType, stepBoarding } from './game/derelicttactical.js';
import { hasStationOrder, tickStationOrder, supportHUD } from './game/stationsupport.js';
import { recoveryHUD } from './game/derelicthud.js';
import { tendReliefYard, yardType } from './game/relief-operation.js';
import { arrivalSeat, coopReserve } from './game/coop-arrival.js';
import { CoopPlan } from './game/coop-battle-plan.js';
import { commanderStyles } from './game/commander-style.js';
import { SpaceRelays } from './game/space-relays.js';
import { FightingRetreatPanel } from './game/fighting-retreat.js';
import { Holdout, holdoutTypes, readHoldoutRules } from './game/holdout-mission.js';
import { preloadModels, getModelData, buildModel, resetLighting, prebuildModel, dropPrebuilt } from './model.js';
import { loadALA, animName } from './ala.js';
import { loadIcons, iconUrl } from './icons.js';
import { loadRoleAtlas } from './game/polishedroleart.js';
import { Audio } from './audio.js';
import { Renderer, loadBlobMaterials } from './game/render.js';
import { calibratedOrbit, wantsSpaceLook } from './gpu/renderer-stack.js';
import { orbitalNeighborhood } from './game/orbit-neighborhood.js';
import { loadTacticalCamera, loadTacticalCameraData } from './game/tacticalcameradata.js';
import { World, Player, Team, modelsForType, factionArtTypes, buildListFor, isUpgradeType, resetEntityIds, isBuildPadType } from './game/sim.js';
import { UnitPoses } from './game/unitposes.js';
import { benchFleet } from './game/benchfleet.js';
import { seedSim, simSeed } from './game/simrandom.js';
import { startUnitNames } from './game/unitnames.js';
import { Lockstep, TURN, CHAT_MAX, chatText } from './game/netgame.js';
import { toggleTacticalPause, showPauseView, mountPauseView } from './game/pauseview.js';
import { ticker, NetSession } from './net.js';
import { installDelayedWatch } from './game/delayed-watch.js';
import { replayDesk } from './game/replay-desk.js';
import { reclaimSupport, supportReclaim } from './game/support-reclaim.js';
import { coopUnits } from './game/coop-units.js';
import { execute } from './game/commands.js';
import { SkirmishAI } from './game/ai.js';
import { loadSpaceBrain } from './game/spacebrain.js';
import { SpaceGoals } from './game/spacegoals.js';
import { ScriptHost } from './game/scripts.js';
import { aiFreeStore, aiPlayerType, difficultyAdjustment } from './game/landbrain.js';
import { UI } from './game/ui.js';
import { Pointers } from './game/pointers.js';
import { installInterfaceTips } from './game/interface-tips.js';
import { expansion } from './edition.js';
import { spaceShowcaseEnabled } from './game/space-showcase.js';
import { supportApplies } from './game/tactical-support.js';
import { readPractice, practiceRange } from './game/practice-range.js';
import { readWarGame, scenarioFleets, waves } from './game/war-game-rules.js';
import { SpaceWarGame } from './game/war-game.js';
import { ShipyardRace } from './game/shipyard-race.js';
import { shieldbreakerSpace, spaceShieldbreaker, spaceShieldStep } from './game/shieldbreaker.js';
import { ConvoyRun, CONVOY_TRANSPORT, convoyEligible } from './game/convoy-run.js';
import { FighterScreenDrill, DRILL_TYPES } from './game/fighter-screen-drill.js';
import { loadHudAssets } from './game/hud.js';
import { loadGameFonts } from './fonts.js';
import { diag } from './diag.js';
import './aidebug.js';
import { BenchOverlay } from './benchoverlay.js';
import { texturesReady, eachTextureReady, loadTexture, textureBytes, dxtSupported, releaseKeptPictures } from './dds.js';
import { loadParticles } from './particles.js';
import { Advisor } from './game/advisor.js';
import { loadContent } from './content.js';
import { setLiveryProfile } from './game/liveries.js';
import { FrontEnd, titlePreviews } from './game/frontend.js';
import { lastConquest, recentCampaign, modeSaves, isLoadMode } from './game/modesaves.js';
import { InstantBattle, placeInstantBattle, shipsOf, leftOutOfInstant } from './game/instantbattle.js';
import { authoredBattle, stagePlanetSkirmish } from './game/planetbattle.js';
import { openInstantBattle as buildInstantBattle } from './game/instantmenu.js';
import { openSandbox, sandboxSetup } from './game/sandboxmenu.js';
import { Sandbox, spaceSandboxWorld } from './game/sandbox.js';
import { isDynamic, dynamicMaps, warmDynamicMaps, dynamicMapStation } from './game/dynamicmap.js';
import { showSummary } from './game/summary.js';
import { showLoadScreen, endLoadScreen, activeLoadScreen, loadProgress } from './game/loadscreen.js';
import { LandGame } from './game/landgame.js';
import { SpaceShooter, spaceShooterWanted, spaceCfg, saveSpaceCfg } from './game/spaceshooter.js';
import { SpaceNet } from './game/spacenet.js';
import { GalacticGame } from './game/galactic.js';
import { startServiceWorker, assetsAvailable } from './pack.js';
import { ensureCurrentBuild } from './update.js';
import { showSplash, hideSplash, showMessage, splashProgress, whileLoading } from './splash.js';
import { Cinematic } from './game/cinematic.js';
import { TacticalMovies } from './game/tacticalmovies.js';
import { loadPrioritySets } from './game/priorities.js';
import { loadDialogs, openDialog } from './game/dialogs.js';
import { Menus } from './game/menus.js';
import { openLobby as buildLobby } from './game/lobby.js';
import { openMultiplayer as buildMultiplayer, openPlaylist, mountedRotation } from './game/multiplayer.js';
import { offerDesktopApp } from './appinvite.js';
import { BUILD } from './build.js';
import { openingView } from './game/opening-camera.js';
import {
  snapshot,
  snapshotNow,
  restore,
  restoreView,
  restoreSpaceCampaign,
  validate,
  listSaves,
  putSave,
  getSave,
  deleteSave,
  downloadSave,
  importSaveFile
} from './game/savegame.js';
import { watchForResume, pendingResume, forgetResume } from './game/resume.js';
import { restoreBattleScripts, SCRIPTS_LOST_WARNING } from './game/tacticalsave.js';
import { orderMove } from './game/orders.js';
import { placeSpecialWeapons, placeCampaignSpecialWeapons, specialWeaponSource } from './game/superweapon.js';
import { placeCampaignBattle, campaignIntro, giveEntryMarkersToAttacker } from './game/campaignbattle.js';
import { storyTypes, scriptTypes } from './game/storyart.js';
import { checkRetreat, openRetreatDialog } from './game/tacticalautoresolve.js';
import { tacticalSpeed } from './game/galacticspeed.js';
import { showRetreatLine } from './game/retreat.js';
import { spaceRetreat, startCinematicRetreat, stepCinematicJumps, autoResolveBattle, campaignCheck, campaignVictoryStep, tacticalCredits } from './game/spacecampaign.js';
import { installTacticalBattle, superweaponMusic } from './game/tacticalbattle.js';
import { superweaponShot } from './game/tacticalsuperweaponcamera.js';
import { TacticalStoryHost } from './game/tacticalstory.js';
import { installCampaignStoryView, addStoryGoal, mergeStoryGoals } from './game/spacecampaignview.js';
import { stepTacticalSpeech, releaseTacticalSpeech } from './game/tacticalspeech.js';
import { isSuperweaponTarget, isTacticalSuperweapon, superweaponClipNames } from './game/tacticalsuperweapon.js';
import { TacticalSuperweaponHUD } from './game/tacticalsuperweaponhud.js';
import { tacticalAnnouncement } from './game/tacticalvictory.js';
import { loadBlackMarket } from './game/blackmarket.js';
import { giveFreeUpgrades } from './game/planetabilities.js';
import { stageStart, unstash, setInPlace, toMainMenu } from './game/transit.js';
import { captureReplay, downloadReplay } from './game/replay.js';
import { TacticalCinematics } from './game/tacticalcinematics.js';
import { usesBattleDestruction } from './game/rapier-runtime.js';
import { wantsRamming } from './game/ram-impacts.js';
import { motionRule, installBattlePhysics } from './game/battle-physics.js';
import { stepDualFlash, tutorialFx, tutorialReward } from './game/tutorialrewards.js';
import { openRetryDialog } from './game/retrydialog.js';
import { PALETTE as SLOT_COLORS, MAX_SLOTS } from './game/slotrows.js';
import { leaveTo, guardLeaving } from './leaveguard.js';
import { Beacons, beaconType } from './game/beacons.js';
import { SpectatorView } from './game/spectator.js';
import { switchTarget } from './game/switchsides.js';
import { restoreWindowSize } from './windowsize.js';
import { EXTRA_FX_TIP, extraFxSetting, setExtraFx } from './game/extrafx.js';
import { guardNativeUI } from './nativeui.js';
const AI_STEP_MS = 4,
  AI_STEP_WORK = 80;

guardLeaving();
guardNativeUI();

const $ = id => document.getElementById(id);
const openLobby = args => whileLoading('staging', 'Skirmish setup', () => buildLobby(args));
const openInstantBattle = args => whileLoading('staging', 'Instant battle', () => buildInstantBattle(args));
const openMultiplayer = args => whileLoading('network', 'Multiplayer lobby', () => buildMultiplayer(args));
const DEG = Math.PI / 180;
const _modelTurn = new THREE.Matrix4().makeRotationZ(Math.PI / 2),
  _modelTurnQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
const _tiltM = new THREE.Matrix4(),
  _tiltE = new THREE.Euler();
function tiltAsAuthored(u, o) {
  if (Math.abs(o.rot[0]) + Math.abs(o.rot[1]) <= 0.01) return;
  _tiltM.makeRotationFromEuler(_tiltE.set(o.rot[0] * DEG, o.rot[1] * DEG, o.rot[2] * DEG, 'ZYX')).multiply(_modelTurn);
  _tiltE.setFromRotationMatrix(_tiltM, 'ZXY');
  u.heading = _tiltE.z - Math.PI / 2;
  u.pitch = -_tiltE.x;
  u.roll = _tiltE.y;
}
const FACTIONS = [];
const ATTRACT_AI_PLAYERS = [
  [0, 'BasicRebel'],
  [6, 'AI_Player_Underworld']
];
const audio = new Audio();
let spareRenderer = null;

let pristine = null;
const menuTexts = ['menuTitle', 'menuBody', 'resumeBtn'];
function notePage() {
  pristine ||= { body: new Set(document.body.children), hud: $('hud').cloneNode(true), menu: menuTexts.map(id => $(id).innerHTML) };
}
const hudButtons = () => {
  $('menuBtn').onclick = () => window.game?.toggleMenu();
};
function resetPage() {
  audio.reset();
  resetLighting();
  if (!pristine) return;
  for (const el of [...document.body.children]) if (!pristine.body.has(el) && !el.hasAttribute('data-page')) el.remove();
  const hud = $('hud'),
    fresh = pristine.hud.cloneNode(true);
  hud.replaceWith(fresh);
  pristine.body.delete(hud);
  pristine.body.add(fresh);
  hudButtons();
  menuTexts.forEach((id, i) => {
    $(id).innerHTML = pristine.menu[i];
  });
  $('view').replaceChildren();
  for (const id of ['menu', 'lobby']) $(id).classList.add('hidden');
  document.body.classList.remove('attract', 'cinematic', 'commandbar-hidden', 'hud-hidden', 'shooter-on', 'space-shooter-on', 'ss-fly', 'letterboxed', 'original-hud', 'track-cam');
  document.documentElement.style.removeProperty('--letterbox');
}
function endGame(next) {
  const g = window.game;
  if (g) {
    try {
      g.dispose(!['land', 'galactic', 'multiplayer'].includes(next));
    } catch (e) {
      console.warn('ending the game', e);
    }
    for (const part of [g.tacticalMovies, g.tutorialFx, g.sandbox]) {
      try {
        part?.dispose?.();
      } catch (e) {
        console.warn('ending the game', e);
      }
    }
    for (const dlg of [g.summary, g.campaignScore, g.tutorialDialog]) {
      try {
        dlg?.close?.();
      } catch {}
    }
  }
  window.game = null;
  releaseKeptPictures();
  resetPage();
}

const STAGES = {
  'Loading map': [0, 0.05],
  'Loading models': [0.05, 0.21],
  'Preparing effects and shaders': [0.21, 0.44],
  'Loading ships': [0.44, 0.97],
  'Preparing the battle': [0.97, 0.98]
};

function mark(stage) {
  const log = (window.loadLog ||= []);
  if (log.at(-1)?.[1] !== stage) log.push([Math.round(performance.now()), stage]);
}

function watchBoot(done) {
  const STALL = 20000;
  let seen = 0,
    since = performance.now(),
    told = false;
  const timer = setInterval(() => {
    const log = window.loadLog || [];
    if (log.length !== seen) {
      seen = log.length;
      since = performance.now();
      told = false;
      return;
    }
    if (told || performance.now() - since < STALL) return;
    told = true;
    console.warn(`Loading has not moved for ${Math.round((performance.now() - since) / 1000)} s, waiting on: ${log.at(-1)?.[1] || 'start'}`, {
      files: pendingFiles(),
      serviceWorker: !!navigator.serviceWorker?.controller,
      log: log.slice(-8)
    });
  }, 2000);
  done.finally(() => clearInterval(timer));
}

function progress(text, frac) {
  mark(String(text).replace(/\s*\(\d+\/\d+\)$/, ''));
  splashProgress(text, frac);
  $('loadText').textContent = text;
  if (frac !== undefined) $('loadBar').style.width = Math.round(frac * 100) + '%';
  const screen = activeLoadScreen();
  if (screen) {
    const st = screen.staged && Object.entries(STAGES).find(([k]) => text.startsWith(k));
    const begun = st && st[0] !== screen.stageNow && frac === 1;
    if (st) screen.stageNow = st[0];
    if (st) loadProgress(st[1][0] + (st[1][1] - st[1][0]) * (begun ? 0 : (frac ?? 0)));
    else if (!screen.staged && frac !== undefined) loadProgress(frac);
  }
}

function choices(el, options, initial, onPick) {
  let current = initial;
  for (const [value, label] of options) {
    const b = document.createElement('button');
    b.textContent = label;
    b.classList.toggle('on', value === current);
    b.onclick = () => {
      current = value;
      for (const c of el.children) c.classList.toggle('on', c === b);
      onPick?.(value);
    };
    el.appendChild(b);
  }
  return () => current;
}

const BENCH_SECONDS = 60;
const TICK = 1 / 30;
const PREBUILD_SECONDS = 60;
const WARM_BATCH = 48;

const mapRoleName = o => (o.role ? `TEAM_${String(o.team).padStart(2, '0')}_${o.role}` : o.type.name.toUpperCase());
const omitInstantObject = (o, name = mapRoleName(o)) => /^TEAM_\d\d_/.test(name) || leftOutOfInstant(o.type);

class Game {
  constructor(setup) {
    this.setup = setup;
    this.audio = audio;
    this.paused = false;
    this.replayTakeoverWaiting = !!setup.replay?.takeover;
    this.speed = setup.net || setup.benchmark || setup.attract ? 1 : tacticalSpeed();
    this.over = false;
    this.last = performance.now();
    this.frame = this.frame.bind(this);
  }

  async start() {
    $('lobby').classList.add('hidden');
    const briefing = this.setup.attract ? null : showLoadScreen({ setup: this.setup, land: false, staged: true });
    try {
      await this.loadBattle(briefing);
    } catch (error) {
      briefing?.close();
      throw error;
    } finally {
      // Until a ready mirror takes ownership, a failed map/renderer start must
      // not leave a speculative worker or its VFS helper alive.
      this.pendingSim?.worker.terminate();
      this.pendingSim = null;
    }
  }

  async loadBattle(briefing) {
    await prepareDetachments(this.setup);
    const warStock = document.querySelector('meta[name="swr-still-scope"]')?.content === 'stock:stock';
    this.warSpec = readWarGame(this.setup, { stock: warStock, foc: expansion() });
    if (this.setup.warGame && !this.warSpec) throw Error('This War Game requires its stock Forces of Corruption battlefield and roster.');
    if (this.warSpec) this.noSave = true;
    const { mapFile, credits, popCap, teamFactions } = this.setup;
    progress('Loading map', 0);
    // The shared command bar is independent of the TED and the final seat.
    const readingMap = loadMap(mapFile, { teams: teamFactions.length, instant: !!this.setup.instant, packed: this.setup.dynamicMap });
    void loadHudAssets().catch(() => {});
    const map = await readingMap;
    stagePlanetSkirmish(map, this.setup);
    ensureMissionPlayers(this.setup, map);
    applySetupLiveries(this.setup);
    startEnvironment(map, this.setup);
    audio.useAudioMode('Space');
    this.map = map;
    Game.loading = this;
    briefing?.setMap(map);

    const query = new URLSearchParams(location.search), warm = !query.has('nowarm');
    this.convoyRun = !!this.setup.convoyRun && convoyEligible(this.setup, {
      foc: expansion(), stock: document.querySelector('meta[name="swr-still-scope"]')?.content === 'stock:stock'
    });
    this.scoutCounters = !!this.setup.scoutCounters && !this.convoyRun && convoyEligible(this.setup, {
      foc: expansion(), stock: document.querySelector('meta[name="swr-still-scope"]')?.content === 'stock:stock'
    });
    const seat = this.setup.players.find(p => p.human);
    this.fighterDrill = !!this.setup.fighterDrill && !this.convoyRun && !this.scoutCounters && !!seat &&
      (seat.skirmishFaction || teamFactions[seat.team])?.toUpperCase() === 'REBEL' && convoyEligible(this.setup, {
        foc: expansion(), stock: document.querySelector('meta[name="swr-still-scope"]')?.content === 'stock:stock'
      });
    const optIn = !this.convoyRun && !this.scoutCounters && !this.fighterDrill && convoyEligible(this.setup, {
      foc: expansion(), stock: document.querySelector('meta[name="swr-still-scope"]')?.content === 'stock:stock'
    });
    this.spaceRelays = optIn && this.setup.spaceRelays === true;
    this.raceOn = optIn && !this.spaceRelays && this.setup.preBuilt !== false && this.setup.shipyardRace === true;
    this.practiceConfig = optIn && !this.raceOn && !this.spaceRelays ? readPractice(this.setup) : null;
    if (this.practiceConfig) this.setup.seed ??= 0x52aa633;
    this.holdoutRules = optIn && !this.raceOn && !this.practiceConfig && !this.spaceRelays && this.setup.preBuilt !== false ? readHoldoutRules(this.setup.holdout) : null;
    this.commanderStyle = optIn && !this.raceOn && !this.practiceConfig && !this.spaceRelays && !this.holdoutRules && commanderStyles.slice(1).includes(this.setup.commanderStyle) ? this.setup.commanderStyle : null;
    const stock = document.querySelector('meta[name="swr-still-scope"]')?.content === 'stock:stock';
    this.shieldOn = shieldbreakerSpace(this.setup, stock);
    this.screenOn = stock && this.setup.pointDefense === true && supportApplies(this.setup, stock, 'space');
    this.doctrineOn = optIn && !this.spaceRelays && !this.raceOn && !this.setup.practiceRange && !this.shieldOn &&
      this.setup.tacticalDoctrine === true && supportApplies(this.setup,stock,'space');
    if (this.shieldOn || this.screenOn || this.doctrineOn) this.noSave = true;
    this.reserveSupport = this.setup.net ? arrivalSeat(this.setup) : null;
    if (this.convoyRun || this.scoutCounters || this.fighterDrill || this.commanderStyle || this.holdoutRules || this.spaceRelays || this.practiceConfig || this.raceOn || this.reserveSupport !== null) this.noSave = true;
    // Space Battlefront battles are page-owned, so the merged worker (and its mirror handoff) stays off for them.
    this.workerMode = this.wantsWorker() && !spaceShooterWanted(this.setup);
    const Mirror = this.workerMode && (await import('./game/spacemirror.js')).SpaceMirror;
    if (Mirror) this.pendingSim = Mirror.prepare(!query.has('noscripts'));
    const scriptInputs = !this.warSpec && !this.workerMode && !query.has('noscripts') && ScriptHost.prepare().catch(() => null);
    const stationType = (f, marker = null) => skirmishStation(f, marker) || (!marker && isDynamic(mapFile) ? dynamicMapStation(f, map) : null);
    const factions = (this.artFactions = [...new Set([...teamFactions, ...this.setup.players.map(p => p.skirmishFaction).filter(Boolean)])]);
    const names = (this.artNames = new Set()),
      seen = (this.artSeen = new Set()),
      later = [];
    const instant = this.setup.instant,
      bare = instant || this.setup.sandbox;
    if (this.convoyRun) modelsForType(db.type(CONVOY_TRANSPORT), factions, names, seen, null);
    if (this.fighterDrill) for (const type of DRILL_TYPES) modelsForType(db.type(type), factions, names, seen, null);
    if (this.practiceConfig) for (const type of this.practiceConfig.ships) modelsForType(db.type(type), factions, names, seen, null);
    if (this.warSpec) {
      const roster = scenarioFleets(this.warSpec);
      if (this.warSpec.kind === 'endurance') roster.push(...waves);
      for (const type of new Set(roster.flat())) modelsForType(db.type(type), factions, names, seen, null);
    }
    if (this.shieldOn) modelsForType(db.type('Calamari_Cruiser'), factions, names, seen, null);
    if (this.holdoutRules) for (const type of Object.values(holdoutTypes)) modelsForType(db.type(type), factions, names, seen, null);
    if (instant)
      for (const army of instant.armies || [])
        for (const n of army || []) for (const t of shipsOf(db.type(n))) modelsForType(t, factions, names, seen, null);
    if (!this.setup.attract && !this.setup.campaign && !bare)
      for (const f of factions) modelsForType(stationType(f), factions, names, seen, later);
    const cb = this.setup.campaign;
    if (cb)
      for (const n of [
        cb.defender.station,
        ...(cb.recovery ? [wreckType] : []),
        ...(cb.relief === 'supported' ? [yardType] : []),
        ...(cb.defender.orbital || []).map(o => o.type ?? o),
        ...(cb.planetWeapons || []),
        ...cb.attacker.units.map(u => u.type),
        ...cb.defender.units.map(u => u.type)
      ]) {
        const t = db.type(n);
        if (t) modelsForType(t, factions, names, seen, null);
      }
    if (cb)
      for (const t of await storyTypes(
        [...(cb.storyPlots || []).map(p => p.name), this.setup.tacticalStoryPlot, 'SANDBOX_STANDARD.XML'].filter(Boolean)
      ))
        modelsForType(t, factions, names, seen, null);
    if (!this.setup.attract && !this.setup.campaign && !bare)
      for (const f of factions)
        for (const k of ['Standalone_Space_Maps_Special_Weapon_A', 'Standalone_Space_Maps_Special_Weapon_B']) {
          const t = db.faction(f) && db.type(db.faction(f).str(k).trim());
          if (t) modelsForType(t, factions, names, seen, later);
        }
    for (const o of map.objects) {
      if (instant && omitInstantObject(o)) continue;
      modelsForType(o.type, factions, names, seen, isBuildPadType(o.type) ? null : later);
    }
    if (this.setup.attract)
      for (const t of await scriptTypes(map.objects.map(o => o.type.str('Lua_Script').trim()))) modelsForType(t, null, names, seen, null);
    const tacticalWeapons = [...seen].filter(isTacticalSuperweapon),
      superweaponAssets = new Set();
    if (tacticalWeapons.length)
      for (const o of map.objects)
        if (isSuperweaponTarget(o.type))
          for (const tag of ['Death_Explosions', 'Death_By_TSW_Replacements'])
            for (const n of o.type.list(tag)) {
              const t = db.type(n);
              if (t) modelsForType(t, factions, superweaponAssets, new Set(), null);
            }
    for (const name of superweaponAssets) names.add(name);
    if (!this.setup.attract && !bare)
      for (const o of map.objects) {
        if (!/^TEAM_\d\d_/i.test(o.type.name) || !o.type.has('Marker_For_Specific_Object_Type')) continue;
        for (const f of factions) {
          const t = stationType(f, o.type);
          if (t) modelsForType(t, factions, names, seen, later);
        }
      }
    if (!this.setup.attract && !this.setup.campaign && !instant) {
      for (const t of factionArtTypes(factions)) if (!seen.has(t) && !later.includes(t)) later.push(t);
    }
    for (const env of map.environments || []) for (const s of env.skydomes) names.add(s.str('Space_Model_Name'));
    {
      const b = db.constants.str('WaypointFlagModelName').trim();
      if (b) names.add(b);
    }
    const [renderer] = await Promise.all([
      Renderer.create($('view'), spareRenderer),
      preloadModels(names, (d, n) => progress(`Loading models (${d}/${n})`, d / n)).then(() =>
        Promise.all([...superweaponAssets].filter(n => n && !getModelData(n)).map(n => Promise.resolve(loadParticles(n)).catch(() => null)))
      ),
      findFiles('MODELS\\\\[^\\\\]*_(IDLE|DIE|DEPLOY|UNDEPLOY|BUILD)_00\\.ALA$').then(files => {
        this.artClips = new Set(files.map(n => n.split('\\').pop()));
        return this.loadClips(names);
      }),
      this.loadSuperweaponClips(tacticalWeapons)
    ]);
    this.renderer = renderer;
    spareRenderer = null;
    window.applyGraphics(this.renderer);
    if (/[?&]gfxinfo/.test(location.search)) {
      const tag = $('buildTag'),
        g = this.renderer.gpu,
        v = /Version\/([\d.]+)/.exec(navigator.userAgent);
      if (tag) tag.classList.add('always');
      if (tag)
        tag.textContent +=
          ' | ' +
          (g ? 'webgpu' + (g.bundles ? '' : ' nobundle') : renderer.renderer.isFiberRenderer ? 'fiber-webgl2' : 'webgl' + (navigator.gpu ? ' (webgpu here)' : '')) +
          (dxtSupported() ? ' dxt' : ' no-dxt') +
          ' | ' +
          (v ? 'v' + v[1] : 'no version');
    }
    this.renderer.setEnvironment(map.environment);
    // Warm the local solver alongside ship art, before either direct or worker combat starts.
    const destructionReady = usesBattleDestruction(this.setup) ? this.renderer.enableDestruction() : null;
    progress('Preparing effects and shaders', 1);
    const warmFrom = performance.now();
    if (warm) await this.warmUp(names).catch(e => console.warn('warm-up', e));
    const cap = +query.get('preload');
    const budget = cap > 0 && !this.setup.net ? cap * 1048576 : this.setup.attract ? 256 * 1048576 : Infinity;
    if (this.setup.benchmark) {
      this.benchFleets = new Map(factions.map(f => [f, benchFleet(f, this.setup.benchPads)]));
      const want = new Set();
      for (const fleet of this.benchFleets.values())
        for (const t of fleet) {
          want.add(t);
          for (const k of ['Squadron_Units'])
            for (const n of t.list(k)) {
              const u = db.type(n);
              if (u) want.add(u);
            }
        }
      later.splice(0, later.length, ...later.filter(t => want.has(t)));
    }
    this.artState = new Map();
    for (const t of later) this.artState.set(t, 'later');
    const total = later.length;
    // An uncapped launch will warm the entire roster. Amortize the fixed shader
    // and offscreen-draw passes; keep capped loads at their original granularity.
    const batchSize = Number.isFinite(budget) ? 6 : 18;
    while (later.length && textureBytes() < budget) {
      const batch = later.splice(0, batchSize),
        done = total - later.length - batch.length;
      progress(`Loading ships (${done}/${total})`, done / total);
      await this.fetchArt(batch, false, warm).catch(e => console.warn('preload', e));
      for (const t of batch) this.artState.set(t, 'here');
    }
    diag.warmUpMs = Math.round(performance.now() - warmFrom);
    diag.preloaded = { types: total - later.length, later: later.length, textureMB: Math.round(textureBytes() / 1048576) };
    this.recording = this.shouldRecord();
    if (this.recording && this.setup.seed === undefined) this.setup.seed = (Math.random() * 4294967296) >>> 0;
    if (this.setup.net || this.recording || this.practiceConfig || this.warSpec) {
      resetEntityIds();
      seedSim((this.warSpec?.setup.seed ?? this.setup.seed) >>> 0);
    }
    const spaceShooter = spaceShooterWanted(this.setup);
    if (spaceShooter) this.setup.fog = false;
    if (!this.setup.campaign) startUnitNames(this.setup.seed ?? simSeed());
    const world = (this.world = new World({ scene: this.renderer.scene, fx: this.renderer, audio, map }));
    world.attract = !!this.setup.attract;
    const R = await destructionReady;
    const ram = wantsRamming(this.setup);
    if (ram && !R && (this.setup.replay || this.setup.restore?.battle?.physicsRule)) throw Error('This battle requires the local Rapier simulation rules; it cannot resume with different physics.');
    this.setup.ramRule = ram && R ? 1 : 0; // captured alongside the seed for new replays
    // On a threaded restore, resolve saved contact IDs on the page once so
    // the startup snapshot can remap them to the authoritative worker's IDs.
    this.setup.battlePhysicsRule = R ? motionRule(this.setup) : 0;
    if (this.setup.ramRule && (!this.workerMode || this.setup.restore)) installBattlePhysics(world,R,'space',this.setup.battlePhysicsRule);
    world.presentArmorHits = !!this.renderer.armorDamage;
    // in multiplayer the host's Fighter size counts for everyone: hits are worked out on the host
    if (spaceShooter) world.craftScale = Math.max(1, Math.min(4, +(this.setup.craftScale ?? spaceCfg.size) || 1));
    world.colorize = colorizes(this.setup);
    world.bring = type => {
      this.bring(type);
    };
    // set before the script host starts: it wraps this handler (kills reach STORY_TACTICAL_DESTROY and Lua death events),
    // and an assignment after its async start would drop that wrapper
    world.onEvent = (kind, data) => this.onEvent(kind, data);
    this.mirrorCampaign = this.workerMode && !!this.setup.campaign;
    // Space Battlefront mode in multiplayer: the host runs the battle, the other pages mirror it (game/spacenet.js)
    this.netClient = !!spaceShooter && this.setup.shooterNet?.role === 'client';
    if (!this.warSpec && !this.workerMode && !this.netClient && !query.has('noscripts'))
      this.scriptsReady = ScriptHost.create(this, scriptInputs)
        .then(h => {
          this.scripts = h;
          world.scripts = h;
          if (h && new URLSearchParams(location.search).has('noplans')) h.plansOff = true;
          if (h && !this.setup.net) h.budgetMs = 4;
        })
        .catch(e => console.warn('scripts', e));
    world.lateArt = unit => this.lateArt(unit);
    world.artReady = type => {
      if (this.lock) return true;
      const st = this.artState.get(type);
      return st === undefined || st === 'here';
    };
    world.autofire = !this.setup.net && !!window.autofireDefault;
    const teams = teamFactions.map((f, i) => world.addTeam(new Team(i, f)));
    let bots = 0;
    this.setup.players.forEach((cfg, i) => {
      const p = world.addPlayer(
        new Player(i, teams[cfg.team], {
          faction: cfg.skirmishFaction,
          human: !!cfg.human,
          credits,
          popCap,
          color: cfg.color ? new THREE.Color(cfg.color) : null,
          difficulty: cfg.difficulty,
          name: cfg.human ? (this.setup.net ? cfg.name || 'Player' : 'You') : `Bot ${++bots}`
        })
      );
      p.livery = slotLivery(cfg);
      // Space Battlefront multiplayer runs without lockstep: the page's player is the slot of its peer, when the lobby
      // gave the slots peers (a direct join plays the host's slot alongside the host)
      const sn = !this.setup.net && this.setup.shooterNet,
        netMe = this.setup.net ? this.setup.net.me : sn ? sn.me : undefined,
        mine = this.setup.net || (sn && (cfg.peer !== undefined || cfg.peers)) ? cfg.peer === netMe || !!cfg.peers?.includes(netMe) : true;
      // a player who joined a running Battlefront battle plays on a seat's player, which may be a computer player
      if ((cfg.human || (sn && cfg.peers?.includes(netMe))) && mine) this.human = p;
      else if (cfg.human && this.setup.net?.spectators?.includes(this.setup.net.me) && !this.human) {
        this.human = p;
        this.spectator = true;
      }
      if (cfg.human && this.setup.net) p.autofire = !!cfg.autofire;
    });
    if (this.setup.spectate || (!this.setup.campaign && this.setup.net?.spectators?.includes(this.setup.net.me))) {
      this.observer = true;
      this.spectator = true;
      this.human = world.players[0];
    }
    await Promise.all(
      world.players
        .filter(p => !p.human || (spaceShooter && !p.team.mapSide))
        .map(async p => {
          p.adjust = await difficultyAdjustment(p.factionName, p.difficulty || 'medium').catch(() => null);
        })
    );
    const human = this.human;
    audio.human = human;
    world.viewer = human;
    world.fog = this.setup.fog !== false;

    world.skirmish = !this.setup.attract && !this.setup.benchmark && !this.setup.campaign && !this.setup.instant && !this.setup.sandbox;
    world.scoutCounters = this.scoutCounters === true;
    world.commanderStyle = this.commanderStyle;
    world.coopArrival = this.reserveSupport !== null;
    const stockSupport = supportApplies(this.setup, document.querySelector('meta[name="swr-still-scope"]')?.content === 'stock:stock', 'space');
    world.carrierRecovery = stockSupport && this.setup.carrierRecovery === true;
    world.sensorDecoys = stockSupport && this.setup.sensorDecoys === true;
    world.pointDefense = this.screenOn;
    world.tacticalDoctrine = this.doctrineOn;
    world.onScreenIntercept = (e, p) => {
      if (world.viewerSees(e)) world.fx.ping?.(p.x, p.y, 14);
    };
    world.spaceShowcase = spaceShowcaseEnabled(this.setup, {
      skirmish: world.skirmish,
      universal: !!document.querySelector('meta[name="swr-universal"], meta[name="swr-universal-playset"]')
    });
    world.campaign = !!this.setup.campaign;
    world.tacticalRules = setTacticalRules({ campaign: !!this.setup.campaign, skirmish: !!this.setup.campaign?.skirmishRules, corrupted: (this.setup.campaign?.corruption ?? -1) !== -1 });
    await installTacticalBattle(this);
    if (this.mirrorCampaign) {
      // The battle thread runs the superweapons; a press of the page's button goes to it as a command.
      const manager = world.tacticalSuperweapons;
      manager.command = (unit, player, sound = true) => {
        if (unit.dead || unit.player !== player) return false;
        if (sound) audio.play(unit.type.str('TSW_SFXEvent_GUI_Bttton_Press'));
        this.command({ c: 'superweapon', u: [unit.id] });
        return true;
      };
    }
    if (this.setup.campaign)
      for (const p of world.players)
        if (p.id >= 0 && this.setup.campaign.tech?.[p.factionName] !== undefined) p.campaignTech = this.setup.campaign.tech[p.factionName];
    this.placeArgs = [map, teams, stationType];
    this.placeMap(map, teams, stationType);
    if (this.warSpec) this.warGame = new SpaceWarGame(this, this.warSpec, $('hud'));
    if (this.shieldOn) this.shieldSpace = spaceShieldbreaker(this);
    if (world.coopArrival && !this.setup.restore) {
      const reserve = db.type(coopReserve(human.factionName));
      if (reserve) human.reinforcements.push(reserve, reserve);
    }
    if (this.convoyRun) {
      world.scenarioVictory = true;
      this.convoy = new ConvoyRun(this);
    }
    if (this.fighterDrill) this.screenDrill = new FighterScreenDrill(this, () => stageStart(this.setup));
    if (this.holdoutRules) this.holdout = new Holdout(this, this.holdoutRules);
    if (this.spaceRelays) this.relays = new SpaceRelays(this);
    if (this.raceOn) this.race = world.shipyardRace = new ShipyardRace(this);
    if (this.practiceConfig) this.practice = practiceRange(this, this.practiceConfig, () => stageStart(this.setup));
    if (this.setup.instant) {
      this.instant = new InstantBattle(this, this.setup.restore ? new Map() : placeInstantBattle(world, teams, this.setup));
      world.radarAlways = true;
    }
    if (this.setup.sandbox) world.radarAlways = true;
    if (this.setup.campaign) {
      const cbk = this.setup.campaign;
      await loadBlackMarket();
      cbk.attacker.units = cbk.attacker.units.map(u => ({ ...u, type: db.type(u.type) })).filter(u => u.type);
      cbk.defender.units = cbk.defender.units.map(u => ({ ...u, type: db.type(u.type) })).filter(u => u.type);
      this.campaignBook = placeCampaignBattle(world, map, teams, cbk);
      if (cbk.delayedLaunches === true && !this.setup.net) world.delayedLaunchTeam = teams[cbk.defender.team];
      giveEntryMarkersToAttacker(world, cbk);
      world.overrunSides = [teams[cbk.attacker.team], teams[cbk.defender.team]];
      this.retreat = this.spaceRetreat(cbk);
      placeCampaignSpecialWeapons(world, map.objects, cbk, faction => {
        if (!db.faction(faction)) return null;
        const t = world.addTeam(new Team(world.teams.length, db.faction(faction).name));
        t.mapSide = true;
        return world.addPlayer(new Player(world.players.length, t, { credits: 0, name: db.faction(faction).name }));
      });
      for (const p of world.players)
        if (p.id >= 0)
          giveFreeUpgrades(
            cbk.upgrades?.[p.factionName]?.space,
            p.factionName,
            t => p.upgrades.has(t.name.toUpperCase()),
            t => world.applyUpgrade(p, t)
          );
      this.campaignBook.called = new Map();
      world.market = cbk.blackMarket || {};
      if (cbk.abilityOverrides && Object.keys(cbk.abilityOverrides).length) world.powerOverrides = JSON.parse(JSON.stringify(cbk.abilityOverrides));
      if (cbk.treasury) {
        world.tacticalSessions = [];
        for (const p of world.players) {
          const t = p.id >= 0 && cbk.treasury[String(p.factionName).toUpperCase()];
          if (!t) continue;
          const cap = !cbk.skirmishRules && Number.isFinite(t.cap) ? t.cap : Infinity;
          if (!t.ai) {
            p.credits = t.credits;
            p.creditCap = cap;
            world.tacticalSessions[p.id] = { ai: false };
            continue;
          }
          p.credits = t.share;
          p.creditCap = Math.max(0, cap - Math.max(0, t.credits - t.share));
          world.tacticalSessions[p.id] = {
            ai: true,
            reserve: Math.max(0, t.credits - t.share),
            released: 0,
            adjust: t.adjust ?? 1,
            parts: t.parts || []
          };
        }
      }
    }
    if (this.campaignBook && hasStationOrder(this)) this.campaignBook.support = { phase: 'ready' };
    const loaded = this.setup.restore ? restore(this, this.setup.restore) : null;
    if (loaded && this.campaignBook) restoreSpaceCampaign(this, this.setup.restore, loaded.refs);
    this.savedThing =
      loaded &&
      (r => {
        const [e, n] = String(r).split('.'),
          x = loaded.refs.get(e) || null;
        return n === undefined ? x : x?.fighters?.[+n] || null;
      });
    if (loaded && this.retreat && this.setup.restore.battle.retreat)
      this.retreat.restore(this.setup.restore.battle.retreat, this.savedThing);
    if (loaded) this.loadedSave = { save: this.setup.restore, refs: loaded.refs };
    this.ais =
      this.setup.benchmark || this.workerMode || this.netClient
        ? []
        : this.setup.attract
          ? await this.attractAIs(world)
          : world.players.filter(p => (!p.human || spaceShooter) && !p.team.mapSide).map(p => new SkirmishAI(world, p, p.difficulty));
    world.goals = this.workerMode || this.netClient || this.commanderStyle || world.sensorDecoys || new URLSearchParams(location.search).has('oldai') ? null : new SpaceGoals(world, () => this.ais);
    this.freeStores = [];
    if (!this.warSpec && !new URLSearchParams(location.search).has('nofreestore'))
      for (const ai of this.ais) {
        this.freeStores.push(
          aiFreeStore(ai.player.factionName, ai.player.aiPlayerType)
            .then(async fs => {
              for (let n = 0; n < 200 && !this.scripts; n++) await new Promise(r => setTimeout(r, 100));
              if (this.scripts && fs.space) this.scripts.freeStore(ai.player, fs.space, () => ai.mine().filter(e => !e.aiPlan), ai);
            })
            .catch(() => {})
        );
      }
    this.ai = this.ais[0];
    [this.hudAssets, this.tacticalCameraData] = await Promise.all([
      loadHudAssets(human.factionName).catch(e => { console.warn('command bar', e); return null; }),
      loadTacticalCameraData().catch(() => null),
      loadBlobMaterials().catch(() => null), loadPrioritySets().catch(e => console.warn('targeting priorities not loaded', e)),
      loadGameFonts(), loadDialogs().catch(() => null)
    ]);
    if (!this.setup.benchmark && !this.setup.attract && !this.setup.net) {
      progress('Preparing unit portraits', .95);
      await prepareBattlePortraits(this);
    }
    this.losses = new Map();
    this.renderer.setSelectionArt(human.faction);
    this.cine = new Cinematic(this);
    this.menus = new Menus(this);
    this.advisor = new Advisor(this);
    this.ui = new UI(this);
    this.replayDesk = replayDesk(this, $('hud'));
    this.holdout?.mount($('hud'));
    this.relays?.mount($('hud'));
    this.race?.mount($('hud'));
    if (this.shieldSpace) $('hud').append(this.shieldSpace.node);
    if (this.retreat?.a.partial?.(this.human)) this.fightingRetreat = new FightingRetreatPanel(this, $('hud'));
    if (world.coopArrival) {
      const node = (this.coopHud = document.createElement('div'));
      node.className = 'convoy-run-readout';
      node.textContent = this.setup.net.me === this.reserveSupport
        ? 'Support · Deploy reserves. Select a friendly ship first to set its guard order.'
        : 'Fleet commander · Command ships in the field. Your partner deploys the reserves.';
      $('hud').append(node);
      this.coopPlan = new CoopPlan(this, node);
      if (this.setup.net.me === this.reserveSupport) supportReclaim(this, node);
      this.coopUnits = coopUnits(this, node);
      this.coopUnits(0);
    }
    if (this.campaignBook?.support) this.stationSupportHud = supportHUD(this, $('hud'));
    if (this.setup.campaign?.delayedLaunches) this.message('Surface raid · enemy carrier and station launches delayed until 0:20', 'good');
    if (this.campaignBook?.boarding) this.recoveryHud = recoveryHUD(this, $('hud'));
    const relief = this.setup.campaign?.relief;
    if (relief) {
      const hud = (this.reliefHud = document.createElement('div'));
      hud.className = 'convoy-run-readout';
      hud.textContent = relief === 'sullust' ? 'Relief Line I · win to secure a repair yard' : relief === 'supported' ? 'Relief Line II · repair at the friendly shipyard near entry' : 'Relief Line II · repair support unavailable';
      $('hud').append(hud);
    }
    if (this.hudAssets) this.superweaponHUD = new TacticalSuperweaponHUD(this, this.hudAssets);
    if (this.ui.bar && this.superweaponHUD) this.ui.bar.covers = [{ node: this.superweaponHUD.button, build: false }];

    const rig = this.renderer.rig;
    rig.bounds = { minX: world.min.x, minY: world.min.y, maxX: world.max.x, maxY: world.max.y };
    rig.setSpec(
      await loadTacticalCamera('Space_Mode', {
        pitchDefault: 50,
        pitchMin: -10,
        pitchMax: 85,
        pitchZoomedIn: 50,
        pitchZoomBegin: -1,
        yawDefault: 0,
        fovDefault: 55,
        fovMin: 55,
        fovMax: 55,
        fovPerUnit: 0,
        distDefault: 1000,
        distMin: 200,
        distMax: 1900,
        distPerUnit: 500
      })
    );
    if (human.station) {
      rig.x = human.station.x;
      rig.y = human.station.y;
    }
    const fleet = this.instant?.fleets.get(human.team);
    if (fleet) {
      rig.x = fleet.center.x;
      rig.y = fleet.center.y;
    }
    if (this.campaignBook) {
      const a = this.campaignBook.anchors[human.team.id];
      if (a) {
        rig.x = a.x;
        rig.y = a.y;
      }
    }
    // Open looking from the player's own start toward the enemy side, so the
    // battlefield interior is ahead instead of whatever the authored yaw shows.
    // This is the starting heading only: a restored view, a kept view or the
    // player's own turn after the battle starts all replace it.
    if (!this.setup.restore) {
      const anchors = [];
      for (const t of world.teams) {
        if (t === human.team || t.mapSide || !t.players.some(p => p.id >= 0)) continue;
        if (t.station && !t.station.dead) anchors.push({ x: t.station.x, y: t.station.y });
        anchors.push(...t.spawnPoints);
        const fleet = this.instant?.fleets.get(t);
        if (fleet) anchors.push(fleet.center);
      }
      const yaw = openingView(
        rig,
        anchors,
        { x: (world.min.x + world.max.x) / 2, y: (world.min.y + world.max.y) / 2 },
        this.ui?.bar?.root?.hasAttribute('data-diamond-radar') === true
      );
      if (yaw !== null && yaw !== undefined) rig.yaw = yaw;
    }
    rig.home = { x: rig.x, y: rig.y, dist: rig.dist, yaw: rig.yaw, pitch: rig.pitch, fovH: rig.fovH };
    if (loaded) restoreView(this, this.setup.restore, loaded.refs);
    if (this.setup.keepView) Object.assign(rig, this.setup.keepView);
    const tracks = tag => {
      const t = human.faction.tuples(tag).find(t => t[0].toUpperCase() === 'SPACE');
      const ev = t && db.music.get(t[1].toUpperCase());
      return ev ? ev.list('Files') : [];
    };
    this.music = { ambient: tracks('Music_Event_List_Ambient'), battle: tracks('Music_Event_List_Battle'), mode: '', check: 0 };
    if (this.setup.attract) {
      const menu = db.music.get('MAIN_MENU_MUSIC_EVENT'),
        files = menu ? menu.list('Files') : [];
      this.music = { ambient: files, battle: files, mode: '', check: 0 };
    }
    this.setMusic(this.music.ambient.length ? 'ambient' : 'battle');
    const audioXml = await fetchText('Data/XML/Audio.xml').catch(() => null);
    const peace = audioXml && /<Music_Space_Battle_To_Ambient_Peace_Seconds>\s*([\d.]+)/i.exec(audioXml);
    this.music.peace = peace ? parseFloat(peace[1]) : 15;

    const icon = iconUrl(human.faction.str('Icon_Name'));
    $('factionIcon').innerHTML = icon ? `<img src="${icon}">` : '';
    if (this.setup.benchmark) this.startBenchmark(this.setup.benchmark);
    if (new URLSearchParams(location.search).has('spaceprobe'))
      import('./game/spaceprobe.js').then(P => {
        this.probeStart = P.battleSnapshot(this);
        window.spaceProbe = steps => P.spaceProbe(this, steps);
      });
    if (this.renderer.renderer.isFiberRenderer && wantsSpaceLook(this.setup)) {
      await this.renderer.prepareFiberOrbit(calibratedOrbit(this.setup, { foc: expansion(), stock }),
        () => orbitalNeighborhood(this.setup, map, db.types.values(), type => db.t(type.str('Text_ID'))));
    }
    if (warm) await this.warmFrames().catch(e => console.warn('warm frames', e));
    await this.scriptsReady;
    const savedScripts = this.scripts && this.setup.restore?.battle?.scripts;
    if (this.scripts && !savedScripts)
      await this.scripts
        .prime()
        .then(() => this.scripts.compileAll(3000))
        .catch(e => console.warn('scripts', e));
    if (savedScripts) await this.scripts.compileAll(3000).catch(e => console.warn('scripts', e));
    if (this.mirrorCampaign) await installCampaignStoryView(this);
    else await TacticalStoryHost.create(this, this.scripts, { restoring: !!savedScripts });
    if (savedScripts) {
      try {
        restoreBattleScripts(this, savedScripts, null, this.savedThing);
      } catch (error) {
        console.warn('the saved scripts could not be put back, they start over:', error);
        await this.scripts.prime().catch(e => console.warn('scripts', e));
      }
    }
    if (this.workerMode) {
      this.mirror = new Mirror(this, this.loadedSave, this.pendingSim);
      progress('Preparing the battle', 1);
      try { await this.mirror.whenReady; }
      catch (e) { this.mirror.stop(); throw e; }
      this.pendingSim = null;
    }
    if (this.setup.net) await this.prepareLockstep();
    if (this.lock?.host && this.world.skirmish && this.world.fog && this.setup.ladder !== 'ranked' && !this.setup.net.rankedFinish && !this.setup.net.spectators?.length)
      this.delayedWatch = installDelayedWatch(this, this.coopHud || $('hud'));
    if (this.setup.replay) this.message('Replaying a recorded battle. It pauses at the moment the bug report was made.', 'good');
    $('loading').classList.add('hidden');
    $('hud').classList.remove('hidden');
    if (this.setup.benchmark) this.bench.restart();
    else if (loaded) {
      this.message(`Loaded: ${this.setup.restore.name}`, 'good');
      if (loaded.missing.length)
        this.message(`${loaded.missing.length} saved item(s) no longer exist in the game data and were left out`, 'bad');
    } else if (this.setup.attract) this.startAttract();
    else if (this.observer) this.message(`${db.t(map.textId) || map.planet} — you are spectating this battle`, 'good');
    else if (this.convoy) {
      this.convoy.mount($('hud'));
      this.message('Convoy Run · Follow the extraction marker. Saving is disabled for this scenario.');
    } else if (this.warGame) {
      const i = this.warGame.players.indexOf(this.human);
      this.ui.select(this.warGame.fleets[i]);
      Object.assign(this.renderer.rig, this.warGame.homes[i]);
    } else if (this.practice) {
      $('hud').append(this.practice.node);
      this.ui.select(this.practice.units.filter(u => u && u.player === this.human));
      this.renderer.rig.x = 0;
      this.renderer.rig.y = 1100;
    } else if (this.screenDrill) {
      this.screenDrill.mount($('hud'));
      this.ui.select(this.screenDrill.escorts);
      this.renderer.rig.x = -250;
      this.renderer.rig.y = 1150;
    } else if (this.world.skirmish) this.message(`${db.t(map.textId) || map.planet} — destroy the enemy space station`);
    else if (this.instant) {
      this.message(`${db.t(map.textId) || map.planet} — the last fleet standing wins`);
      this.instant.intro();
    } else if (this.setup.sandbox) {
      this.message(`${db.t(map.textId) || map.planet} — sandbox`);
      this.sandbox = new Sandbox(this, spaceSandboxWorld(this));
    } else if (this.campaignBook && (this.setup.campaign?.linked?.cinematic ?? 1) === 1) campaignIntro(this);
    if (this.observer) this.spectatorView = new SpectatorView(this);
    this.reportView = this.spectatorView || (this.setup.benchmark || this.setup.attract ? null : new SpectatorView(this, 'space', { quiet: true }));
    if (spaceShooter && !this.observer) this.spaceShooter = new SpaceShooter(this);
    if (this.spaceShooter && this.setup.shooterNet) {
      this.spaceNet = new SpaceNet(this, this.setup.shooterNet);
      this.spaceShooter.net = this.spaceNet;
      this.spaceShooter.director.client = this.netClient;
      await this.spaceNet.start();
      if (this.netClient) {
        this.mirror = this.spaceNet.mirror;
        this.spaceNet.attach(this.spaceShooter);
      }
    }
    this.last = performance.now();
    window.game = this;
    this.diag = diag;
    diag.attach(this.renderer.renderer, () => ({
      units: this.world.units.length,
      shots: this.world.projectiles.length,
      particles: this.renderer.particles.length,
      time: +this.world.time.toFixed(0)
    }));
    Game.loading = null;
    mountPauseView(this);
    this.frame(this.last);
    await this.endLoading();
  }

  restartAttract() {
    const w = this.world;
    for (const u of w.units) if (!u.dead && (u.player.id >= 0 || u.mapIndex !== undefined)) w.removeUnit(u);
    for (const q of w.squads) q.dead = true;
    w.units = w.units.filter(u => !u.dead);
    w.unitGridN = Infinity;
    w.squads = [];
    w.projectiles = [];
    for (const t of w.teams) t.station = null;
    this.placeMap(...this.placeArgs, true);
    this.startAttract();
  }

  dispose(keep = false) {
    this.pauseView?.close();
    this.world?.weaponCasts?.dispose();
    this.modeSuspended = true;
    this.over = true;
    clearInterval(this.attractCycle);
    this.missTicker?.stop();
    this.lock?.close();
    if (this.mirror?.worker) this.mirror.stop();
    this.world?.paths?.stop?.();
    this.front?.dispose();
    this.cine?.stop();
    if (this.menus) while (this.menus.stack.length) this.menus.stack.pop().close();
    this.recoveryHud?.dispose();
    this.reliefHud?.remove();
    this.coopHud?.remove();
    this.fightingRetreat?.destroy();
    this.stationSupportHud?.dispose();
    this.spaceShooter?.dispose();
    this.spaceShooter = null;
    this.ui?.destroy();
    this.portraitPrep?.dispose();
    this.convoy?.destroy();
    this.screenDrill?.destroy();
    this.holdout?.destroy();
    this.warGame?.destroy();
    this.delayedWatch?.destroy();
    this.replayDesk?.destroy();
    this.relays?.destroy();
    this.race?.node?.remove();
    this.shieldSpace?.node.remove();
    this.replayTakeoverPanel?.remove();
    this.spectatorView?.destroy();
    this.spectatorView = null;
    this.reportView?.destroy();
    this.reportView = null;
    this.bench?.dispose();
    this.bench = null;
    releaseTacticalSpeech(this);
    diag.detach(this.renderer?.renderer);
    if (this.renderer) spareRenderer = this.renderer.dispose(keep);
    if (window.game === this) window.game = null;
  }

  // START_MOVIE from a battle story. `done` lets STORY_MOVIE_DONE fire; with the story on the battle thread there is
  // none here, and the view passes the end back to it.
  playStoryMovie(name, done) {
    const movies = (this.tacticalMovies ||= new TacticalMovies(this, { missing: new Map() }));
    // a full-screen movie over the command bar; the battle waits for it, as the original's movie mode does
    movies.canvas.style.zIndex = '70';
    movies.play(name, { skippable: true, pause: !this.setup?.net });
    movies.onFinish = typeof done === 'function' ? done : () => this.tacticalStory?.signal?.('STORY_MOVIE_DONE', name);
    return true;
  }

  playScriptMovie(name) {
    return (this.tacticalMovies ||= new TacticalMovies(this, { missing: new Map() })).play(name);
  }

  stopScriptMovie() {
    this.tacticalMovies?.stop();
  }

  scriptPlayer(name) {
    const w = this.world,
      f = this.setup.attract && w && db.faction(name);
    if (!f || f.bool('Is_Neutral')) return null;
    let p = w.players.find(q => q.factionName.toUpperCase() === f.name.toUpperCase());
    if (!p) {
      const t = w.addTeam(new Team(w.teams.length, f.name));
      p = w.addPlayer(new Player(w.players.length, t, { credits: 0, name: f.name }));
    }
    return p;
  }

  async attractAIs(world) {
    const factionOrder = [...db.factions.values()],
      out = [];
    for (const [index, playerType] of ATTRACT_AI_PLAYERS) {
      const faction = factionOrder[index],
        player = faction && world.players.find(p => p.id >= 0 && p.factionName.toUpperCase() === faction.name.toUpperCase());
      if (!player || !(await aiPlayerType(playerType))) continue;
      player.aiPlayerType = playerType;
      out.push(new SkirmishAI(world, player, player.difficulty));
    }
    return out;
  }

  startAttract() {
    const w = this.world;
    document.body.classList.add('attract');
    w.fog = false;
    this.cine.start();
  }

  async warmUp(names) {
    const R = this.renderer,
      gl = R.renderer;
    // Model materials and effect textures are independent. Queue both before
    // the upload barrier instead of waiting for the last emitter to discover them.
    const effects = findFiles('MODELS\\\\P[A-Z]{0,2}_[^\\\\]*\\.ALO$').catch(() => []).then(files =>
      Promise.all(files.map(async f => {
        const def = await Promise.resolve(loadParticles(f.split('\\').pop())).catch(() => null);
        for (const e of def?.emitters || []) if (e.texture) loadTexture(e.texture, { repeat: false });
      }))
    );
    progress('Preparing effects and shaders', 0.3);
    const park = new THREE.Group();
    await effects;
    this.artOnCard ||= new WeakSet();
    const upload = () =>
      eachTextureReady(t => {
        if (this.artOnCard.has(t) || !(t.image || t.mipmaps?.length)) return;
        this.artOnCard.add(t);
        try {
          gl.initTexture(t);
        } catch {}
      });
    // Built a batch at a time, each batch's textures sent to the GPU before the next is asked for: a story battle can
    // name over a thousand models, and asking for all their textures at once held every texture file in memory
    // together (about 2 GB on AotR's Endor), close to the page's heap limit.
    const all = [...names].map(n => getModelData(n)).filter(Boolean);
    for (let i = 0; i < all.length; i += WARM_BATCH) {
      for (const data of all.slice(i, i + WARM_BATCH))
        try {
          park.add(buildModel(data, { teamColor: this.warmColor() }).root);
        } catch {}
      await upload();
      await new Promise(r => setTimeout(r, 0));
      progress('Preparing effects and shaders', 0.3 + (0.5 * Math.min(all.length, i + WARM_BATCH)) / all.length);
    }
    await upload();
    progress('Preparing effects and shaders', 0.8);
    R.scene.add(park);
    try {
      gl.compile(R.scene, R.camera);
    } finally {
      R.scene.remove(park);
    }
  }

  async warmFrames() {
    const R = this.renderer,
      rig = R.rig,
      cam = R.camera,
      w = this.world;
    const keep = { x: rig.x, y: rig.y, dist: rig.dist, maxDist: rig.maxDist, far: cam.far, viewer: w.viewer };
    const span = Math.max(1000, w.max.x - w.min.x, w.max.y - w.min.y);
    rig.x = (w.min.x + w.max.x) / 2;
    rig.y = (w.min.y + w.max.y) / 2;
    rig.maxDist = Infinity;
    rig.dist = span * 1.1;
    cam.far = Math.max(cam.far, span * 4);
    cam.updateProjectionMatrix();
    w.viewer = null;
    try {
      dropPrebuilt();
      const need = new Map();
      for (const u of w.units) {
        if (u.dead || !u.garrison || !u.garrison.length || !u.player) continue;
        const color = u.player.id >= 0 ? u.player.color : null;
        const soon = Math.ceil(PREBUILD_SECONDS / Math.max(1, u.type.num('Spawned_Squadron_Delay_Seconds', 5)));
        for (const g of u.garrison) {
          const n = Math.min(soon, Math.max(0, (g.remaining >= 0 ? Math.min(g.want, g.remaining) : g.want) - g.live.length));
          if (!n || !g.type) continue;
          for (const name of g.type.has('Squadron_Units') ? g.type.list('Squadron_Units') : [g.type.name]) {
            const data = getModelData(db.type(name)?.str('Space_Model_Name'));
            if (!data) continue;
            let byColor = need.get(data);
            if (!byColor) need.set(data, (byColor = new Map()));
            byColor.set(color, (byColor.get(color) || 0) + n);
          }
        }
      }
      for (const [data, byColor] of need) for (const [color, n] of byColor) prebuildModel(data, color, n);
      R.fxParticles.prepare(R.renderer, cam);
      const next = async () => {
        await new Promise(r => {
          requestAnimationFrame(() => r());
          setTimeout(r, 100);
        });
        if (R.gpu) await R.gpu.settle();
      };
      for (let i = 0; i < 2; i++) {
        R.render(w, 0, null);
        await next();
      }
      R.instances?.prepare(R.renderer, cam);
      if (R.gpu) {
        await R.gpu.settle();
        R.render(w, 0, null);
        await next();
      }
    } finally {
      rig.x = keep.x;
      rig.y = keep.y;
      rig.dist = keep.dist;
      rig.maxDist = keep.maxDist;
      cam.far = keep.far;
      cam.updateProjectionMatrix();
      w.viewer = keep.viewer;
    }
  }

  loadClips(names) {
    const wanted = [];
    for (const m of names)
      for (const kind of ['IDLE', 'DIE', 'DEPLOY', 'UNDEPLOY', 'BUILD']) {
        const a = animName(m, kind);
        if (this.artClips.has(a) || /^UXA/i.test(a)) wanted.push(a);
      }
    return Promise.all(wanted.map(loadALA));
  }

  async loadSuperweaponClips(types) {
    if (!types.length) return;
    this.superweaponClips ??= new Set((await findFiles('MODELS\\\\[^\\\\]*_ATTACK_\\d\\d\\.ALA$')).map(n => n.split('\\').pop()));
    await Promise.all(
      types
        .flatMap(superweaponClipNames)
        .filter(n => this.superweaponClips.has(n))
        .map(loadALA)
    );
  }

  warmColor() {
    if (this.human) return this.human.color;
    const c = (this.setup.players || []).find(p => p.color)?.color;
    return new THREE.Color(c || '#3686f2');
  }

  async fetchArt(types, gentle, gpu = true) {
    const R = this.renderer,
      gl = R.renderer,
      add = new Set();
    for (const t of types) modelsForType(t, this.artFactions, add, this.artSeen);
    const tactical = [...this.artSeen].filter(t => isTacticalSuperweapon(t) && add.has(t.str('Space_Model_Name')));
    if (tactical.length)
      for (const o of this.map.objects)
        if (isSuperweaponTarget(o.type))
          for (const tag of ['Death_Explosions', 'Death_By_TSW_Replacements'])
            for (const n of o.type.list(tag)) {
              const t = db.type(n);
              if (t) modelsForType(t, this.artFactions, add, this.artSeen);
            }
    const fresh = [...add].filter(n => n && !this.artNames.has(n));
    for (const n of fresh) this.artNames.add(n);
    if (!fresh.length) return;
    const breath = () => new Promise(r => requestAnimationFrame(() => r()));
    if (gentle) {
      for (const n of fresh) {
        await preloadModels([n]);
        await breath();
      }
      await this.loadClips(fresh);
      await this.loadSuperweaponClips(tactical);
    } else {
      await Promise.all([preloadModels(fresh), this.loadClips(fresh), this.loadSuperweaponClips(tactical)]);
    }
    if (tactical.length)
      await Promise.all(fresh.filter(n => !getModelData(n)).map(n => Promise.resolve(loadParticles(n)).catch(() => null)));
    if (!gpu) return;
    const park = new THREE.Group();
    for (const n of fresh) {
      const data = getModelData(n);
      if (!data) continue;
      try {
        park.add(buildModel(data, { teamColor: this.warmColor() }).root);
      } catch {}
      if (gentle) await breath();
    }
    park.traverse(o => {
      o.visible = true;
    });
    this.artOnCard ||= new WeakSet();
    for (const t of await texturesReady()) {
      if (this.artOnCard.has(t) || !(t.image || t.mipmaps?.length)) continue;
      this.artOnCard.add(t);
      try {
        gl.initTexture(t);
      } catch {}
      if (gentle) await breath();
    }
    if (gentle && gl.compileAsync) await gl.compileAsync(park, R.camera, R.scene).catch(() => {});
    else {
      R.scene.add(park);
      try {
        gl.compile(R.scene, R.camera);
        const rt = (this.warmTarget ||= new THREE.WebGLRenderTarget(4, 4)),
          was = gl.getRenderTarget(),
          only = [];
        park.traverse(o => {
          if (o.isMesh) {
            only.push([o, o.frustumCulled]);
            o.frustumCulled = false;
          }
        });
        const shown = R.scene.children.filter(o => o !== park && o.visible);
        for (const o of shown) o.visible = false;
        try {
          gl.setRenderTarget(rt);
          gl.render(R.scene, R.camera);
        } finally {
          gl.setRenderTarget(was);
          for (const o of shown) o.visible = true;
          for (const [o, f] of only) o.frustumCulled = f;
        }
      } finally {
        R.scene.remove(park);
      }
    }
  }

  artFor(type) {
    if (!this.artState) return null;
    const st = this.artState.get(type);
    if (st === 'here') return null;
    if (st && st !== 'later') return st;
    if (st === undefined) {
      const names = modelsForType(type, this.artFactions, new Set(), new Set());
      if ([...names].every(n => !n || this.artNames.has(n))) {
        this.artState.set(type, 'here');
        return null;
      }
      this.artState.set(type, 'later');
    }
    this.bring(type, true);
    if (this.lock) (this.artHolds ||= new Set()).add(type);
    return this.artState.get(type);
  }

  // A unit made before its art was loaded (a spawn from a script callback that cannot wait) takes its models once they
  // are in. In lockstep that happens at the start of the next step: the battle does not step while the art loads.
  lateArt(unit) {
    const pending = this.artFor(unit.type);
    if (!pending) return;
    (this.lateUnits ||= new Set()).add(unit);
    if (!this.lock) pending.then(() => this.giveLateModels());
  }

  giveLateModels() {
    if (!this.lateUnits?.size) return;
    for (const unit of this.lateUnits) {
      if (!unit.dead && this.artState.get(unit.type) !== 'here') continue;
      this.lateUnits.delete(unit);
      unit.takeLateModel();
    }
  }

  artHeld() {
    if (!this.artHolds?.size) return false;
    for (const t of this.artHolds) if (this.artState.get(t) === 'here') this.artHolds.delete(t);
    return this.artHolds.size > 0;
  }

  bring(type, held = false) {
    if ((this.lock && !held) || !this.artState || this.artState.get(type) !== 'later') return;
    const job = (this.artQueue || Promise.resolve())
      .then(() => this.fetchArt([type], true))
      .catch(e => console.warn('art', type.name, e))
      .then(() => {
        this.artState.set(type, 'here');
      });
    this.artState.set(type, job);
    this.artQueue = job;
  }

  placeMap(map, teams, stationType, again = false) {
    const w = this.world;
    if (!again) w.mapObjects = new Map();
    const byOwner = !expansion() && !this.setup.attract && !this.setup.campaign && !this.setup.linkedTactical && !this.setup.instant,
      factionOrder = [...db.factions.values()];
    const mapSides = new Map();
    const mapSide = o => {
      if (!w.skirmish || this.setup.linkedTactical || o.owner < 0) return null;
      const f = factionOrder[o.owner];
      if (!f || /^(yes|true)$/i.test(f.str('Is_Playable')) || f.bool('Is_Neutral') || !f.bool('Create_Player_In_Multiplayer_Games'))
        return null;
      if (teams.some(t => t.factionName.toUpperCase() === f.name.toUpperCase())) return null;
      let p = mapSides.get(f) || w.players.find(q => q.team.mapSide && q.factionName === f.name);
      if (!p) {
        const t = w.addTeam(new Team(w.teams.length, f.name));
        t.mapSide = true;
        p = w.addPlayer(new Player(w.players.length, t, { credits: 0, name: f.name }));
      }
      mapSides.set(f, p);
      return p;
    };
    for (const [mapIndex, o] of map.objects.entries()) {
      const n = mapRoleName(o);
      const heading = o.rot[2] * DEG;
      if (!again && (o.type.behaviors().has('MARKER') || o.type.bool('Is_Marker')))
        w.mapObjects.set(mapIndex, [new TacticalMarker(o, () => w.neutral)]);
      const team = /^TEAM_(\d\d)_/.exec(n);
      if (this.setup.instant && omitInstantObject(o, n)) continue;
      if (this.setup.sandbox && team) continue;
      if (team) {
        const t = teams[+team[1]];
        if (!t || !t.players.length) continue;
        if (n.endsWith('SPACE_STATION')) {
          const owner = t.players.find(p => p.human) || t.players[0];
          const st = stationType(t.factionName, o.type) || stationType(t.factionName);
          if (st) t.station = t.firstStation = w.spawn(st, owner, o.pos[0], o.pos[1], heading);
        } else if (n.endsWith('SPAWN_POINT_MARKER')) {
          if (!again) t.spawnPoints.push({ x: o.pos[0], y: o.pos[1], heading });
        } else if (o.type.has('Marker_For_Specific_Object_Type')) {
          const owner = t.players.find(p => p.human) || t.players[0];
          const st = stationType(t.factionName, o.type);
          if (st) w.spawn(st, owner, o.pos[0], o.pos[1], heading);
        }
        continue;
      }
      if (byOwner && o.owner >= 0) {
        const f = factionOrder[o.owner],
          of = f ? w.players.filter(p => p.id >= 0 && p.factionName && p.factionName.toUpperCase() === f.name.toUpperCase()) : [];
        const spawn = /^PLAYER_(\d+)_SPAWN_POINT_MARKER$/.exec(n);
        if (spawn) {
          const p = of[+spawn[1]];
          if (p && p.team) {
            p.spawn = { x: o.pos[0], y: o.pos[1], heading };
            p.team.spawnPoints.push(p.spawn);
          }
          continue;
        }
        if (f && !of.length && /^(yes|true)$/i.test(f.str('Is_Playable'))) continue;
        if (of.length && !(o.type.behaviors().has('MARKER') || o.type.bool('Is_Marker'))) {
          const u = w.spawn(o.type, of[0], o.pos[0], o.pos[1], heading);
          if (u) {
            w.mapObjects.set(mapIndex, [u]);
            if (!u.isSquad) {
              u.z = o.pos[2] + o.type.num('Layer_Z_Adjust', 0);
              u.syncObj();
              u.mapIndex = mapIndex;
            }
          }
          if (u && o.type.tag.toLowerCase() === 'starbase' && of[0].team && !of[0].team.station)
            of[0].team.station = of[0].team.firstStation = u;
          continue;
        }
      }
      if (o.type.behaviors().has('MARKER') || o.type.bool('Is_Marker')) continue;
      if (isSuperweaponTarget(o.type)) {
        if (again) continue;
        if (w.tacticalSuperweapons.planet?.destroyed) this.placeDestroyedPlanetRemains(o);
        else w.tacticalSuperweapons.addTarget(this.placeScenery(o));
        continue;
      }
      if (!again) {
        w.addField(o.type, o.pos[0], o.pos[1], o.type.num('Scale_Factor', 1) * (o.scale || 1));
        this.addRadarField(w, o);
      }
      if (!getModelData(o.type.str('Space_Model_Name'))) continue;
      // In_Background only says where an object draws: a tactical superweapon placed on the map (AotR's Endor Death
      // Star, far out behind the battle) is still a unit the mission's scripts find and fire
      const scenery =
        (o.type.bool('In_Background') && !isTacticalSuperweapon(o.type)) || o.type.bool('Is_Decoration') || !o.type.behaviors().size;
      if (scenery) {
        if (!again) this.placeScenery(o);
        continue;
      }
      const authored = authoredMapOwner(this.setup, o);
      const side = authored
        ? teams.find(t => t.factionName === authored)
        : this.setup.attract && o.owner < 0
          ? teams.find(t => t.players.length && new RegExp('\\b' + t.factionName + '\\b', 'i').test(o.type.str('Affiliation')))
          : null;
      const attractOwner = this.setup.attract && !authored && o.owner >= 0 && factionOrder[o.owner] ? this.scriptPlayer(factionOrder[o.owner].name) : null;
      const u = w.spawn(o.type, attractOwner || (side ? side.players[0] : mapSide(o) || w.neutral), o.pos[0], o.pos[1], heading);
      if (u) w.mapObjects.set(mapIndex, [u]);
      if (u && !u.isSquad) {
        u.z = o.pos[2] + o.type.num('Layer_Z_Adjust', 0);
        tiltAsAuthored(u, o);
        u.syncObj();
        u.mapIndex = mapIndex;
      } else if (u) u.mapIndex = mapIndex;
    }
    for (const p of teams) {
      if (!p.station) continue;
      if (!p.spawnPoints.length) p.spawnPoints.push({ x: p.station.x + 500, y: p.station.y, heading: 0 });
      for (const sp of p.spawnPoints) sp.heading = Math.atan2(-sp.y, -sp.x);
    }
    w.specialWeaponSource = specialWeaponSource(map.objects);
    if (w.skirmish) placeSpecialWeapons(w, map.objects);
    if (w.skirmish)
      w.players.forEach((pl, k) => {
        const t = pl.team,
          list = pl.id >= 0 && pl.faction ? pl.faction.list('Space_Skirmish_AI_Default_Forces') : [];
        if (!t || !t.spawnPoints.length) return;
        const nth = t.players.indexOf(pl);
        list.forEach((name, i) => {
          const ty = db.type(name),
            sp = pl.spawn || t.spawnPoints[(i + nth) % t.spawnPoints.length];
          if (ty)
            w.spawn(
              ty,
              pl,
              sp.x + Math.cos(sp.heading) * (150 + 120 * i) - Math.sin(sp.heading) * 160 * nth,
              sp.y + Math.sin(sp.heading) * (150 + 120 * i) + Math.cos(sp.heading) * 160 * nth,
              sp.heading
            );
        });
      });
    w.recountPop();
  }

  startBenchmark(n) {
    const w = this.world,
      players = w.players;
    const sides = [players.find(p => p.team === w.teams[0]), players.find(p => p.team === w.teams[1])];
    const cols = Math.ceil(Math.sqrt(n * 1.6)),
      gap = this.setup.benchSpacing || 230;
    const mx = (w.max.x - w.min.x) * 0.025,
      my = (w.max.y - w.min.y) * 0.025;
    const inX = x => Math.max(w.min.x + mx, Math.min(w.max.x - mx, x)),
      inY = y => Math.max(w.min.y + my, Math.min(w.max.y - my, y));
    sides.forEach((p, side) => {
      const fleet = (this.benchFleets && this.benchFleets.get(p.factionName)) || benchFleet(p.factionName, this.setup.benchPads);
      if (!fleet.length) return;
      const dir = side ? -1 : 1,
        spawned = [];
      for (let i = 0; i < n; i++) {
        const type = fleet[i % fleet.length];
        if (!type) continue;
        const row = Math.floor(i / cols),
          col = i % cols;
        const e = w.spawn(type, p, inX(-dir * (1100 + row * gap)), inY((col - (cols - 1) / 2) * gap), dir > 0 ? 0 : Math.PI);
        if (e) spawned.push(e);
      }
      for (const e of spawned) orderMove([e], dir > 0 ? w.max.x - mx : w.min.x + mx, e.y, true);
    });
    w.recountPop();
    const rig = this.renderer.rig;
    rig.x = 0;
    rig.y = 0;
    rig.yaw = 0;
    rig.dist = 4200;
    rig.clamp();
    this.bench = this.benchOverlay(`${n} v ${n} ships`, { ships: `${n} vs ${n}` });
  }

  benchOverlay(label, result, seconds = BENCH_SECONDS) {
    return new BenchOverlay({
      label,
      result,
      seconds,
      renderer: this.renderer.renderer,
      parent: $('hud'),
      net: this.lock ? () => this.lock.netStats(TICK) : null,
      count: () => ({ units: this.world.units.filter(u => !u.dead && u.player.id >= 0).length, shots: this.world.projectiles.length })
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

  addRadarField(w, o) {
    const t = o.type;
    if (!(t.bool('Is_Asteroid_Field') || t.bool('Is_Nebula') || t.bool('Is_Ion_Storm'))) return;
    const data = getModelData(t.str('Space_Model_Name'));
    let box = data && (this.radarBoxes ||= new WeakMap()).get(data);
    if (data && !box) {
      const root = buildModel(data).root;
      root.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(root);
      box = b.isEmpty() ? [0, 0] : [b.max.x - b.min.x, b.max.y - b.min.y];
      this.radarBoxes.set(data, box);
    }
    let rx = box ? 0.25 * box[0] : 0,
      ry = box ? 0.25 * box[1] : 0;
    if (!(rx > 0)) rx = ry = 0.5;
    (w.radarFields ||= []).push({ x: o.pos[0], y: o.pos[1], rx, ry });
  }

  placeScenery(o, effects = false) {
    const data = getModelData(o.type.str('Space_Model_Name')),
      inst = data ? buildModel(data) : null;
    const g = new THREE.Group();
    if (inst) g.add(inst.root);
    g.position.set(o.pos[0], o.pos[1], o.pos[2] + o.type.num('Layer_Z_Adjust', 0));
    g.quaternion.setFromEuler(new THREE.Euler(o.rot[0] * DEG, o.rot[1] * DEG, o.rot[2] * DEG, 'ZYX')).multiply(_modelTurnQ);
    g.scale.setScalar(o.type.num('Scale_Factor', 1) * (o.scale || 1));
    this.renderer.scene.add(g);
    if (g.position.z < db.constants.num('SpaceFOWHeight', -80)) {
      let layer = 0;
      g.traverse(m => {
        if (!m.isMesh || Array.isArray(m.material)) return;
        if (!m.material.transparent) {
          m.renderOrder = -200;
          return;
        }
        const was = m.material,
          c = was.clone();
        if (was.uniforms) c.uniforms = was.uniforms;
        if (c.blending === THREE.NormalBlending) {
          c.blending = THREE.CustomBlending;
          c.blendSrc = c.premultipliedAlpha ? THREE.OneFactor : THREE.SrcAlphaFactor;
          c.blendDst = THREE.OneMinusSrcAlphaFactor;
        }
        c.transparent = false;
        m.material = c;
        m.renderOrder = -199 + Math.min(90, layer++);
      });
    }
    if (inst) {
      this.renderer.addIdle(inst, o.type.str('Space_Model_Name'));
      if (inst.billboards.length) this.renderer.sceneryBillboards.push(inst);
    }
    const particles = [];
    if (inst && effects)
      for (const px of inst.proxies || []) {
        if (px.hidden) continue;
        const pos = new THREE.Vector3(),
          handle = this.renderer.fxParticles.spawn(px.name, f => {
            px.bone.getWorldPosition(pos);
            f.x = pos.x;
            f.y = pos.y;
            f.z = pos.z;
            f.rot = 0;
            f.scale = g.scale.x;
            f.vx = f.vy = 0;
          });
        if (handle) particles.push(handle);
      }
    return {
      type: o.type,
      owner: 'Neutral',
      x: o.pos[0],
      y: o.pos[1],
      z: o.pos[2],
      rotation: o.rot.slice(),
      scale: o.scale || 1,
      dead: false,
      remove: () => {
        this.renderer.scene.remove(g);
        for (const handle of particles) handle.stop();
        this.renderer.idlers = this.renderer.idlers.filter(a => a.inst !== inst);
        this.renderer.sceneryBillboards = this.renderer.sceneryBillboards.filter(a => a !== inst);
      }
    };
  }

  // A world already destroyed shows what its planet prop leaves behind when a Death Star fires on it.
  placeDestroyedPlanetRemains(planetProp) {
    const transform = { x: planetProp.pos[0], y: planetProp.pos[1], z: planetProp.pos[2], rotation: planetProp.rot, scale: planetProp.scale || 1 };
    for (const name of planetProp.type.list('Death_By_TSW_Replacements')) {
      const type = db.type(name);
      if (type) this.tacticalReplacement(type, transform);
    }
  }

  tacticalReplacement(type, transform) {
    const file = type.str('Space_Model_Name');
    if (getModelData(file))
      this.placeScenery({ type, pos: [transform.x, transform.y, transform.z], rot: transform.rotation, scale: 1 }, true);
    else
      this.renderer.fxParticles.spawn(
        file,
        f => {
          f.x = transform.x;
          f.y = transform.y;
          f.z = transform.z;
          f.rot = transform.rotation[2] * DEG;
          f.scale = 1;
          f.vx = f.vy = 0;
        },
        { scale: type.num('Scale_Factor', 1) }
      );
  }

  noteDeath(e) {
    if (e.player.id >= 0 && (e.isSquad || !e.squad) && !e.isPad) {
      const m = this.losses.get(e.player.team) || this.losses.set(e.player.team, new Map()).get(e.player.team);
      m.set(e.type, (m.get(e.type) || 0) + 1);
    }
  }


  scriptEffect(kind, d) {
    if (kind !== 'scriptHighlight' || !d?.unit) return;
    const u = d.unit.isSquad ? d.unit.fighters?.[0] || d.unit : d.unit.members?.[0] || d.unit,
      parent = u.holder || u.obj || u.mesh || u.inst?.root;
    if (parent) tutorialFx(this).highlight(d.unit, d.on, { parent, kind: d.small ? 'Object_Highlight_Small' : 'Object_Highlight', z: d.z || 0 });
  }

  onEvent(kind, d) {
    if (kind === 'spaceShowcase') return this.ui?.showcase?.push(d);
    if (kind === 'scriptHighlight') return this.scriptEffect(kind, d);
    if (kind === 'upgrade' && this.setup.campaign && d.type?.behaviors?.().has('DUMMY_UPGRADE') && d.player?.factionName)
      (this.builtUpgrades ||= []).push({ type: d.type.name, owner: d.player.factionName });
    const me = this.human;
    this.reportView?.event(kind, d);
    if (kind === 'killed' && this.ui && this.ui.radar && d.unit && (!this.world.fog || (me && d.unit.seenBy & me.bit)))
      this.ui.radar.event('Default_Unit_Die', d.unit.x, d.unit.y);
    if (kind === 'beacon' && this.mirror && d.beacon.owner) (this.world.beacons ||= new Beacons()).add(d.beacon, this.world.time);
    if (kind === 'beacon' && me && d.beacon.owner?.team === me.team) {
      const b = d.beacon;
      this.audio.play(b.type.str('SFXEvent_Beacon_Placed'));
      this.ui?.radar?.event(b.type.str('Beacon_Radar_Map_Event_Name').trim(), b.x, b.y);
    }
    if (kind === 'interdict' && this.ui?.radar) {
      if (d.on) this.ui.radar.event('Interdict_Activated', d.unit.x, d.unit.y, d.unit);
      else this.ui.radar.remove(d.unit);
    }
    if (this.observer) {
      if (kind === 'gameover') this.gameOver(d.winner, !!d.ready);
      else if (kind === 'died') this.noteDeath(d.entity);
      return;
    }
    // In space Battlefront mode your side's AI calls in reinforcements and builds, so there is nothing to drag or
    // place: those RTS notices stay quiet.
    const quiet = !!this.spaceShooter;
    if (kind === 'reinforcementReady' && d.player === me && !quiet) {
      this.ui?.bar?.noteProductionReady(d.type);
      this.message(`${db.t(d.type.str('Text_ID')) || d.type.name} ready — call it in from Reinforcements`, 'good');
    } else if (kind === 'built' && d.player === me && !quiet && !d.replaced && d.entity?.isStructure) this.message(`${d.entity.name} ready`, 'good');
    else if (kind === 'upgrade' && d.player === me && !quiet) this.message(`${db.t(d.type.str('Text_ID'))} complete`, 'good');
    else if (kind === 'overrun' && me && d.team === me.team) this.audio.play(me.faction?.str('SFXEvent_HUD_Tactical_Victory_Near'));
    else if (kind === 'stationLevelLost' && me) {
      const friendly = d.unit.player.team === me.team,
        hostile = !friendly && d.unit.player.id >= 0;
      if (friendly || hostile)
        this.message(
          db.t(friendly ? 'TEXT_FRIENDLY_SPACE_STATION_LEVEL_LOST' : 'TEXT_ENEMY_SPACE_STATION_LEVEL_LOST'),
          'bad',
          'rgb(255, 24, 39)'
        );
    } else if (kind === 'stationUpgraded') {
      if (d.player.team === me.team) {
        if (this.ui.selection.includes(d.old)) this.ui.select([d.station]);
        this.message('Space station upgraded', 'good');
        audio.play(me.faction.str(d.player === me ? 'SFXEvent_Starbase_Upgraded' : 'SFXEvent_Starbase_Ally_Upgraded'));
      } else {
        this.message('The enemy has upgraded their space station', 'bad');
        audio.play(me.faction.str('SFXEvent_Starbase_Enemy_Upgraded'));
      }
    } else if (kind === 'captured') {
      if (d.player === me) this.message(`${d.pad.name} under your control`, 'good');
    } else if (kind === 'died') {
      const e = d.entity;
      this.noteDeath(e);
      if (e.player === me && !e.isSquad && e.visualRadius > 60) this.message(`${e.name} lost`, 'bad');
    } else if (kind === 'baseAttacked' && me && d.unit.player.team === me.team) this.message('Our space station is under attack!', 'bad');
    else if (kind === 'gameover') this.gameOver(d.winner, !!d.ready);
    else if (kind === 'teamDefeated' && me && d.team === me.team && !this.over && !this.observer) {
      if (this.setup.net) this.knockedOut();
      else this.gameOver(d.winner);
    }
    if (kind === 'built' && this.campaignBook && d.entity) {
      const m = this.campaignBook.called,
        t = d.player.team.id;
      if (!m.has(t)) m.set(t, []);
      m.get(t).push(d.entity);
    }
  }

  canRetreat() {
    return !!this.setup.campaign && !this.setup.linkedTactical && !this.spectator && !this.over && !this.tacticalVictory.winner;
  }
  retreatClicked() {
    if (!this.canRetreat()) return;
    if (this.lock) {
      this.command({ c: 'retreat' });
      return;
    }
    if (this.mirror) {
      const retreat = () => this.command({ c: 'retreat' });
      if (this.retreatingHere || !this.setup.campaign.autoResolve?.allowed) retreat();
      else openRetreatDialog(this, { retreat, autoResolve: () => this.autoResolveNow() });
      return;
    }
    if (this.retreat.active?.player === this.human) {
      this.retreat.cancel();
      return;
    }
    if (!checkRetreat(this, this.retreat, this.human)) return;
    const retreat = () => {
      if (this.canRetreat() && checkRetreat(this, this.retreat, this.human)) this.retreat.request(this.human);
    };
    if (this.setup.campaign.autoResolve?.allowed) openRetreatDialog(this, { retreat, autoResolve: () => this.autoResolveNow() });
    else retreat();
  }
  spaceRetreat(cb) {
    return spaceRetreat(this, cb);
  }
  retreatCameraStart(station, flyers, dir, marker) {
    const cine = (this.retreatCamera = new TacticalCinematics(this, { at: () => null, of: () => null }));
    cine.start(false);
    if (!cine.on) {
      this.retreatCamera = null;
      return;
    }
    const d = dir || { x: -1, y: 0, z: 0 },
      M = marker || { x: station?.x ?? 0, y: station?.y ?? 0, z: 0 };
    const q = 175.034,
      xy = Math.hypot(d.x, d.y) || 1,
      perp = d.x > 0 ? { x: d.y / xy, y: -d.x / xy } : { x: -d.y / xy, y: d.x / xy };
    const stationKey = offset => ({
      position: { x: station.x, y: station.y, z: station.z || 0 },
      offset,
      entity: station,
      rotate: false,
      last: null
    });
    cine.shots = {
      first: flyers
        ? {
            from: { x: M.x - q * d.x + 150 * perp.x, y: M.y - q * d.y + 150 * perp.y, z: M.z - q * d.z + 70 },
            target: { x: M.x + q * d.x, y: M.y + q * d.y, z: M.z + q * d.z }
          }
        : null,
      station: station ? { from: stationKey({ x: 0, y: -2000, z: 2000 }), target: stationKey({ x: 0, y: 0, z: 0 }) } : null
    };
    cine.shotNow = null;
  }
  retreatCameraFrame(frame) {
    const cine = this.retreatCamera;
    if (!cine?.on) return;
    const shot = frame >= (cine.shots.first ? 150 : 0) && cine.shots.station ? 'station' : cine.shots.first ? 'first' : 'station';
    if (cine.shotNow !== shot) {
      cine.shotNow = shot;
      const s = cine.shots[shot];
      cine.position = { from: s.from, to: null, start: 0, end: 0 };
      cine.target = { from: s.target, to: null, start: 0, end: 0 };
    }
    cine.tick = frame;
    cine.paint();
  }
  retreatCameraEnd() {
    this.retreatCamera?.stop();
    this.retreatCamera = null;
  }
  superweaponCamera(unit, target) {
    if (!this.cine) return;
    this.cine.stop();
    this.cine.start();
    this.cine.sequence = superweaponShot(this, unit, target);
  }
  retreatLine(...a) {
    showRetreatLine(...a);
  }
  startCinematicRetreat(id, seconds) {
    startCinematicRetreat(this, id, seconds);
  }
  stepCinematicJumps(dt) {
    stepCinematicJumps(this, dt);
  }

  autoResolveNow() {
    if (!this.canRetreat()) return;
    if (this.mirror) {
      if (this.paused && !this.lock) this.togglePause();
      this.command({ c: 'autoresolve' });
      return;
    }
    if (!checkRetreat(this, this.retreat, this.human)) return;
    if (this.paused) this.togglePause();
    autoResolveBattle(this, this.human);
  }

  campaignCheck() {
    campaignCheck(this);
  }

  // Campaign battle news from the battle thread.
  campaignWinner(team, suppressNotice, flags = null, final = false) {
    if (!team) return;
    this.tacticalVictory.winner ||= { team, type: 0, frames: 0, suppressNotice };
    const view = this.tacticalStory;
    if (final && view) {
      view.flags = new StoryFlags(flags || []);
      reportLinkedVictory(this, team.factionName);
      if (linkedParent(this)) this.mirror?.worker?.postMessage({ k: 'story', flags: view.flags.snapshot() });
    }
    this.tacticalVictoryNotice(team, suppressNotice);
  }
  campaignFinished(outcome) {
    const { credits, storyFlags, ...rest } = outcome;
    this.campaignCredits = credits;
    this.campaignOutcome = rest;
    if (storyFlags && this.tacticalStory) this.tacticalStory.flags = new StoryFlags(storyFlags);
  }
  // Linked mission scripts on the battle thread: the camera, screen effects and sound play here.
  cinematicCall(op, ...args) {
    const c = (this.tacticalCinematics ||= new TacticalCinematics(this, { at: v => v, of: v => v }));
    if (op === 'point') {
      const rig = this.renderer?.rig;
      if (rig && args[0]) {
        rig.x = args[0].x;
        rig.y = args[0].y;
      }
    } else if (op === 'start') {
      const a = args[0] || [];
      c.start(a.length ? a[0] : true);
    }
    else if (op === 'stop') c.stop();
    else if (op === 'key') c.key(args[0], args[2] || [], args[1]);
    else if (op === 'tactical' && args[0] !== undefined) c.transitionToTactical(Number.isFinite(args[0]) ? args[0] : 1);
  }
  linkedPresentationCall(name, args) {
    this.presentationOps?.[name]?.(...(args || []));
  }
  missionAudioCall(name, args) {
    (this.missionAudioOps ||= missionAudio(this))[name]?.(...(args || []));
  }
  // Escape during a cutscene: the story scripts on the battle thread decide whether it skips.
  storyEscape() {
    if (!this.mirrorCampaign || !this.mirror?.worker) return false;
    this.mirror.worker.postMessage({ k: 'story', escape: true });
    return true;
  }
  lockControls(on) {
    this.controlsLocked = !!on;
  }
  pauseWeatherAudio(on) {
    this.weatherAudioPaused = !!on;
  }
  retreatActive(on) {
    this.retreatingHere = !!on;
  }
  storyGoalOpened(request, popup, sound = true) {
    const view = this.tacticalStory;
    if (!view) return;
    addStoryGoal(view, request);
    if (popup) this.showStoryDialog?.(request);
    else this.notifyStoryGoal?.(request, sound);
    this.storyDialog?.refreshSummary();
  }
  // Tactical superweapons on the battle thread: the page's button and countdown follow its state.
  superweaponState(list, eligible, disableDepth) {
    const manager = this.world.tacticalSuperweapons;
    if (!manager) return;
    for (const [unit, state, target, speed, previousDistance] of list) {
      if (!unit) continue;
      if (!manager.record(unit)) manager.add(unit);
      const r = manager.record(unit);
      if (!r) continue;
      Object.assign(r, { state, speed, previousDistance, initialized: true, target: target >= 0 ? manager.targets[target] || null : null });
    }
    manager.eligible = () => eligible;
    manager.disableDepth = disableDepth;
  }
  superweaponTargetGone(index) {
    const t = this.world.tacticalSuperweapons?.targets[index];
    if (!t || t.dead) return;
    t.dead = true;
    t.remove?.();
  }
  superweaponHUDReset() {
    this.superweaponHUD?.reset();
  }
  superweaponMusic(name) {
    superweaponMusic(this, name);
  }
  openRetryDialog() {
    openRetryDialog(this);
  }
  storyCameraAxis(axis, v) {
    if (this.renderer && (axis === 'x' || axis === 'y')) this.renderer[axis] = v;
  }
  // A story reward from the battle thread that only changes what is shown here.
  storyReward(reward, rewards, name, owner) {
    const host = { game: this, errors: new Map(), plot: owner ? { owner } : null };
    try {
      tutorialReward(host, { reward, rewards, name, plot: host.plot });
    } catch (error) {
      console.warn('story reward', reward, error);
    }
  }
  storyState(s) {
    this.reinforcementsEnabled = s.reinforcements || undefined;
    this.advisorEnabled = s.advisor || undefined;
    this.world.fog = s.fog;
    this.setup.fog = s.fog;
    if (s.market) this.world.market = s.market;
    this.world.powerOverrides = s.powers || undefined;
    if (!!this.skirmishRules !== s.skirmishRules) {
      this.skirmishRules = s.skirmishRules;
      this.world.tacticalRules = setSkirmishRules(s.skirmishRules);
    }
    this.ui?.refresh?.();
  }
  storyObjectivesChanged(objectives) {
    if (this.tacticalStory) this.tacticalStory.objectiveView = objectives;
  }
  storyGoalsChanged(goals) {
    const view = this.tacticalStory;
    if (!view) return;
    mergeStoryGoals(view, goals);
    this.storyDialog?.refreshSummary();
  }

  campaignVictoryStep() {
    if (!this.campaignBook || this.over) return;
    if (this.campaignBook.support) {
      tickStationOrder(this);
      this.stationSupportHud?.update();
    }
    if (this.campaignBook.boarding) {
      const frozen = this.paused || this.cine?.on || this.controlsLocked || this.tacticalCinematics?.on || this.retreat?.active || this.tacticalVictory.winner;
      stepBoarding(this.setup.campaign, this.campaignBook, frozen);
      this.recoveryHud?.update();
    }
    const outcome = campaignVictoryStep(this);
    if (!outcome) return;
    this.campaignOutcome = outcome;
    this.world.onEvent('gameover', { winner: this.world.winner, ready: true });
  }

  returnToGalaxy() {
    const cb = this.setup.campaign;
    if (this.campaignOutcome && this.world.tacticalSessions)
      this.campaignOutcome.credits = this.mirrorCampaign ? this.campaignCredits : this.tacticalCredits();
    if (linkedParent(this)) {
      const result = { ...this.campaignOutcome, storyFlags: this.tacticalStory?.flags.snapshot() };
      linkedParent(this).returnLinkedTactical(result);
      return;
    }
    const { galaxy, ...result } = this.campaignOutcome || {};
    result.storyDelayed = this.storyDelayed || [];
    if (this.builtUpgrades?.length) result.upgradesBuilt = this.builtUpgrades.slice();
    // a story battle hands its story flags back too (see MpBattles.finishLinked)
    if (this.setup.linkedTactical) result.storyFlags = this.tacticalStory?.flags?.snapshot?.() || [];
    if (mpBattleParent()) {
      mpBattleParent().mpBattles.returned(result);
      return;
    }
    stageStart({ mode: 'galactic', players: [], teamFactions: [], campaign: cb.campaignName, restore: galaxy || cb.galaxy, result });
  }

  tacticalCredits() {
    return tacticalCredits(this.world);
  }

  knockedOut() {
    if (this.watching) return;
    this.watching = true;
    this.spectator = true;
    this.reveal = true;
    this.ui?.select?.([]);
    this.message('You are out of the battle. You are watching the rest of it with full vision.', 'bad');
  }

  gameOver(winner, ready = false) {
    this.over = true;
    if (this.observer) {
      const t = this.world.time;
      $('menuTitle').textContent = this.spectatorView ? this.spectatorView.winnerTitle(winner) : 'Battle over';
      $('menuBody').innerHTML = `<p class="hint">Time ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}</p>`;
      $('resumeBtn').textContent = 'Keep watching';
      this.spectatorView?.finished(winner);
      setTimeout(
        () =>
          showSummary(this, true, winner).then(shown => {
            if (!shown) this.toggleMenu();
          }),
        ready ? 0 : 2500
      );
      return;
    }
    this.setup.net?.rankedFinish?.(winner?.id); // Space victory identifies a Team; land victory uses its numeric id.
    const won = winner === this.human.team;
    this.reportView?.finished(winner);
    const s = this.human.stats,
      t = this.world.time;
    $('menuTitle').textContent = won ? 'Victory' : 'Defeat';
    $('menuBody').innerHTML = `<p class="hint">Time ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')} ·
      Built ${s.built} · Destroyed ${s.killed} · Lost ${s.lost}</p>`;
    $('resumeBtn').textContent = 'Keep watching';
    if (!this.victoryNotified) this.tacticalVictoryNotice(winner);
    if (this.warGame) return;
    if (this.spaceShooter) {
      this.spaceShooter.ended(won, () =>
        this.showSummary(won).then(shown => {
          if (!shown) this.toggleMenu();
        })
      );
      return;
    }
    setTimeout(
      () =>
        this.showSummary(won).then(shown => {
          if (!shown) this.toggleMenu();
        }),
      ready ? 0 : 2500
    );
  }

  tacticalVictoryNotice(winner, suppress = false) {
    if (this.victoryNotified) return;
    this.victoryNotified = true;
    const human = this.human,
      notice = tacticalAnnouncement(this.world, human, winner);
    if (!suppress && notice.sound) audio.play(human.faction.str(notice.sound));
    const ev = db.music.get(human.faction.str(notice.music).toUpperCase());
    if (ev) audio.setPlaylist(ev.list('Files'), true, true);
    if (!suppress && notice.text) this.superweaponHUD?.victory(notice.text, notice.ally);
  }

  showSummary(won) {
    return showSummary(this, won, this.human.team);
  }

  message(text, cls, color, life, speaker) {
    battleMessage($('messages'), text, cls, color, life, speaker);
  }

  resumeModeMusic() {
    const m = this.music;
    if (!m) return;
    const mode = m.mode || 'ambient';
    m.mode = '';
    this.setMusic(mode);
  }

  setMusic(mode, fade = false) {
    const m = this.music,
      list = m[mode] && m[mode].length ? m[mode] : m.battle.length ? m.battle : m.ambient;
    if (m.mode === mode || !list.length) return;
    m.mode = mode;
    audio.setPlaylist(list, fade);
  }

  updateMusic() {
    const m = this.music,
      w = this.world;
    if (!m || this.over || this.victoryNotified || this.setup.attract || w.tacticalSuperweapons?.disableDepth) return;
    const fought = w.lastViewerCombat ?? -1e9;
    if (m.mode !== 'battle' && fought > (m.seen ?? -1e9)) this.setMusic('battle', true);
    else if (m.mode === 'battle' && w.time - fought >= m.peace * viewPrefs.peaceDelay) this.setMusic('ambient', true);
    m.seen = fought;
  }

  updateSpotted() {
    const w = this.world,
      me = this.human;
    if (this.over || this.setup.attract || this.setup.benchmark || w.time < (this.spotCheck ?? 0)) return;
    this.spotCheck = w.time + 0.5;
    if (!this.spotLines) {
      this.spotLines = new Map();
      for (const [name, ev] of me.faction.tuples('SFXEvent_Unit_Type_Spotted')) {
        const t = db.type(name);
        if (!t || !ev) continue;
        this.spotLines.set(t.name.toUpperCase(), ev);
        const ship = db.type(t.str('Unique_Space_Unit'));
        if (ship) this.spotLines.set(ship.name.toUpperCase(), ev);
      }
    }
    for (const u of w.units) {
      if (u.dead || u.hyper || u.spotLine || u.player.id < 0 || u.player.team === me.team) continue;
      const ev = this.spotLines.get(u.type.name.toUpperCase());
      if (!ev || (w.fog && !w.canSee(me, u))) continue;
      u.spotLine = true;
      audio.playFor(me, ev);
    }
  }

  togglePause(manual = true) {
    toggleTacticalPause(this,manual);
    if (!this.paused) this.ui?.tacticalPlan?.commit();
  }
  setEnvironmentIndex(n) {
    const envs = this.map?.environments || [];
    if (!envs.length) return;
    const i = Math.max(0, Math.min(envs.length - 1, n | 0));
    this.map.environment = envs[i];
    this.map.activeEnvironment = i;
    this.renderer.setEnvironment(envs[i]);
  }
  setSpeed(s) {
    if (this.lock) {
      if (s !== this.speed) this.lock.setSpeed(s);
    } else this.speed = s;
  }

  command(cmd) {
    if (this.observer || this.replayTakeoverWaiting || this.setup.replay?.review) return null;
    if (this.spectator) {
      this.message('You are watching this battle.', 'bad');
      return null;
    }
    if (this.ui?.tacticalPlan?.capture(cmd)) return null;
    if (this.lock) {
      if (this.lock.command(cmd) === false) {
        const why = this.setup.net.me === this.reserveSupport ? 'Only Support’s assigned units can take this field order' : 'Support owns this order in the current assignment';
        this.message(why, 'bad');
        return { why };
      }
      return null;
    }
    if (this.mirror) {
      this.mirror.command(cmd);
      return null;
    }
    this.tacticalStory?.command?.(this.world, cmd);
    const r = execute(this.world, this.human, cmd);
    this.commandResult(cmd, r);
    return r;
  }

  stepAIs() {
    const ais = this.ais,
      n = ais.length,
      G = this.world.goals;
    if (!n) return;
    const first = (this.aiTurn = ((this.aiTurn || 0) + 1) % n);
    if (G) {
      if (this.lock) G.budget = AI_STEP_WORK;
      else G.deadline = performance.now() + AI_STEP_MS;
    }
    try {
      for (let i = 0; i < n; i++) {
        const ai = ais[(first + i) % n];
        if (!this.sandbox?.commanderIdle(ai.player)) ai.update(TICK);
      }
    } finally {
      if (G) {
        G.deadline = undefined;
        G.budget = undefined;
      }
    }
  }

  commandResult(cmd, r) {
    if (r.why) {
      if (cmd.c === 'retreat' || cmd.c === 'autoresolve') this.message(r.why, 'bad');
      if (cmd.c === 'build' || cmd.c === 'ability' || cmd.c === 'reinforce' || cmd.c === 'special' || cmd.c === 'withdraw') {
        const hand = this.ui?.placing;
        if (cmd.c === 'reinforce' && hand && this.ui.commandFeedback) this.ui.commandFeedback.reject('drop', r.why, { x: hand.x, y: hand.y });
        else this.message(r.why, 'bad');
        this.audio.play('GUI_Bad_Sound');
      }
      if (cmd.c === 'build' && /population cap/i.test(r.why)) this.audio.play(this.human.faction.str('SFXEvent_Tactical_Pop_Cap_Reached'));
    }
  }

  beaconAvailable() {
    return !!this.lock && !!beaconType(this.human?.faction);
  }

  teamPingAvailable() {
    return !!this.setup.net && this.beaconAvailable();
  }

  beaconReady() {
    const w = this.world;
    return this.beaconAvailable() && (!w.beacons || w.beacons.ready(this.human, w.time));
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
    dlg.check('IDC_TEAM_MEMBERS_ONLY', team, v => {
      team = this.chatTeam = v;
      box?.focus();
    });
    const box = dlg.edit('IDC_IME_EDITBOX');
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
    this.message(chatText(from, text, team), 'chat', from.color?.getHexString ? '#' + from.color.getHexString() : from.color || '');
    if (!mine) this.audio.play('GUI_Common_Chat_Receive');
  }

  switchSides(target = '') {
    if (this.setup.net || this.observer || !this.human) return false;
    const list = this.world.players,
      from = list.indexOf(this.human),
      to = switchTarget(list.length, from, i => !!list[i].faction?.bool('Is_Debug_Switchable_To', false), i => list[i].factionName, target);
    if (to === from || !list[to]) return false;
    const old = this.human,
      next = list[to];
    old.human = false;
    old.difficulty ||= 'medium';
    next.human = true;
    // With the battle on its own thread the computer players live there; it switches its sides too.
    if (this.mirror) this.mirror.command({ c: 'switchSides', to: next.id });
    else {
      this.ais = (this.ais || []).filter(a => a.player !== next);
      if (!old.team.mapSide) this.ais.push(new SkirmishAI(this.world, old, old.difficulty));
    }
    this.human = next;
    this.audio.human = next;
    this.world.viewer = next;
    this.ui?.refresh?.();
    return true;
  }
  // A faction a story script brings into the battle under a computer player type (ScriptHost.inBattle).
  addComputerPlayer(player) {
    const ai = new SkirmishAI(this.world, player, player.difficulty || 'medium');
    this.ais.push(ai);
    aiFreeStore(player.factionName, player.aiPlayerType)
      .then(fs => {
        if (this.scripts && fs.space) this.scripts.freeStore(player, fs.space, () => ai.mine().filter(e => !e.aiPlan), ai);
      })
      .catch(() => {});
    return ai;
  }
  takeOver(p) {
    const pre = this.takeovers?.get(p);
    if (!pre?.brain || p.defeated) return false;
    p.human = false;
    p.difficulty = 'medium';
    const ai = new SkirmishAI(this.world, p, 'medium', pre.brain);
    this.ais.push(ai);
    if (this.scripts && pre.fs?.space) this.scripts.freeStore(p, pre.fs.space, () => ai.mine().filter(e => !e.aiPlan), ai);
    return true;
  }

  async prepareLockstep() {
    progress('Preparing the battle', 1);
    const humans = this.world.players.filter(p => p.human);
    this.takeovers = new Map(
      await Promise.all(
        humans.map(async p => [
          p,
          {
            brain: await loadSpaceBrain(p.factionName).catch(() => null),
            fs: await aiFreeStore(p.factionName).catch(() => null)
          }
        ])
      )
    );
    await Promise.all([
      this.world.paths.deterministic(),
      this.scripts ? this.scripts.preloadAll() : null,
      ...this.ais.map(ai => ai.brainReady),
      ...(this.freeStores || [])
    ]);
    this.speed = 1;
    this.lock = new Lockstep(this, this.setup.net);
    this.lock.onPause = on => showPauseView(this,on);
    progress('Waiting for the other players', 1);
    await this.lock.ready();
    if (window.autofireDefault) this.command({ c: 'autofire', on: true });
    this.missTicker = ticker(TICK * 1000, () => this.missedFrame());
  }
  wantsWorker() {
    return (
      (this.setup.spaceWorker !== undefined ? !!this.setup.spaceWorker : !new URLSearchParams(location.search).has('nospaceworker')) &&
      // These Universal battle setups have page-owned reserve tickets, boarding, or authored deployment.
      !this.warSpec && !this.convoyRun && !this.scoutCounters && !this.fighterDrill && !this.raceOn && !this.practiceConfig && !this.holdoutRules && !this.spaceRelays && !this.commanderStyle && !this.setup.campaign?.galaxy?.universalPath && !this.setup.campaign?.vesselBattle &&
      !this.shieldOn && !this.screenOn && !this.doctrineOn && !this.setup.carrierRecovery && !this.setup.sensorDecoys && !this.setup.campaign?.stationSupport && !this.setup.campaign?.recovery &&
      !(!this.setup.campaign && authoredBattle(this.setup) && !this.setup.instant) &&
      (!this.setup.campaign || this.conquestOnBattleThread()) &&
      !this.setup.attract
    );
  }

  // Campaign space battles run on the battle thread: conquest, story plots, linked missions, tutorials and tactical
  // superweapons, alone or in multiplayer. ?nocampaignworker (here or on the page holding this frame) keeps them on the page.
  conquestOnBattleThread() {
    const off = w => {
      try {
        return new URLSearchParams(w.location.search).has('nocampaignworker');
      } catch {
        return false;
      }
    };
    // Battles in a galaxy's frame follow the switch on the page that holds them.
    return !!this.setup.campaign && !off(window) && !(window.top !== window && off(window.top));
  }

  shouldRecord() {
    const setup = this.setup;
    if (!this.wantsWorker() || setup.campaign || setup.net || setup.restore || setup.benchmark || setup.spectate) return false;
    return !!setup.replay || window.recordBattles !== false;
  }

  replayFinished(result) {
    this.paused = true;
    this.replayReceipt = result;
    this.replayDesk?.finished(result);
    const focus = this.setup.replay?.focus;
    if (focus && Number.isFinite(focus.x) && Number.isFinite(focus.y) && result.drift === null) {
      const rig = this.renderer.rig;
      rig.x = focus.x;
      rig.y = focus.y;
      rig.clamp();
      this.ui.following = null;
    }
    if (this.replayTakeoverWaiting) this.showTakeover(result);
    const checks = result.checked ? ` ${result.checked} checkpoint${result.checked === 1 ? '' : 's'} compared` : '';
    if (result.drift === null)
      this.message(`Replay reached the reported moment and is paused.${checks ? checks + ', all matched the recording.' : ''}`, 'good');
    else
      this.message(
        `Replay reached the reported moment and is paused, but it drifted from the recording at ${(result.drift / 30).toFixed(0)} s (step ${result.drift}).${checks}`,
        'bad'
      );
  }

  showTakeover(result) {
    const node = (this.replayTakeoverPanel = document.createElement('div'));
    node.className = 'replay-takeover';
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    node.append(status);
    $('hud').append(node);
    if (result.drift !== null || this.over) {
      status.textContent = 'Takeover unavailable: the replay drifted or the battle already ended.';
      return;
    }
    status.textContent = 'Replay paused before the event. Take command to try a new branch.';
    const go = document.createElement('button');
    go.type = 'button';
    go.textContent = 'Take command';
    go.onclick = () => {
      if (!this.replayTakeoverWaiting || this.over) return;
      this.replayTakeoverWaiting = false;
      this.paused = false;
      status.textContent = 'You command this branch.';
      go.textContent = 'Download branch replay';
      go.onclick = async () => {
        go.disabled = true;
        try {
          const replay = await captureReplay(this);
          if (!replay) throw Error('Recording unavailable');
          downloadReplay(replay, 'battle-branch');
        } catch { status.textContent = 'Could not download the branch. Try again.'; }
        finally { go.disabled = false; }
      };
    };
    node.append(go);
  }

  setLanguage(language) {
    return switchLanguage(language);
  }
  async endLoading() {
    window.loadLog?.push([Math.round(performance.now()), 'Loaded', diag.preloaded]);
    const direct = this.setup.benchmark || this.setup.restore || this.setup.direct || this.setup.net || this.setup.shooterNet;
    await endLoadScreen({
      direct,
      hold: on => {
        this.paused = on;
      },
      unlock: () => audio.unlock()
    });
  }

  touchView(dx, dy, turn) {
    this.ui?.touchView(dx, dy, turn);
  }

  toggleMenu() {
    this.menus.toggle().then(ok => {
      if (!ok) this.plainMenu();
    });
  }

  plainMenu() {
    const m = $('menu');
    const open = m.classList.toggle('hidden') === false;
    if (!this.over) {
      this.paused = open;
      $('menuTitle').textContent = 'Paused';
      $('menuBody').innerHTML = '';
      $('resumeBtn').textContent = 'Resume';
    }
  }

  remember() {
    const w = this.world;
    (this.poses ||= new UnitPoses()).remember(w.units);
    for (const q of w.squads) {
      if (q.dead) continue;
      if (q.cx === undefined) {
        q.px = q.x;
        q.py = q.y;
      } else {
        q.px = q.cx;
        q.py = q.cy;
      }
      q.cx = q.x;
      q.cy = q.y;
    }
    for (const p of w.projectiles) {
      if (p.cx === undefined) {
        p.px = p.x;
        p.py = p.y;
        p.pz = p.z;
        p.pa = p.age;
      } else {
        p.px = p.cx;
        p.py = p.cy;
        p.pz = p.cz;
        p.pa = p.ca;
      }
      p.cx = p.x;
      p.cy = p.y;
      p.cz = p.z;
      p.ca = p.age;
    }
  }

  present(k) {
    const w = this.world;
    const su = this.shownUnits || (this.shownUnits = []),
      sq = this.shownSquads || (this.shownSquads = []),
      sp = this.shownShots || (this.shownShots = []);
    su.length = 0;
    sq.length = 0;
    sp.length = 0;
    if (this.poses) this.poses.present(w.units, k, su);
    for (const q of w.squads) {
      if (q.dead || q.cx === undefined || (q.px === q.cx && q.py === q.cy && q.cx === q.x && q.cy === q.y)) continue;
      q.tx = q.x;
      q.ty = q.y;
      q.x = q.ix = q.px + (q.cx - q.px) * k;
      q.y = q.iy = q.py + (q.cy - q.py) * k;
      sq.push(q);
    }
    const shots = w.projectiles;
    for (let i = 0; i < shots.length; i++) {
      const p = shots[i];
      if (p.dead || p.cx === undefined) continue;
      p.tx = p.x;
      p.ty = p.y;
      p.tz = p.z;
      p.ta = p.age;
      p.x = p.px + (p.cx - p.px) * k;
      p.y = p.py + (p.cy - p.py) * k;
      p.z = p.pz + (p.cz - p.pz) * k;
      if (p.ca !== undefined && p.pa !== undefined) p.age = p.pa + (p.ca - p.pa) * k;
      sp.push(p);
    }
  }

  settle() {
    const su = this.shownUnits,
      sq = this.shownSquads,
      sp = this.shownShots;
    if (!su) return;
    if (this.poses) this.poses.settle(su);
    for (const q of sq) {
      if (q.x === q.ix) q.x = q.tx;
      if (q.y === q.iy) q.y = q.ty;
    }
    for (let i = 0; i < sp.length; i++) {
      const p = sp[i];
      p.x = p.tx;
      p.y = p.ty;
      p.z = p.tz;
      p.age = p.ta;
    }
    su.length = 0;
    sq.length = 0;
    sp.length = 0;
  }

  missedFrame() {
    if (this.over) {
      this.missTicker.stop();
      return;
    }
    const now = performance.now();
    if (!document.hidden && now - this.last < 3 * TICK * 1000) return;
    const real = Math.max(0, Math.min(0.1, (now - this.last) / 1000));
    this.last = now;
    if (this.mirror) this.mirror.frame(real);
    else this.lockFrame(real);
  }

  lockFrame(real) {
    const w = this.world,
      lock = this.lock;
    this.settle();
    const behind = lock.behind();
    if (this.paused) this.owed = 0;
    this.owed = Math.min((this.owed || 0) + (this.paused ? 0 : real * this.speed), (4 + behind * TURN) * TICK);
    if (behind > 1) this.owed = Math.max(this.owed, Math.min(behind, 3) * TICK);
    const t0 = performance.now();
    for (;;) {
      if (!this.midStep) {
        if (!w.paths.ready() || this.artHeld() || !lock.step()) break;
        if (this.paused) {
          this.owed = 0;
          break;
        }
        this.giveLateModels();
        w.updateBegin(TICK);
        this.midStep = true;
      }
      if (this.owed < TICK) {
        if (!this.paused) w.updateSome(Math.ceil(w.units.length * Math.min(1, (this.owed + real * this.speed) / TICK)));
        break;
      }
      w.updateSome(Infinity);
      w.updateEnd();
      this.midStep = false;
      diag.lap('logic');
      if (!w.aiSuspended) this.stepAIs();
      if (this.scripts) this.scripts.update(TICK);
      if (this.advisor) this.advisor.update(TICK);
      this.campaignVictoryStep();
      this.instant?.step(TICK);
      this.retreat?.step(TICK);
      this.stepCinematicJumps(TICK);
      diag.lap('ai');
      this.remember();
      lock.stepped();
      this.owed -= TICK;
    }
    lock.frame(
      this.owed / TICK,
      1,
      !w.paths.ready() ? 'route planning' : this.artHolds?.size ? 'loading art' : null,
      performance.now() - t0
    );
    if (lock.started && !this.paused && this.owed >= TICK) {
      if ((this.stalled = (this.stalled || 0) + real) > 2 && !this.stallSaid) {
        this.stallSaid = true;
        const who = w.paths.ready() ? lock.waitingFor() : [];
        this.message(who.length ? `Waiting for ${who.join(', ')}…` : 'Waiting…', 'bad');
      }
    } else {
      this.stalled = 0;
      this.stallSaid = false;
    }
    this.present(lock.started ? Math.min(1, this.owed / TICK) : 0);
    diag.lap('logic');
  }

  frame(now) {
    this.pauseView?.sync();
    if (this.modeSuspended) return;
    requestAnimationFrame(this.frame);
    // a battle draws at most the frame cap (the menu backdrop at most MENU_FPS); the benchmark measures uncapped
    if ((this.frameGate ||= new FrameGate(this.setup.benchmark ? 0 : this.setup.attract ? menuFrameCap : frameCap)).skip(now)) return;
    diag.begin(now);
    const real = Math.max(0, Math.min(0.1, (now - this.last) / 1000));
    if (this.bench) this.bench.tick(now - this.last, now);
    this.last = now;
    if (this.mirror) {
      this.spaceNet?.clientFrame(real);
      this.mirror.frame(real);
      this.spaceNet?.afterMirror(real);
      diag.lap('logic');
    } else if (this.lock) this.lockFrame(real);
    else if (!this.paused && !this.tacticalMovies?.pausesMode) {
      const w = this.world;
      this.settle();
      this.owed = Math.min((this.owed || 0) + real * this.speed, 4 * TICK);
      for (;;) {
        if (!this.midStep) {
          w.updateBegin(TICK);
          this.midStep = true;
        }
        if (this.owed >= TICK) {
          w.updateSome(Infinity);
          w.updateEnd();
          diag.lap('logic');
          if (!w.aiSuspended) this.stepAIs();
          if (this.scripts) this.scripts.update(TICK);
          if (this.advisor) this.advisor.update(TICK);
          this.campaignVictoryStep();
          this.instant?.step(TICK);
          if (!this.over) {
            if (this.reliefHud && this.setup.campaign.relief === 'supported') {
              const yard = this.campaignBook.reliefYard;
              tendReliefYard(w, yard, TICK);
              if (!yard || yard.dead) {
                const lost = 'Relief Line II · repair shipyard unavailable';
                if (this.reliefHud.textContent !== lost) this.reliefHud.textContent = lost;
              }
            }
            this.convoy?.step();
            this.screenDrill?.step();
            this.holdout?.step();
            this.relays?.step();
            this.race?.step();
            this.warGame?.step();
            if (this.shieldSpace && !this.over) spaceShieldStep(this);
          }
          this.retreat?.step(TICK);
          this.stepCinematicJumps(TICK);
          diag.lap('ai');
          this.remember();
          this.spaceNet?.hostStep();
          this.midStep = false;
          this.owed -= TICK;
          continue;
        }
        w.updateSome(Math.ceil(w.units.length * Math.min(1, (this.owed + real * this.speed) / TICK)));
        break;
      }
      this.present(this.owed / TICK);
      diag.lap('logic');
    }
    const storyDelta = this.paused || this.tacticalMovies?.pausesMode ? 0 : real * this.speed;
    this.scripts?.updateStory(storyDelta);
    this.tacticalCinematics?.update(storyDelta);
    this.tacticalMovies?.update(real, !!this.paused || (!!this.menus?.open && !this.setup.attract));
    this.movies?.update(real);
    this.tacticalStory?.update();
    tacticalIntro(this);
    stepTacticalSpeech(this, real);
    if (this.tutorialFx || this.dualFlash) {
      stepDualFlash(this, real);
      this.tutorialFx?.update(real);
    }
    this.linkedPresentation?.update(real, !!this.menus?.open);
    this.linkedPresentation?.paint();
    this.ui.update(real);
    this.fightingRetreat?.update();
    this.spaceShooter?.frame(real);
    this.superweaponHUD?.update(real);
    diag.lap('hud');
    const rig = this.renderer.rig;
    const cine = this.cine;
    this.updateMusic();
    this.updateSpotted();
    if (cine.on && cine.lookX !== undefined) {
      audio.listener.x = cine.lookX;
      audio.listener.y = cine.lookY;
      audio.listener.dist = Math.max(300, cine.camDist);
    } else {
      audio.listener.x = rig.x;
      audio.listener.y = rig.y;
      audio.listener.dist = rig.dist;
    }
    {
      const c = this.renderer.camera.position;
      audio.listener.cx = c.x;
      audio.listener.cy = c.y;
      audio.listener.cz = c.z;
      audio.listenFrom(this.renderer.camera);
    }
    if ((this.loopTimer = (this.loopTimer || 0) - real) <= 0) {
      this.loopTimer = 0.2;
      const em = this.paused ? [] : this.world.loopEmitters(this.emitters || (this.emitters = []));
      const star = cine.on && cine.subject && !cine.subject.dead ? cine.subject : null;
      const focus = star && star.type.str('SFXEvent_Engine_Cinematic_Focus_Loop');
      if (focus && !this.paused) em.push({ id: 'cine', event: focus, x: audio.listener.x, y: audio.listener.y });
      audio.setLoops(em);
    }
    diag.lap('sound');
    this.renderer.sampleBattleBudget(real, this.world, !this.setup.attract && !this.paused && !cine.on && !this.warming);
    this.renderer.render(this.world, this.paused ? 0 : real * this.speed, g => this.spaceShooter?.overlay(g) || this.ui.drawOverlay(g));
    diag.end();
  }
}

async function boot() {
  installInterfaceTips();
  // The ordinary Universal title mount can read its atlas while the game DB and
  // interface load. Never compete with a ticketed campaign, save, or tactical boot.
  const universalHost = document.querySelector('meta[name="swr-universal"]')?.content;
  const profileId = document.querySelector('meta[name="swr-pack-revision"]')?.content.split(':')[0];
  let earlyPreviews;
  if (universalHost && topFrame() && (!location.search || location.search === '?universal-mode=profile-play')) {
    try {
      if (!sessionStorage.getItem('swr-load') && !sessionStorage.getItem('swr-start')) earlyPreviews = titlePreviews(profileId || 'stock');
    } catch {}
  }
  mark('Starting the service worker');
  await startServiceWorker();
  mark('Checking for a new build');
  const build = await ensureCurrentBuild();
  try {
    sessionStorage.removeItem('swr-relinked');
    sessionStorage.removeItem('swr-module-retry');
  } catch {}
  await offerDesktopApp(new URLSearchParams(location.search));
  const tag = document.createElement('div');
  tag.id = 'buildTag';
  tag.textContent = 'build ' + build;
  document.body.appendChild(tag);
  splashProgress('Opening the game and mod folders');
  mark('Opening the game and mod folders');
  const local = await fromInstall();
  mark('Looking for the game data');
  if (!local && !(await assetsAvailable())) {
    showMessage('No game data found in this browser.');
    $('needData').classList.remove('hidden');
    return;
  }
  new Pointers(document.documentElement).set('POINTER_NORMAL');
  try {
    await loadGameData(progress, { universalProfile: universalHost ? profileId || 'stock' : undefined });
    progress('Loading interface', 1);
    await Promise.all([loadIcons(), loadRoleAtlas()]);
  } catch (e) {
    showMessage('Failed to load game data: ' + e.message);
    console.error(e);
    return;
  }
  setLiveryProfile(await loadContent(), document.querySelector('meta[name="swr-pack-revision"]')?.content);
  if (new URLSearchParams(location.search).has('army-painter')) {
    $('loading').classList.add('hidden');
    hideSplash();
    const { openArmyPainter } = await import('./game/army-painter.js');
    await openArmyPainter();
    leaveTo('index.html');
    return;
  }
  FACTIONS.push(...skirmishFactions());
  if (!FACTIONS.length) {
    showMessage('This game data has no faction that can be played in a skirmish.');
    return;
  }
  const { space: maps, land: landMaps, custom: customMaps } = await skirmishMaps();
  setTimeout(warmDynamicMaps, 4000);
  const anyMap = m => isDynamic(m) || [maps, landMaps, customMaps.space, customMaps.land].some(l => l.includes(m));
  const launch = setup =>
    setup.mode === 'galactic' && setup.net && !galaxyFrameSetup()
      ? (startGalaxyFrame(setup), Promise.resolve())
      : (autoColors(setup.players, setup.teamFactions, SLOT_COLORS),
        setup.mode === 'land'
          ? new LandGame(setup, { audio, progress })
          : setup.mode === 'galactic'
            ? new GalacticGame(setup, { audio, progress })
            : new Game({ benchmark: 0, ...setup }))
          .start()
          .catch(e => {
            console.error(e);
            if (setup.linkedTactical && !topFrame()) window.parent.game?.abortLinkedTactical(e.message);
            else showMessage('Failed to start: ' + e.message);
          });
  const leaveFor = mode => {
    if (window.game) endGame(mode || 'space');
  };
  const relaunch = setup => {
    leaveFor(setup.mode === 'land' ? 'land' : 'space');
    return launch(setup);
  };
  const sel = $('pickMap');
  const quickSpace = maps.length ? maps : customMaps.space,
    quickLand = landMaps.length ? landMaps : customMaps.land;
  for (const m of quickSpace) {
    const o = document.createElement('option');
    o.value = m;
    o.textContent = mapTitle(m);
    sel.appendChild(o);
  }
  const params = new URLSearchParams(location.search);
  const pref = quickSpace.find(m => m.toUpperCase().includes((params.get('map') || 'KUAT').toUpperCase()));
  if (pref) sel.value = pref;
  const label = f => db.t(db.faction(f).str('Text_ID')) || f;
  const other = f => FACTIONS.find(x => x !== f);
  const named = n => FACTIONS.find(f => f.toUpperCase() === (n || '').toUpperCase());
  const myFaction = named(params.get('faction')) || named('Empire') || FACTIONS[0];
  const foeFaction =
    named(params.get('enemy')) || (myFaction !== named('Rebel') && named('Rebel')) || FACTIONS.find(f => f !== myFaction) || myFaction;
  const getTeam1 = choices(
    $('pickTeam1'),
    FACTIONS.map(f => [f, label(f)]),
    myFaction
  );
  const getTeam2 = choices(
    $('pickTeam2'),
    FACTIONS.map(f => [f, label(f)]),
    foeFaction
  );
  const getCredits = choices(
    $('pickCredits'),
    [
      [2000, '2,000'],
      [4000, '4,000'],
      [6000, '6,000'],
      [8000, '8,000'],
      [15000, '15,000']
    ],
    +(params.get('credits') || 6000)
  );
  const getPop = choices(
    $('pickPop'),
    [
      [0, 'Default'],
      [20, '20'],
      [30, '30'],
      [50, '50'],
      [100, '100'],
      [200, '200'],
      [300, '300'],
      [500, '500'],
      [1000, '1000'],
      [2000, '2000'],
      [5000, '5000'],
      [9999, '9999']
    ],
    +(params.get('popcap') || 0)
  );
  const getFog = choices(
    $('pickFog'),
    [
      [true, 'On'],
      [false, 'Off']
    ],
    params.get('fog') !== '0'
  );

  const PALETTE = SLOT_COLORS;
  const MAX_PLAYERS = MAX_SLOTS;
  const players = [
    params.has('spectate')
      ? { human: false, team: 0, difficulty: params.get('difficulty') || 'medium', color: PALETTE[0], auto: true }
      : { human: true, team: 0, color: PALETTE[0], auto: true }
  ];
  const addBot = (team, difficulty = params.get('difficulty') || 'medium') => {
    if (players.length >= MAX_PLAYERS) return;
    const color = PALETTE.find(c => !players.some(p => p.color === c)) || PALETTE[players.length % PALETTE.length];
    players.push({ human: false, team, difficulty, color, auto: true });
  };
  addBot(1);
  for (let i = 0; i < +(params.get('allies') || 0); i++) addBot(0);
  for (let i = 1; i < +(params.get('enemies') || 1); i++) addBot(1);
  const list = $('players');
  const select = (options, value, onChange) => {
    const s = document.createElement('select');
    for (const [v, text] of options) {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = text;
      s.appendChild(o);
    }
    s.value = value;
    s.onchange = () => onChange(s.value);
    return s;
  };
  const renderPlayers = () => {
    list.replaceChildren();
    let bot = 0;
    for (const p of players) {
      const row = document.createElement('div');
      row.className = 'player';
      const name = document.createElement('span');
      name.className = 'pname';
      name.textContent = p.human ? 'You' : `Bot ${++bot}`;
      const team = select(
        [
          [0, 'Team 1'],
          [1, 'Team 2']
        ],
        p.team,
        v => {
          p.team = +v;
        }
      );
      const diff = p.human
        ? document.createElement('span')
        : select(
            [
              ['easy', 'Easy'],
              ['medium', 'Medium'],
              ['hard', 'Hard']
            ],
            p.difficulty,
            v => {
              p.difficulty = v;
            }
          );
      if (p.human) {
        diff.className = 'pdiff';
        diff.textContent = 'Player';
      }
      const color = document.createElement('input');
      color.type = 'color';
      color.value = p.color;
      color.oninput = () => {
        p.color = color.value;
      };
      const del = document.createElement('button');
      del.textContent = '✕';
      del.title = 'Remove';
      del.className = 'del';
      if (p.human) del.style.visibility = 'hidden';
      del.onclick = () => {
        players.splice(players.indexOf(p), 1);
        renderPlayers();
      };
      row.append(name, team, diff, color, del);
      list.appendChild(row);
    }
    $('addBot').disabled = players.length >= MAX_PLAYERS;
    $('lobbyError').textContent = '';
  };
  $('addBot').onclick = () => {
    const n0 = players.filter(p => p.team === 0).length;
    addBot(n0 <= players.length - n0 ? 0 : 1);
    renderPlayers();
  };
  renderPlayers();

  const startFromSave = (snap, report = alert) => {
    const why = validate(snap);
    if (why) {
      report(why);
      return;
    }
    if (!snap.campaign && snap.mode !== 'galactic' && !anyMap(snap.setup.mapFile) && !authoredBattle({...snap.setup,mode:snap.mode})) {
      report('This save is on a map that is not in your game data.');
      return;
    }
    audio.unlock();
    leaveFor(snap.mode === 'galactic' ? 'galactic' : snap.campaign ? snap.campaign.setup.mode : snap.mode);
    if (snap.mode === 'galactic') {
      new GalacticGame({ ...snap.setup, restore: snap.galaxy }, { audio, progress }).start().catch(e => {
        console.error(e);
        showMessage('Failed to load the save: ' + e.message);
      });
      return;
    }
    if (snap.campaign) {
      launch({ ...snap.campaign.setup, restore: snap }).catch?.(e => {
        console.error(e);
        showMessage('Failed to load the save: ' + e.message);
      });
      return;
    }
    if (snap.mode === 'land') {
      launch({ ...snap.setup, mode: 'land', players: snap.setup.players.map(p => ({ ...p })), restore: snap });
      return;
    }
    new Game({ ...snap.setup, mode:'space', players: snap.setup.players.map(p => ({ ...p })), restore: snap }).start().catch(e => {
      console.error(e);
      showMessage('Failed to load the save: ' + e.message);
    });
  };
  const loadSave = async id => {
    if (window.game?.setup?.net) {
      try {
        sessionStorage.setItem('swr-load', id);
      } catch {}
      leaveTo(location.pathname);
      return;
    }
    const snap = await whileLoading('save', '', () => getSave(id));
    if (snap) startFromSave(snap);
    else alert('That save could not be read.');
  };
  const fmtWhen = iso => {
    try {
      return new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return '';
    }
  };
  const renderSaves = async () => {
    const saves = (await listSaves()).filter(s => !s.mp);
    for (const box of document.querySelectorAll('.savelist')) {
      box.replaceChildren();
      if (!saves.length) {
        const e = document.createElement('p');
        e.className = 'hint';
        e.textContent = 'No saved games yet.';
        box.appendChild(e);
        continue;
      }
      for (const sv of saves) {
        const row = document.createElement('div');
        row.className = 'saverow';
        const info = document.createElement('div');
        info.className = 'saveinfo';
        const t = document.createElement('b');
        t.textContent = sv.name;
        const d = document.createElement('span');
        d.textContent = `${(sv.summary.factions || []).join(' vs ')} · ${fmtWhen(sv.saved)}`;
        info.append(t, d);
        const btn = (label, title, fn) => {
          const b = document.createElement('button');
          b.textContent = label;
          b.title = title;
          b.onclick = fn;
          return b;
        };
        row.append(
          info,
          btn('Load', 'Load this game', () => loadSave(sv.id)),
          btn('Download', 'Save it as a file on this computer', async () => {
            const snap = await getSave(sv.id);
            if (snap) downloadSave(snap);
          }),
          btn('✕', 'Delete this save', async () => {
            if (confirm(`Delete "${sv.name}"?`)) {
              await deleteSave(sv.id);
              renderSaves();
            }
          })
        );
        box.appendChild(row);
      }
    }
  };
  const saveStatus = (text, cls = '') => {
    for (const e of document.querySelectorAll('.savestatus')) {
      e.textContent = text;
      e.className = 'savestatus hint ' + cls;
    }
  };
  $('saveNow').onclick = async () => {
    const g = window.game;
    if (!g || g.over) {
      saveStatus('There is no battle in progress to save.', 'bad');
      return;
    }
    try {
      const snap = await snapshotNow(g);
      await putSave(snap);
      if (snap.scriptsLost) saveStatus(SCRIPTS_LOST_WARNING, 'bad');
      else saveStatus('Game saved.', 'good');
      renderSaves();
    } catch (e) {
      console.error(e);
      saveStatus('Could not save: ' + e.message, 'bad');
    }
  };
  for (const input of document.querySelectorAll('.saveimport')) {
    input.onchange = async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      try {
        const { snap } = await importSaveFile(file);
        saveStatus(`Imported "${snap.name}".`, 'good');
        renderSaves();
      } catch (e) {
        saveStatus(e.message, 'bad');
      }
    };
  }
  renderSaves();

  const go = () => {
    if (![0, 1].every(t => players.some(p => p.team === t))) {
      $('lobbyError').textContent = 'Each team needs at least one player.';
      return;
    }
    audio.unlock();
    if (params.get('mode') === 'galactic') {
      new GalacticGame(
        { campaign: params.get('campaign') || 'Sandbox_Equal_Footing_Empire', faction: params.get('faction') },
        { audio, progress }
      )
        .start()
        .catch(e => {
          console.error(e);
          showMessage('Failed to start: ' + e.message);
        });
      return;
    }
    if (params.has('sandbox')) {
      const land = params.get('mode') === 'land' && quickLand.length,
        list = land ? [...quickLand, ...customMaps.land] : [...quickSpace, ...customMaps.space],
        want = (params.get('map') || (land ? 'TATOOINE' : 'KUAT')).toUpperCase();
      launch(
        sandboxSetup({
          mode: land ? 'land' : 'space',
          mapFile: list.find(m => m.toUpperCase().includes(want)) || list[0],
          factions: FACTIONS,
          fog: params.get('fog') === '1'
        })
      );
      return;
    }
    if (params.get('mode') === 'land' && quickLand.length) {
      const want = (params.get('map') || 'TATOOINE').toUpperCase();
      const all = players.map(p => ({ ...p }));
      for (let i = 0, n = Math.min(6, +params.get('bots') || 0); i < n; i++)
        all.push({
          human: false,
          team: i % 2,
          difficulty: 'normal',
          color: ['#3aa0ff', '#ff8a2a', '#b46cff', '#35d0c0', '#d0d050', '#c0c0c0'][i]
        });
      const lbench = params.has('benchmark') ? Math.max(1, Math.min(200, +params.get('benchmark') || 30)) : 0;
      const lmp = params.has('mptest')
        ? { net: { session: { on: () => () => {}, send() {}, broadcast() {} }, me: 0 }, seed: +params.get('mptest') || 1 }
        : {};
      if (lmp.net)
        all.forEach(p => {
          if (p.human) Object.assign(p, { peer: 0, name: 'Test' });
        });
      launch({
        ...lmp,
        mode: 'land',
        benchmark: lbench,
        direct: true,
        preBuilt: params.get('prebuilt') !== '0',
        mapFile: [...quickLand, ...customMaps.land].find(m => m.toUpperCase().includes(want)) || quickLand[0],
        credits: getCredits(),
        popCap: lbench ? 9999 : getPop(),
        fog: lbench ? false : getFog(),
        teamFactions: [getTeam1(), getTeam2()],
        players: all,
        ...(params.has('spectate') ? { spectate: true } : {}),
        ...(params.has('mphost') ? { shooterNet: { role: 'host', room: params.get('mphost') } } : {})
      });
      return;
    }
    const bench = params.has('benchmark') ? Math.max(1, Math.min(400, +params.get('benchmark') || 100)) : 0;
    const benchSpacing = params.has('spacing') ? Math.max(20, +params.get('spacing') || 230) : 0;
    const mptest = params.has('mptest') ? { session: { on: () => () => {}, send() {}, broadcast() {} }, me: 0 } : null;
    new Game({
      ...(mptest ? { net: mptest, seed: +params.get('mptest') || 1 } : {}),
      benchmark: bench,
      benchSpacing,
      benchPads: params.has('padfleet'),
      direct: true,
      mapFile: sel.value,
      credits: getCredits(),
      popCap: bench ? 9999 : getPop(),
      fog: bench ? false : getFog(),
      teamFactions: [getTeam1(), getTeam2()],
      players: players.map(p => ({ ...p, ...(mptest && p.human ? { peer: 0, name: 'Test' } : {}) })),
      ...(params.has('spectate') ? { spectate: true } : {}),
      // a test host for space Battlefront multiplayer; others join with play.html?mpjoin=ROOM
      ...(params.has('mphost') && params.has('spaceshooter') ? { shooterNet: { role: 'host', room: params.get('mphost') }, spaceShooter: true } : {})
    })
      .start()
      .catch(e => {
        console.error(e);
        showMessage('Failed to start: ' + e.message);
      });
  };
  $('startBtn').onclick = go;
  hudButtons();
  $('resumeBtn').onclick = () => window.game?.plainMenu();
  $('quitBtn').onclick = () => toMainMenu();
  $('musicVol').value = audio.musicVolume;
  $('sfxVol').value = audio.sfxVolume;
  $('musicVol').oninput = e => audio.setMusicVolume(+e.target.value);
  $('sfxVol').oninput = e => {
    audio.sfxVolume = +e.target.value;
  };
  const saved = (() => {
    try {
      return JSON.parse(localStorage.getItem('swr-volume') || '{}');
    } catch {
      return {};
    }
  })();
  if (saved.music !== undefined) {
    audio.setMusicVolume(saved.music);
    $('musicVol').value = saved.music;
  }
  if (saved.sfx !== undefined) {
    audio.sfxVolume = saved.sfx;
    $('sfxVol').value = saved.sfx;
  }
  if (saved.voice !== undefined) audio.voiceVolume = saved.voice;
  try {
    const m = parseFloat(localStorage.getItem('swr-master'));
    if (Number.isFinite(m)) audio.setMasterVolume(m);
  } catch {}
  $('voiceVol').value = audio.voiceVolume;
  $('voiceVol').oninput = e => {
    audio.voiceVolume = +e.target.value;
  };
  const store = () => {
    try {
      localStorage.setItem('swr-volume', JSON.stringify({ music: audio.musicVolume, sfx: audio.sfxVolume, voice: audio.voiceVolume }));
    } catch {}
  };
  for (const id of ['musicVol', 'sfxVol', 'voiceVol']) $(id).addEventListener('change', store);
  const GFX = { Shadows: 'shadows', Bloom: 'bloom', Heat: 'heat', Flare: 'flare' };
  {
    const box = $('optCaptureBars');
    let on = false;
    try {
      on = localStorage.getItem('swr-capturebars') === '1';
    } catch {}
    box.checked = on;
    window.showCaptureBars = on;
    box.parentElement.title = 'A bar over a structure being captured shows how far along the capture is.';
    box.onchange = () => {
      window.showCaptureBars = box.checked;
      try {
        localStorage.setItem('swr-capturebars', box.checked ? '1' : '0');
      } catch {}
    };
  }
  {
    const box = $('optAllUnitIcons');
    let saved;
    try {
      saved = localStorage.getItem('swr-alluniticons');
    } catch {}
    const sync = () => {
      box.checked = (window.game?.landBattle ? window.showAllLandUnitIcons : window.showAllUnitIcons);
    };
    window.showAllUnitIcons = saved === '1';
    window.showAllLandUnitIcons = saved !== '0';
    sync();
    box.addEventListener('focus', sync);
    box.parentElement.title = 'Every visible unit or group carries its icon, not only heroes and space squadrons.';
    box.onchange = () => {
      window.showAllUnitIcons = window.showAllLandUnitIcons = box.checked;
      try {
        localStorage.setItem('swr-alluniticons', box.checked ? '1' : '0');
      } catch {}
    };
  }
  {
    const box = $('optHardpointBars');
    let on = false;
    try {
      on = localStorage.getItem('swr-hardpointbars') === '1';
    } catch {}
    box.checked = on;
    window.showHardpointBars = on;
    box.parentElement.title = 'A small health bar under each hardpoint reticle, besides the reticle colour.';
    box.onchange = () => {
      window.showHardpointBars = box.checked;
      try {
        localStorage.setItem('swr-hardpointbars', box.checked ? '1' : '0');
      } catch {}
    };
  }
  {
    const box = $('optRecordBattles');
    let on = true;
    try {
      on = localStorage.getItem('swr-record-battles') !== '0';
    } catch {}
    box.checked = on;
    window.recordBattles = on;
    box.parentElement.title =
      'Space skirmishes run the way multiplayer battles do and keep every order, so a bug report can replay the battle up to the moment it was made. Takes effect from the next battle.';
    box.onchange = () => {
      window.recordBattles = box.checked;
      try {
        localStorage.setItem('swr-record-battles', box.checked ? '1' : '0');
      } catch {}
    };
  }
  {
    const box = $('optKeyLabels');
    let on = false;
    try {
      on = localStorage.getItem('swr-keylabels') === '1';
    } catch {}
    box.checked = on;
    document.body.classList.toggle('hide-key-labels', !on);
    box.parentElement.title = 'Each command bar button shows its hotkey in its top-left corner.';
    box.onchange = () => {
      document.body.classList.toggle('hide-key-labels', !box.checked);
      try {
        localStorage.setItem('swr-keylabels', box.checked ? '1' : '0');
      } catch {}
    };
  }
  {
    const box = $('optMultiPlace');
    let on = true;
    try {
      on = localStorage.getItem('swr-multiplace') !== '0';
    } catch {}
    box.checked = on;
    window.multiPlace = on;
    box.parentElement.title =
      'A click on the reinforcement window adds the unit to a hand at the cursor, to call several in together. Off: one at a time.';
    box.onchange = () => {
      window.multiPlace = box.checked;
      try {
        localStorage.setItem('swr-multiplace', box.checked ? '1' : '0');
      } catch {}
    };
  }
  {
    const box = $('optReinforceTurn');
    let on = true;
    try {
      on = localStorage.getItem('swr-reinforce-turn') !== '0';
    } catch {}
    box.checked = on;
    window.reinforceTurn = on;
    box.parentElement.title =
      'While placing reinforcements, the mouse wheel turns them; press and drag to set the way one faces, or lay several out along a line. Off: they face the default way.';
    box.onchange = () => {
      window.reinforceTurn = box.checked;
      try {
        localStorage.setItem('swr-reinforce-turn', box.checked ? '1' : '0');
      } catch {}
    };
  }
  initCursorLock();
  initSoftCursor();
  {
    const box = $('optDiscord');
    box.checked = discordSetting();
    box.parentElement.hidden = !inApp();
    box.parentElement.title = 'Shows your current game, map or battle under your name on Discord, while the Discord app is running.';
    box.onchange = () => setDiscord(box.checked);
    initDiscord();
  }
  restoreFullscreen();
  restoreWindowSize();
  {
    const box = $('optLineMove');
    let on = true;
    try {
      on = localStorage.getItem('swr-line-move') !== '0';
    } catch {}
    box.checked = on;
    window.lineMove = on;
    box.parentElement.title =
      'With several units selected, hold the right mouse button and drag to lay them out along a line, facing across it; the wheel changes which kinds go in front.';
    box.onchange = () => {
      window.lineMove = box.checked;
      try {
        localStorage.setItem('swr-line-move', box.checked ? '1' : '0');
      } catch {}
    };
  }
  {
    const box = $('optDirectControl');
    let on = false;
    try {
      on = localStorage.getItem('swr-direct') === '1';
    } catch {}
    box.checked = on;
    window.directControl = on;
    box.parentElement.title =
      'Select one of your units and press V (Direct Control in the keyboard options) to steer it with W A S D and fire with the left mouse button at what is under the cursor; V or Escape gives it back. Not in multiplayer.';
    box.onchange = () => {
      window.directControl = box.checked;
      try {
        localStorage.setItem('swr-direct', box.checked ? '1' : '0');
      } catch {}
      if (!box.checked) {
        window.game?.releaseDirect?.();
        window.game?.ui?.releaseDirect?.();
      }
    };
  }
  {
    const box = $('optPlanetFinder');
    let on = false;
    try {
      on = localStorage.getItem('swr-planet-finder') === '1';
    } catch {}
    box.checked = on;
    window.planetFinder = on;
    box.parentElement.title =
      'In galactic conquest, a panel listing the planets with a search box and the recent events you could see. Drag it by its title, resize it from its corner, and use its cog to choose what it lists.';
    box.onchange = () => {
      window.planetFinder = box.checked;
      try {
        localStorage.setItem('swr-planet-finder', box.checked ? '1' : '0');
      } catch {}
    };
  }
  {
    const box = $('optClearShots');
    let on = false;
    try {
      on = localStorage.getItem('swr-clear-shots') === '1';
    } catch {}
    box.checked = on;
    window.clearShots = on;
    box.parentElement.title =
      'In land battles, a unit whose shot would hit a hill holds fire, picks a target it can hit or moves to a spot from which it can hit its target. Off: it fires into the hill as in the original. Not in multiplayer.';
    box.onchange = () => {
      window.clearShots = box.checked;
      try {
        localStorage.setItem('swr-clear-shots', box.checked ? '1' : '0');
      } catch {}
    };
  }
  {
    const box = $('optExtraFx');
    const on = landPreview ? true : endorPreview ? endorPreview==='ultra' : extraFxSetting();
    box.checked = on;
    window.extraFx = on;
    box.parentElement.title = EXTRA_FX_TIP;
    box.onchange = () => setExtraFx(box.checked);
  }
  {
    const box = $('optShooter');
    let on = false;
    try {
      on = localStorage.getItem('swr-shooter') === '1';
    } catch {}
    box.checked = on;
    window.shooterMode = on;
    box.parentElement.title =
      'Battlefront mode: land skirmish battles are played from one soldier in first or third person, the AI runs both armies, soldiers fight alone, vehicles need someone inside, no fog of war and long range shots. Takes effect from the next land battle. Not in multiplayer or the campaign.';
    box.onchange = () => {
      window.shooterMode = box.checked;
      try {
        localStorage.setItem('swr-shooter', box.checked ? '1' : '0');
      } catch {}
    };
  }
  {
    const box = $('optSpaceShooter');
    let on = false;
    try {
      on = localStorage.getItem('swr-space-shooter') === '1';
    } catch {}
    box.checked = on;
    window.spaceShooterMode = on;
    box.parentElement.title =
      'Battlefront mode in space: skirmish space battles are played from one ship of your fleet while the AI runs both fleets. Fly a fighter or bomber yourself from a chase view, or captain a corvette, frigate or capital ship with fire at will, focus fire on a target and its subsystems, and route power between engines, weapons and shields. No fog of war. Takes effect from the next space battle. Not in multiplayer or the campaign.';
    box.onchange = () => {
      window.spaceShooterMode = box.checked;
      try {
        localStorage.setItem('swr-space-shooter', box.checked ? '1' : '0');
      } catch {}
    };
  }
  {
    const box = $('optShooterOverlord');
    let on = false;
    try {
      on = localStorage.getItem('swr-shooter-overlord') === '1';
    } catch {}
    box.checked = on;
    window.shooterOverlord = on;
    box.parentElement.title =
      'With Battlefront mode on: scroll out of your soldier (or press L) to the tactical view, select and order your squads as in a normal battle, then scroll in on any of your soldiers or vehicles to take it over. Squads you order finish that order before the AI gives them new ones. In multiplayer every player commands the squads of their own slot. Takes effect from the next land battle; in multiplayer the host decides.';
    box.onchange = () => {
      window.shooterOverlord = box.checked;
      try {
        localStorage.setItem('swr-shooter-overlord', box.checked ? '1' : '0');
      } catch {}
    };
  }
  for (const [id, key, scale, kind, tip] of [
    ['optSpaceSens', 'sens', 100, 'range', 'With Battlefront mode in space on: how far the craft turns for a mouse movement.'],
    ['optSpaceCentre', 'ret', 10, 'range', 'With Battlefront mode in space on: how quickly the virtual stick drifts back to centre when you stop moving the mouse.'],
    ['optSpaceCam', 'cam', 100, 'range', 'With Battlefront mode in space on: how far the chase camera sits behind a fighter.'],
    ['optSpaceSticky', 'sticky', 100, 'range', 'With Battlefront mode in space on: how strongly the aim is drawn onto the lead point of your target once it is close. All the way left is off.'],
    ['optSpaceSpeed', 'speed', 100, 'range', 'With Battlefront mode in space on: how fast every fighter flies, yours and the AI ones. 100% is the standard Battlefront pace; it changes at once, also mid-battle.'],
    ['optSpaceSize', 'size', 100, 'range', 'With Battlefront mode in space on: how large fighters and bombers are drawn, hit and collide, compared with their data size. Helps with mods that build fighters to true scale beside their capital ships. Applies from the next battle.'],
    ['optSpaceSkill', 'skill', 100, 'range', 'With Battlefront mode in space on: how many enemy pilots are veterans and aces. Rookies swing into turns slowly and weave lazily; aces turn crisply, weave hard and carry an Ace marker. Applies to fighters that launch after the change.'],
    ['optSpaceInvert', 'invert', 1, 'check', 'With Battlefront mode in space on: pushing the mouse forward pitches the nose up.'],
    ['optSpaceRoll', 'mouseRoll', 1, 'check', 'With Battlefront mode in space on: moving the mouse left and right rolls the fighter instead of turning it; A and D then turn.'],
    ['optSpaceOverlord', 'overlord', 1, 'check', 'With Battlefront mode in space on: scroll far out of your craft (or press L) to pull back into the tactical view and order your fleet; zoom all the way in on one of your ships or fighters (or select it and press L) to take its controls. Applies from the next battle.'],
    ['optSpaceAssist', 'assist', 1, 'check', 'With Battlefront mode in space on: shots near your target bend onto its lead point, the aim slows over enemies on a pad and sticky aim works.']
  ]) {
    const box = $(id);
    if (!box) continue;
    if (kind === 'check') box.checked = !!spaceCfg[key];
    else box.value = Math.round((spaceCfg[key] ?? (key === 'sticky' ? 0.25 : 1)) * scale);
    box.parentElement.title = tip;
    const save = () => {
      spaceCfg[key] = kind === 'check' ? box.checked : +box.value / scale;
      saveSpaceCfg();
    };
    box.oninput = save;
    box.onchange = save;
  }
  for (const [id, key, flag, def, min, max, scale, old, tip] of [
    ['optSpaceCap', 'swr-space-cap', 'spaceShooterCap', 50, 10, 150, 1, {}, 'With Battlefront mode in space on: how many fighters and bombers each side keeps in the battle. Lost craft are replaced from the station, a carrier or by hyperspace while the side has tickets left.'],
    ['optSpaceShips', 'swr-space-ships', 'spaceShooterShips', 4, 0, 20, 1, {}, 'With Battlefront mode in space on: how many corvettes and frigates each side keeps in the battle; both sides always have the same number. Missing ones arrive by hyperspace, picked from what the side can build at its station, while it has tickets left. All the way left is off.'],
    ['optSpaceCapitals', 'swr-space-capitals', 'spaceShooterCapitals', 2, 0, 10, 1, {}, 'With Battlefront mode in space on: how many capital ships (Star Destroyers, Mon Calamari cruisers and the like) each side keeps in the battle; both sides always have the same number. They come from what the stations of the side can build, at any station level. All the way left is off.'],
    ['optSpaceTickets', 'swr-space-tickets', 'spaceShooterTickets', 1200, 100, 4000, 1, {}, 'With Battlefront mode in space on: each side starts with this many tickets. Every fighter or bomber sent in to replace a lost one costs one, a corvette 3, a frigate 6, a capital ship 12 and a super capital 25. A side out of tickets with no fighters or warships left loses; destroying a station still wins as usual.'],
    ['optShooterCap', 'swr-shooter-cap', 'shooterCap', 50, 10, 200, 1, {}, 'With Battlefront mode on: the most soldiers each side has on the field at once. Fallen soldiers respawn until a side is back at this number. Vehicles and units from buildings are not counted.'],
    ['optShooterTickets', 'swr-shooter-tickets', 'shooterTickets', 150, 50, 500, 1, { 0: 150, 1: 150 }, 'Starting reinforcement tickets in Battlefront. Standard losses cost one ticket per soldier and two per vehicle; a majority of unlocked points drains opponents by one every 5 s. Solo skirmish rules can change these costs and the drain. Empty teams cannot reinforce.'],
    ['optShooterConquest', 'swr-shooter-conquest', 'shooterConquest', 20, 10, 50, 10, {}, 'With Battlefront mode on, in conquest land battles: each infantry company a side sends is worth its soldier count times this many tickets. Vehicles are worth one each and do not respawn.'],
    ['optShooterFocus', 'swr-shooter-focus', 'shooterFocus', 100, 0, 100, 100, { 0: 0, 1: 100 }, 'With Battlefront mode on: how much the edges of the view soften while you aim down the sights. All the way left is off.'],
    ['optShooterBlur', 'swr-shooter-blur', 'shooterBlur', 0, 0, 100, 100, { 0: 0, 1: 100 }, 'With Battlefront mode on: how much fast camera turns smear the view. All the way left is off.']
  ]) {
    const box = $(id);
    let v = def;
    try {
      const got = localStorage.getItem(key);
      if (got !== null) v = got in old ? old[got] : +got;
    } catch {}
    if (!Number.isFinite(v)) v = def;
    v = Math.max(min, Math.min(max, v));
    box.value = v;
    window[flag] = v / scale;
    box.parentElement.title = tip;
    const save = () => {
      const n = Math.max(min, Math.min(max, +box.value || 0));
      window[flag] = n / scale;
      try {
        localStorage.setItem(key, String(n));
      } catch {}
    };
    box.oninput = save;
    box.onchange = save;
  }
  {
    const box = $('optAutofire');
    let on = true;
    try {
      const saved = localStorage.getItem('swr-autofire');
      if (saved !== null) on = saved === '1';
    } catch {}
    box.checked = on;
    window.autofireDefault = on;
    box.parentElement.title = 'The abilities of units will be activated automatically.';
    box.onchange = () => {
      window.autofireDefault = box.checked;
      try {
        localStorage.setItem('swr-autofire', box.checked ? '1' : '0');
      } catch {}
      if (window.game?.lock) {
        window.game.command({ c: 'autofire', on: box.checked });
        return;
      }
      const w = window.game && window.game.world;
      if (!w) return;
      if (w.autofireSides) {
        window.game.command({ c: 'autofire', on: box.checked });
        return;
      }
      w.autofire = box.checked;
      for (const u of w.units) if (u.player?.human) for (const a of u.abilities || []) if (a.def.autofire) a.auto = box.checked;
      // the battle thread only sends an ability when it changes: have it send them all again over what was just set here
      window.game.mirror?.worker.postMessage({ k: 'resendAbilities' });
    };
  }
  window.applyGraphics = renderer => {
    for (const [id, key] of Object.entries(GFX)) $('gfx' + id).checked = !!gfx[key];
    if (!renderer || !renderer.post) return;
    renderer.shadowsOn = !!gfx.shadows;
    renderer.post.bloom = !!gfx.bloom;
    renderer.post.heat = !!gfx.heat;
    renderer.post.flare = !!gfx.flare;
    renderer.fxParticles.heatOn = !!gfx.heat;
    if (renderer.ratioWas !== pixelRatio()) {
      renderer.ratioWas = pixelRatio();
      if (renderer.ctx) renderer.resize();
    }
  };
  for (const [id, key] of Object.entries(GFX)) {
    const box = $('gfx' + id);
    box.checked = !!gfx[key];
    box.onchange = () => {
      gfx[key] = box.checked;
      storeGfx();
      window.applyGraphics(window.game?.renderer);
    };
  }
  $('loading').classList.add('hidden');
  const lobby = (cancel, profiles) =>
    openLobby({
      profiles,
      maps: [...maps, ...dynamicMaps()],
      landMaps,
      customMaps,
      factions: FACTIONS,
      audio,
      cancel,
      init: { mapFile: sel.value, teamFactions: [getTeam1(), getTeam2()], players, credits: getCredits(), popCap: getPop(), fog: getFog() },
      start: setup => {
        audio.unlock();
        leaveFor(setup.mode);
        launch(setup);
      }
    });
  const instant = (cancel, profiles) =>
    openInstantBattle({
      profiles,
      maps: [...maps, ...customMaps.space.filter(m => !maps.includes(m)), ...dynamicMaps()],
      landMaps: [...landMaps, ...customMaps.land],
      factions: FACTIONS,
      audio,
      cancel,
      start: setup => {
        audio.unlock();
        leaveFor(setup.mode);
        launch(setup);
      }
    });
  const sandbox = cancel =>
    openSandbox({
      spaceMaps: [...maps, ...customMaps.space.filter(m => !maps.includes(m))],
      landMaps: [...landMaps, ...customMaps.land.filter(m => !landMaps.includes(m))],
      factions: FACTIONS,
      cancel,
      start: setup => {
        audio.unlock();
        leaveFor(setup.mode);
        launch(setup);
      }
    });
  const multiplayer = async kind => {
    leaveFor('multiplayer');
    hideSplash();
    const relay = new URLSearchParams(location.search).get('lobby');
    history.replaceState(null, '', location.pathname + '?multiplayer' + (kind === 'lan' ? '=lan' : '') + (relay ? '&lobby=' + encodeURIComponent(relay) : ''));
    const back = () => leaveTo(location.pathname + '?title-section=custom-games' + (relay ? '&lobby=' + encodeURIComponent(relay) : ''));
    const ok = await openMultiplayer({
      maps,
      landMaps,
      customMaps,
      factions: FACTIONS,
      audio,
      version: BUILD,
      launch,
      relaunch,
      quit: () => leaveFor('multiplayer'),
      kind,
      back
    }).catch(e => {
      console.warn('multiplayer', e);
      return false;
    });
    if (!ok) back();
  };
  const mapRotation = variant => mountedRotation(variant, maps, landMaps, customMaps);
  const playlist = ({ variant, ladder, name, relay, telemetry, ballot, signal, status, back }) =>
    openPlaylist({
      variant, ladder, name, relay, telemetry, ballot,
      signal,
      status,
      maps,
      landMaps,
      customMaps,
      factions: FACTIONS,
      version: BUILD,
      audio,
      launch: setup => {
        leaveFor(setup.mode);
        return launch(setup);
      },
      relaunch,
      quit: () => leaveFor('multiplayer'),
      back: () => (window.game?.title ? back() : leaveTo(location.pathname + '?title-section=multiplayer'))
    });
  const exits = {
    playlist, mapRotation,
    lobby,
    instant,
    sandbox,
    multiplayer,
    load: loadSave,
    restoreCheckpoint: startFromSave,
    start: setup => {
      leaveFor(setup.mode);
      launch(setup);
    }
  };
  let universal;
  if (universalHost && topFrame()) {
    const { universalModeNavigation } = await import('./game/universalmodes.js');
    addEventListener('swr-save-list-changed', () => recentCampaign().catch(() => {}));
    universal = exits.universal = universalModeNavigation({current:profileId || 'stock', host:universalHost, setup:async (mode,back,profiles,presentation) => {
      if (mode === 'skirmish') return lobby(back, profiles);
      if (mode === 'instant') return instant(back, profiles);
      if (isLoadMode(mode)) {
        void recentCampaign().catch(()=>{}); // Backfill this era when browsing older saves.
        return universal.saves(await modeSaves(mode.slice(5)), loadSave, back, mode);
      }
      if (mode === 'continue') {
        const row = await lastConquest();
        if (!row) { await recentCampaign(); return false; }
        await loadSave(row.id); return true;
      }
      const start = setup => { audio.unlock(); exits.start(setup); };
      if (mode === 'story') {
        const { openMainCampaignMenu } = await import('./game/storycampaignmenu.js');
        return openMainCampaignMenu({start, cancel: back, audio, profiles});
      }
      const { openUniversalCampaign } = await import('./game/universalcampaign.js');
      return openUniversalCampaign({ profileId, host: universalHost, back, start, survey: presentation?.survey });
    }});
  }
  const mainMenu = async () => {
    const entryMode = params.get('universal-mode');
    const deskEntry = universal && (entryMode === 'profile-play' ? 'play' : entryMode === 'customize' ? 'customize' : ['campaigns', 'recent-save'].includes(entryMode) ? 'home' : null);
    if (universal && profileId && window.parent !== window && !deskEntry && !(params.get('universal-home') === 'patrol-home' && !entryMode)) {
      universal.home();
      return;
    }
    if (!params.has('nomenu')) {
      const previews = earlyPreviews;
      earlyPreviews = null;
      const front = await startFrontEnd(exits, previews).catch(e => {
        console.warn('main menu', e);
        return null;
      });
      if (front) {
        if (deskEntry) {
          const token = params.get('campaign-save-token');
          params.delete('universal-mode');
          params.delete('campaign-save-token');
          history.replaceState(null, '', location.pathname + (entryMode === 'recent-save' && params.size ? '?' + params : ''));
          if (entryMode === 'recent-save') {
            try {
              const { claimRecentCampaign } = await import('./game/recentcampaigns.js');
              const row = await claimRecentCampaign(token);
              if (row) await front.loadRecentCampaign(row);
              else front.message('This continuation request is no longer available.');
            } catch { front.message('Could not open the selected checkpoint.'); }
          } else if(entryMode==='campaigns') await front.chooseCampaign();
          else if(front.title) front.title.show(deskEntry,'TITLE_BACK');
          else if(deskEntry==='customize') front.message('This mod uses its native title menu. Fleet presets are available in the standard menu.');
        } else if (universal && params.get('universal-mode') === 'modes') {
          params.delete('universal-mode');
          history.replaceState(null, '', location.pathname);
          await front.single();
        } else if (['multiplayer','custom-games'].includes(params.get('title-section'))) {
          const custom = params.get('title-section') === 'custom-games';
          params.delete('title-section');
          history.replaceState(null, '', location.pathname + (params.size ? '?' + params : ''));
          await front.multiplayer(custom);
        }
        return;
      }
      if (window.game) {
        leaveTo(location.pathname + '?nomenu');
        return;
      }
    }
    hideSplash();
    if (universal) { universal.localModes(); return; }
    const staged = await openLobby({
      maps: [...maps, ...dynamicMaps()],
      landMaps,
      customMaps,
      factions: FACTIONS,
      audio,
      init: { mapFile: sel.value, teamFactions: [getTeam1(), getTeam2()], players, credits: getCredits(), popCap: getPop(), fog: getFog() },
      start: setup => {
        audio.unlock();
        leaveFor(setup.mode);
        launch(setup);
      }
    }).catch(e => {
      console.warn('setup screen', e);
      return false;
    });
    if (!staged) $('lobby').classList.remove('hidden');
  };
  setInPlace({
    start: setup =>
      setTimeout(() => {
        leaveFor(setup.mode);
        launch(setup);
      }),
    menu: () =>
      setTimeout(() => {
        endGame('menu');
        history.replaceState(null, '', location.pathname + (params.get('universal-home') === 'patrol-home' ? '?universal-home=patrol-home' : ''));
        showSplash('menu');
        mainMenu().catch(e => showMessage('Could not open the main menu: ' + e.message));
      }),
    load: id => setTimeout(() => loadSave(id))
  });
  notePage();
  const linked = !topFrame() && window.parent.game?.linkedMission;
  if (params.has('linked-tactical') && linked?.frame.contentWindow === window) {
    await launch(linked.setup);
    return;
  }
  const mpGalaxy = params.has('mp-galaxy') && galaxyFrameSetup();
  if (mpGalaxy) {
    hideSplash();
    await launch(mpGalaxy);
    return;
  }
  const mpParent = params.has('mp-battle') && mpBattleParent();
  if (mpParent) {
    await launch(mpParent.mpBattles.current.setup);
    return;
  }
  if (topFrame()) watchForResume(() => window.game);
  if(universal && (endorPreview||landPreview||wreckBattle)){
    const planet=yavinPreview?'Yavin':tatooinePreview||wreckBattle?'Tatooine':hothPreview?'Hoth':geonosisPreview?'Geonosis':nabooPreview?'Naboo':utapauPreview?'Utapau':dantooinePreview?'Dantooine':'Endor';
    const mapFile=landMaps.find(m=>m.toUpperCase()===`_MP_LAND_${planet.toUpperCase()}.TED`);
    const {groundForces}=await import('./game/planetbattle.js');
    const mixed = ['combined','offensive'].includes(wreckBattle) && (await import('./game/combined-arms.js')).combinedArmies(wreckBattle === 'offensive');
    const sides=[named('Empire'),named('Rebel')];
    if(!mapFile||sides.some(s=>!s||!groundForces(s).length)){hideSplash();showMessage('Stock '+planet+' is unavailable in this installation.');return;}
    hideSplash();await launch({mode:'land',type:'instant',mapFile,...(dantooinePreview ? { dantooineSky: params.get('dantooine-sky') ?? 'Sunrise_Clear' } : {}),...(endorPreview==='ultra' && params.get('endor-forecast')==='showers'?{endorShowers:true}:{}),planetBattle:{id:planet,authored:false},credits:0,popCap:0,fog:false,preBuilt:false,teamFactions:sides,
      players:[{human:true,team:0,auto:true,color:SLOT_COLORS[0]},{human:false,team:1,auto:true,difficulty:'medium',color:SLOT_COLORS[1]}],
      instant: { domain: 'land', groundArmies: mixed || (wreckBattle === 'infantry' ? [Array(3).fill('Stormtrooper'), Array(3).fill('Rebel_Trooper')]
        : wreckBattle === 'armor' ? [Array(3).fill('AT_ST_Walker'), Array(3).fill('T2B_Tank')] : sides.map(groundForces)),
        ...(wreckBattle ? { physicsEncounter: wreckBattle } : {}) }});return;
  }
  // A prepared start goes straight to its exact authored target, never through the board or a placeholder galaxy.
  if (universal && params.has('universal-start')) {
    const ticket = params.get('universal-start');
    history.replaceState(null, '', location.pathname);
    const r = await fetch('/api/universal/atlas/consume', { method: 'POST', body: JSON.stringify({ ticket }) });
    if (!r.ok) {
      hideSplash();
      showMessage(await r.text());
      universal.localModes();
      return;
    }
    await launch(await r.json());
    return;
  }
  if (topFrame() && !params.has('benchmark')) warnSlowGpu();
  let pending = null;
  try {
    pending = sessionStorage.getItem('swr-load');
    sessionStorage.removeItem('swr-load');
  } catch {}
  if (pending) {
    const snap = await whileLoading('save', '', () => getSave(pending));
    if (pending === 'resume') forgetResume();
    if (snap) {
      startFromSave(snap);
      return;
    }
  }
  if (params.has('reclaim-support')) {
    showSplash('network', 'Reclaiming the Support seat');
    try { await reclaimSupport(launch, relaunch); }
    catch (error) { hideSplash(); showMessage(error.message); }
    return;
  }
  if (params.has('mpjoin')) {
    showSplash('network', 'Joining multiplayer session');
    const room = params.get('mpjoin'),
      S = new NetSession();
    try {
      await S.connect(room, { host: false, name: params.get('name') || 'Player' });
    } catch (e) {
      showMessage('Could not join: ' + e.message);
      return;
    }
    const setup = await new Promise(res => {
      const off = S.on('message', (from, m) => {
        if (m && m.k === 'sh-setup') {
          off();
          res(m.setup);
        }
      });
      S.send(0, { k: 'sh-hello' });
    });
    audio.unlock?.();
    launch({ ...setup, direct: true, shooterNet: { role: 'client', session: S, room } });
    return;
  }
  if (params.has('autostart') || params.has('benchmark')) {
    go();
    return;
  }
  if (params.has('multiplayer')) {
    hideSplash();
    const ok = await openMultiplayer({
      maps,
      landMaps,
      customMaps,
      factions: FACTIONS,
      audio,
      version: BUILD,
      launch,
      relaunch,
      quit: () => leaveFor('multiplayer'),
      join: params.get('join'),
      kind: params.get('multiplayer') === 'lan' ? 'lan' : 'internet',
      back: () => leaveTo(location.pathname)
    }).catch(e => {
      console.warn('multiplayer', e);
      return false;
    });
    if (ok) return;
  }
  let staged0 = null;
  try {
    staged0 = JSON.parse(sessionStorage.getItem('swr-start') || 'null');
    sessionStorage.removeItem('swr-start');
  } catch {}
  if (staged0) staged0 = await unstash(staged0);
  if (staged0) {
    launch(staged0);
    return;
  }
  const requested = params.get('universal-mode') || (params.has('universal-campaign') ? 'conquest' : '');
  if (universal && requested && universal.supports(requested)) {
    hideSplash();
    history.replaceState(null, '', location.pathname);
    let draft;
    if (['skirmish','instant'].includes(requested) && params.has('field-draft')) {
      try { draft = JSON.parse(params.get('field-draft').slice(0, 4096)); } catch {}
    }
    await universal.run(requested, undefined, params.has('world') ? {
      world: params.get('world'), domain: params.get('domain'), file: params.get('field-map'), query: params.get('field-search') || '', draft
    } : null);
    return;
  }
  showSplash('menu');
  await mainMenu();
}

async function startFrontEnd({ lobby, instant, sandbox, multiplayer, playlist, mapRotation, load, restoreCheckpoint, start, universal }, previews) {
  const front = (window.game = new FrontEnd(audio, {
    universal, load, restoreCheckpoint,
    skirmish: cancel => lobby(cancel),
    instant: cancel => instant(cancel),
    sandbox: cancel => sandbox(cancel),
    multiplayer, playlist, mapRotation,
    start,
    leave: () => universal ? universal.home() : leaveTo('index.html')
  }));
  front.previews = previews;
  if (!(await front.open())) { previews?.close(); return false; }
  hideSplash();
  const put = await pendingResume();
  if (put && window.game === front)
    front.menus.ask(
      'Continue your game?',
      [put.name, 'The browser closed this page while it was in the background.'],
      () => load(put.id).then(() => forgetResume()),
      () => forgetResume()
    );
  return front;
}

watchBoot(boot().catch(e => {
  console.error(e);
  showMessage('Could not load the game: ' + e.message);
}));
