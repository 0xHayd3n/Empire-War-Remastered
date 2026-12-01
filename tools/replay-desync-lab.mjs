// Replay and desync lab: two deterministic local fleet-order runs compared tick by tick.
//
// Both runs fly a synthetic six-planet galaxy on the game's own galactic tick and hash (GTICK and galaxyHash from
// public/js/game/galacticnet.js) and plan their routes with the game's own pathfinder (findPath from
// public/js/game/fleets.js), so a divergence here is a divergence in the shared simulation arithmetic. Nothing is read
// from the game archive, no socket is opened and no order leaves the process: the only inputs are the seed, the lane
// costs and the in-game move orders below.
//
// The lab runs the same inputs twice as a control, then changes exactly one in-game input per run:
//   command  a faction's second move order names another planet
//   lane     the direct lane costs more, so the same order plans another route
// A passing control and a reported first divergent field for each change is what makes the comparator trustworthy.
// Run `node tools/replay-desync-lab.mjs`; the fields compared are only simulation-owned state, listed in stableFields().
import { pathToFileURL } from 'node:url';
import { GTICK, galaxyHash } from '../public/js/game/galacticnet.js';
import { findPath } from '../public/js/game/fleets.js';
import { seedSim, simRandom, simRandomState, simRandomDraws } from '../public/js/game/simrandom.js';

export const TICK_SECONDS = GTICK;
export const PLANET_NAMES = ['Kessel', 'Tatooine', 'Dantooine', 'Corellia', 'Bothawui', 'Mon Calamari'];

const SPEED = 12; // planetary units a frame, as baseSpeed() in fleets.js: a leg of the ring takes about 1.5 s
const RADIUS = 30;
const INCOME = 25; // credits a tick before each faction's jitter, so the shared random state stays in the hash
const LANE_COST = 2.5; // what the changed-lane run pays for the direct lane
// the in-game orders each faction gives, by order count: a fleet only re-targets once it is at a planet
const PLANS = { Empire: [3, 1, 4], Rebel: [1, 5, 0] };
const START = { Empire: 0, Rebel: 3 };
const FLEET = {
  Empire: ['Star_Destroyer', 'Victory_Star_Destroyer'],
  Rebel: ['Nebulon_B_Frigate', 'CR90_Corvette']
};

export const CHANGES = ['none', 'command', 'lane'];

function planet(i) {
  const angle = (i / PLANET_NAMES.length) * Math.PI * 2;
  return {
    index: i,
    name: PLANET_NAMES[i],
    type: { name: PLANET_NAMES[i] },
    pos: [Math.round(Math.cos(angle) * 600), Math.round(Math.sin(angle) * 600), (i % 2) * 40],
    radius: RADIUS,
    owner: i === START.Empire ? 'Empire' : i === START.Rebel ? 'Rebel' : null,
    station: null,
    spaceLevel: 0,
    // the arrays galaxyHash reads and the simulation writes: both runs start from the same empty ones
    garrison: [],
    groundStructures: [],
    orbitalStructures: [],
    production: { space: [], ground: [] }
  };
}

export function buildGalaxy(change = 'none') {
  const planets = PLANET_NAMES.map((_, i) => planet(i));
  const distance = (a, b) => Math.round(Math.hypot(...planets[a].pos.map((x, i) => x - planets[b].pos[i])));
  const lanes = [];
  const lane = (a, b, scale = 1) => lanes.push([a, b, Math.round(distance(a, b) * scale)]);
  for (let i = 0; i < planets.length; i++) lane(i, (i + 1) % planets.length);
  // the direct lane across the ring: the changed-lane run pays patrolled-route prices for it
  lane(START.Empire, START.Rebel, change === 'lane' ? LANE_COST : 1);
  const links = planets.map(() => []);
  for (const [a, b, cost] of lanes) {
    links[a].push({ to: b, cost });
    links[b].push({ to: a, cost });
  }
  const fleets = Object.keys(PLANS).map((faction, nid) => ({
    nid,
    owner: faction,
    slot: 0,
    planet: START[faction],
    dest: -1,
    path: [],
    leg: null,
    pos: planets[START[faction]].pos.slice(),
    units: FLEET[faction].map(name => ({ type: { name } }))
  }));
  return {
    time: 0,
    players: Object.keys(PLANS).map(faction => ({ faction, credits: 5000, tech: 1, ai: '' })),
    planets,
    links,
    fleets
  };
}

// mirrors startLeg in public/js/game/fleets.js: the leg is flown between the two planet rims at a fixed speed
function startLeg(galaxy, fleet, a, b) {
  const A = galaxy.planets[a].pos,
    B = galaxy.planets[b].pos,
    d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]],
    len = Math.hypot(...d) || 1,
    dir = d.map(x => x / len),
    rA = galaxy.planets[a].radius || 0,
    rB = galaxy.planets[b].radius || 0;
  fleet.leg = {
    a,
    b,
    from: A.map((x, i) => x + dir[i] * rA),
    to: B.map((x, i) => x - dir[i] * rB),
    dir,
    speed: SPEED,
    t: 0
  };
  fleet.pos = fleet.leg.from.slice();
}

