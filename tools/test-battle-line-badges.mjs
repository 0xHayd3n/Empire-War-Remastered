// Focused check for the opt-in Battle line overhead marker: one flat gunmetal
// class plate, decorated trim for heroes, a thin health line above it, and no
// portrait render, creature crest or health gradient. The remastered portrait
// badge keeps its existing draw path. Mounted visual acceptance stays in
// tools/check-battle-unit-badges.cjs.
import assert from 'node:assert/strict';

// A recording 2D context: enough of the canvas API for the plate, the shared
// solid silhouette and the vitals lines, with no raster work.
const created = [];
function canvasContext(canvas) {
  const calls = { drawImage: [], fillRect: [], stroke: [], fill: [], arc: [], strokes: 0, gradients: 0 };
  const stack = [];
  const ctx = {
    canvas, calls,
    fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
    globalAlpha: 1, globalCompositeOperation: 'source-over', imageSmoothingQuality: 'low',
    shadowBlur: 0, shadowColor: '#000000',
    save() { stack.push([this.globalAlpha, this.fillStyle, this.strokeStyle, this.lineWidth]); },
    restore() { const s = stack.pop(); if (s) [this.globalAlpha, this.fillStyle, this.strokeStyle, this.lineWidth] = s; },
    scale() {}, translate() {}, rotate() {},
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, rect() {}, roundRect() {}, ellipse() {},
    arc(x, y, r) { calls.arc.push({ x, y, r }); },
    clearRect() {}, putImageData() {}, clip() {},
    fill(path) { calls.fill.push({ style: this.fillStyle, path }); },
    stroke(path) { calls.strokes++; calls.stroke.push({ style: this.strokeStyle, width: this.lineWidth, alpha: this.globalAlpha, path }); },
    fillRect(x, y, w, h) { calls.fillRect.push({ style: this.fillStyle, x, y, w, h, alpha: this.globalAlpha }); },
    drawImage(source, ...rest) { calls.drawImage.push({ source, rest, alpha: this.globalAlpha }); },
    createLinearGradient() { calls.gradients++; return { addColorStop() {} }; },
    getImageData() { return { data: new Uint8ClampedArray(1024) }; }
  };
  return ctx;
}
globalThis.window = globalThis;
globalThis.Path2D = class Path2D { constructor(d) { this.d = d; } moveTo() {} lineTo() {} closePath() {} arc() {} };
globalThis.document = {
  hidden: false,
  documentElement: { classList: { toggle() {} } },
  createElement(tag) {
    const canvas = {
      tagName: String(tag).toUpperCase(), width: 300, height: 150,
      getContext() { return (this._ctx ||= canvasContext(this)); }
    };
    if (canvas.tagName === 'CANVAS') created.push(canvas);
    return canvas;
  },
  querySelector() { return null; },
  addEventListener() {}, removeEventListener() {}, dispatchEvent() {}
};

const { BattleUnitBadges, unitBadgeTop, battleLineMarkers } = await import('../public/js/game/battle-unit-badge.js');
const { setViewOption } = await import('../public/js/game/viewpreferences.js');
const { db, ObjType } = await import('../public/js/gamedata.js');

function object(tag, name, fields = {}) {
  const t = new ObjType(tag, name);
  for (const [k, v] of Object.entries(fields)) t.props.set(k.toLowerCase(), [v]);
  db.types.set(name.toUpperCase(), t);
  return t;
}
const line = object('GroundInfantry', 'Badge Test Line', { MovementClass: 'Infantry' }),
  hero = object('HeroUnit', 'Badge Test Hero', { MovementClass: 'Infantry' }),
  tank = object('GroundVehicle', 'Badge Test Tank', { MovementClass: 'Tracked', Encyclopedia_Unit_Class: 'TEXT_ENCYCLOPEDIA_CLASS_HEAVY_TANK' });

const badges = new BattleUnitBadges(null, true);
const atlas = document.createElement('canvas');
atlas.width = atlas.height = 64;
const rect = { x: 0, y: 0, w: 64, h: 64 };
const target = document.createElement('canvas');
target.width = target.height = 160;
const g = target.getContext('2d');
const SIZE = 36, X = 80, Y = 70, TOP = Math.round(Y - SIZE / 2);
const healthColors = ['#35e04a', '#e0c435', '#e04535'];
const healthFills = () => g.calls.fillRect.filter(c => c.h === 2 && healthColors.includes(c.style));
const shieldFills = () => g.calls.fillRect.filter(c => c.style === '#4aa8ff');
function paint(options = {}, badge = badges) {
  g.calls.drawImage.length = 0;
  g.calls.fillRect.length = 0;
  g.calls.stroke.length = 0;
  g.calls.strokes = 0;
  const before = created.length;
  const vitals = badge.paint(g, { type: line, x: X, y: Y, size: SIZE, color: '#407abd', health: 1, atlas, rect, ...options });
  return { vitals, fresh: created.slice(before) };
}
const stampOf = () => {
  const drawn = g.calls.drawImage;
  assert.equal(drawn.length, 1, 'The marker draws one cached plate and nothing else');
  return drawn[0].source;
};

