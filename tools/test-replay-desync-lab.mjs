// The replay and desync lab reports the first tick where two local deterministic fleet-order runs disagree.
//
// The fixture is a six-planet galaxy flown on the game's own tick length, hash and route planner, with no archive and
// no sockets. This test proves the comparator on three runs of it: the same inputs twice must match at every tick, a
// changed in-game move order and a changed lane cost must each be reported at the first field that differs, with both
// values, and neither run may reach for the network while they do it. The lab's own command is checked as well, so
// `node tools/replay-desync-lab.mjs` stays the one command that reproduces this evidence.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describeDivergence, firstDivergence, runLab, traceRun } from './replay-desync-lab.mjs';

const fails = [];
const check = (name, fn) => {
  try {
    fn();
  } catch (e) {
    fails.push(`${name}: ${e.message}`);
  }
};
const name = 'the replay lab';

// a lab that reaches for a network socket would fail here instead of in a report
const net = { fetch: globalThis.fetch, WebSocket: globalThis.WebSocket, XMLHttpRequest: globalThis.XMLHttpRequest };
const offline = () => {
  throw new Error('the replay lab reached for the network');
};
globalThis.fetch = offline;
globalThis.WebSocket = class {
  constructor() {
    offline();
  }
};
globalThis.XMLHttpRequest = class {
  constructor() {
    offline();
  }
};
let lab;
try {
  lab = runLab();
} finally {
  globalThis.fetch = net.fetch;
  globalThis.WebSocket = net.WebSocket;
  globalThis.XMLHttpRequest = net.XMLHttpRequest;
}

const { control, command, lane } = lab,
  ticks = lab.options.ticks;

check('the control', () => {
  if (control.diff) throw new Error(`the same fleet orders diverged: ${describeDivergence(control.diff)}`);
  if (control.a.trace.length !== ticks || control.b.trace.length !== ticks)
    throw new Error(`the runs recorded ${control.a.trace.length} / ${control.b.trace.length} of ${ticks} ticks`);
  const hashes = control.a.trace.map(t => t.hash).join(' ');
  if (hashes !== control.b.trace.map(t => t.hash).join(' ')) throw new Error('the two control runs hashed differently');
  if (control.a.draws !== control.b.draws)
    throw new Error(`${control.a.draws} / ${control.b.draws} random draws: code ran on one side only`);
  if (control.orders) throw new Error(`the same orders were delivered differently: ${JSON.stringify(control.orders)}`);
  if (!control.a.trace[0].fields.length) throw new Error('no stable fields are compared');
  for (const t of control.a.trace)
    if (t.fields.length !== control.b.trace[t.tick].fields.length) throw new Error(`tick ${t.tick} compares a different set of fields`);
});

check('a changed command', () => {
  const diff = command.diff;
  if (!diff) throw new Error('a different move order ran exactly like the control');
  if (diff.field !== 'fleets[0].dest') throw new Error(`reported ${diff.field}, expected the changed destination`);
  if (diff.a !== 1 || diff.b !== 4) throw new Error(`reported ${diff.a} / ${diff.b}, expected the two commanded planets 1 / 4`);
  if (diff.tick !== lab.options.orderEvery * 2)
    throw new Error(`reported tick ${diff.tick}, expected the second order at ${lab.options.orderEvery * 2}`);
  const order = command.orders;
  if (!order || order.tick !== diff.tick)
    throw new Error(`the delivered orders were not compared at tick ${diff.tick}: ${JSON.stringify(order)}`);
  if (order.a.to !== 1 || order.b.to !== 4) throw new Error(`the order narrowed to planets ${order.a.to} / ${order.b.to}, expected 1 / 4`);
  const line = describeDivergence(diff);
  if (!line.includes('fleets[0].dest = 1 / 4')) throw new Error(`the report does not carry both values: ${line}`);
});

check('a changed lane', () => {
  const diff = lane.diff;
  if (!diff) throw new Error('the repriced lane ran exactly like the control');
  if (diff.field !== 'fleets[0].path') throw new Error(`reported ${diff.field}, expected the planned route`);
  if (JSON.stringify(diff.a) !== '[3]' || JSON.stringify(diff.b) !== '[1,2,3]')
    throw new Error(`reported the routes ${JSON.stringify(diff.a)} / ${JSON.stringify(diff.b)}, expected the direct lane and the ring`);
  if (diff.tick !== 0) throw new Error(`reported tick ${diff.tick}, expected the first order at tick 0`);
  if (!diff.hashes[0] || diff.hashes[0] === diff.hashes[1]) throw new Error('the galaxy hashes at the reported tick did not differ');
  // the same destination ordered both times: the lane, not the order, is what changed
  const order = lane.orders;
  if (!order || order.a.to !== 3 || order.b.to !== 3) throw new Error(`the lane change also changed the order: ${JSON.stringify(order)}`);
  if (JSON.stringify(order.a.path) !== '[3]' || JSON.stringify(order.b.path) !== '[1,2,3]')
    throw new Error(`the order planned ${JSON.stringify(order.a.path)} / ${JSON.stringify(order.b.path)}`);
});

check('another seed', () => {
  const other = runLab({ seed: 7, ticks: 240 });
  if (other.control.diff) throw new Error(`seed 7 diverged on itself: ${describeDivergence(other.control.diff)}`);
  if (!other.command.diff || !other.lane.diff) throw new Error('seed 7 missed one of the changed runs');
});

check('a trace with fewer ticks', () => {
  const half = traceRun({ ticks: 30 }).trace,
    full = traceRun({ ticks: 240 }).trace,
    diff = firstDivergence(half, full);
  if (!diff || diff.field !== 'tick' || diff.tick !== 30)
    throw new Error(`a short trace reports ${JSON.stringify(diff)}, expected a missing tick at 30`);
});

check('the lab command', () => {
  const run = spawnSync(process.execPath, [fileURLToPath(new URL('./replay-desync-lab.mjs', import.meta.url))], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`exited ${run.status}: ${(run.stderr || run.stdout || '').trim().slice(-400)}`);
  if (!/^ok:/m.test(run.stdout)) throw new Error(`did not pass on its own: ${run.stdout.trim().slice(-400)}`);
});

if (fails.length) {
  for (const f of fails) console.error('FAIL ' + f);
  process.exit(1);
}
console.log(
  `replay desync lab: ${ticks} ticks of the same orders matched (${lab.control.a.draws} random draws), the changed command was reported at tick ${command.diff.tick} (${command.diff.field}) and the changed lane at tick ${lane.diff.tick} (${lane.diff.field})`
);
console.log('ok');
