import { unitBarOptions, directOverlayOptions, mapTextOptions, radarOptions, replayRateOption, checkpointOptions, observerLogOptions, smartPauseOptions } from './settingsview.js';
import { topicPages } from './settingstopics.js';
import { gameplayGuide } from './gameplayguide.js';
import { interfaceSettings } from './settingsinterface.js';
import { battlefrontRuleDefaults } from './settingsbattlefrontrules.js';
import { battlefrontFields } from './settingsbattlefront.js';
import { battleDefaults, galaxyOverlays, matchmakingSettings } from './settingsstaging.js';
import { campaignDefaultsPanel } from './settingscampaign.js';
import { campaignCaps, capText } from './campaigncaps.js';
import { particleCap, setParticleCap } from '../particles.js';
import { PARTICLE_CAP } from '../particlesim.js';
import {
  STRATEGIC_FRAMES,
  STRATEGIC_DEFAULT,
  tacticalSpeed,
  saveTacticalSpeed,
  strategicIndex,
  strategicIndexOf,
  strategicMultiplier,
  saveStrategicIndex
} from './galacticspeed.js';
import { TWEAKS, TWEAK_SLIDERS, BATTLEFRONT, BATTLEFRONT_CHECKS, setInput } from './menus.js';
import { tacticalHintsEnabled, saveTacticalHints } from './advisor.js';
import { reportGraphs } from './spectator.js';
import { observerDisplay, saveObserverDisplay, logFilters, spectatorTeamVision, setSpectatorTeamVision } from './spectatorpreferences.js';
import { mountSocial } from './socialpanel.js';
import { el, action } from './commandui.js';
import { categories, group, check, select, slider, flag, remember } from './settingsfields.js';

