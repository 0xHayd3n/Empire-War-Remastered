import assert from 'node:assert/strict';
import { CommandBar } from '../public/js/game/hud.js';
import { GalacticBar } from '../public/js/game/galactichud.js';

// A real row rebuild removes its DOM children without firing mouseleave. Only the detached
// row's portrait owns the old hover, and a newer target must be allowed to stay visible.
const row = children => ({ sig: children.map(s => s._h.e.id).join(), el: {
  style: {}, contains: slot => children.includes(slot), replaceChildren: () => children.splice(0), children
} });
for (const Bar of [CommandBar, GalacticBar]) {
  const slot = id => ({ _h: { e: { id }, type: { name: 'Hero' + id } } });
  const own = slot(1), enemy = slot(2), b = Object.create(Bar.prototype);
  Object.assign(b, { game: {}, heroShells: {}, heroBars: { good: row([own]), evil: row([enemy]) } });
  const current = () => Bar === GalacticBar ? b.game.heroTip?.type.name : b.tipTarget?.id;
  b.heroHover(enemy);
  assert.match(current(), /Hero2$/);
  b.heroRow('good', []);
  assert.match(current(), /Hero2$/, 'other row rebuilt');
  b.heroRow('evil', []);
  assert.equal(current(), undefined, 'removed hovered portrait');
  b.heroBars.good = row([own]);
  b.heroHover(own);
  assert.match(current(), /Hero1$/, 'another card can open');
  if (Bar === CommandBar) {
    b.tipOn('queue', { name: 'NewTarget' });
    b.heroRow('good', []);
    assert.match(current(), /NewTarget$/, 'cleanup does not dismiss a newer production card');
  } else {
    b.heroRow('good', []);
    assert.equal(current(), undefined);
  }
}
console.log('PASS: tactical and galactic portrait cleanup, opposite row and replacement targets.');
