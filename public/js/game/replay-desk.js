import { startReplay, downloadReplay, REPLAY_FORMAT } from './replay.js';

export function validBookmarks(input, end) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 24).flatMap(b => {
    if (!Number.isSafeInteger(b?.tick) || b.tick < 1 || b.tick > end || typeof b.label !== 'string') return [];
    const label = b.label
      .trim()
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .slice(0, 64);
    return label ? [{ tick: b.tick, label }] : [];
  });
}
const node = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text });
export function replayDesk(game, parent) {
  const replay = game.setup.replay;
  if (!replay?.review || replay.takeover) return null;
  const { end, saved, build, content, version, timeline, setup, forkStep } = replay.review;
  const tick = replay.until;
  let marks = validBookmarks(replay.review.bookmarks, end);
  const panel = node('details');
  panel.className = 'replay-desk';
  const headline = node('summary', 'Replay desk');
  const status = node('p', `Seeking tick ${tick}…`);
  status.setAttribute('role', 'status');
  const seekLabel = node('label', 'Recorded tick '),
    seek = node('input');
  seek.type = 'range';
  seek.min = 1;
  seek.max = end;
  seek.value = tick;
  seek.disabled = true;
  const read = node('output', String(tick));
  seekLabel.append(seek, read);
  seek.oninput = () => {
    read.textContent = seek.value;
  };
  const viewLabel = node('label', 'Team perspective '),
    view = node('select');
  viewLabel.append(view);
  for (const team of game.world.teams.filter(t => t.players.some(p => p.id >= 0))) {
    const p = team.players.find(p => p.id >= 0);
    view.add(new Option(p.factionName, p.id));
  }
  const selectVision = id => {
    const p = game.world.players.find(p => p.id === Number(id) && p.id >= 0);
    if (!p) return;
    game.world.viewer = p;
    game.reveal = false;
    game.ui.select([]);
    game.ui.following = null;
    view.value = String(p.id);
  };
  view.disabled = !game.world.fog;
  view.onchange = () => selectVision(view.value);
  selectVision(replay.review.viewer ?? game.human.id);
  const label = node('input');
  label.placeholder = 'Bookmark name';
  label.maxLength = 64;
  label.setAttribute('aria-label', 'Bookmark name');
  const markList = node('ol');
  const controls = [];
  const button = (title, f) => {
    const b = node('button', title);
    b.type = 'button';
    b.disabled = true;
    b.onclick = f;
    controls.push(b);
    return b;
  };
  const original = () => ({
    format: REPLAY_FORMAT,
    version,
    saved,
    build,
    content,
    timeline,
    setup,
    until: end,
    ...(forkStep === undefined ? {} : { forkStep }),
    inputs: replay.inputs,
    checks: replay.checks,
    bookmarks: marks
  });
  const jump = target => {
    for (const b of controls) b.disabled = true;
    startReplay(original(), { until: target, viewer: Number(view.value), scrub: true });
  };
  const go = button('Seek to tick', () => jump(Number(seek.value)));
  const prev = button('Back 10 seconds', () => jump(Math.max(1, tick - 300)));
  const next = button('Forward 10 seconds', () => jump(Math.min(end, tick + 300)));
  const save = button('Add bookmark', () => {
    const found = validBookmarks([{ tick, label: label.value || `Tick ${tick}` }], end)[0];
    if (!found || marks.length >= 24) {
      status.textContent = 'Up to 24 named bookmarks are supported.';
      return;
    }
    marks = [...marks, found];
    label.value = '';
    paint();
  });
  const download = button('Download with bookmarks', () => downloadReplay(original(), 'battle-bookmarks'));
  function paint() {
    markList.replaceChildren(
      ...marks.map(m => {
        const row = node('li'),
          b = node('button', `${m.label} · ${m.tick}`),
          remove = node('button', 'Remove');
        for (const o of [b, remove]) o.type = 'button';
        b.onclick = () => jump(m.tick);
        remove.onclick = () => {
          const keepFocus = row.contains(document.activeElement);
          const next = row.nextElementSibling || row.previousElementSibling;
          marks = marks.filter(mark => mark !== m);
          row.remove();
          if (keepFocus) (next?.lastElementChild || save).focus();
        };
        row.append(b, remove);
        return row;
      })
    );
  }
  panel.open = true;
  panel.append(headline, status, viewLabel, seekLabel, go, prev, next, label, save, download, markList);
  parent.append(panel);
  return {
    finished({ step, drift, checked }) {
      status.textContent =
        drift === null
          ? `Tick ${step}/${end} · ${checked ? `${checked} checkpoints matched` : 'no checkpoint before this tick'}`
          : `Tick ${step}/${end} · drift began at tick ${drift}`;
      for (const b of controls) b.disabled = false;
      seek.disabled = false;
      prev.disabled = tick <= 1;
      next.disabled = tick >= end;
      paint();
    },
    destroy() {
      panel.remove();
    }
  };
}
