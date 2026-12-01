/**
 * Localized diagnostic warnings for one mounted remaster view.
 *
 * This module reads a *rendered sample grid* captured from a mounted view. It
 * does not read ledgers, intent files or the repository, and it never launches a
 * browser. `samples` is row-major and describes what the capture actually
 * composed, so warnings here are evidence about a frame, not about a plan.
 *
 * Cell model (`null` = intentionally excluded authored hole or outside the
 * sampled window; such a cell is NOT a seam):
 *
 *   {
 *     weights:   number[],  // 0..255 blend weights, total exactly 255
 *     grade:     number,    // rise/run slope (dimensionless)
 *     surface:   boolean,   // true when covered by authored geometry
 *     roots:     number,    // integer root count in the cell
 *     eligible:  boolean|null, // plant eligibility; null = not evaluated
 *     projection: number|null, // directional projection stretch ratio, 1 = natural
 *     color?:    number|null,  // optional terrain-only linear luminance, 0..1
 *   }
 *
 * `color` is absent by default. When a caller supplies it (for example from a
 * matched terrain-only crop measured with the project's normalize step), the
 * periodicity check runs; without it that layer is simply not evaluated.
 *
 * `chart` selects which heuristics apply. `'organic'` (default) evaluates
 * blend, seam, roots, projection and periodicity. `'paving'` suppresses blend,
 * projection and periodicity because aligned hardscape legitimately uses a
 * dominant weight, a planar projection and a tiled pattern; seam and roots stay.
 *
 * Warnings are aggregated per view/layer/code and localize the first offending
 * cell. Each warning names the view and a diagnostic layer. Messages describe
 * what the sample shows and never claim why it happened: weights, coverage
 * flags, root counts and luminance cannot prove a cause, and one direction axis
 * is only a clue to a repeated pattern. Returning an empty array means "no
 * localized warning matched these checks" - it is NOT a pass, an approval or a
 * quality score. A layer with missing optional data (no color, null projection,
 * null eligibility) was not evaluated.
 */

const CHARTS = ['organic', 'paving'];

// A band counts toward "several comparable weights" when it carries at least
// 20% of 255 and at least half of the cell's largest weight. Three such bands
// are flagged; a two-way mix and a single dominant family are not.
const BLEND_MIN_WEIGHT = 51;
const BLEND_COMPARABLE = 0.5;
const BLEND_MIN_BANDS = 3;

// Authored projection stretch above this ratio is reported.
const PROJECTION_LIMIT = 1.5;

// Periodicity: compare first differences of luminance along a line to the
// value one candidate period later. Differencing cancels a constant offset and
// a linear trend, so a ramp is not mistaken for a repeat; a constant run or a
// low-detail uniform run has almost no difference spread and is skipped. At
// least PERIOD_MATCH of pairs must land within PERIOD_TOLERANCE, and the
// pattern must span at least PERIOD_MIN_REPEATS periods before a repeat is
// reported.
const PERIOD_TOLERANCE = 0.02;
const PERIOD_MIN_SPREAD = 0.02;
const PERIOD_MATCH = 0.9;
const PERIOD_MIN_REPEATS = 3;
const PERIOD_MIN_PAIRS = 6;

const LAYERS = {
  blend: 'blend',
  seam: 'seam',
  roots: 'roots',
  projection: 'projection',
  periodicity: 'periodicity',
};

