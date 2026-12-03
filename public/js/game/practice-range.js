import { db } from '../gamedata.js';
import { orderAttack } from './orders.js';

export const practiceRosters = {
  EMPIRE: ['Tartan_Patrol_Cruiser', 'Star_Destroyer', 'TIE_Bomber_Squadron'],
  REBEL: ['Corellian_Corvette', 'Calamari_Cruiser', 'Y-Wing_Squadron']
};
export function readPractice(setup) {
  const v = setup.practiceRange,
    ids = setup.players.map(p => (p.skirmishFaction || setup.teamFactions[p.team])?.toUpperCase());
  if (!v || !ids.every(n => practiceRosters[n]) || !['close', 'long'].includes(v.distance)) return null;
  const ships = [v.a, v.b];
  return ships.every((t, i) => practiceRosters[ids[i]].includes(t) && db.type(t)) ? { ships, distance: v.distance } : null;
}

export function practiceRange(game, config, retry) {
  const w = game.world;
  w.scenarioVictory = true;
  w.aiSuspended = true;
  for (const u of w.units.slice()) w.removeUnit(u);
  for (const q of w.squads) q.dead = true;
  const gap = config.distance === 'close' ? 650 : 1550;
  const units = w.players.filter(p => p.id >= 0).map((p, i) => w.spawn(db.type(config.ships[i]), p, i ? gap : -gap, 1100, i ? Math.PI : 0));
  if (units.every(Boolean)) {
    const enemy = units.find(u => u.player !== game.human),
      friendly = units.find(u => u.player === game.human);
    if (enemy && friendly) orderAttack([enemy], friendly);
  }
  const node = document.createElement('div'),
    title = document.createElement('strong'),
    button = document.createElement('button');
  node.className = 'convoy-run-readout';
  title.textContent = 'Tactical practice range';
  button.type = 'button';
  button.textContent = 'Reset matchup';
  button.onclick = () => {
    button.disabled = true;
    retry();
  };
  node.append(title, button);
  return { units, node };
}
