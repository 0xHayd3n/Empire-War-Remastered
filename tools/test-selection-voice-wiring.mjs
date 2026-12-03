// Wires the real selection paths to a recording audio stub: a roster card and a
// unit clicked on the ground both reach UI.select / LandUI.select, and each one
// answers exactly once with the body's SFXEvent_Select.
import assert from 'node:assert/strict';

// The HUD modules read the DOM while they load; nothing here mounts anything.
const nothing = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : nothing),
  apply: () => nothing,
  construct: () => nothing,
  set: () => true
});
globalThis.window = globalThis;
globalThis.document = new Proxy({ fonts: { load: async () => [] } }, { get: (doc, key) => doc[key] ?? nothing[key] });
globalThis.location = { search: '', href: 'http://localhost/play.html', pathname: '/play.html' };
globalThis.innerWidth = 1280;
globalThis.innerHeight = 720;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
for (const name of ['HTMLElement', 'Element', 'HTMLCanvasElement', 'Image', 'ImageData', 'Worker', 'Node', 'Event'])
  if (!globalThis[name]) globalThis[name] = class {};

const { LandUI } = await import('../public/js/game/landhud.js');
const { UI } = await import('../public/js/game/ui.js');

const type = (name, ev = 'SFXEvent_Select') => ({ name, str: tag => (tag === 'SFXEvent_Select' ? ev : '') });
const recorder = () => {
  const played = [];
  return {
    played,
    audio: { playVoice: (unit, name) => (played.push([unit?.type?.name ?? unit, name]), true) }
  };
};

// --- land: the roster card and the field click both arrive as LandUI.select ---
const landSquad = (side, members) => ({ side, isSquad: true, type: type('Company'), members, selected: false });
function landUi(me = 1) {
  const rec = recorder();
  const ui = Object.assign(Object.create(LandUI.prototype), {
    me,
    selection: [],
    addHeld() {},
    game: { audio: rec.audio, tacticalStory: null, hudTimer: 0 }
  });
  return { ui, rec };
}
{
  const { ui, rec } = landUi();
  const tank = { side: 1, type: type('T1B_Tank') },
    squad = landSquad(1, [tank]);
  ui.select([squad], false);
  assert.deepEqual(ui.selection, [squad]);
  assert.deepEqual(rec.played, [['T1B_Tank', 'SFXEvent_Select']], 'land selection answers once, with the body');
  // The field click handler no longer answers a second time: selecting again is
  // one more answer, not two.
  ui.select([squad], false);
  assert.equal(rec.played.length, 2);
  // Enemies, dead companies and empty selections never speak.
  ui.select([{ side: 2, isSquad: true, type: type('Enemy'), members: [{ side: 2, type: type('Enemy') }] }], false);
  ui.select([landSquad(1, [{ side: 1, dead: true, type: type('Gone') }])], false);
  ui.select([], false);
  assert.equal(rec.played.length, 2);
  // A group answers with its first live company.
  const second = landSquad(1, [{ side: 1, type: type('T2B_Tank') }]);
  ui.select([squad, second], false);
  assert.equal(rec.played.length, 3);
  assert.equal(rec.played[2][1], 'SFXEvent_Select');
}

// --- space: the roster card, the hero row and the ship on the field ---
function spaceUi() {
  const rec = recorder();
  const me = { id: 1, team: 1 };
  const ui = Object.assign(Object.create(UI.prototype), {
    player: me,
    selection: [],
    speaker: null,
    selSig: '',
    game: { audio: rec.audio, tacticalStory: null }
  });
  return { ui, me, rec };
}
{
  const { ui, me, rec } = spaceUi();
  const fighter = { type: type('X_Wing'), dead: false },
    squad = { player: me, isSquad: true, type: type('X_Wing_Squadron'), fighters: [fighter], dead: false };
  ui.select([squad], false);
  assert.deepEqual(ui.selection, [squad]);
  // The squadron is the speaker the camera follows; the event comes from its body.
  assert.deepEqual(rec.played, [['X_Wing_Squadron', 'SFXEvent_Select']], 'space selection answers once');
  assert.equal(ui.speaker, squad);
  // An enemy-only pick is silent; a mixed pick answers for the player's own ship.
  const enemy = { player: { id: 2, team: 2 }, isSquad: false, type: type('Enemy'), dead: false };
  ui.select([enemy], false);
  assert.equal(rec.played.length, 1);
  const ship = { player: me, isSquad: false, type: type('Nebulon_B'), dead: false };
  ui.select([enemy, ship], false);
  assert.equal(rec.played.length, 2);
  assert.deepEqual(rec.played[1], ['Nebulon_B', 'SFXEvent_Select']);
}

console.log('selection voice wiring: ok');
