import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { layoutCallouts } from '../public/js/game/surface-callouts.js';

const desk = { left: 0, top: 0, right: 1000, bottom: 600 };
const near = (a, b) => Math.abs(a - b) < 1e-6;
const rectOf = (c, item) => ({ left: c.left, top: c.top, right: c.left + item.width, bottom: c.top + item.height });
const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const holds = (r, x, y) => x > r.left && x < r.right && y > r.top && y < r.bottom;
const endOk = (c, item) =>
  near(c.endX, Math.min(Math.max(item.x, c.left), c.left + item.width)) &&
  near(c.endY, Math.min(Math.max(item.y, c.top), c.top + item.height));

// Idle markers on a wide screen: nearest ring, to the right, label vertically centred.
{
  const a = { key: 'a', x: 200, y: 300, width: 80, height: 20 };
  const b = { key: 'b', x: 700, y: 100, width: 60, height: 16 };
  const out = layoutCallouts([a, b], desk);
  assert.equal(out.size, 2);
  assert.deepEqual(out.get('a'), { left: 210, top: 290, endX: 210, endY: 300 });
  assert.deepEqual(out.get('b'), { left: 710, top: 92, endX: 710, endY: 100 });
  assert.deepEqual(Object.keys(out.get('a')).sort(), ['endX', 'endY', 'left', 'top']);
  assert.ok(out instanceof Map, 'result is a Map keyed by item.key');
  // The leader reaches the label edge at the anchor's height, not the corner.
  assert.ok(endOk(out.get('a'), a) && endOk(out.get('b'), b));
}

// Edge of the safe area: the right side no longer fits, so the label flips left
// and still ends inside the bounds rather than half off-screen.
{
  const item = { key: 'edge', x: 960, y: 300, width: 120, height: 20 };
  const out = layoutCallouts([item], desk),
    c = out.get('edge');
  assert.ok(c, 'an edge callout is still placed');
  assert.equal(c.left, 830);
  assert.equal(c.endX, 950);
  const r = rectOf(c, item);
  assert.ok(r.right <= desk.right && r.left >= desk.left && r.top >= desk.top && r.bottom <= desk.bottom);
}

// Narrow strip: neither side fits without covering the marker, so the label goes
// above it, clamped into the strip and still clear of the anchor.
{
  const strip = { left: 0, top: 0, right: 120, bottom: 600 };
  const item = { key: 'n', x: 60, y: 300, width: 96, height: 16 };
  const c = layoutCallouts([item], strip).get('n');
  assert.deepEqual(c, { left: 12, top: 274, endX: 60, endY: 290 });
  assert.ok(!holds(rectOf(c, item), item.x, item.y), 'label never covers its own anchor');
}

// Open UI panels are obstacles: a blocked right side sends the label the other way.
{
  const item = { key: 'u', x: 300, y: 300, width: 100, height: 20 };
  const panel = { left: 310, top: 0, right: 600, bottom: 600 };
  assert.equal(layoutCallouts([item], desk, [panel]).get('u').left, 190);
  // Same again one ring out: the nearer left slot is taken by a second marker's label.
  const other = { key: 'o', x: 120, y: 300, width: 100, height: 20 };
  const out = layoutCallouts([item, other], desk, [panel]);
  assert.equal(out.get('o').left, 10, 'the nearer marker keeps its slot');
  assert.ok(!overlaps(rectOf(out.get('u'), item), rectOf(out.get('o'), other)), 'labels do not stack');
}

// Priority: the selected marker takes its preferred side even when it is listed
// last, and moves every other label out of the way.
{
  const a = { key: 'a', x: 400, y: 300, width: 100, height: 20 };
  const pick = { key: 'pick', x: 405, y: 300, width: 100, height: 20, priority: 5 };
  const out = layoutCallouts([a, pick], desk);
  assert.equal(out.get('pick').left, 415);
  assert.equal(out.get('a').left, 290);
  assert.ok(!holds(rectOf(out.get('pick'), pick), a.x, a.y), 'the focused label does not cover the neighbour');
  // Equal priority falls back to input order, so swapping the list swaps the slots.
  const flat = [
    { ...a, priority: 0 },
    { ...pick, priority: 0 }
  ];
  assert.equal(layoutCallouts(flat, desk).get('a').left, 410);
  assert.equal(layoutCallouts([flat[1], flat[0]], desk).get('pick').left, 415);
  // Result iteration follows the input list, not the priority order.
  assert.deepEqual([...layoutCallouts([a, pick], desk).keys()], ['a', 'pick']);
}

