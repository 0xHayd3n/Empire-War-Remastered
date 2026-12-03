// Replay annotations: the simulation records observed moments, never new orders.
export const TIMELINE_LIMIT = 160;
const labels = { shields: 'Shields down', hardpoint: 'Hardpoint destroyed', lost: 'Ship lost', 'loss-detail': 'Ship lost' };

export function recordTurningPoint(list, kind, unit, source, part, viewer, seen, step) {
  if (
    !viewer ||
    unit?.player?.team !== viewer.team ||
    unit.isFighter ||
    unit.isStation ||
    (unit.sizeClass !== 'CAPITAL' && unit.sizeClass !== 'SUPER')
  )
    return;
  const ship = source?.type && seen(source) && !source.cloaked && !source.scriptHidden ? source.name : '';
  if (kind === 'shields' && list.some(e => e.kind === kind && e.id === unit.id && step - e.step < 150)) return;
  list.push({ kind, id: unit.id, step, name: unit.name, part: part || '', source: ship || '', x: unit.x, y: unit.y });
  if (list.length > TIMELINE_LIMIT) {
    const regular = list.filter(e => e.kind !== 'loss-detail');
    if (regular.length > TIMELINE_LIMIT) list.splice(list.indexOf(regular[0]), 1);
  }
}

export function replayMoment(replay, event) {
  if (
    !event ||
    !Object.hasOwn(labels, event.kind) ||
    !Number.isSafeInteger(event.step) ||
    event.step < 1 ||
    event.step > replay.until ||
    !Number.isFinite(event.x) ||
    !Number.isFinite(event.y)
  )
    return null;
  return { until: event.step, x: event.x, y: event.y };
}

const fmt = tick => `${Math.floor(tick / 1800)}:${String(Math.floor(tick / 30) % 60).padStart(2, '0')}`;

export function forkMoment(replay, event) {
  const when = replayMoment(replay, event);
  return when && when.until > 1 ? { ...when, until: Math.max(1, when.until - 150), takeover: true } : null;
}

export function mountBattleTimeline(parent, load, jump, saveOriginal, breakdown = false) {
  const details = document.createElement('details');
  details.className = 'sp-battle-timeline';
  const label = document.createElement('summary');
  label.textContent = breakdown ? 'Friendly loss breakdown' : 'Flagship timeline';
  const state = document.createElement('p');
  state.setAttribute('role', 'status');
  details.append(label, state);
  parent.append(details);
  let busy = false,
    ready = false;
  details.addEventListener('toggle', async () => {
    if (!details.open || ready || busy) return;
    busy = true;
    state.textContent = 'Loading recorded events…';
    let replay;
    try {
      replay = await load();
    } catch {
      /* Retrying is harmless. */
    }
    busy = false;
    if (!details.isConnected) return;
    if (!replay) {
      state.textContent = 'Could not read the recording. Close and reopen to retry.';
      return;
    }
    ready = true;
    const events = (replay.timeline || []).filter(e => (e?.kind === 'loss-detail') === breakdown && replayMoment(replay, e)).slice(-TIMELINE_LIMIT);
    state.textContent = events.length
      ? 'Choose an event to replay from the start and pause there.'
      : breakdown ? 'No friendly ship losses with a recorded hit were found.' : 'No capital ship events were recorded in this battle.';
    const original = document.createElement('button');
    original.type = 'button';
    original.textContent = 'Download original replay';
    original.onclick = () => saveOriginal(replay);
    details.append(original);
    if (!events.length) return;
    const list = document.createElement('ol');
    for (const event of events) {
      const row = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = `${fmt(event.step)} · ${event.name} — ${event.part || labels[event.kind]}${event.source ? ` · ${event.source}` : ''}`;
      const open = async (moment, button) => {
        if (busy) return;
        busy = true;
        state.textContent = 'Opening replay…';
        for (const button of list.querySelectorAll('button')) button.disabled = true;
        try {
          await jump(replay, moment);
        } catch {
          busy = false;
          state.textContent = 'Could not open the replay. Try the event again.';
          for (const button of list.querySelectorAll('button')) button.disabled = false;
          button.focus();
        }
      };
      b.onclick = () => open(replayMoment(replay, event), b);
      row.append(b);
      if (breakdown) {
        const detail = document.createElement('details'), caption = document.createElement('summary'), hits = document.createElement('ul');
        caption.textContent = `Recent hits · final hit: ${event.source || 'unidentified'}`;
        detail.append(caption);
        if (Number.isSafeInteger(event.shieldsAt)) {
          const p = document.createElement('p');
          p.textContent = `Last shield collapse: ${fmt(event.shieldsAt)}`;
          detail.append(p);
        }
        for (const h of (Array.isArray(event.hits) ? event.hits : []).slice(-5)) {
          if (!h || !Number.isSafeInteger(h.step) || !Number.isFinite(h.hull) || !Number.isFinite(h.shields)) continue;
          const item = document.createElement('li');
          item.textContent = `${fmt(h.step)} · ${h.source || 'Unidentified source'} · ${h.hull} hull / ${h.shields} shields`;
          hits.append(item);
        }
        detail.append(hits);
        row.append(detail);
      }
      const fork = !breakdown && forkMoment(replay, event);
      if (fork) {
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Try from before this event';
        retry.setAttribute('aria-label', `${retry.textContent}: ${b.textContent}`);
        retry.onclick = () => open(fork, retry);
        row.append(retry);
      }
      list.append(row);
    }
    details.append(list);
  });
}
