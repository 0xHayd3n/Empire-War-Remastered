// Read the mounted plot, not a second mission model. Authored progress text
// stays verbatim; only an actual running timeout gets a live countdown.
export function objectiveTimeouts(story) {
  const left = new Map();
  for (const plot of story?.plots?.values() || []) {
    if (plot.active === false || plot.instance?.state === 'new') continue;
    for (const e of plot.events?.values() || []) {
      if (e.type !== 'STORY_OBJECTIVE_TIMEOUT' || !e.active || e.disabled || e.completed || !Number.isFinite(e.elapsedFrom)) continue;
      const seconds = Math.ceil(Number(e.params[0]) - (story.time - e.elapsedFrom));
      if (!(seconds > 0)) continue;
      const id = String(e.params[1]).trim();
      if (!left.has(id) || left.get(id) > seconds) left.set(id, seconds);
    }
  }
  return left;
}

export function battleObjectiveView(story) {
  if (story?.objectiveView) return story.objectiveView;
  const list = story?.objectives;
  return { goals: list?.display !== false ? list?.items || [] : [], times: [...objectiveTimeouts(story)] };
}

export function mountBattleObjectives(bar) {
  const { root } = bar,
    game = bar.ui?.game || bar.game,
    doc = root.ownerDocument;
  const el = (tag, text = '') => Object.assign(doc.createElement(tag), { textContent: text });
  const node = el('section');
  node.className = 'deck-objectives';
  node.hidden = true;
  node.setAttribute('aria-label', 'Mission objectives');
  for (const event of ['keydown', 'keyup'])
    node.addEventListener(event, e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('button, summary')) e.stopPropagation();
    });
  const heading = el('h2', 'Objectives'),
    rows = el('div'),
    details = el('details');
  const summary = el('summary', 'Mission details'),
    detail = el('div');
  details.append(summary, detail);
  const briefing = el('details'),
    transcript = el('div');
  const full = el('button', 'Full mission briefing');
  full.type = 'button';
  full.onclick = () => game.toggleStorySummary?.();
  briefing.append(el('summary', 'Mission briefing'), transcript, full);
  briefing.addEventListener('toggle', () => {
    if (briefing.open) refreshBriefing();
  });
  async function refreshBriefing() {
    const { storyDialogEntry } = await import('./galacticstorydialog.js');
    if (!briefing.open || !node.isConnected) return;
    const notes = game.tacticalStory?.storyGoals || [];
    const lines = notes.flatMap(note => (note.entries || []).map(storyDialogEntry)).filter(Boolean);
    transcript.replaceChildren(...lines.map(line => el('p', line)));
  }
  const projection = el('div');
  projection.className = 'deck-objective-copy';
  projection.append(heading, rows, details, briefing);
  node.append(projection);
  root.append(node);
  let signature, lastNotes;
  function update(enabled) {
    const story = game.tacticalStory;
    const { goals, times } = battleObjectiveView(story);
    const notes = story?.storyGoals || [];
    node.hidden = !enabled || !!game.over || !!game.objectivesHidden?.() || (!goals.length && !notes.length);
    if (node.hidden) return;
    const timers = new Map(times);
    const key = JSON.stringify([goals.map(o => [o.serial, o.state, o.flag, o.text, timers.get(o.id)]), notes.map(n => n.id)]);
    if (key === signature) return;
    signature = key;
    const group = (items, target) => {
      if (!items.length) return;
      const list = el('ul');
      for (const item of items) {
        const row = el('li');
        row.dataset.state = item.flag ? 'info' : ['active', 'complete', 'failed'][item.state] || 'active';
        const glyph = el('span', item.flag ? '–' : item.state === 1 ? '✓' : item.state === 2 ? '×' : '◆');
        glyph.setAttribute('aria-hidden', 'true');
        const text = el('span', item.text);
        if (!item.flag && item.state) text.setAttribute('aria-label', `${item.state === 1 ? 'Completed' : 'Failed'}: ${item.text}`);
        row.append(glyph, text);
        const seconds = !item.state && !item.flag && timers.get(item.id);
        if (seconds) row.append(el('time', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`));
        list.append(row);
      }
      target.append(list);
    };
    const active = goals.filter(o => !o.flag && !o.state);
    const complete = goals.filter(o => !o.flag && o.state),
      info = goals.filter(o => o.flag);
    rows.replaceChildren();
    detail.replaceChildren();
    group(active.length ? active : complete, rows);
    if (active.length && complete.length) {
      detail.append(el('strong', 'Resolved objectives'));
      group(complete, detail);
    }
    if (info.length) {
      detail.append(el('strong', 'Battle information'));
      group(info, detail);
    }
    details.hidden = !detail.childElementCount;
    briefing.hidden = !notes.length;
    full.hidden = !game.toggleStorySummary;
    if (briefing.open && !briefing.hidden && notes !== lastNotes) refreshBriefing();
    lastNotes = notes;
  }
  return {
    node,
    update,
    restore() {
      node.remove();
    }
  };
}
