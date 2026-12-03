import assert from 'node:assert/strict';
import test from 'node:test';
import { executeLand } from '../public/js/game/landcommands.js';

test('right-drag preserves both the preview slot and the requested facing, even at angle zero', () => {
  const q = { id: 8, side: 0, members: [{}] }, calls = [];
  const w = { squads: [q], order: (...args) => { calls.push(args); return true; } };
  executeLand({ world: w }, 0, { c: 'formmove', p: [[8, 410, 510]], h: 0 });
  assert.deepEqual(calls, [[q, 410, 510, 0]]);
  assert.equal(q.arrivalFacing, 0);
});
