export const WATCH_DELAY_MS = 60_000;
export const WATCH_INTERVAL_MS = 1000;
const MAX_AGE_MS = WATCH_DELAY_MS + 4000;
const TOKEN = /^[a-f0-9]{32}$/;
const ROOM = /^[a-zA-Z0-9_-]{6,32}$/;

// This queue is owned by the host. Don't put pending frames on any socket, even a read-only one.
export class DelayedFrames {
  #frames = [];
  #last = -Infinity;
  sample(frame, now) {
    if (now - this.#last < WATCH_INTERVAL_MS) return;
    this.#last = now;
    this.#frames.push({ frame, now });
    if (this.#frames.length > 68) this.#frames.shift();
  }
  take(now) {
    let previous;
    while (this.#frames.length && this.#frames[0].now <= now - WATCH_DELAY_MS) previous = this.#frames.shift();
    return previous && now - previous.now <= MAX_AGE_MS ? previous.frame : null;
  }
}

export function watchFrame(world) {
  const viewer = world.viewer;
  if (!viewer || !world.min || !world.max) return null;
  const bounds = [world.min.x, world.min.y, world.max.x, world.max.y];
  if (!bounds.every(Number.isFinite)) return null;
  const marks = [];
  for (const u of world.selectables()) {
    if (!u || u.dead || u.retreated || u.hyper || u.isPad || !u.player || u.player.id < 0 || !Number.isFinite(u.x) || !Number.isFinite(u.y))
      continue;
    const friendly = u.player.team === viewer.team;
    if (!friendly && (!world.fog || u.cloaked || u.scriptHidden || !world.canSee(viewer, u))) continue;
    marks.push([Math.round(u.x), Math.round(u.y), friendly ? 0 : 1, u.isSquad ? 0 : u.isStation ? 2 : 1]);
    if (marks.length === 200) break;
  }
  return { time: Math.floor(world.time), bounds, marks };
}

function lobbyEndpoint(relay) {
  const url = new URL(relay);
  if (
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' && !(/^http:$/.test(url.protocol) && ['127.0.0.1', 'localhost'].includes(url.hostname)))
  )
    throw Error('This relay does not provide a supported spectator address.');
  return url;
}
export function watcherSocketURL({ relay, game, token }) {
  if (!ROOM.test(game) || !TOKEN.test(token)) throw Error('Invalid spectator invitation.');
  const u = lobbyEndpoint(relay);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.pathname = `/lobby/${game}`;
  u.searchParams.set('watch', token);
  return u.href;
}

export function installDelayedWatch(game, host) {
  const panel = document.createElement('details');
  panel.className = 'delayed-watch';
  const heading = document.createElement('summary');
  heading.textContent = 'Delayed spectators';
  const status = document.createElement('p');
  status.textContent = 'Invite someone to a read-only tactical map, delayed by 60 seconds.';
  status.setAttribute('role', 'status');
  const button = document.createElement('button');
  button.textContent = 'Enable and create invite';
  button.type = 'button';
  const field = document.createElement('input');
  field.readOnly = true;
  field.hidden = true;
  field.setAttribute('aria-label', 'Spectator invite link');
  panel.append(heading, status, button, field);
  host.append(panel);
  const session = game.setup.net.session;
  let token, timer, request, queue;
  const stop = () => {
    if (token) session.out({ t: 'watch-config', token: null });
    clearInterval(timer);
    clearTimeout(request);
    timer = request = token = queue = null;
    field.hidden = true;
    field.value = '';
    status.textContent = 'Invite disabled. No frames are shared.';
    button.disabled = false;
    button.textContent = 'Enable and create invite';
  };
  const off = session.on('watch-config', ok => {
    if (!ok || !token || timer) return;
    clearTimeout(request);
    request = null;
    queue = new DelayedFrames();
    const gameId = session.gameId,
      relay = session.relay;
    const link = new URL('./delayed-watch.html', location.href);
    link.hash = new URLSearchParams({ relay, game: gameId, token });
    field.value = link.href;
    field.hidden = false;
    button.disabled = false;
    button.textContent = 'Stop sharing';
    status.textContent = 'Invite ready. The first tactical map arrives after 60 seconds.';
    timer = setInterval(() => {
      const now = performance.now();
      const frame = !game.over && game.lock?.started && watchFrame(game.world);
      if (frame) queue.sample(frame, now);
      const delayed = queue.take(now);
      if (delayed && session.ws?.readyState === 1) session.out({ t: 'watch-frame', frame: delayed });
    }, 500);
  });
  const away = session.on('away', stop);
  button.onclick = () => {
    if (token) return stop();
    try {
      lobbyEndpoint(session.relay);
    } catch (e) {
      status.textContent = e.message;
      return;
    }
    token = crypto.randomUUID().replaceAll('-', '');
    button.disabled = true;
    session.out({ t: 'watch-config', token });
    request = setTimeout(() => {
      stop();
      status.textContent = 'The connected relay does not support delayed spectating.';
    }, 5000);
  };
  return {
    destroy() {
      off();
      away();
      stop();
      panel.remove();
    }
  };
}
