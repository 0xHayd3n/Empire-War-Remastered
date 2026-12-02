import { db } from '../gamedata.js';
import { gateApplies } from './signal-gate.js';
import { stageStart } from './transit.js';

const SPACE = '_MP_SPACE_KUAT.TED';
export const shieldbreakerLand = (s, stock) =>
  gateApplies(s, stock) &&
  !s.restore &&
  !s.replay &&
  !s.skirmishRosters?.length &&
  s.players.length === 2 &&
  s.players[0].team !== s.players[1].team &&
  s.players.some(p => p.human && (p.skirmishFaction || s.teamFactions[p.team])?.toUpperCase() === 'REBEL') &&
  s.players.some(p => !p.human && (p.skirmishFaction || s.teamFactions[p.team])?.toUpperCase() === 'EMPIRE');
export const shieldbreakerSpace = (s, stock) =>
  stock &&
  s.mode === 'space' &&
  s.mapFile?.toUpperCase() === SPACE &&
  !s.net &&
  !s.campaign &&
  !s.restore &&
  !s.replay &&
  !s.spectate &&
  Number.isInteger(s.shieldWindow) &&
  s.shieldWindow >= 50 &&
  s.shieldWindow <= 100 &&
  s.players.length === 2 &&
  s.players.filter(p => p.human).length === 1;
export const orbitalWindow = elapsed => Math.max(50, Math.min(100, Math.round(100 - Math.max(0, elapsed) / 4)));
const readout = text => {
  const n = document.createElement('div');
  n.className = 'convoy-run-readout';
  n.setAttribute('role', 'status');
  n.textContent = text;
  return n;
};

export async function groundShieldbreaker(game, hud) {
  const w = game.world,
    me = game.me,
    foe = me === 0 ? 1 : 0;
  let target = w.units.find(u => u.side === foe && !u.dead && /POWER_GENERATOR/i.test(u.type.name));
  if (!target) {
    const b = w.units.find(u => u.side === foe && u.structure) || w.units.find(u => u.side === foe && !u.dead);
    const center = (w.n - 1) * 10,
      at = b && w.nearestOpen(b.x + (center - b.x) * 0.23, b.y + (center - b.y) * 0.23, 2);
    if (at) {
      const q = await w.spawn('Power_Generator_E', at.x, at.y, 0, foe);
      target = q?.members.find(u => !u.dead);
    }
  }
  if (!target) throw Error('The mounted Kuat scenario is missing its Imperial power generator.');
  const node = readout('Shieldbreaker I · disable the Imperial generator within 210 seconds');
  hud.append(node);
  return { target, node, end: w.time + 210 };
}
export function groundShieldStep(game) {
  const s = game.shieldGround,
    w = game.world;
  if (s.target.dead && w.time <= s.end) {
    const { players, teamFactions, credits, fog, popCap } = game.setup;
    s.node.textContent = `Generator disabled · orbital window ${orbitalWindow(w.time)}s`;
    game.over = true;
    return stageStart({
      mode: 'space',
      mapFile: SPACE,
      players,
      teamFactions,
      credits,
      fog,
      popCap,
      preBuilt: true,
      shieldWindow: orbitalWindow(w.time)
    });
  }
  if (w.time >= s.end) {
    w.winner = game.teams[game.me === 0 ? 1 : 0];
    game.end(false);
    return;
  }
  const text = `Shieldbreaker I · disable the generator · ${Math.ceil(s.end - w.time)}s`;
  if (s.node.textContent !== text) s.node.textContent = text;
}
export function spaceShieldbreaker(game) {
  const w = game.world,
    human = game.human,
    rival = w.players.find(p => p.id >= 0 && p.team !== human.team),
    target = rival?.team.station;
  if (!target) throw Error('The mounted Kuat orbital station is unavailable.');
  w.scenarioVictory = true;
  const x = target.x + (target.x < 0 ? 1400 : -1400),
    y = target.y;
  const cruiser = db.type('Calamari_Cruiser');
  for (const i of [-1, 1]) {
    const at = w.freeSpot(cruiser, x, y + 580 * i, 0) || { x, y: y + 580 * i };
    w.spawn(cruiser, human, at.x, at.y, target.x > x ? 0 : Math.PI);
  }
  return {
    target,
    rival,
    end: w.time + game.setup.shieldWindow,
    node: readout('Shieldbreaker II · destroy the orbital station before power returns')
  };
}
export function spaceShieldStep(game) {
  const s = game.shieldSpace,
    w = game.world;
  if (s.target.dead || w.time >= s.end) {
    const team = s.target.dead && w.time <= s.end ? game.human.team : s.rival.team;
    w.winner = team;
    game.gameOver(team, true);
    return;
  }
  const text = `Shieldbreaker II · destroy the station · ${Math.ceil(s.end - w.time)}s`;
  if (s.node.textContent !== text) s.node.textContent = text;
}
