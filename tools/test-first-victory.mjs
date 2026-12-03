import assert from 'node:assert/strict';
import test from 'node:test';
import { isFirstVictory } from '../public/js/game/achievements.js';
import { LandGame } from '../public/js/game/landgame.js';
import { db } from '../public/js/gamedata.js';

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

test('Battlefront Land terminal result records one eligible victory without the summary', t => {
  const host = 'http://127.0.0.1:8590', messages = [];
  globalThis.document = {
    referrer: host + '/',
    querySelector: selector => selector === 'meta[name="swr-universal"]' ? { content: host } : null,
    createElement: () => ({})
  };
  globalThis.window = {};
  globalThis.parent = { postMessage: (...args) => messages.push(args) };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.parent;
  });
  t.mock.method(db, 'faction', () => ({ str: () => '' }));
  t.mock.method(globalThis, 'setTimeout', finish => finish());

  function end(won, setup = {}, flags = {}) {
    const game = Object.assign(Object.create(LandGame.prototype), {
      setup: { mode: 'land', soloBattlefront: { enabled: true }, ...setup },
      shooter: {}, world: { winner: won ? 0 : 1 }, myTeam: 0, teams: [0, 1],
      factions: ['Empire', 'Rebel'], players: [], me: 0, audio: {}, ...flags
    });
    game.end(won, { suppress: true });
    game.end(won, { suppress: true });
    assert.equal(game.over, true);
  }
  end(false);
  for (const flag of ['campaign', 'instant', 'linkedTactical', 'net', 'shooterNet', 'replay', 'spectate']) end(true, { [flag]: {} });
  end(true, {}, { observer: true });
  assert.deepEqual(messages, []);
  end(true);
  assert.deepEqual(messages, [[{ kind: 'universal-first-victory', earned: true }, host]]);
});
