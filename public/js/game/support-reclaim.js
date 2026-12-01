import { NetSession } from '../net.js';
import { arrivalSeat } from './coop-arrival.js';

const KEY = 'swr-support-reclaim-v1';
const roomId = /^[a-zA-Z0-9_-]{6,32}$/;
const secret = /^[a-f0-9-]{36}$/i;
export function readReclaim(raw, now = Date.now()) {
  try {
    const r = JSON.parse(raw);
    if (
      typeof r?.room !== 'string' ||
      !roomId.test(r.room) ||
      !secret.test(r.token) ||
      !Number.isSafeInteger(r.peer) ||
      r.peer <= 0 ||
      r.peer > 65535 ||
      !Number.isFinite(r.until) ||
      r.until <= now ||
      r.until > now + 3_600_000 ||
      typeof r.relay !== 'string'
    )
      return null;
    const relay = new URL(r.relay);
    if (
      relay.username ||
      relay.password ||
      relay.pathname !== '/' ||
      relay.search ||
      relay.hash ||
      !(relay.protocol === 'https:' || (relay.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(relay.hostname)))
    )
      return null;
    return r;
  } catch {
    return null;
  }
}
export function supportReclaim(game, parent) {
  const session = game.setup.net.session;
  const label = document.createElement('button');
  label.type = 'button';
  label.textContent = 'Enable restart reclaim';
  const link = document.createElement('a');
  link.hidden = true;
  link.textContent = 'Reclaim Support shortcut';
  link.href = './play.html?reclaim-support';
  link.target = '_blank';
  link.rel = 'noopener';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  parent.append(label, link, status);
  function erase() {
    session.keepSupport = false;
    try {
      localStorage.removeItem(KEY);
    } catch {}
    link.hidden = true;
    label.textContent = 'Enable restart reclaim';
  }
  label.onclick = () => {
    if (session.keepSupport) {
      erase();
      status.textContent = 'Reclaim disabled.';
      return;
    }
    if (game.over || session.linkMode(0) !== 'relay') {
      status.textContent = 'Restart reclaim requires a relay-connected Support seat.';
      return;
    }
    try {
      const entry = JSON.stringify({
        room: session.gameId,
        peer: session.id,
        token: session.token,
        relay: session.relay,
        until: Date.now() + 3_600_000
      });
      if (!readReclaim(entry)) throw Error();
      localStorage.setItem(KEY, entry);
      session.keepSupport = true;
      session.forgetSupport = erase;
      link.hidden = false;
      label.textContent = 'Disable restart reclaim';
      status.textContent =
        'Bookmark the shortcut. After closing, reopen it on this profile within 45 seconds. The host must stay in battle.';
    } catch {
      status.textContent = 'Could not save a reclaim credential in this profile.';
    }
  };
  if (session.keepSupport) {
    link.hidden = false;
    label.textContent = 'Disable restart reclaim';
  }
}

export async function reclaimSupport(launch, relaunch) {
  const entry = readReclaim(localStorage.getItem(KEY));
  if (!entry) throw Error('No active Support reclaim is saved on this game profile.');
  // The explicit shortcut never takes its relay or token from a URL.
  const session = new NetSession();
  let timer, off;
  const received = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(Error('No battle snapshot arrived. Ask the host to resume if the battle is paused.')), 14000);
    off = session.on('message', (from, m) => {
      if (from !== 0 || m?.k !== 'resync' || !Number.isSafeInteger(m.to) || !m.save || arrivalSeat(m.setup) !== entry.peer) return;
      resolve(m);
    });
  });
  received.catch(() => {});
  try {
    await session.connect(entry.room, { host: false, relay: entry.relay, resume: entry });
    const m = await received;
    const { unpackSave } = await import('./savegame.js');
    const restore = await unpackSave(m.save);
    session.keepSupport = true;
    session.forgetSupport = () => localStorage.removeItem(KEY);
    await launch({ ...m.setup, direct: true, restore, net: { session, relaunch, epoch: m.to, me: entry.peer } });
  } catch (e) {
    session.close({ preserve: true });
    throw e;
  } finally {
    clearTimeout(timer);
    off?.();
  }
}
