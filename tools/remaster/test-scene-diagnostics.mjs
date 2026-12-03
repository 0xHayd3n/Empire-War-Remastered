/**
 * Offline fixture tests for scene-diagnostic-warnings.mjs.
 * Run: node --test tools/remaster/test-scene-diagnostics.mjs
 *
 * Every sample grid is synthetic, so these prove the module's contracts
 * (localized view/layer warnings, chart gating, quiet controls, input
 * rejection) and NOT that any map looks right. An empty result means no
 * localized warning matched; it is not a pass or an approval, and no assertion
 * here treats it as one. Mounted review still decides the art.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnoseScene } from './scene-diagnostic-warnings.mjs';

const BASE = { weights: [255], grade: 0, surface: true, roots: 0, eligible: true, projection: 1 };
const cell = overrides => ({ ...BASE, ...overrides });

function grid(width, height, at) {
  const cells = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) cells.push(typeof at === 'function' ? at(x, y) : at);
  }
  return { width, height, cells };
}

const codes = warnings => warnings.map(warning => warning.code);

function assertLocalized(warnings, view) {
  for (const warning of warnings) {
    assert.equal(warning.view, view);
    assert.equal(typeof warning.layer, 'string');
    assert.ok(warning.layer.length > 0);
    assert.equal(typeof warning.code, 'string');
    assert.equal(typeof warning.message, 'string');
    assert.ok(warning.message.length > 0);
    assert.ok(!('score' in warning));
  }
}

// --- Quiet controls --------------------------------------------------------

test('quiet organic control: one material, flat, covered, no roots, no color', () => {
  const warnings = diagnoseScene('signature-low', grid(4, 4, cell()));
  assert.deepEqual(warnings, []);
});

test('authored null holes are intentionally excluded, not seams or blend cells', () => {
  const samples = grid(4, 2, (x, y) => {
    if (x === 3) return null;
    if (y === 1 && x < 2) return cell({ weights: [85, 85, 85] });
    return cell();
  });
  const warnings = diagnoseScene('open-control-command', samples);
  assert.deepEqual(codes(warnings), ['over-blended-field']);
  assert.match(warnings[0].message, /2 of 6 authored cells/);
  assert.match(warnings[0].message, /x=0, y=1/);
});

// --- Over-blended field ----------------------------------------------------

test('over-blended field: three comparable weights warn once with location', () => {
  const samples = grid(4, 3, (x, y) => (x < 2 && y < 2 ? cell({ weights: [85, 85, 85] }) : cell()));
  const warnings = diagnoseScene('signature-command', samples);
  assert.equal(warnings.length, 1);
  assertLocalized(warnings, 'signature-command');
  assert.equal(warnings[0].layer, 'blend');
  assert.equal(warnings[0].code, 'over-blended-field');
  assert.match(warnings[0].message, /4 of 12 authored cells/);
  assert.match(warnings[0].message, /first at x=0, y=0/);
  assert.doesNotMatch(warnings[0].message, /because|caused by/);
});

test('two-way blend and one dominant family are not over-blended', () => {
  const quiet = grid(3, 2, (x, y) => {
    if (y === 0) return cell({ weights: [128, 127] });
    return cell({ weights: x === 0 ? [200, 30, 25] : x === 1 ? [255] : [51, 120, 84] });
  });
  assert.deepEqual(diagnoseScene('signature-low', quiet), []);

  const fiveWay = grid(1, 1, cell({ weights: [51, 51, 51, 51, 51] }));
  assert.deepEqual(codes(diagnoseScene('signature-low', fiveWay)), ['over-blended-field']);
});

// --- Exposed seam ----------------------------------------------------------

test('exposed seam warns on surface=false but ignores authored hole cells', () => {
  const samples = grid(5, 2, (x, y) => {
    if (x === 4 && y === 1) return null;
    if ((x === 1 && y === 0) || (x === 3 && y === 1)) return cell({ surface: false });
    return cell();
  });
  const warnings = diagnoseScene('signature-command', samples);
  assert.equal(warnings.length, 1);
  assertLocalized(warnings, 'signature-command');
  assert.equal(warnings[0].layer, 'seam');
  assert.equal(warnings[0].code, 'exposed-seam');
  assert.match(warnings[0].message, /2 authored cells/);
  assert.match(warnings[0].message, /first at x=1, y=0/);
  assert.match(warnings[0].message, /null \(authored hole\) cells were not counted/);
});

test('covered cells report no seam even beside an authored hole', () => {
  const samples = grid(3, 3, (x, y) => (x === 2 && y === 2 ? null : cell()));
  assert.deepEqual(diagnoseScene('open-control-low', samples), []);
});

// --- Roots in ineligible cells ---------------------------------------------

test('roots in explicitly ineligible cells warn; unknown eligibility is quiet', () => {
  const samples = grid(4, 2, (x, y) => {
    if (x === 0 && y === 0) return cell({ roots: 3, eligible: false });
    if (x === 2 && y === 1) return cell({ roots: 2, eligible: false });
    if (x === 1 && y === 1) return cell({ roots: 4, eligible: null });
    if (x === 3 && y === 0) return cell({ roots: 1, eligible: true });
    return cell();
  });
  const warnings = diagnoseScene('signature-low', samples);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].layer, 'roots');
  assert.equal(warnings[0].code, 'roots-in-ineligible-cell');
  assert.match(warnings[0].message, /2 cells hold 5 roots while eligible=false/);
  assert.match(warnings[0].message, /first at x=0, y=0 with 3/);
  assert.match(warnings[0].message, /does not show whether/);
});

// --- Projection stretch ----------------------------------------------------

test('high projection stretch warns with the maximum ratio', () => {
  const samples = grid(3, 2, (x, y) => {
    if (x === 1 && y === 1) return cell({ projection: 2.5 });
    if (x === 2 && y === 0) return cell({ projection: 1.6 });
    return cell();
  });
  const warnings = diagnoseScene('signature-command', samples);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].layer, 'projection');
  assert.equal(warnings[0].code, 'high-projection-stretch');
  assert.match(warnings[0].message, /2 cells exceed projection ratio 1\.5 \(max 2\.500/);
  assert.match(warnings[0].message, /directional evidence only/);
});

test('projection at the limit or null is quiet', () => {
  const samples = grid(2, 2, (x, y) => cell({ projection: y === 0 ? 1.5 : null }));
  assert.deepEqual(diagnoseScene('signature-low', samples), []);
});

test('paving chart suppresses organic stretch and blend heuristics', () => {
  const samples = grid(3, 2, (x, y) =>
    x === 0 && y === 0
      ? cell({ projection: 2.4, weights: [85, 85, 85] })
      : cell({ weights: y === 0 ? [120, 135] : [255] })
  );
  assert.deepEqual(codes(diagnoseScene('signature-low', samples)), ['over-blended-field', 'high-projection-stretch']);
  assert.deepEqual(codes(diagnoseScene('signature-low', samples, { chart: 'paving' })), []);
});

// --- Periodic luminance ----------------------------------------------------

const tiled = (width, height, pattern) =>
  grid(width, height, x => cell({ color: pattern[x % pattern.length] }));

test('periodic luminance warns on one axis with the smallest period', () => {
  const samples = tiled(12, 3, [0.2, 0.6, 0.9]);
  const warnings = diagnoseScene('signature-command', samples);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].layer, 'periodicity');
  assert.equal(warnings[0].code, 'periodic-repeat');
  assert.match(warnings[0].message, /every 3 cells along x/);
  assert.match(warnings[0].message, /one axis is a clue/);
});

test('periodicity needs the optional color and the organic chart', () => {
  const withoutColor = grid(12, 3, cell());
  assert.deepEqual(diagnoseScene('signature-command', withoutColor), []);
  const painted = tiled(12, 3, [0.2, 0.6, 0.9]);
  assert.deepEqual(diagnoseScene('signature-command', painted, { chart: 'paving' }), []);
});

test('exactly three periods warn; fewer than three do not', () => {
  const three = tiled(12, 2, [0.2, 0.7, 0.4, 0.9]);
  assert.deepEqual(codes(diagnoseScene('signature-low', three)), ['periodic-repeat']);
  assert.match(diagnoseScene('signature-low', three)[0].message, /every 4 cells/);
  const two = tiled(8, 2, [0.2, 0.7, 0.4, 0.9]);
  assert.deepEqual(diagnoseScene('signature-low', two), []);
});

test('constant, low-detail uniform and aperiodic fields stay quiet', () => {
  const constant = grid(12, 3, cell({ color: 0.5 }));
  const lowDetail = grid(12, 3, (x, y) => cell({ color: 0.5 + ((x + y) % 2) * 0.002 }));
  const rowsConstant = grid(12, 3, (x, y) => cell({ color: 0.2 + 0.1 * y }));
  let seed = 12345;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const aperiodic = grid(12, 4, () => cell({ color: random() }));
  assert.deepEqual(diagnoseScene('open-control-low', constant), []);
  assert.deepEqual(diagnoseScene('open-control-low', lowDetail), []);
  assert.deepEqual(diagnoseScene('open-control-low', rowsConstant), []);
  assert.deepEqual(diagnoseScene('open-control-low', aperiodic), []);
});

test('aligned paving is quiet as paving and flagged only when read as organic', () => {
  const samples = tiled(8, 8, [0.3, 0.5]);
  assert.deepEqual(diagnoseScene('signature-low', samples, { chart: 'paving' }), []);
  const organic = diagnoseScene('signature-low', samples, { chart: 'organic' });
  assert.deepEqual(codes(organic), ['periodic-repeat']);
});

// --- Contract --------------------------------------------------------------

test('every warning names the view and a diagnostic layer', () => {
  const samples = grid(12, 2, (x, y) => {
    if (x === 0 && y === 0) return cell({ surface: false });
    if (x === 1 && y === 0) return cell({ roots: 2, eligible: false });
    if (x === 2 && y === 0) return cell({ projection: 3 });
    if (x === 3 && y === 0) return cell({ weights: [85, 85, 85] });
    return cell({ color: x % 2 === 0 ? 0.2 : 0.8 });
  });
  const warnings = diagnoseScene('open-control-command', samples);
  assert.ok(warnings.length >= 5);
  assertLocalized(warnings, 'open-control-command');
  assert.deepEqual(new Set(warnings.map(warning => warning.layer)), new Set([
    'blend',
    'seam',
    'roots',
    'projection',
    'periodicity',
  ]));
});

test('repeated runs over the same sample are byte-identical', () => {
  const samples = grid(6, 4, (x, y) =>
    cell({ weights: x === 0 ? [85, 85, 85] : [255], surface: x !== 1, color: [0.1, 0.4][x % 2] })
  );
  assert.deepEqual(diagnoseScene('signature-low', samples), diagnoseScene('signature-low', samples));
});

test('invalid samples and options are rejected instead of coerced', () => {
  const ok = grid(2, 1, cell());
  assert.throws(() => diagnoseScene('', ok), /view must be a non-empty string/);
  assert.throws(() => diagnoseScene('v', ok, null), /options must be a plain object/);
  assert.throws(() => diagnoseScene('v', ok, { chart: 'grass' }), /chart must be one of organic, paving/);
  assert.throws(() => diagnoseScene('v', null), /samples must be an object/);
  assert.throws(() => diagnoseScene('v', { width: 0, height: 1, cells: [] }), /width must be a positive integer/);
  assert.throws(() => diagnoseScene('v', { width: 2, height: 2, cells: [cell()] }), /length must equal width\*height/);
  assert.throws(() => diagnoseScene('v', grid(1, 1, cell({ weights: [254] }))), /weights must total 255/);
  assert.throws(() => diagnoseScene('v', grid(1, 1, cell({ weights: [256, 0] }))), /integers in \[0,255\]/);
  assert.throws(() => diagnoseScene('v', grid(1, 1, cell({ grade: NaN }))), /grade must be a finite/);
  assert.throws(() => diagnoseScene('v', grid(1, 1, cell({ roots: 1.5 }))), /roots must be a non-negative integer/);
  assert.throws(() => diagnoseScene('v', grid(1, 1, { ...BASE, eligible: undefined })), /eligible must be/);
  assert.throws(() => diagnoseScene('v', grid(1, 1, cell({ projection: 0 }))), /projection must be a positive/);
  assert.throws(() => diagnoseScene('v', grid(1, 1, cell({ color: 1.2 }))), /color must be normalized/);
});