// Overhead clearance keeps the class icon above the health and shield lines.
// The portrait badge reserves its 19-unit class header plus 7 clear rows.
assert.equal(unitBadgeTop(Y, SIZE), TOP - 26, 'The portrait badge keeps its header clearance');
assert.equal(unitBadgeTop(Y, SIZE, true), TOP - 9, 'The marker reserves the thin vitals lines only');
assert(unitBadgeTop(Y, SIZE, true) > unitBadgeTop(Y, SIZE), 'The marker is shorter than the portrait badge');

// The Compact deck and the original Mod interface do not opt in.
assert(battleLineMarkers({ commandDeck: { layout: { presentation: 'shared', composition: 'battleline' } } }));
assert(!battleLineMarkers({ commandDeck: { layout: { presentation: 'shared', composition: 'stacked' } } }), 'Compact deck keeps portrait badges');
assert(!battleLineMarkers({ commandDeck: { layout: { presentation: 'original', composition: 'battleline' } } }), 'Mod interface keeps portrait badges');
assert(!battleLineMarkers({}), 'A bar without a command deck never opts in');
assert(!battleLineMarkers(null) && !battleLineMarkers(), 'No bar is not Battle line');

// The authored portrait badge is untouched: prepared tile, then the shared meter.
const legacy = paint({});
assert(legacy.vitals, 'The portrait badge still owns its vitals');
assert(g.calls.drawImage.some(c => c.rest.length === 8), 'The portrait badge still crops the authored tile');
assert(legacy.fresh.some(c => c.width === 64 && c.height === 64), 'The health gradient still paints behind the portrait');

// The marker: one gunmetal plate, no render, no crest, no gradient.
badges.factionMarks.get = () => { throw Error('The marker must not read a faction crest'); };
const whole = paint({ compact: true, faction: { name: 'Empire' } });
assert.equal(whole.vitals, true, 'The marker owns the health line');
assert.equal(g.calls.drawImage.length, 1, 'No portrait or crest layer joins the plate');
assert(!g.calls.drawImage.some(c => c.rest.length === 8), 'The marker ignores the authored icon tile');
assert(whole.fresh.every(c => c.width === 96 && [72, 96].includes(c.height)),
  'Only the cached 3x marker plate, its glyph layer and the shared solid mask are created');
const stamp = stampOf();
assert.equal(stamp._ctx.calls.gradients, 0, 'The plate is flat gunmetal, not a gradient');
assert.deepEqual([...new Set(stamp._ctx.calls.fill.map(c => c.style))].sort(),
  ['#0a1116', '#151e24', '#7f8c93'], 'One steel rim and two dark recess steps');
assert.equal(stamp._ctx.calls.strokes, 0, 'A line unit has no decorated trim');

// Thin health line above the plate, never a filled block behind it.
const [health] = healthFills();
assert(health, 'Health is a thin line, not the old 3px bar');
assert.equal(health.x, X - SIZE / 2);
assert.equal(health.y, TOP - 5, 'Health sits above the plate');
assert.equal(health.y + 2, TOP - 3, 'Three clear rows stay between the line and the plate');
assert.equal(health.w, SIZE, 'Health keeps the caller width');
assert.equal(healthFills().length, 1, 'One health line per marker');
assert(!g.calls.fillRect.some(c => c.y >= TOP && c.y < TOP + SIZE), 'Nothing is painted behind the class plate');
for (const [fraction, tone] of [[0.75, '#35e04a'], [0.3, '#e0c435'], [0.1, '#e04535']]) {
  paint({ compact: true, health: fraction });
  assert.equal(healthFills()[0].style, tone, `Health ${fraction} keeps the shared green, amber, red cues`);
  assert.equal(healthFills()[0].w, Math.round(SIZE * fraction), 'The line drains from the same edge');
}

// Shields stay a separate resource above the health line.
setViewOption('barShields', true);
paint({ compact: true, health: 0.5, shield: 0.5 });
const [shield] = shieldFills();
assert(shield, 'Shields draw as their own line');
assert.equal(shield.y, TOP - 8, 'The shield line stacks above health');
assert.equal(shield.y + 2, TOP - 6, 'One clear row separates the two lines');
assert.equal(shield.w, Math.round(SIZE * 0.5));
setViewOption('barShields', false);
paint({ compact: true, health: 0.5, shield: 0.5 });
assert.equal(shieldFills().length, 0, 'The shield preference still hides the shield line');
paint({ compact: true, health: 0.5, shield: null });
assert.equal(shieldFills().length, 0);