// the frames a leg needs, as legFrames() in public/js/game/fleets.js: at least one
function legFrames(leg) {
  const len = Math.hypot(leg.to[0] - leg.from[0], leg.to[1] - leg.from[1], leg.to[2] - leg.from[2]);
  return Math.max(1, Math.floor(len / leg.speed - 2) + 1);
}

function arrive(fleet, p) {
  fleet.leg = null;
  fleet.path = [];
  fleet.planet = p;
}

// one simulated tick of fleet legs: stepFleets() is called with dt * LOGIC_FPS = one frame per tick
function advance(galaxy) {
  for (const fleet of galaxy.fleets) {
    if (!fleet.leg) continue;
    const leg = fleet.leg,
      need = legFrames(leg) - leg.t;
    if (need > 1) {
      leg.t += 1;
      for (let i = 0; i < 3; i++) fleet.pos[i] = leg.from[i] + leg.dir[i] * leg.speed * leg.t;
      continue;
    }
    const p = leg.b;
    fleet.pos = leg.to.slice();
    fleet.path.shift();
    if (fleet.path.length) startLeg(galaxy, fleet, p, fleet.path[0]);
    else arrive(fleet, p);
  }
}

// an in-game move order, stamped with the route the pathfinder chose for it (orders.move in galacticnet.js)
function move(galaxy, fleet, to) {
  const from = fleet.planet;
  if (from < 0 || from === to) return null;
  const path = findPath(galaxy, from, to, null, null);
  if (!path || !path.length) return null;
  fleet.path = path;
  fleet.dest = to;
  startLeg(galaxy, fleet, from, path[0]);
  fleet.planet = -1;
  return { c: 'move', f: fleet.nid, to, slot: null, raid: false, ability: null, path: path.slice() };
}

function sendOrders(state, change, tick) {
  const galaxy = state.galaxy;
  for (const fleet of galaxy.fleets) {
    if (fleet.planet < 0) continue;
    const plan = PLANS[fleet.owner],
      n = state.orders[fleet.owner]++;
    let to = plan[n % plan.length];
    // the changed-command run gives this one order a different planet: a legal, local, in-game order
    if (change === 'command' && fleet.owner === 'Empire' && n % plan.length === 1) to = (to + 3) % PLANET_NAMES.length;
    const order = move(galaxy, fleet, to);
    if (order) state.commands.push({ tick, ...order });
  }
}

export function createState(seed, change = 'none') {
  seedSim(seed >>> 0);
  return { galaxy: buildGalaxy(change), orders: { Empire: 0, Rebel: 0 }, commands: [] };
}

function step(state, change, tick, orderEvery) {
  const g = state.galaxy;
  g.time += TICK_SECONDS;
  if (tick % orderEvery === 0) sendOrders(state, change, tick);
  advance(g);
  // one draw per faction per tick: a run that skipped or repeated a draw changes the shared state in the hash
  for (const p of g.players) p.credits += INCOME + Math.round(simRandom() * 7);
}

// the simulation-owned fields two runs are compared on, in a fixed order so the first difference is stable
export function stableFields(state) {
  const g = state.galaxy,
    out = [['time', g.time]];
  out.push(['rng.state', simRandomState()]);
  g.players.forEach((p, i) => {
    out.push([`players[${i}].credits`, p.credits], [`players[${i}].tech`, p.tech]);
  });
  g.planets.forEach((p, i) => out.push([`planets[${i}].owner`, p.owner]));
  g.fleets.forEach((f, i) => {
    out.push(
      [`fleets[${i}].planet`, f.planet],
      [`fleets[${i}].dest`, f.dest],
      // the route before the position it is being flown along: a changed lane reads as a route, not as coordinates
      [`fleets[${i}].path`, f.path.slice()],
      [`fleets[${i}].pos`, f.pos.slice()],
      [`fleets[${i}].units`, f.units.map(u => u.type.name)]
    );
  });
  return out;
}

const same = (a, b) => (Array.isArray(a) || Array.isArray(b) ? JSON.stringify(a) === JSON.stringify(b) : Object.is(a, b));

export function traceRun({ seed = 4242, ticks = 240, orderEvery = 60, change = 'none' } = {}) {
  if (!CHANGES.includes(change)) throw new Error(`unknown change ${change}, expected one of ${CHANGES.join(', ')}`);
  const state = createState(seed, change),
    trace = [];
  for (let tick = 0; tick < ticks; tick++) {
    step(state, change, tick, orderEvery);
    trace.push({ tick, time: state.galaxy.time, hash: galaxyHash({ galaxy: state.galaxy }), fields: stableFields(state) });
  }
  return { seed, ticks, orderEvery, change, trace, commands: state.commands, draws: simRandomDraws(), galaxy: state.galaxy };
}

const show = v => {
  const text =
    typeof v === 'number'
      ? Number.isInteger(v)
        ? String(v)
        : String(+v.toPrecision(12))
      : Array.isArray(v)
        ? JSON.stringify(v)
        : String(v);
  return text.length > 80 ? text.slice(0, 77) + '...' : text;
};