const placement = {
  optRecordBattles: 'replay',
  optCaptureBars: 'interface',
  optAllUnitIcons: 'interface',
  optKeyLabels: 'interface',
  optDiscord: 'social'
};
function liveCheck(g, t, after) {
  const input = document.getElementById(t.input);
  const control = check(
    g,
    t.label,
    input.checked,
    v => {
      setInput(t.input, v);
      after?.(v);
    },
    input.parentElement.title
  );
  control.dataset.guideKey=t.input;
  return control;
}
function sectionChecks(g, section) {
  for (const t of TWEAKS) if ((placement[t.input] || 'tweaks') === section) liveCheck(g, t);
}
export function socialTab(panel, game, signal) {
  const network = group(panel, 'Commander network');
  const unmount = mountSocial(network, { settingsOnly: true });
  signal.addEventListener('abort', unmount, { once: true });
  matchmakingSettings(panel, signal);
  if (TWEAKS.some(t => placement[t.input] === 'social')) sectionChecks(group(panel, 'Presence'), 'social');
}
export function replayControls(panel) {
  const recording = group(panel, 'Battle recordings');
  sectionChecks(recording, 'replay');
  replayRateOption(recording);
  recording.append(el('p', 'us-help', 'Space skirmish replays run to the recorded moment and pause automatically.'));
}
export function gameplayTab(panel, game, signal) {
  const { pages, main } = categories(panel, 'Gameplay', ['General', 'HUD', 'UI Layout', 'Replays and Spectate'], { horizontal: true });
  panel.dataset.gameplay='';
  const topics=topicPages(pages.General,[
    ['pace','Pace and battle rules','How time advances and battles are resolved.'],
    ['orders','Tactical orders and effects','Applies when commanding units in tactical battles.'],
    ['battlefront','Battlefront mode and camera','Used in land battles played in Battlefront mode.'],
    ['rules','Battlefront match defaults','Starting rules for the next solo Battlefront skirmish, not the current match.'],
    ['starts','New games and campaigns','Defaults for new starts. Existing saves keep their own rules.']
  ]);
  const hud=topicPages(pages.HUD,[
    ['units','Units and orders','Tactical information drawn over units and command buttons.'],
    ['radar','Strategy minimap','Changes the tactical or galactic minimap, not the world camera.'],
    ['map','Galaxy map','Changes planet labels, routes and map overlays.'],
    ['shooter','Battlefront display','Applies to the land Battlefront HUD.'],
    ['navigation','Battlefront navigation','Applies to the local radar and compass in Battlefront.'],
    ['feedback','Battlefront combat feedback','Applies while aiming and fighting in Battlefront.']
  ]);
  const general = topics.pace, watch = pages['Replays and Spectate'];
  watch.dataset.scope='Playback and spectator display. These settings do not change the recorded battle.';
  interfaceSettings(pages['UI Layout'], game);
  const speed = group(general, 'Game speed');
  const campaign = !!game.galactic,
    title = !!game.setup?.attract;
  const setTactical = v => {
    saveTacticalSpeed(v);
    if (!campaign) game.setSpeed?.(v);
  };
  const setStrategic = i => {
    if (game.speedLocked?.()) return;
    saveStrategicIndex(i);
    if (campaign) game.setSpeed(strategicMultiplier(i));
  };
  if (!campaign) slider(speed, 'Tactical game speed', tacticalSpeed(), 0.5, 2, 0.05, setTactical, n => `${n}×`).dataset.guideKey='tacticalSpeed';
  if (campaign || title) {
    const clock=slider(
      speed,
      'Galactic game speed',
      campaign ? strategicIndexOf(game.speed) : strategicIndex(),
      0,
      STRATEGIC_FRAMES.length - 1,
      1,
      setStrategic,
      i => `${Number(strategicMultiplier(i).toFixed(2))}×`
    );
    clock.dataset.guideKey='strategicSpeed';clock.disabled=!!game.speedLocked?.();
  }
  if (title || (campaign && !game.net && game.setup.menuFamily === 'conquest')) checkpointOptions(topics.starts);
  if (title || (campaign && !game.net)) smartPauseOptions(general);
  const rules = group(general, 'Battle rules');
  liveCheck(rules, { input: 'optAutofire', label: 'Abilities default to autofire' });
  const autoResolve = on => {
    game.autoResolveOption = on;
    remember('swr-auto-resolve', Number(on));
  };
  if (campaign || title) check(rules, 'Auto-resolve galactic battles', game.autoResolveOption ?? flag('swr-auto-resolve'), autoResolve);
  if (campaign && game.galaxy && !game.battle) {
    const limits = group(general, 'Campaign battle limits');
    limits.append(el('p', 'us-help', 'Applies to future battles for every side. Campaign default uses the game or mod’s own limits.'));
    for (const { key, orderKey, label, max, step } of campaignCaps) {
      const input = slider(limits, label, game.galaxy[key] || 0, 0, max, step, () => {}, capText);
      // Show the value while dragging; send one order when the change is committed.
      input.disabled = !!game.net && !game.net.host;
      input.onchange = () => game.order({ c: 'popcaps', [orderKey]: input.valueAsNumber });
    }
  }
  if (campaign && !game.net)
    select(
      rules,
      'Campaign difficulty',
      [
        ['easy', 'Easy'],
        ['medium', 'Medium'],
        ['hard', 'Hard']
      ],
      game.setup.difficulty || 'medium',
      v => game.setDifficulty(v)
    );
  const tacticalHUD = group(hud.units, 'Tactical interface');
  sectionChecks(tacticalHUD, 'interface');
  check(
    tacticalHUD,
    'Tactical advisor hints',
    game.advisor?.enabled ?? tacticalHintsEnabled(),
    on => {
      if (game.advisor) game.advisor.setEnabled(on);
      else saveTacticalHints(on);
    },
    'Periodic tips from the tactical droid. Mission messages and campaign hint rules are separate.'
  );
  unitBarOptions(hud.units);
  directOverlayOptions(hud.units);
  radarOptions(hud.radar);
  mapTextOptions(hud.map);
  galaxyOverlays(hud.map, game);
  battlefrontFields(hud.shooter, game, 'hud', 'Battlefront interface');
  battlefrontFields(hud.navigation, game, 'navigation', 'Battlefront radar and compass');
  battlefrontFields(hud.feedback, game, 'feedback', 'Battlefront combat feedback');
  replayControls(watch);
  const spectate = group(watch, 'Spectating');
  const view = game.spectatorView,
    prefs = observerDisplay();
  for (const [key, label] of [
    ['log', 'Show battle log'],
    ['balance', 'Show team power balance'],
    ['clock', 'Show spectator clock']
  ]) {
    check(spectate, label, prefs[key], on => {
      prefs[key] = on;
      saveObserverDisplay(key, on);
      view?.applyDisplay(prefs);
    });
  }
  select(spectate, 'Battle log filter', logFilters, view?.filter ?? prefs.filter, v => {
    saveObserverDisplay('filter', v);
    if (view) {
      view.filter = v;
      view.renderLog();
    }
  });
  select(
    spectate,
    'First battle report graph',
    reportGraphs.map(n => [n, n]),
    prefs.graph,
    v => {
      saveObserverDisplay('graph', v);
      if (game.reportView) game.reportView.graphTab = reportGraphs.indexOf(v);
    }
  );
  check(
    spectate,
    'Start with the followed team’s fog of war',
    spectatorTeamVision(),
    setSpectatorTeamVision,
    'Applies to new spectator sessions in battles with fog of war enabled.'
  );
  observerLogOptions(watch, view);
  tacticalTweaks(topics.orders, topics.battlefront);
  battlefrontRuleDefaults(topics.rules);
  battlefrontFields(topics.battlefront, game, 'gameplay', 'Battlefront deployment and views');
  action(
    general,
    'Restore game speed and rules',
    () => {
      if (!campaign) setTactical(1);
      if (campaign || title) {
        setStrategic(STRATEGIC_DEFAULT);
        autoResolve(false);
      }
      if (campaign && !game.net) game.setDifficulty('medium');
      setInput('optAutofire', true);
      panel.replaceChildren();
      gameplayTab(panel, game, signal);
      panel.querySelector('.us-secondary').focus({ preventScroll: true });
    },
    'us-secondary'
  );
  battleDefaults(topics.starts);
  campaignDefaultsPanel(topics.starts);
  gameplayGuide(main, game, signal);
}
function tacticalTweaks(panel,battlefront) {
  const tactics = group(panel, 'Tactical options');
  sectionChecks(tactics, 'tweaks');
  slider(tactics, 'Particle count', particleCap(), PARTICLE_CAP.min, PARTICLE_CAP.max, PARTICLE_CAP.step, setParticleCap, n =>
    n.toLocaleString()
  );
  const battle = group(battlefront, 'Battlefront'),
    extra = el('div');
  const toggle = liveCheck(battle, BATTLEFRONT, on => {
    extra.hidden = !on;
  });
  extra.hidden = !toggle.checked;
  battle.append(extra);
  for (const t of BATTLEFRONT_CHECKS) liveCheck(extra, t);
  for (const s of TWEAK_SLIDERS) {
    const input = document.getElementById(s.input);
    slider(extra, s.label, input.value, s.min, s.max, s.step, v => setInput(s.input, v), s.show, input.parentElement.title);
  }
}