// Health and focus preferences still decide whether vitals are drawn at all.
assert.equal(paint({ compact: true, health: null }).vitals, false);
assert.equal(healthFills().length, 0, 'No health argument means no line');
setViewOption('barMode', 'off');
assert.equal(paint({ compact: true, health: 0.4 }).vitals, false);
assert.equal(healthFills().length, 0, 'Health-off preference still works');
setViewOption('barMode', 'damaged');
assert.equal(paint({ compact: true, health: 1 }).vitals, false);
assert.equal(paint({ compact: true, health: 0.9 }).vitals, true);
assert.equal(paint({ compact: true, health: 1, shield: 0.5 }).vitals, true, 'A drained shield still shows');
setViewOption('barMode', 'focus');
assert.equal(paint({ compact: true, health: 0.4, focus: false }).vitals, false);
assert.equal(paint({ compact: true, health: 0.4, focus: true }).vitals, true);
setViewOption('barMode', 'native');

// Selection lights the plate edge without recolouring the class sign.
paint({ compact: true, health: null });
const plainStamp = stampOf();
paint({ compact: true, health: null, selected: true, focus: true });
const selectedStamp = stampOf();
assert.equal(selectedStamp, plainStamp, 'Selection does not repaint or recolour the class sign');
assert.equal(g.calls.strokes, 1, 'Selection adds one edge stroke');
const [edge] = g.calls.stroke;
assert.equal(edge.style, '#ffd421', 'Selection keeps the shared gold edge');
assert(Math.abs(edge.width - (1.6 * 32) / SIZE) < 0.001, 'The edge is a 1.6px line at the badge size');
paint({ compact: true, health: null, focus: true });
assert.equal(g.calls.stroke[0].style, '#cfd8dc', 'Hover uses the pale steel edge');
assert.equal(g.calls.stroke[0].alpha, 0.9);
paint({ compact: true, health: null, selected: false, focus: false });
assert.equal(g.calls.strokes, 0, 'An unselected marker has no edge stroke');

// Mounted heroes get a visibly decorated trim, and riders can borrow it.
paint({ compact: true, health: null, type: hero });
const heroStamp = stampOf();
assert.notEqual(heroStamp, plainStamp, 'A hero plate is not the line plate');
assert(heroStamp._ctx.calls.strokes >= 1, 'The hero plate carries a decorated trim');
assert(heroStamp._ctx.calls.fillRect.length > plainStamp._ctx.calls.fillRect.length, 'The hero plate adds trim marks');
paint({ compact: true, health: null, type: line, heroType: hero });
const carrierStamp = stampOf();
assert.notEqual(carrierStamp, plainStamp, 'An optional hero type decorates the marker it carries');
assert(carrierStamp._ctx.calls.strokes >= 1, 'The borrowed hero trim is a visible decoration');
assert.notEqual(carrierStamp, heroStamp, 'The trim does not replace the carried class sign');
paint({ compact: true, health: null, type: line, heroType: tank });
assert.equal(stampOf(), plainStamp, 'A non-hero carrier does not decorate a line marker');

// The sign is the class silhouette, tinted with the owner colour, with grade dots.
paint({ compact: true, health: null, type: tank });
const tankStamp = stampOf();
assert.notEqual(tankStamp, plainStamp, 'The class sign follows the unit class');
assert.equal(tankStamp._ctx.calls.arc.filter(c => c.r === 1.15).length, 3, 'A heavy tank stamps its three grade dots');
paint({ compact: true, health: null });
assert.equal(stampOf()._ctx.calls.arc.filter(c => c.r === 1.15).length, 0, 'No weight means no grade dots');
paint({ compact: true, health: null, color: '#e04535' });
const enemyStamp = stampOf();
assert.notEqual(enemyStamp, tankStamp, 'The owner colour reaches the class sign');
paint({ compact: true, health: null, color: undefined });
assert.notEqual(stampOf(), enemyStamp, 'Neutral units keep the plain gunmetal sign');

// An unclassified or missing class still paints the unspecified-unit plate.
paint({ compact: true, health: null, type: null });
assert(stampOf(), 'A missing class falls back to the unspecified unit sign');
paint({ compact: true, health: null, type: { name: 'not a db type' } });
assert(stampOf(), 'An unreadable class falls back to the unspecified unit sign');

// A fogged or faded contact keeps the caller's alpha on the whole marker.
paint({ compact: true, health: 0.4, alpha: 0.4 });
assert.equal(g.calls.drawImage[0].alpha, 0.4, 'The plate inherits the caller alpha');
assert.equal(healthFills()[0].alpha, 0.4, 'The health line inherits the caller alpha');

// Caching: repeated markers repaint nothing.
const cached = paint({ compact: true, health: 0.6 });
assert.equal(cached.fresh.length, 0, 'A painted marker reuses its cached plate');

console.log('battle line badges: ok');