function fail(message) {
  throw new Error(message);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function validateCell(cell, index) {
  if (cell === null) return null;
  if (typeof cell !== 'object' || Array.isArray(cell)) fail(`cell ${index} must be null or an object`);

  const { weights } = cell;
  if (!Array.isArray(weights) || weights.length < 1) fail(`cell ${index} weights must be a non-empty array`);
  let total = 0;
  for (const weight of weights) {
    if (!Number.isInteger(weight) || weight < 0 || weight > 255)
      fail(`cell ${index} weights must be integers in [0,255]`);
    total += weight;
  }
  if (total !== 255) fail(`cell ${index} weights must total 255, got ${total}`);

  if (!isFiniteNumber(cell.grade)) fail(`cell ${index} grade must be a finite rise/run number`);
  if (typeof cell.surface !== 'boolean') fail(`cell ${index} surface must be a boolean`);
  if (!Number.isInteger(cell.roots) || cell.roots < 0) fail(`cell ${index} roots must be a non-negative integer`);
  if (!('eligible' in cell) || !(cell.eligible === null || typeof cell.eligible === 'boolean'))
    fail(`cell ${index} eligible must be true, false or null`);
  const { projection } = cell;
  if (projection !== null && !(isFiniteNumber(projection) && projection > 0))
    fail(`cell ${index} projection must be a positive finite ratio or null`);
  if ('color' in cell && cell.color !== null && cell.color !== undefined) {
    if (!isFiniteNumber(cell.color) || cell.color < 0 || cell.color > 1)
      fail(`cell ${index} color must be normalized linear luminance in [0,1] or null`);
  }
  return cell;
}

function validateSamples(samples) {
  if (samples === null || typeof samples !== 'object' || Array.isArray(samples))
    fail('samples must be an object {width, height, cells}');
  const { width, height, cells } = samples;
  if (!Number.isInteger(width) || width < 1) fail('samples.width must be a positive integer');
  if (!Number.isInteger(height) || height < 1) fail('samples.height must be a positive integer');
  if (cells === null || typeof cells !== 'object' || typeof cells.length !== 'number')
    fail('samples.cells must be a row-major array');
  if (cells.length !== width * height) fail('samples.cells length must equal width*height');
  for (let i = 0; i < cells.length; i++) validateCell(cells[i], i);
  return { width, height, cells };
}

function positionOf(index, width) {
  return `x=${index % width}, y=${Math.floor(index / width)}`;
}

function warningsForOverBlend(cells, width, view, authored) {
  const flagged = [];
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (cell === null) continue;
    let max = 0;
    for (const weight of cell.weights) if (weight > max) max = weight;
    let bands = 0;
    for (const weight of cell.weights) {
      if (weight >= BLEND_MIN_WEIGHT && weight >= max * BLEND_COMPARABLE) bands++;
    }
    if (bands >= BLEND_MIN_BANDS) flagged.push(i);
  }
  if (flagged.length === 0) return [];
  const first = positionOf(flagged[0], width);
  return [
    {
      view,
      layer: LAYERS.blend,
      code: 'over-blended-field',
      message:
        `${flagged.length} of ${authored} authored cells carry ${BLEND_MIN_BANDS}+ comparable material weights ` +
        `(first at ${first}); the recorded weights show the mix but not why it was chosen or how it reads in the view`,
    },
  ];
}

function warningForSeam(cells, width, view) {
  const flagged = [];
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (cell !== null && cell.surface === false) flagged.push(i);
  }
  if (flagged.length === 0) return [];
  return [
    {
      view,
      layer: LAYERS.seam,
      code: 'exposed-seam',
      message:
        `${flagged.length} authored cells report surface=false (first at ${positionOf(flagged[0], width)}); ` +
        'these are coverage gaps in the rendered sample, and null (authored hole) cells were not counted; ' +
        'the sample does not show the cause',
    },
  ];
}

function warningForRoots(cells, width, view) {
  const flagged = [];
  let roots = 0;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (cell === null) continue;
    if (cell.roots > 0 && cell.eligible === false) {
      flagged.push(i);
      roots += cell.roots;
    }
  }
  if (flagged.length === 0) return [];
  const first = flagged[0];
  return [
    {
      view,
      layer: LAYERS.roots,
      code: 'roots-in-ineligible-cell',
      message:
        `${flagged.length} cells hold ${roots} roots while eligible=false ` +
        `(first at ${positionOf(first, width)} with ${cells[first].roots}); ` +
        'the sample does not show whether the root or the eligibility flag is wrong',
    },
  ];
}

function warningsForProjection(cells, width, view) {
  const flagged = [];
  let max = 0;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (cell === null || cell.projection === null) continue;
    if (cell.projection > PROJECTION_LIMIT) {
      flagged.push(i);
      if (cell.projection > max) max = cell.projection;
    }
  }
  if (flagged.length === 0) return [];
  return [
    {
      view,
      layer: LAYERS.projection,
      code: 'high-projection-stretch',
      message:
        `${flagged.length} cells exceed projection ratio ${PROJECTION_LIMIT} (max ${max.toFixed(3)}, ` +
        `first at ${positionOf(flagged[0], width)}); a stretch ratio is directional evidence only and ` +
        'may be an authored choice, so it does not establish the cause',
    },
  ];
}

function lineColors(cells, width, length, axis, line) {
  const colors = new Array(length).fill(null);
  for (let step = 0; step < length; step++) {
    const index = axis === 'x' ? line * width + step : step * width + line;
    const cell = cells[index];
    if (cell === null) continue;
    const { color } = cell;
    if (isFiniteNumber(color)) colors[step] = color;
  }
  return colors;
}