// Dense crowd: the focused label survives, everyone kept is legal, and the rest
// are omitted rather than stacked. Running twice never changes the answer.
{
  const items = [];
  for (let i = 0; i < 60; i++)
    items.push({ key: `m${i}`, x: 480 + (i % 8) * 6, y: 290 + Math.floor(i / 8) * 6, width: 96, height: 18, priority: i === 37 ? 9 : 0 });
  const out = layoutCallouts(items, desk);
  assert.ok(out.has('m37'), 'the highest priority label is always placed');
  assert.ok(out.size > 1 && out.size < items.length, `crowding omits labels (${out.size} of ${items.length})`);
  const placed = items.filter(it => out.has(it.key)).map(it => ({ it, r: rectOf(out.get(it.key), it) }));
  for (const { it, r } of placed) {
    assert.ok(
      r.left >= desk.left && r.top >= desk.top && r.right <= desk.right && r.bottom <= desk.bottom,
      `${it.key} stays inside bounds`
    );
    assert.ok(endOk(out.get(it.key), it), `${it.key} leader ends on the label`);
    for (const a of items) assert.ok(!holds(r, a.x, a.y), `${it.key} does not cover ${a.key}'s anchor`);
    for (const o of placed) if (o.it !== it) assert.ok(!overlaps(r, o.r), `${it.key} does not overlap ${o.it.key}`);
  }
  assert.deepEqual([...layoutCallouts(items, desk)], [...out], 'same input, same layout');
  assert.deepEqual(
    [
      ...layoutCallouts(
        items.map(it => ({ ...it })),
        desk
      )
    ],
    [...out],
    'no hidden state between calls'
  );
}

// Impossible now, fine later: a label wider than the safe area is dropped, and
// grows back the moment the bounds widen.
{
  const narrow = { left: 0, top: 0, right: 200, bottom: 400 };
  const item = { key: 'wide', x: 100, y: 200, width: 300, height: 18 };
  assert.equal(layoutCallouts([item], narrow).size, 0);
  assert.equal(layoutCallouts([item], desk).get('wide').left, 110);
}

// Degenerate input stays quiet and pure: bad geometry is skipped, missing bounds
// only drop that constraint, and nothing is mutated.
{
  assert.equal(layoutCallouts([], desk).size, 0);
  assert.equal(layoutCallouts(null, desk).size, 0);
  const junk = [
    null,
    { key: 'noxy', width: 10, height: 10 },
    { key: 'zero', x: 10, y: 10, width: 0, height: 10 },
    { key: 'nan', x: NaN, y: 10, width: 10, height: 10 },
    { key: 'ok', x: 10, y: 10, width: 10, height: 10 }
  ];
  assert.deepEqual([...layoutCallouts(junk, desk).keys()], ['ok']);
  // An anchor whose label cannot be measured is still reserved: the callout next
  // door flips left instead of hiding that marker.
  const named = { key: 'a', x: 100, y: 100, width: 40, height: 12 };
  const unmeasured = { key: 'b', x: 130, y: 100, width: 0, height: 12 };
  assert.equal(layoutCallouts([named], desk).get('a').left, 110);
  assert.equal(layoutCallouts([named, unmeasured], desk).get('a').left, 50);
  assert.ok(layoutCallouts([named], {}) instanceof Map);
  const best = { key: 'best', x: 100, y: 100, width: 40, height: 12 };
  assert.ok(!holds(rectOf(layoutCallouts([best], {}).get('best'), best), 100, 100));
  const items = Object.freeze([Object.freeze({ key: 'f', x: 50, y: 50, width: 20, height: 10 })]);
  const bounds = Object.freeze({ ...desk });
  const obstacles = Object.freeze([Object.freeze({ left: 60, top: 0, right: 200, bottom: 600 }), Object.freeze(null)]);
  const before = JSON.stringify([items, bounds, obstacles]);
  layoutCallouts(items, bounds, obstacles);
  assert.equal(JSON.stringify([items, bounds, obstacles]), before, 'inputs are not mutated');
  // Duplicate keys resolve to the first placement, deterministically.
  const dup = layoutCallouts(
    [
      { key: 'd', x: 100, y: 100, width: 20, height: 10 },
      { key: 'd', x: 400, y: 100, width: 20, height: 10 }
    ],
    desk
  );
  assert.equal(dup.size, 1);
  assert.equal(dup.get('d').left, 110);
}

// The module stays a pure function: no DOM, no rendering, no state.
{
  const src = fs.readFileSync(fileURLToPath(new URL('../public/js/game/surface-callouts.js', import.meta.url)), 'utf8');
  assert.ok(!/\bdocument\b|\bwindow\b|requestAnimationFrame/.test(src), 'no DOM access');
  assert.equal(src.match(/^export /gm)?.length, 1, 'layoutCallouts is the whole surface');
}

console.log('surface-callouts: ok');
