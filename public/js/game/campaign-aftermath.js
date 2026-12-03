import { logisticsEligible } from './conquest-logistics.js';

const priorities = ['defenses', 'shipbuilding', 'income'];
const index = n => Number.isInteger(n) && n >= 0 && n < 10000;
const cycle = g => g.fiscal?.cycle || 0;
const valid = (g, p) => !!p?.selectable && p.owner === g.active && !p.destroyed && !p.restricted;

export function restoreAftermath(rules, raw) {
  if (Array.isArray(raw?.rebuild))
    rules.rebuild = raw.rebuild
      .slice(0, 1000)
      .filter(x => x && index(x.p) && (x.choice === null || priorities.includes(x.choice)) && Number.isSafeInteger(x.until) && x.until >= 0)
      .map(({ p, choice, until }) => ({ p, choice, until }));
  if (raw?.raids === true || index(raw?.raids)) rules.raids = raw.raids;
}
export function offerPriority(g, p, old) {
  const list = g.universalRules?.rebuild;
  if (!list || !logisticsEligible(g) || old === p.owner) return;
  const kept = list.filter(x => x.p !== p.index && x.until > cycle(g));
  if (valid(g, p)) kept.push({ p: p.index, choice: null, until: cycle(g) + 2 });
  g.universalRules.rebuild = kept;
}
export function choosePriority(g, p, choice) {
  const entry = g.universalRules?.rebuild?.find(e => e.p === p.index);
  if (!entry || entry.choice || entry.until <= cycle(g) || !valid(g, p) || !logisticsEligible(g) || !priorities.includes(choice))
    return false;
  entry.choice = choice;
  entry.until = cycle(g) + 2;
  return true;
}
export function priorityAt(g, p) {
  return g.universalRules?.rebuild && logisticsEligible(g) && valid(g, p)
    ? g.universalRules.rebuild.find(e => e.p === p.index && e.until > cycle(g))?.choice || null
    : null;
}
export function offerRaid(g, result) {
  if (!g.universalRules?.raids && g.universalRules?.raids !== 0) return false;
  if (
    !logisticsEligible(g) ||
    result.surfaceRaid !== true ||
    result.winner !== 'attacker' ||
    result.sides?.[0] !== g.active ||
    !index(result.planet)
  )
    return false;
  g.universalRules.raids = result.planet;
  return true;
}
export function takeRaid(g, fight) {
  if (
    !logisticsEligible(g) ||
    !index(g.universalRules?.raids) ||
    fight.p !== g.universalRules.raids ||
    fight.attacker !== g.active ||
    fight.defender !== 'Empire'
  )
    return false;
  g.universalRules.raids = true;
  return true;
}
export function afterRows(g, active, refresh) {
  if (!logisticsEligible(g)) return [];
  const rows = [],
    a = g.universalRules;
  const write = (text, activate) => rows.push({ text, activate, wrap: true, color: activate ? '#9fd8ff' : '#f2d791' });
  if (index(a?.raids))
    write(
      `Surface raid · ${g.planets[a.raids]?.name || 'target world'} · enemy carrier and station launches delayed for the opening 20 seconds of the next attack.`
    );
  for (const e of a?.rebuild || []) {
    const p = g.planets[e.p];
    if (!valid(g, p) || e.until <= cycle(g)) continue;
    if (e.choice) {
      write(`${p.name} · rebuilding ${e.choice} · ${e.until - cycle(g)} fiscal cycles left`);
      continue;
    }
    write(`${p.name} · choose a two-cycle reconstruction priority`);
    for (const [choice, perk] of [
      ['defenses', 'ground buildings'],
      ['shipbuilding', 'ships'],
      ['income', 'local income']
    ])
      write(`${p.name}: prioritize ${choice} (+25% ${perk})`, () => {
        if (active() && choosePriority(g, p, choice)) refresh();
      });
  }
  return rows;
}