function lineRuns(colors) {
  const runs = [];
  let start = 0;
  while (start < colors.length) {
    if (colors[start] === null) {
      start++;
      continue;
    }
    let end = start;
    while (end < colors.length && colors[end] !== null) end++;
    if (end - start >= 3) runs.push(colors.slice(start, end));
    start = end;
  }
  return runs;
}

function differenceRun(run) {
  const differences = new Array(run.length - 1);
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i + 1 < run.length; i++) {
    const difference = run[i + 1] - run[i];
    differences[i] = difference;
    if (difference < min) min = difference;
    if (difference > max) max = difference;
  }
  return { differences, spread: max - min };
}

function periodicEvidence(cells, width, height, axis) {
  const lineCount = axis === 'x' ? height : width;
  const length = axis === 'x' ? width : height;
  const runs = [];
  let maxRun = 0;
  for (let line = 0; line < lineCount; line++) {
    const colors = lineColors(cells, width, length, axis, line);
    for (const run of lineRuns(colors)) {
      const { differences, spread } = differenceRun(run);
      if (differences.length < 2 || spread < PERIOD_MIN_SPREAD) continue;
      runs.push({ differences, span: run.length });
      if (run.length > maxRun) maxRun = run.length;
    }
  }
  if (runs.length === 0 || maxRun < 3) return null;

  const maxPeriod = Math.floor((maxRun - 1) / (PERIOD_MIN_REPEATS - 1));
  for (let period = 2; period <= maxPeriod; period++) {
    let pairs = 0;
    let matched = 0;
    let repeats = 0;
    for (const { differences, span } of runs) {
      const spanCount = Math.floor((span - 1) / period) + 1;
      if (spanCount > repeats) repeats = spanCount;
      for (let i = 0; i + period < differences.length; i++) {
        pairs++;
        if (Math.abs(differences[i] - differences[i + period]) <= PERIOD_TOLERANCE) matched++;
      }
    }
    if (repeats < PERIOD_MIN_REPEATS || pairs < PERIOD_MIN_PAIRS) continue;
    if (matched / pairs < PERIOD_MATCH) continue;
    return { period, repeats, pairs, matched };
  }
  return null;
}

function warningsForPeriodicity(cells, width, height, view) {
  const warnings = [];
  for (const axis of ['x', 'y']) {
    const evidence = periodicEvidence(cells, width, height, axis);
    if (evidence === null) continue;
    warnings.push({
      view,
      layer: LAYERS.periodicity,
      code: 'periodic-repeat',
      message:
        `color luminance repeats every ${evidence.period} cells along ${axis} ` +
        `(${evidence.repeats} periods, ${evidence.matched}/${evidence.pairs} difference pairs within ` +
        `${PERIOD_TOLERANCE}); one axis is a clue to a repeat, not proof of its cause`,
    });
  }
  return warnings;
}

/**
 * Diagnose one captured mounted view.
 *
 * @param {string} view mounted view id the warnings belong to
 * @param {{width:number,height:number,cells:Array<null|object>}} samples rendered row-major sample grid
 * @param {{chart?: 'organic'|'paving'}} [options] `chart` picks the heuristic set; default 'organic'
 * @returns {Array<{view:string,layer:string,code:string,message:string}>} localized warnings, [] when none matched
 */
export function diagnoseScene(view, samples, options = {}) {
  if (typeof view !== 'string' || view.trim() === '') fail('view must be a non-empty string');
  if (options === null || typeof options !== 'object' || Array.isArray(options))
    fail('options must be a plain object');
  const chart = options.chart === undefined ? 'organic' : options.chart;
  if (!CHARTS.includes(chart)) fail(`chart must be one of ${CHARTS.join(', ')}, got ${String(chart)}`);
  const { width, height, cells } = validateSamples(samples);

  let authored = 0;
  for (const cell of cells) if (cell !== null) authored++;

  const warnings = [];
  if (authored === 0) return warnings;

  if (chart === 'organic') {
    warnings.push(...warningsForOverBlend(cells, width, view, authored));
    warnings.push(...warningsForProjection(cells, width, view));
  }
  warnings.push(...warningForSeam(cells, width, view));
  warnings.push(...warningForRoots(cells, width, view));
  if (chart === 'organic') warnings.push(...warningsForPeriodicity(cells, width, height, view));

  return warnings;
}
