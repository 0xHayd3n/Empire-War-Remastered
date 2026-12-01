// The decode pool must never leave a texture waiting on a worker that is only slow,
// and must never keep asking a worker that cannot start.
import assert from 'node:assert/strict';
import { createDecoderPool } from '../public/js/dds.js';

// A stand-in worker: the test decides when it answers, errors, or stays silent.
function fakeSpawn() {
  const workers = [];
  const spawn = () => {
    const worker = {
      posted: [],
      terminated: false,
      postMessage(message, transfer) {
        this.posted.push({ ...message, transferred: transfer?.length || 0 });
      },
      terminate() {
        this.terminated = true;
      }
    };
    workers.push(worker);
    return worker;
  };
  return { workers, spawn };
}

function manualTimers() {
  const armed = new Map();
  let next = 0;
  return {
    armed,
    arm(fn, ms) {
      const id = ++next;
      armed.set(id, { fn, ms });
      return id;
    },
    disarm(id) {
      armed.delete(id);
    },
    fire() {
      const [id, entry] = [...armed.entries()][0] || [];
      assert(entry, 'no watchdog was armed for a waiting job');
      armed.delete(id);
      entry.fn();
    }
  };
}

const dxt = () => new Uint8Array(32);

// A worker that answers keeps the pool: every job reaches a worker and resolves with
// its reply, and the extra workers start once the first one has answered.
{
  const { workers, spawn } = fakeSpawn(),
    timers = manualTimers(),
    pool = createDecoderPool({ spawn, count: 3, patience: 8000, arm: timers.arm, disarm: timers.disarm });
  const first = pool.ask({ width: 4, height: 4, kind: 1, rgba: true }, dxt());
  assert.equal(workers.length, 1, 'the first job starts one worker');
  assert.equal(workers[0].posted.length, 1);
  assert.equal(timers.armed.size, 1, 'a waiting job is watched');
  workers[0].onmessage({ data: { id: 1, rgba: new Uint8Array(64) } });
  assert.equal((await first)?.id, 1);
  assert.equal(timers.armed.size, 0, 'an answered job disarms the watchdog');
  assert.equal(workers.length, 3, 'the rest of the pool starts after the first reply');
  assert.deepEqual(pool.state(), { open: true, waiting: 0, answered: true, stalled: false, broken: false });
}

// A worker that misses the deadline only costs the jobs in hand: they fall back to the
// calling thread, later jobs do not queue behind it, and a late reply brings it back.
{
  const { workers, spawn } = fakeSpawn(),
    timers = manualTimers(),
    pool = createDecoderPool({ spawn, count: 1, patience: 8000, arm: timers.arm, disarm: timers.disarm });
  const slow = pool.ask({ width: 4, height: 4, kind: 1, mips: true }, dxt());
  timers.fire();
  assert.equal(await slow, null, 'a job that misses the deadline decodes on the calling thread');
  assert.equal(pool.state().stalled, true);
  assert.equal(await pool.ask({ width: 4, height: 4, kind: 1 }, dxt()), null, 'nothing queues on a silent worker');
  assert.equal(workers[0].posted.length, 1, 'no further work is posted while it is silent');
  workers[0].onmessage({ data: { id: 1, mips: [] } }); // the cold worker finally answers
  assert.deepEqual(pool.state(), { open: true, waiting: 0, answered: true, stalled: false, broken: false });
  const next = pool.ask({ width: 4, height: 4, kind: 1 }, dxt());
  assert.equal(workers[0].posted.length, 2, 'a recovered pool is used again');
  workers[0].onmessage({ data: { id: 2, mips: [{ width: 2, height: 2, data: new Uint8Array(8) }] } });
  assert.equal((await next)?.id, 2);
}

// A pool that answered and then went silent must not hold a texture either: the job in
// hand falls back and the dead pool is dropped.
{
  const { workers, spawn } = fakeSpawn(),
    timers = manualTimers(),
    pool = createDecoderPool({ spawn, count: 1, patience: 100, arm: timers.arm, disarm: timers.disarm });
  const first = pool.ask({ width: 4, height: 4, kind: 1 }, dxt());
  workers[0].onmessage({ data: { id: 1, mips: [] } });
  assert.equal((await first)?.id, 1);
  const stuck = pool.ask({ width: 4, height: 4, kind: 1 }, dxt());
  assert.equal(timers.armed.size, 1, 'a job waiting on a warm pool is watched');
  assert.equal([...timers.armed.values()][0].ms, 300, 'a warm pool gets room for a large texture');
  timers.fire();
  assert.equal(await stuck, null, 'silence after an answer falls the job back');
  assert.equal(pool.state().broken, true, 'a pool that went silent stops taking work');
  assert.equal(workers[0].terminated, true);
  assert.equal(await pool.ask({ width: 4, height: 4, kind: 1 }, dxt()), null);
}

// A worker that cannot start is not retried: the session decodes on the calling thread.
{
  const { workers, spawn } = fakeSpawn(),
    timers = manualTimers(),
    pool = createDecoderPool({ spawn, count: 2, patience: 8000, arm: timers.arm, disarm: timers.disarm });
  const running = pool.ask({ width: 4, height: 4, kind: 1, png: true }, new Uint8Array(4));
  workers[0].onerror();
  assert.equal(await running, null, 'an errored worker falls the job back');
  assert.deepEqual(pool.state(), { open: false, waiting: 0, answered: false, stalled: false, broken: true });
  assert.equal(await pool.ask({ width: 4, height: 4, kind: 1 }, dxt()), null);
  assert.equal(workers.length, 1, 'a broken pool never spawns again');
  assert.equal(workers[0].terminated, true, 'its worker is released');
  assert.equal(timers.armed.size, 0, 'its watchdog is cleared');
}

// Warming starts the worker before the first decode asks for one, which is what keeps a
// worker's module fetch out of the texture storm that follows.
{
  const { workers, spawn } = fakeSpawn(),
    timers = manualTimers(),
    pool = createDecoderPool({ spawn, count: 4, patience: 8000, arm: timers.arm, disarm: timers.disarm });
  pool.warm();
  assert.equal(workers.length, 1, 'warming starts one worker');
  assert.equal(workers[0].posted.length, 0, 'warming posts no work');
  assert.equal(timers.armed.size, 0, 'a pool that has no job waiting is not watched');
  pool.warm();
  assert.equal(workers.length, 1, 'warming twice reuses the pool');
}

// A worker runtime that cannot be created at all (no Worker, blocked CSP) stays a
// fallback, not an exception.
{
  const timers = manualTimers(),
    pool = createDecoderPool({
      spawn: () => {
        throw new Error('no worker here');
      },
      count: 2,
      arm: timers.arm,
      disarm: timers.disarm
    });
  assert.equal(await pool.ask({ width: 4, height: 4, kind: 1 }, dxt()), null);
  assert.equal(pool.state().broken, true);
}

console.log('PASS texture decoder pool: slow worker falls back and recovers, broken worker never stalls a texture');
