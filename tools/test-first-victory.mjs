import assert from 'node:assert/strict';
import test from 'node:test';
import { isFirstVictory } from '../public/js/game/achievements.js';

test('a solo Skirmish result counts only if the player wins', () => {
  for (const mode of ['land', 'space']) {
    assert.equal(isFirstVictory({ setup: { mode } }, true), true);
    assert.equal(isFirstVictory({ setup: { mode } }, false), false);
  }
  assert.equal(isFirstVictory({ setup: { mode: 'galactic' } }, true), false);
  assert.equal(isFirstVictory({}, true), false);
});

test('other tactical modes and non-playing viewers do not unlock it', () => {
  for (const flag of ['campaign', 'instant', 'linkedTactical', 'net', 'shooterNet', 'replay', 'spectate']) {
    assert.equal(isFirstVictory({ setup: { mode: 'land', [flag]: {} } }, true), false, flag);
  }
  for (const flag of ['observer', 'watching', 'spectator']) {
    assert.equal(isFirstVictory({ setup: { mode: 'space' }, [flag]: true }, true), false, flag);
  }
});
