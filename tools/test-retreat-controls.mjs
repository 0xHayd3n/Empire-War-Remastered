import assert from 'node:assert/strict';
import test from 'node:test';
import { db } from '../public/js/gamedata.js';
import { execute } from '../public/js/game/commands.js';
import { Menus } from '../public/js/game/menus.js';
import { RetreatCoordinator, evacuationWarning } from '../public/js/game/retreat.js';
import { checkRetreat, openRetreatDialog } from '../public/js/game/tacticalautoresolve.js';

test('a denied retreat tells the player the remaining authored battle time', () => {
  const constants = db.constants;
  db.constants = { num: name => {
    assert.equal(name, 'Land_Retreat_Allowed_Countdown_Seconds');
    return 12;
  } };
  try {
    let time = 8;
    const r = new RetreatCoordinator({ prefix: 'Land', campaign: true, time: () => time, isSide: () => true });
    time += 10.5;
    const heard = [], messages = [];
    r.refusal = () => 'DENIED';
    const g = { message: (text, kind) => messages.push([text, kind]), audio: { play: cue => heard.push(cue) } };
    assert.equal(checkRetreat(g, r, 0), false);
    assert.deepEqual(messages, [['Retreat is available in 2 seconds of battle time.', 'bad']]);
    assert.deepEqual(heard, ['DENIED']);
    assert.equal(r.active, null);
    time = 20;
    assert.equal(r.unlockIn(), 0);
  } finally {
    db.constants = constants;
  }
});

test('land warning follows evacuation reachability without touching retreat state', () => {
  let zone = false;
  const coordinator = { active: null, a: { retreatReachable(side) { assert.equal(side, 1); return zone; } } };
  assert.match(evacuationWarning(coordinator, 1), /no friendly reinforcement zone/i);
  assert.equal(coordinator.active, null);
  zone = true;
  assert.equal(evacuationWarning(coordinator, 1), '');
  assert.equal(evacuationWarning(undefined, 1), '');
});

test('the space command returns the authoritative refusal to the battle view', () => {
  const p = { human: true };
  let code = 2;
  const w = { retreat: {
    request(player) { assert.equal(player, p); return code; },
    refusalText(value) { assert.equal(value, 2); return 'Retreat is not ready.'; }
  } };
  assert.deepEqual(execute(w, p, { c: 'retreat' }), { why: 'Retreat is not ready.' });
  code = 0;
  assert.deepEqual(execute(w, p, { c: 'retreat' }), {});
});

test('resolution dialog holds the menu pause and releases it before the chosen action', async () => {
  for (const wasPaused of [false, true]) {
    const game = { paused: wasPaused };
    const clicks = new Map(), changes = [];
    const dlg = { setText() {}, on: (id, click) => clicks.set(id, click), close() {} };
    const menus = game.menus = Object.assign(Object.create(Menus.prototype), {
      game, stack: [],
      async push(id) {
        assert.equal(id, 'IDD_RETREAT_DIALOG');
        this.stack.push(dlg);
        return dlg;
      }
    });
    game.setUIPause = (why, on) => changes.push([why, on]);
    const options = { retreat() { assert.equal(game.paused, wasPaused); changes.push('retreat'); } };
    const first = openRetreatDialog(game, options);
    assert.equal(await openRetreatDialog(game, options), false, 'no duplicate dialogs');
    assert.equal(await first, dlg);
    assert.equal(game.paused, true);
    clicks.get(wasPaused ? 'IDC_RETRY_CANCEL' : 'IDC_RETREAT')();
    assert.equal(game.paused, wasPaused);
    assert.equal(menus.open, false);
    assert.deepEqual(changes, [['menu', true], ['menu', false], ...(wasPaused ? [] : ['retreat'])]);
  }
});
