import { settingsHost } from '../playerprefs.js';

export function isFirstVictory(game, won) {
  const s = game.setup;
  return (
    won === true &&
    !game.observer &&
    !game.spectator &&
    !game.watching &&
    (s?.mode === 'land' || s?.mode === 'space') &&
    !s.campaign &&
    !s.instant &&
    !s.linkedTactical &&
    !s.net &&
    !s.shooterNet &&
    !s.replay &&
    !s.spectate
  );
}

function requestFirstVictory(earned) {
  const host = settingsHost();
  if (!host) return Promise.resolve('unavailable');
  if (earned) {
    parent.postMessage({ kind: 'universal-first-victory', earned: true }, host);
    return;
  }
  return new Promise(resolve => {
    const request = crypto.randomUUID();
    function finish(state) {
      clearTimeout(timer);
      removeEventListener('message', receive);
      resolve(state);
    }
    function receive(e) {
      if (e.source === parent && e.origin === host && e.data?.kind === 'universal-first-victory-result' && e.data.request === request)
        finish(e.data.state);
    }
    const timer = setTimeout(() => finish('unavailable'), 1500);
    addEventListener('message', receive);
    parent.postMessage({ kind: 'universal-first-victory', request }, host);
  });
}

export function recordFirstVictory(game, won) {
  if (isFirstVictory(game, won)) requestFirstVictory(true);
}

export function showAchievements(page) {
  page.className = 'achievement-log';
  page.innerHTML = `<article aria-labelledby="first-victory-title">
    <h2 id="first-victory-title">First Victory</h2>
    <p>Win a solo Land or Space match in Skirmish. Instant Battle and campaign battles do not count.</p>
    <p class="achievement-state" role="status">Checking progress…</p>
    <p>Progress is stored in this browser for this Universal launcher.</p>
  </article>`;
  const status = page.querySelector('.achievement-state');
  requestFirstVictory(false).then(state => {
    status.textContent = state === 'earned' ? 'Unlocked' : state === 'locked' ? 'Locked' : 'Achievement storage unavailable.';
  });
}