// the stable fields two ticks disagree on, in the order stableFields() lists them
const fieldDiff = (x, y) => x.fields.filter(([, value], k) => !same(value, y.fields[k]?.[1]));

// the first tick at which two traces disagree, with the first stable field that differs and both values
export function firstDivergence(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i],
      y = b[i];
    if (!x || !y) {
      const seen = x || y;
      return {
        tick: i,
        time: seen.time,
        field: 'tick',
        a: x ? seen.hash : 'missing',
        b: y ? seen.hash : 'missing',
        differing: ['tick'],
        fields: []
      };
    }
    const apart = fieldDiff(x, y);
    if (!apart.length && x.hash === y.hash) continue;
    const [field, before] = apart[0] || ['galaxy hash', x.hash];
    const after = apart[0] ? y.fields.find(([name]) => name === field)[1] : y.hash;
    return {
      tick: i,
      time: x.time,
      field,
      a: before,
      b: after,
      hashes: [x.hash, y.hash],
      differing: apart.map(([name]) => name),
      fields: apart.map(([name, value]) => ({ name, a: value, b: y.fields.find(([k]) => k === name)[1] }))
    };
  }
  return null;
}

export function describeDivergence(diff) {
  if (!diff) return 'the same state at every tick';
  return `first divergence at tick ${diff.tick} (t ${diff.time.toFixed(3)} s): ${diff.field} = ${show(diff.a)} / ${show(diff.b)}`;
}

const describeOrder = o => (o ? `fleet ${o.f} moves to planet ${o.to} by ${JSON.stringify(o.path)}` : 'no order');

// the first in-game order two runs delivered differently: the input behind most divergences
export function firstOrderDivergence(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (JSON.stringify(a[i]) === JSON.stringify(b[i])) continue;
    return { tick: (a[i] || b[i]).tick, a: a[i] || null, b: b[i] || null };
  }
  return null;
}

export function describeOrderDivergence(diff) {
  return `orders: tick ${diff.tick} ${describeOrder(diff.a)} / ${describeOrder(diff.b)}`;
}

export function runLab({ seed = 4242, ticks = 240, orderEvery = 60 } = {}) {
  const controlA = traceRun({ seed, ticks, orderEvery }),
    controlB = traceRun({ seed, ticks, orderEvery, change: 'none' }),
    command = traceRun({ seed, ticks, orderEvery, change: 'command' }),
    lane = traceRun({ seed, ticks, orderEvery, change: 'lane' });
  const compared = run => ({
    a: controlA,
    b: run,
    diff: firstDivergence(controlA.trace, run.trace),
    orders: firstOrderDivergence(controlA.commands, run.commands)
  });
  return {
    options: { seed, ticks, orderEvery },
    control: { ...compared(controlB), diff: firstDivergence(controlA.trace, controlB.trace) },
    command: compared(command),
    lane: compared(lane)
  };
}

const arg = (k, d = null) => {
  const i = process.argv.indexOf(k);
  return i < 0 ? d : process.argv[i + 1];
};
const flag = k => process.argv.includes(k);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ticks = +arg('--ticks', 240),
    seed = +arg('--seed', 4242),
    orderEvery = +arg('--order-every', 60),
    verbose = flag('--verbose');
  const lab = runLab({ seed, ticks, orderEvery }),
    fleets = lab.control.a.galaxy.fleets.length,
    seconds = +(ticks * TICK_SECONDS).toFixed(2);
  if (flag('--json'))
    console.log(
      JSON.stringify(
        {
          options: lab.options,
          ...Object.fromEntries(['control', 'command', 'lane'].map(k => [k, { diff: lab[k].diff, orders: lab[k].orders }]))
        },
        null,
        2
      )
    );
  else {
    console.log(
      `replay desync lab: ${PLANET_NAMES.length} planets, ${fleets} fleets, ${ticks} ticks at 1/${Math.round(1 / TICK_SECONDS)} s (${seconds} s)`
    );
    console.log(`  control (the same orders twice): ${describeDivergence(lab.control.diff)}`);
    for (const k of ['command', 'lane']) {
      console.log(`  changed ${k}: ${describeDivergence(lab[k].diff)}`);
      if (lab[k].orders) console.log(`    ${describeOrderDivergence(lab[k].orders)}`);
      if (verbose && lab[k].diff) {
        for (const f of lab[k].diff.fields) console.log(`    ${f.name} = ${show(f.a)} / ${show(f.b)}`);
        console.log(`    galaxy hash ${lab[k].diff.hashes[0]} / ${lab[k].diff.hashes[1]}`);
      }
    }
  }
  const fails = [];
  if (lab.control.diff) fails.push(`two runs of the same fleet orders diverged: ${describeDivergence(lab.control.diff)}`);
  for (const k of ['command', 'lane'])
    if (!lab[k].diff) fails.push(`the changed ${k} ran exactly like the control, so the comparator missed it`);
  if (fails.length) {
    for (const f of fails) console.error('FAIL ' + f);
    process.exit(1);
  }
  console.log(flag('--json') ? 'ok' : `ok: the control matched at ${ticks} ticks and both changed runs were reported at the field above`);
  process.exit(0);
}
