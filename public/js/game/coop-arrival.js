// One shared player slot, two command roles. Peer identity is taken from the
// host transport, never from an order payload. Units spawn into the commander's
// army and retain the first order while entering hyperspace.
export const coopArrivalMap = '_MP_SPACE_KUAT.TED';
const reserves = { EMPIRE: 'Tartan_Patrol_Cruiser', REBEL: 'Nebulon_B_Frigate' };

export function coopReserve(faction) {
  const key = String(faction).toUpperCase();
  return Object.hasOwn(reserves, key) ? reserves[key] : null;
}

export function splitArrivalSeats(players, factions) {
  const commander = players.find(p => p.human && p.peer === 0);
  const support = players.find(p => p.human && Number.isInteger(p.peer) && p.peer > 0);
  const bot = players.find(p => !p.human);
  if (
    !commander ||
    !support ||
    !bot ||
    players.length !== 3 ||
    commander.team !== support.team ||
    commander.team === bot.team ||
    !coopReserve(factions[commander.team])
  )
    return null;
  const seats = players.filter(p => p !== support).map(p => (p === commander ? { ...p, peers: [0, support.peer] } : p));
  return { players: seats, reserveSupport: support.peer };
}

export function arrivalSeat(setup) {
  const peer = setup?.reserveSupport;
  if (setup?.mode !== 'space' || setup?.mapFile?.toUpperCase() !== coopArrivalMap || !Number.isInteger(peer) || peer <= 0) return null;
  return setup.players?.some(p => p.human && p.peer === 0 && p.peers?.includes(peer)) ? peer : null;
}

export function arrivalPermission(support, peer, command, gone) {
  if (support === null) return true;
  if (peer === support) return command === 'reinforce';
  if (peer === 0 && command === 'reinforce') return gone.has(support);
  return true;
}
