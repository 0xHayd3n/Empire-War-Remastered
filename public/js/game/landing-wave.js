import { db } from '../gamedata.js';
import { carriedCompany } from './invasion.js';
import { staysInTransport } from './campaignland.js';

export function landingChoices(game, request) {
  if (game.net || game.me !== request.attacker || request.mode !== 'land' || request.linked || request.options?.raid) return [];
  const records = new Set(
    game.galaxy.fleets.filter(f => f.planet === request.p && !f.leg && f.owner === request.attacker).flatMap(f => f.units)
  );
  return (request.options?.records || []).filter(u => {
    const company = carriedCompany(u);
    return records.has(u) && !u.dead && company && !staysInTransport(company);
  });
}
export function mountLandingWave(parent, game, request) {
  const choices = landingChoices(game, request);
  if (choices.length < 2) return null;
  const panel = document.createElement('aside');
  panel.className = 'fleet-readiness landing-wave';
  panel.setAttribute('aria-label', 'Landing wave planner');
  const label = document.createElement('label'),
    select = document.createElement('select'),
    hint = document.createElement('small');
  label.textContent = 'Opening landing company';
  select.setAttribute('aria-label', 'Opening landing company');
  select.add(new Option('Native pathfinder', ''));
  for (const [i, u] of choices.entries()) {
    const t = carriedCompany(u);
    select.add(new Option(`${i + 1}. ${db.t(t.str('Text_ID')) || t.name}`, String(i)));
  }
  if (choices.includes(request.options.opening)) select.value = String(choices.indexOf(request.options.opening));
  select.onchange = () => {
    const u = select.value === '' ? null : choices[Number(select.value)];
    if (u && landingChoices(game, request).includes(u)) request.options.opening = u;
    else delete request.options.opening;
  };
  hint.textContent = 'Other companies stay in reserve. Does not affect auto-resolve.';
  label.append(select);
  panel.append(label, hint);
  parent.append(panel);
  return panel;
}
