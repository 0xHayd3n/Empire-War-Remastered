import { defaultDraft, draftCost, draftLimit, drafts, validDraft, warCards, warGameSetup, weekAt, weekLabel } from './war-game-rules.js';

const make = (tag, text) => Object.assign(document.createElement(tag), text ? { textContent: text } : {});
export function warGamePicker(start) {
  const root = make('details');
  root.className = 'war-game-picker';
  root.hidden = true;
  const label = make('label', 'Scenario '),
    pick = make('select'),
    brief = make('p'),
    budget = make('fieldset'),
    score = make('output');
  const launch = make('button', 'Launch scenario');
  launch.type = 'button';
  brief.className = 'op-origin';
  pick.setAttribute('aria-label', 'Scenario');
  label.append(pick);
  budget.append(make('legend', 'Draft fleet'));
  const inputs = drafts.map((d, i) => {
    const row = make('label', `${d.title} · ${d.cost} pts `),
      n = make('input');
    Object.assign(n, { type: 'number', min: 0, max: 3, step: 1, value: defaultDraft[i] });
    row.append(n);
    budget.append(row);
    n.addEventListener('input', paint);
    return n;
  });
  budget.append(score);
  const counts = () => inputs.map(n => n.valueAsNumber);
  let shownMode, shownWeek;
  function paint() {
    const card = warCards.find(c => c.id === pick.value);
    const drafting = card?.id === 'draft';
    budget.hidden = !drafting;
    const n = counts();
    score.textContent = n.every(Number.isInteger) ? `${draftCost(n)}/${draftLimit} points` : 'Enter a whole number for every ship type.';
    brief.textContent = (card?.brief || '') + (card?.id === 'weekly' ? ` Week of ${weekLabel(shownWeek)} UTC.` : '');
    launch.disabled = !card || (drafting && !validDraft(n));
  }
  launch.onclick = () => {
    if (root.hidden || root.inert || launch.disabled) return;
    const spec = warGameSetup(pick.value, { counts: counts(), week: shownWeek });
    if (spec) start(spec);
  };
  pick.onchange = paint;
  root.append(
    make('summary', 'War Games · stock scenarios'),
    label,
    brief,
    budget,
    make('p', 'Separate from standard skirmish · no saves or replays'),
    launch
  );
  return {
    root,
    update(mode) {
      root.hidden = !mode;
      if (!mode) {
        root.open = false;
        shownMode = undefined;
        return;
      }
      if (mode === shownMode) return;
      shownMode = mode;
      shownWeek = weekAt();
      pick.replaceChildren(...warCards.filter(c => c.mode === mode).map(c => new Option(c.title, c.id)));
      paint();
    }
  };
}
