import { repairQuote } from './flagshipcommission.js';

const key = s => String(s || '').toUpperCase();

export function fleetReadiness(g, battle, viewer) {
  if (
    battle.mode === 'land' ||
    key(g.active) !== key(viewer) ||
    ![battle.attacker, battle.defender].some(side => key(side) === key(viewer))
  )
    return null;
  const present = [],
    elsewhere = [];
  for (const fleet of g.fleets) {
    if (key(fleet.owner) !== key(viewer)) continue;
    for (const u of fleet.units) {
      if (u.dead) continue;
      (!fleet.leg && fleet.planet === battle.p ? present : elsewhere).push(u);
    }
  }
  const quote = repairQuote(g);
  const damaged = present.flatMap(u => {
    const c = u.vessel?.condition;
    if (!c || !Number.isFinite(c.hull)) return [];
    const damaged = c.parts.filter(([, health]) => health < 1).length;
    const disabled = c.parts.filter(([, health]) => health === 0).length;
    return [{ name: u.type, hull: Math.round(c.hull * 100), damaged, disabled, price: quote?.id === u.vessel.id ? quote.price : null }];
  });
  return { present: present.length, elsewhere: elsewhere.length, tracked: present.filter(u => !!u.vessel).length, damaged };
}

export function mountFleetReadiness(parent, readiness, label) {
  const panel = document.createElement('aside');
  panel.className = 'fleet-readiness';
  panel.setAttribute('aria-label', 'Fleet readiness');
  const title = document.createElement('strong');
  title.textContent = 'Fleet readiness';
  panel.append(title);
  const line = text => {
    const p = document.createElement('span');
    p.textContent = text;
    panel.append(p);
  };
  line(`${readiness.present} fielding · ${readiness.elsewhere} elsewhere`);
  if (!readiness.tracked) line('No persistent damage records for this fleet.');
  else if (!readiness.damaged.length) line('Tracked vessels are undamaged.');
  for (const d of readiness.damaged.slice(0, 4)) {
    line(`${label(d.name)} · ${d.hull}% hull · ${d.damaged} hardpoints damaged (${d.disabled} disabled)`);
    line(
      d.price === null
        ? 'Repair requires a friendly, uncontested shipyard.'
        : `Repair available · ${d.price.toLocaleString()} credits in the campaign log.`
    );
  }
  parent.append(panel);
  return panel;
}
