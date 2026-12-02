import { db } from '../gamedata.js';
import { viewOptions } from './viewpreferences.js';

export const mountedPauseUI = () => typeof document !== 'undefined' && !!document.querySelector('meta[name="swr-universal"]');
export function toggleTacticalPause(game, manual) {
  if (game.lock) return game.lock.togglePause();
  game.paused = !game.paused;
  showPauseView(game, manual && game.paused);
}
export function showPauseView(game, on) {
  (game.pauseView || mountPauseView(game))?.manual(on);
}
const label = (key, fallback) => db.text.get(key)?.trim() || fallback;
const icons = {
  play: 'M7 4.8a.8.8 0 0 1 1.2-.7l12 7.2a.8.8 0 0 1 0 1.4l-12 7.2a.8.8 0 0 1-1.2-.7z',
  pause: 'M6 4h4v16H6zm8 0h4v16h-4z'
};
function paintButton(button, paused) {
  const name = paused ? label('TEXT_BUTTON_RESUME_GAME', 'Resume game') : label('TEXT_BUTTON_PAUSE_GAME', 'Pause game');
  button.setAttribute('aria-label', name);
  button.title = name;
  button.firstElementChild.firstElementChild.setAttribute('d', icons[paused ? 'play' : 'pause']);
}
function pauseArt() {
  const root = document.createElement('div'),
    edge = document.createElement('div'),
    button = document.createElement('button');
  root.className = 'game-pause-ui';
  button.type = 'button';
  button.className = 'game-pause-play';
  button.innerHTML = '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24"><path fill="currentColor"/></svg>';
  edge.className = 'game-pause-rim';
  edge.setAttribute('aria-hidden', 'true');
  root.append(button);
  return { root, edge, button };
}
export function frozenPauseSample(stage) {
  const { root, edge, button } = pauseArt();
  root.classList.add('game-pause-sample');
  edge.classList.add('game-pause-sample', 'game-pause-edge');
  root.inert = true;
  paintButton(button, true);
  stage.append(edge, root);
  return { caption: 'Frozen edges · paused view', update() {} };
}
// An overlay is a presentation of a player pause, never the owner of the clock.
// Menu/mission pauses stay with their owners when the player swaps presentations.
export function mountPauseView(game) {
  if (game.pauseView) return game.pauseView;
  if (!mountedPauseUI() || game.setup?.attract || game.setup?.benchmark || (game.galactic && game.setup?.net)) return;
  let manual = false,
    native = false,
    shown,
    lastIcon,
    frosted;
  const { root, edge, button } = pauseArt(),
    status = document.createElement('span');
  root.hidden = true;
  status.className = 'game-pause-status';
  status.setAttribute('role', 'status');
  root.append(status);
  document.body.prepend(edge, root);
  const readOnly = () => game.lock && !game.lock.host;
  const blocked = () =>
    game.over ||
    game.warming ||
    game.modeSuspended ||
    game.menus?.open ||
    game.endScreen ||
    game.chatDlg ||
    game.controlsLocked ||
    game.storyDialog?.opened ||
    game.galacticLog?.opened ||
    game.planetInfo?.open ||
    game.pendingBattle?.request ||
    game.tacticalCinematics?.on ||
    game.tacticalMovies?.pausesMode ||
    (game.galactic && (game.battle || game.galacticPauseCount > (manual ? 1 : 0) || (!native && game.scriptUI?.modal)));
  function nativeShell(on) {
    if (on === native) return;
    native = on;
    game.showTraditionalPauseShell?.(on);
  }
  const activation = e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.stopPropagation();
      if (e.repeat) e.preventDefault();
    }
  };
  button.onkeydown = button.onkeyup = activation;
  button.onclick = e => {
    e.stopPropagation();
    if (root.hidden || viewOptions.pausePresentation === 'traditional' || readOnly() || blocked() || (game.paused && !manual)) return;
    if (game.galactic) {
      if (manual) {
        game.audio?.play(game.scriptUI?.comps.get('ATTACK_BUTTON')?.val('Click_SFX') || 'GUI_Button_Press_2_SFX');
        game.setUserPaused(false);
        game.story?.clickGUI('ATTACK_BUTTON');
      } else game.ui?.pauseButton?.click(); // Respect the mod's normal pause action and story hooks.
    } else game.togglePause();
  };
  const view = (game.pauseView = {
    manual(on) {
      manual = !!on;
      view.sync();
    },
    sync() {
      if (!game.paused) manual = false;
      const paused = manual && game.paused,
        traditional = viewOptions.pausePresentation === 'traditional';
      // Cheap idle path for traditional tactical HUDs (they already have a native pause control).
      const available = (!traditional || (paused && game.galactic)) && !blocked();
      nativeShell(!!(traditional && paused && game.galactic && available));
      const running =
        !game.paused && !game.cine?.on && !readOnly() && (!game.galactic || game.scriptUI?.states.get('B_PLAY_PAUSE')?.visible !== false);
      const visible = !!(!traditional && available && (paused || running));
      if (visible !== shown) {
        root.hidden = !visible;
        shown = visible;
      }
      if (paused !== lastIcon) {
        lastIcon = paused;
        paintButton(button, paused);
        button.hidden = !!readOnly();
      }
      const reason = paused && game.smartPauseReason;
      const text = paused ? reason || label('TEXT_GAME_PAUSED', 'Game paused') : '';
      if (text !== status.textContent) status.textContent = text;
      root.classList.toggle('game-pause-event', !!reason);
      const frost = paused && visible;
      if (frost !== frosted) {
        edge.classList.toggle('game-pause-edge', frost);
        root.toggleAttribute('data-frost', frost);
        frosted = frost;
      }
    },
    close() {
      nativeShell(false);
      edge.remove();
      root.remove();
      game.pauseView = null;
    }
  });
  view.sync();
  return view;
}
