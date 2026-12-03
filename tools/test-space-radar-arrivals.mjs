import test from 'node:test';
import assert from 'node:assert/strict';
import { Radar } from '../public/js/game/radar.js';

// Check the contact layer directly. Give every fixture an on-map position and
// a radar-enabled type, so suppression is a visibility decision, not clipping.
function contacts({ allied = true, fog = false, seenBy = 0, jump = null, squad = false, missingIcon = false } = {}) {
  const player = { id: 0, team: {}, bit: 1 };
  const owner = allied ? player : { id: 1, team: {} };
  const type = {};
  const u = { player: owner, type, x: 40, y: 60, seenBy, hyper: jump };
  const q = { player: owner, type, fighters: [u] };
  const strokes = [];
  const radar = Object.assign(Object.create(Radar.prototype), {
    of: () => ({ show: true, enemy: true, fogged: false, icon: missingIcon ? 'missing.tga' : '', blip: 2 }),
    teamTypeOf: t => t,
    icon: () => null,
    colorOf: () => ({ rgb: '#4488ff', icons: new Map() })
  });
  const ctx = { fillRect(x, y, w, h) { strokes.push([x + w / 2, y + h / 2]); } };
  radar.drawIcons(ctx, { units: squad ? [] : [u], squads: squad ? [q] : [], fog }, player,
    x => x, y => y, 100, 100, 1, false, null, 1);
  return strokes;
}

for (const squad of [false, true]) {
  const label = squad ? 'squadron' : 'ship';
  test(`${label}: an allied arrival gets a contact as soon as its hull is visible`, () => {
    assert.deepEqual(contacts({ squad, jump: { shown: false } }), []);
    assert.deepEqual(contacts({ squad, jump: { shown: true } }), [[40, 60]]);
    assert.deepEqual(contacts({ squad }), [[40, 60]]);
  });
  test(`${label}: contacts never reveal an incoming opponent or one hidden by fog`, () => {
    assert.deepEqual(contacts({ squad, allied: false, seenBy: 1, jump: { shown: true } }), []);
    assert.deepEqual(contacts({ squad, allied: false, fog: true }), []);
    assert.deepEqual(contacts({ squad, allied: false, fog: true, seenBy: 1 }), [[40, 60]]);
  });
  test(`${label}: missing radar artwork does not erase an eligible contact`, () => {
    assert.deepEqual(contacts({ squad, missingIcon: true }), [[40, 60]]);
  });
}
