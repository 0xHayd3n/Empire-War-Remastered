import assert from 'node:assert/strict';
import test from 'node:test';
import { UI } from '../public/js/game/ui.js';
import { LandUI } from '../public/js/game/landhud.js';
import { CommandBar } from '../public/js/game/hud.js';

const key = (code, repeat = false) => ({ code, repeat, preventDefault() { this.defaultPrevented = true; } });

test('space pause menu gets Escape before deployment, chat or camera shortcuts', () => {
  let toggled = 0;
  const ui = {
    keys: new Set(),
    placing: {},
    track: { on: true },
    game: {
      setup: {},
      menus: { open: true },
      cine: { on: true, stop: () => assert.fail('cinematic received Escape') },
      toggleMenu: () => toggled++
    }
  };
  for (const code of ['Space', 'KeyH', 'KeyV', 'Tab', 'F2']) UI.prototype.keyDown.call(ui, key(code));
  assert.equal(ui.keys.size, 0, 'no pressed gameplay key is recorded while the menu owns focus');
  const escape = key('Escape');
  UI.prototype.keyDown.call(ui, escape);
  UI.prototype.keyDown.call(ui, key('Escape', true));
  UI.prototype.keyDown.call(ui, escape); // already handled by the menu
  assert.equal(toggled, 1);
});

test('land control group keeps only live, owned, deployable squads on recall', () => {
  const make = (side = 0) => ({ side, members: [{ x: 20, y: 30 }] });
  const a = make(), b = make(), enemy = make(1), inbound = { ...make(), arriving: true };
  const ui = {
    me: 0,
    groups: new Map(),
    selection: [a, b, enemy, inbound],
    game: { message: () => {}, view: {} },
    select(members) { this.selection = members; }
  };
  const input = (assign, n = 1) => LandUI.prototype.controlGroup.call(ui, n, assign);
  input(true);
  assert.deepEqual(ui.groups.get(1), [a, b]);
  b.dead = true;
  ui.selection = [];
  input(false);
  assert.deepEqual(ui.selection, [a]);
  input(false, 2);
  assert.deepEqual(ui.selection, [a], 'unused keys do not clear selection');
  ui.game.following = b;
  input(false);
  assert.deepEqual(ui.game.view, { x: 20, y: 30 }, 'repeat recall centers on the living group');
  assert.equal(ui.game.following, null);
});

test('the reinforcement tray clears a queued drag and runs the active HUD placement cancel path', () => {
  const previous = globalThis.document;
  const activeElement = {}, tray = { contains: el => el === activeElement };
  globalThis.document = { activeElement, getElementById: () => tray };
  try {
    const actions = [];
    const bar = {
      reinforceOpen: true,
      reinSig: 'armed',
      reinPress: {},
      bReinforce: { focus: () => actions.push('focus') },
      ui: { cancelPlacing: () => actions.push('cancel') },
      refresh: () => actions.push('refresh')
    };
    CommandBar.prototype.closeReinforcements.call(bar);
    assert.equal(bar.reinforceOpen, false);
    assert.equal(bar.reinPress, null);
    assert.equal(bar.reinSig, '');
    assert.deepEqual(actions, ['cancel', 'refresh', 'focus']);
  } finally {
    globalThis.document = previous;
  }
});
