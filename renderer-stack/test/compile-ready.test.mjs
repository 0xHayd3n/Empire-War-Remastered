import test from 'node:test';
import assert from 'node:assert/strict';
import { compileUntilReady } from '../compile-ready.js';

test('Fiber compile waits for live materials but tolerates one disposed during the poll', async () => {
  const live = {}, removed = {}, scene = {};
  let ready = false, polls = 0;
  const program = new Map([[live, { isReady: () => ready }], [removed, { isReady: () => false }]]);
  const renderer = {
    compile: s => { assert.equal(s, scene); return new Set(program.keys()); },
    properties: { get: material => ({ currentProgram: program.get(material) }) }
  };
  const result = await compileUntilReady(renderer, scene, {}, null, () => false, () => {
    program.delete(removed);
    ready = ++polls >= 2;
  });
  assert.equal(polls, 2);
  assert.equal(result, scene);
});

test('Fiber compile stops polling once the old renderer has been disposed', async () => {
  let disposed = false;
  const renderer = {
    compile: () => new Set([{}]),
    properties: { get: () => { assert(!disposed); return { currentProgram: { isReady: () => false } }; } }
  };
  await compileUntilReady(renderer, {}, {}, null, () => disposed, () => { disposed = true; });
  assert(disposed);
});
