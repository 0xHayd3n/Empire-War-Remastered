import assert from 'node:assert/strict';
import { selectionSpeaker, selectionVoiceName } from '../public/js/game/selection-voice.js';

const type = (name, ev = 'SFXEvent_Select') => ({ name, str: tag => (tag === 'SFXEvent_Select' ? ev : '') });
const body = (name, extra = {}) => ({ type: type(name), x: 10, y: 20, ...extra });
const squad = (members, extra = {}) => ({ isSquad: true, side: 1, type: type('Squadron'), members, ...extra });
const mine = u => u.side === 1;

// Field and roster clicks answer with one live body, never with the wrapper.
const live = body('T1B_Tank', { side: 1 }),
  lead = selectionSpeaker([squad([live])], mine);
assert.equal(lead.entry.isSquad, true);
assert.equal(lead.body, live);
assert.equal(selectionVoiceName(lead), 'SFXEvent_Select');
// A selection that starts with a dead or enemy entry still answers with the
// player's own live unit; picking only enemies stays silent.
assert.equal(selectionSpeaker([body('X', { side: 2, dead: true }), live], mine).body, live);
assert.equal(selectionSpeaker([squad([body('X', { side: 1, dead: true })]), live], mine).body, live);
assert.equal(selectionSpeaker([body('X', { side: 2 })], mine), null);
assert.equal(selectionSpeaker([body('X', { dead: true, side: 1 })], mine), null);
assert.equal(selectionSpeaker([], mine), null);
assert.equal(selectionSpeaker(null, mine), null);
// A wrapper with no live bodies is skipped rather than named by the wrapper.
assert.equal(selectionSpeaker([squad([body('X', { side: 1, dead: true })]), body('Y', { side: 1 })], mine).body.type.name, 'Y');
// Without an ownership predicate every live entry is eligible.
assert.equal(selectionSpeaker([body('Free', { side: 9 })]).body.type.name, 'Free');

// The body's type carries the response when the wrapper does not.
const plain = { type: type('Infantry'), side: 1 };
assert.equal(selectionVoiceName(selectionSpeaker([plain], mine)), 'SFXEvent_Select');
assert.equal(selectionVoiceName(selectionSpeaker([{ isSquad: false, type: type('Silent', ''), side: 1 }], mine)), '');
assert.equal(selectionVoiceName(null), '');
// A body without its own type falls back to the wrapper's.
const bare = squad([{ x: 1, y: 1 }]);
assert.equal(selectionVoiceName(selectionSpeaker([bare], mine)), 'SFXEvent_Select');

console.log('selection voice: ok');
