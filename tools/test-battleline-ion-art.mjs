// Focused check for the Battle Line Ion Cannon tile: the space special weapon
// keeps native art unless it is the ion cannon, which gets its own scalable
// three-layer scene and data-support-art="ion" for the tile CSS and hologram.
// Mounted visual acceptance stays on the normal player route.
import assert from 'node:assert/strict';
import { markSupport, supportArtKind } from '../public/js/game/battleline-support.js';

const node = (title = '', dataset = {}, attrs = {}) => ({
  title,
  dataset: { ...dataset },
  getAttribute: name => attrs[name] ?? null
});

assert.equal(supportArtKind(node('Ion Cannon'), 'space'), 'ion');
assert.equal(supportArtKind(node('Hoth Ion Cannon'), 'space'), 'ion');
assert.equal(supportArtKind(node('Ionenkanone'), 'space'), 'ion');
assert.equal(supportArtKind(node('Ion Cannon'), 'bombing'), 'bombing', 'the land slot stays a bombing run');
assert.equal(supportArtKind(node('Hypervelocity Gun'), 'space'), 'space', 'other space weapons keep native art');
assert.equal(supportArtKind(node('Planetary weapon'), 'space'), 'space');
assert.equal(supportArtKind(node('Hypervelocity Gun', { supportWeapon: 'ion' }), 'space'), 'ion');
assert.equal(supportArtKind(node('Ion Cannon', { supportWeapon: 'native' }), 'space'), 'space', 'an explicit hook wins');
assert.equal(supportArtKind(node('', { deckCommandName: 'Ion Cannon' }), 'space'), 'ion');
assert.equal(supportArtKind(node('', {}, { 'aria-label': 'Ion Cannon' }), 'space'), 'ion');

// Minimal DOM enough for lineGlyph: one svg holding one path per scene layer.
const element = (tag, cls = '') => {
  const el = {
    tag,
    children: [],
    attributes: {},
    classList: { add: c => (cls = cls ? `${cls} ${c}` : c), has: c => cls.split(' ').includes(c) },
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    },
    append(...kids) {
      for (const kid of kids) kid.parent = this;
      this.children.push(...kids);
    },
    remove() {
      if (!this.parent) return;
      const at = this.parent.children.indexOf(this);
      if (at >= 0) this.parent.children.splice(at, 1);
      this.parent = null;
    }
  };
  Object.defineProperty(el, 'className', { get: () => cls });
  return el;
};
const doc = { createElementNS: (_ns, tag) => element(tag) };
const support = () => {
  const el = element('button');
  el.dataset = {};
  el.ownerDocument = doc;
  el.title = '';
  el.getAttribute = () => null;
  el.attributes = {};
  el.setAttribute = (name, value) => (el.attributes[name] = String(value));
  return el;
};

const ion = support();
ion.title = 'Ion Cannon';
const off = markSupport(ion, 'space');
assert.equal(ion.dataset.supportArt, 'ion');
assert.equal(ion.children.length, 1);
const glyph = ion.children[0];
assert.equal(glyph.tag, 'svg');
assert.equal(glyph.classList.has('deck-support-glyph'), true);
assert.equal(glyph.attributes.viewBox, '0 0 24 24');
assert.equal(glyph.children.length, 3, 'body, emitter and electric pulse layers');
for (const path of glyph.children) assert.equal(path.tag, 'path');
const shipped = glyph.children.map(path => path.attributes.d);
assert.equal(
  new Set(shipped).size,
  3,
  'the ion cannon does not repeat a generic support layer'
);
assert.equal(ion.dataset.deckCommandHelp, 'Select a target for this battle-wide weapon when it is ready.');
off();
assert.equal(ion.dataset.supportArt, undefined);
assert.equal(ion.children.length, 0);

const gun = support();
gun.title = 'Hypervelocity Gun';
markSupport(gun, 'space');
assert.equal(gun.dataset.supportArt, 'space', 'native artwork is preserved for other weapons');
assert.equal(gun.children[0].children.length, 3);

const bomb = support();
bomb.title = 'Bombing run';
markSupport(bomb, 'bombing');
assert.equal(bomb.dataset.supportArt, 'bombing');

const hooked = support();
hooked.title = 'Planetary weapon';
hooked.dataset.supportWeapon = 'ion';
markSupport(hooked, 'space');
assert.equal(hooked.dataset.supportArt, 'ion', 'the explicit semantic hook needs no localized title');

console.log('battleline ion art: ok');
