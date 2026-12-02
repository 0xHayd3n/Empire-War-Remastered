import assert from 'node:assert/strict';
import { hologramSignal } from '../public/js/game/battleline-hologram.js';
import { abilityFace, actionImage } from '../public/js/game/battleline-actions.js';
import { actionScenes } from '../public/js/game/battleline-art.js';
import { objectiveTimeouts, battleObjectiveView } from '../public/js/game/battleline-objectives.js';
import { landContactVisible, spaceContactVisible } from '../public/js/game/tactical-visibility.js';

const viewer = { id: 0, team: 0, bit: 1 };
const contact = { player: { id: 1, team: 1 }, side: 1, x: 60, y: 60, seen: true, seenBy: 1 };
const fog = { fog: true, ally: (a, b) => a === b, viewFogged: x => x >= 50 };
assert(!landContactVisible(fog, 0, contact), 'A remembered ground structure in fog is not a live contact');
assert(!spaceContactVisible(fog, viewer, contact), 'A remembered orbital structure is not a live contact');
assert(spaceContactVisible(fog, viewer, { ...contact, isStructure: true, visMask: 1 }), 'Live hull sight wins over a dark centre cell');
assert(!spaceContactVisible({ ...fog, viewFogged: () => false }, viewer, { ...contact, isStructure: true, visMask: 0 }), 'Worker snapshots do not reveal memory-only structures without a fog grid');
assert(!spaceContactVisible(fog, viewer, { isSquad: true, fighters: [contact] }));
const visible = { ...contact, x: 40 };
assert(landContactVisible(fog, 0, visible));
assert(spaceContactVisible(fog, viewer, { isSquad: true, fighters: [contact, visible] }));
assert(spaceContactVisible({ ...fog, reveal: true }, viewer, contact));
assert(!spaceContactVisible({ ...fog, reveal: true }, viewer, { ...contact, scriptHidden: true }));

assert.equal(hologramSignal({}), 'idle');
const custom = { kind: 'CUSTOM_FIELD', label: 'Gravity well', icon: 'mod_well.tga' };
const customAtlas = { name: 'MOD_WELL.TGA', url: 'data:image/png;base64,AAAA' };
assert.deepEqual(abilityFace(custom, customAtlas), { source: 'mounted', value: customAtlas.url });
assert.deepEqual(abilityFace(custom, { name: '', url: 'data:image/png;base64,BLANK' }), { source: 'label', value: 'Gravity well' });
assert.deepEqual(abilityFace(custom, { name: 'i_sa_blank_button.tga', url: customAtlas.url }), { source: 'label', value: 'Gravity well' });
assert.deepEqual(abilityFace({ ...custom, text: '7' }, customAtlas), { source: 'native-text' });
assert.deepEqual(abilityFace({ kind: 'SPRINT', label: 'Sprint' }), { source: 'shared', value: 'sprint' });
assert.deepEqual(abilityFace({ ...custom, kind: 'SPRINT' }, customAtlas), { source: 'mounted', value: customAtlas.url });
assert.equal(abilityFace({ ...custom, kind: 'SPRINT' }).source, 'shared');
assert.equal(
  new Set(Object.values(actionScenes).map(scene => scene.join('|'))).size,
  Object.keys(actionScenes).length,
  'Each action has a different illustration'
);
assert.notEqual(actionImage('route'), actionImage('edit-waypoints'));
assert.notEqual(actionScenes.guard[0], actionScenes.defend[0]);
for (const [action, scene] of Object.entries(actionScenes)) {
  assert.equal(scene.length, 3, `${action} uses three layers`);
  assert.equal((decodeURIComponent(actionImage(action)).match(/<path /g) || []).length, 3);
}
assert.equal(hologramSignal({ selected: true }), 'selection');
assert.equal(hologramSignal({ preview: true }), 'preview');
assert.equal(hologramSignal({ selected: true, preview: true, advice: true }), 'selection');
assert.equal(hologramSignal({ selected: true, preview: true, advice: true, urgent: true }), 'selection');
assert.equal(hologramSignal({ selected: true, urgent: true }), 'selection');
const goal = { id: 'hold', text: 'Hold (1/2)', state: 0, serial: 1, flag: false };
const event = { type: 'STORY_OBJECTIVE_TIMEOUT', params: ['30', 'hold'], active: true, elapsedFrom: 10 };
const story = {
  plots: new Map([['plot', { events: new Map([['timer', event]]) }]]),
  time: 21.2,
  objectives: { items: [goal], display: true }
};
assert.deepEqual([...objectiveTimeouts(story)], [['hold', 19]]);
assert.deepEqual(battleObjectiveView(story), { goals: [goal], times: [['hold', 19]] });
assert.deepEqual(battleObjectiveView({ objectiveView: { goals: [goal], times: [['hold', 17]] } }), {
  goals: [goal],
  times: [['hold', 17]]
});
assert.deepEqual([...objectiveTimeouts({ ...story, time: 42 })], []);
event.completed = true;
assert.deepEqual([...objectiveTimeouts(story)], []);
story.objectives.display = false;
assert.deepEqual(battleObjectiveView(story).goals, []);
console.log('PASS Battle line hologram priorities and live objective readout projection');
