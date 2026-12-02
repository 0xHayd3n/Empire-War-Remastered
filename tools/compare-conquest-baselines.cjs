// Compare two local `bench-conquest-views.cjs` reports for the same pinned camera
// transition, renderer, viewport, preferences and machine. Read-only: it opens no
// browser, starts no server and needs no game install.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const TOOL = 'bench-conquest-views';
const SCHEMA = 1;
// Practical floors: below either bound a difference does not survive ordinary run-to-run
// variation, so it is reported as noise rather than a speedup or a regression.
const MIN_FRAMES = 20;
const MIN_PERCENT = 10;
const MIN_MS = 1;

// Every field that must agree before two reports describe the same measurement.
const PIN_FIELDS = [
  ['origin', 'host'],
  ['userAgent', 'browser'],
  ['hardwareConcurrency', 'CPU threads'],
  ['gpu', 'GPU'],
  ['backend', 'renderer backend'],
  ['renderer', 'renderer class'],
  ['viewport', 'viewport'],
  ['devicePixelRatio', 'pixel ratio'],
  ['reducedMotion', 'reduced motion'],
  ['prefs', 'view preferences'],
  ['route', 'camera transition'],
  ['planet', 'planet'],
  ['shots', 'screenshot capture'],
  ['profile', 'JS profiling']
];

const canonical = value =>
  JSON.stringify(value, (key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map(k => [k, item[k]])
        )
      : item
  );

function readReport(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (data?.tool !== TOOL || data?.schema !== SCHEMA)
    throw new Error(
      `${file} is not a ${TOOL} schema ${SCHEMA} report. Capture one with ` + `GC_REPORT=${file} node tools/bench-conquest-views.cjs`
    );
  if (!data.pin || !data.stages || !Object.keys(data.stages).length) throw new Error(`${file} has no pin or no measured stages`);
  return data;
}

function mismatches(before, after) {
  const found = [];
  for (const [field, label] of PIN_FIELDS) {
    const b = before.pin[field],
      a = after.pin[field];
    if (b != null && a != null && canonical(b) === canonical(a)) continue;
    const detail =
      field === 'prefs' && b && a
        ? Object.keys({ ...b, ...a })
            .filter(k => canonical(b[k]) !== canonical(a[k]))
            .join(', ')
        : undefined;
    found.push({ field, label, before: b, after: a, detail });
  }
  return found;
}

const numeric = value => typeof value === 'number' && Number.isFinite(value);

function sample(stage, opts) {
  const frames = stage?.frames;
  const p95 = stage?.intervalMs?.p95,
    max = stage?.intervalMs?.max,
    p50 = stage?.intervalMs?.p50;
  if (
    stage?.done !== true ||
    !Number.isSafeInteger(frames) ||
    frames < 1 ||
    ![p50, p95, max].every(numeric) ||
    p50 < 0 ||
    p95 <= 0 ||
    p50 > p95 ||
    max < p95
  )
    return { usable: false, frames: frames ?? 0, invalid: true };
  return {
    usable: frames >= opts.minFrames,
    frames,
    p50,
    p95,
    max,
    slowest: stage.intervalMs.slowest ?? [],
    over50: stage.over50ms
  };
}

function judge(name, beforeStage, afterStage, opts) {
  const row = {
    stage: name,
    before: sample(beforeStage, opts),
    after: sample(afterStage, opts),
    delta: {},
    flags: []
  };
  if (!beforeStage || !afterStage) return { ...row, state: 'missing stage', flags: ['stage absent from one report'] };
  if (row.before.invalid || row.after.invalid) return { ...row, state: 'invalid sample', flags: ['unfinished stage or invalid timings'] };
  if (!row.before.usable || !row.after.usable) {
    if (!row.before.usable) row.flags.push(`before has ${row.before.frames} frames`);
    if (!row.after.usable) row.flags.push(`after has ${row.after.frames} frames`);
    return { ...row, state: 'too few samples' };
  }
  const b = row.before,
    a = row.after;
  const ms = Number((a.p95 - b.p95).toFixed(1)),
    percent = Number(((a.p95 / b.p95 - 1) * 100).toFixed(1));
  row.delta = { p95Ms: ms, p95Percent: percent, maxMs: Number((a.max - b.max).toFixed(1)), over50: (a.over50 ?? 0) - (b.over50 ?? 0) };
  const beyond = Math.abs(percent) >= opts.minPercent && Math.abs(ms) >= opts.minMs && b.p95 > 0;
  const slowMax = a.max - b.max >= opts.minMs && b.max > 0 && (a.max / b.max - 1) * 100 >= opts.minPercent;
  if (!opts.verdictStages.has(name)) {
    // A condition-completed transition, or the cold first sample: same-build runs move its
    // p95 by tens of percent, so one pair can only point a reviewer at a suspicion.
    row.state = 'screening';
    if (beyond)
      row.flags.push(`screening: p95 ${percent > 0 ? '+' : ''}${percent}% (${ms > 0 ? '+' : ''}${ms} ms) — confirm with a second pair`);
    if (slowMax) row.flags.push('one slow frame differs beyond noise');
    return row;
  }
  if (!beyond) {
    row.state = 'within noise';
    if (slowMax) row.flags.push('one slow frame differs beyond noise; p95 did not');
    return row;
  }
  row.state = ms < 0 ? 'faster' : 'slower';
  if (slowMax) row.flags.push('slowest frame also got slower beyond noise');
  return row;
}

function resolveShot(reference, reportFile, cache) {
  const candidates = [path.resolve(process.cwd(), reference)];
  if (reportFile) candidates.push(path.resolve(path.dirname(reportFile), reference));
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    if (!cache.has(file)) cache.set(file, crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
    return { file, exists: true, hash: cache.get(file) };
  }
  return { file: candidates[0], exists: false, hash: null };
}

function compareShots(before, after, opts) {
  const cache = new Map();
  const pairs = [],
    missing = [];
  if (!opts.shots) return { required: false, pairs, missing };
  const names = [...new Set([...Object.keys(before.shots ?? {}), ...Object.keys(after.shots ?? {})])].sort();
  for (const name of names) {
    const bRef = before.shots?.[name],
      aRef = after.shots?.[name];
    if (!bRef || !aRef) {
      missing.push({ stage: name, side: bRef ? 'after' : 'before' });
      continue;
    }
    const b = resolveShot(bRef, opts.beforeFile, cache),
      a = resolveShot(aRef, opts.afterFile, cache);
    if (!b.exists || !a.exists) {
      missing.push({ stage: name, side: b.exists ? 'after file' : 'before file' });
      continue;
    }
    pairs.push({ stage: name, before: b, after: a, identical: b.hash === a.hash });
  }
  return { required: true, pairs, missing };
}

function compareReports(before, after, options = {}) {
  const opts = {
    minFrames: options.minFrames ?? MIN_FRAMES,
    minPercent: options.minPercent ?? MIN_PERCENT,
    minMs: options.minMs ?? MIN_MS,
    beforeFile: options.beforeFile,
    afterFile: options.afterFile
  };
  const found = mismatches(before, after);
  if (before.pin.profile && after.pin.profile)
    found.push({ field: 'profile', label: 'profiling must be disabled', before: true, after: true });
  opts.shots = !found.length && !!before.pin.shots && !!after.pin.shots;
  const order = before.pin.route?.stages ?? Object.keys(before.stages);
  // Verdict stages: fixed 120-frame samples that are not the cold first sample. The first
  // sample absorbs campaign warm-up, and condition-completed transitions are screening only.
  opts.verdictStages = new Set(
    order.filter((name, index) => index > 0 && before.stages[name]?.fixed === true && after.stages[name]?.fixed === true)
  );
  if (!opts.verdictStages.size && !found.length)
    throw new Error(
      'neither report marks a warm fixed-frame stage (ground, orbit). Recapture both sides with the ' +
        'current bench: GC_REPORT=<file> node tools/bench-conquest-views.cjs'
    );
  const stages = found.length
    ? []
    : [...new Set([...Object.keys(before.stages), ...Object.keys(after.stages)])].map(stage =>
        judge(stage, before.stages[stage], after.stages[stage], opts)
      );
  const visuals = compareShots(before, after, opts);
  const tally = state => stages.filter(row => row.state === state).length;
  const usable = stages.filter(row => opts.verdictStages.has(row.stage) && ['within noise', 'faster', 'slower'].includes(row.state));
  const summary = {
    faster: tally('faster'),
    slower: tally('slower'),
    noise: tally('within noise'),
    screening: tally('screening'),
    tooFew: tally('too few samples'),
    missing: tally('missing stage'),
    verdictStages: [...opts.verdictStages]
  };
  let verdict, exitCode;
  if (found.length) [verdict, exitCode] = ['not comparable', 1];
  else if (
    !['ground', 'orbit'].every(name => usable.some(row => row.stage === name && row.before.frames === 120 && row.after.frames === 120))
  )
    [verdict, exitCode] = ['incomplete warm samples', 1];
  else if (summary.slower) [verdict, exitCode] = ['regression beyond noise', 2];
  else if (summary.faster) [verdict, exitCode] = ['faster beyond noise', 0];
  else [verdict, exitCode] = ['equal within practical noise', 0];
  return {
    comparable: !found.length,
    mismatches: found,
    stages,
    visuals,
    summary: { ...summary, verdict, exitCode },
    pin: before.pin,
    labels: { before: before.label ?? 'before', after: after.label ?? 'after' }
  };
}

const show = value =>
  typeof value === 'string' ? value : typeof value === 'number' || typeof value === 'boolean' ? String(value) : canonical(value);

const pad = (text, width, right = false) => (right ? String(text).padStart(width) : String(text).padEnd(width));

// Shots live beside a report or in the checkout; show the shortest path the reviewer can open.
const display = file => {
  if (!file) return '(none)';
  const relative = path.relative(process.cwd(), file);
  return relative && !relative.startsWith('..') ? relative.split(path.sep).join('/') : file;
};

const table = rows => {
  const widths = rows[0].map((_, column) => Math.max(...rows.map(row => String(row[column]).length)));
  return rows.map(row =>
    row
      .map((cell, column) =>
        column === 0 || column === row.length - 1 ? String(cell).padEnd(widths[column]) : String(cell).padStart(widths[column])
      )
      .join('  ')
      .trimEnd()
  );
};

const pinSummary = pin =>
  [
    `${pin.backend} ${pin.renderer}`,
    `${pin.viewport?.[0]}x${pin.viewport?.[1]}`,
    pin.planet?.name,
    pin.route?.stages?.length + ' stages',
    pin.shots ? 'screenshots paired' : 'no screenshots'
  ].join(' · ');

function formatResult(result) {
  const lines = [];
  const { before, after } = result.labels;
  lines.push(`before: ${before}    after: ${after}`);
  if (!result.comparable) {
    lines.push('NOT COMPARABLE — these reports describe different measurements.');
    for (const m of result.mismatches)
      if (m.field === 'prefs') lines.push(`  ${pad(m.label, 18)} differing options: ${m.detail || 'whole profile'}`);
      else lines.push(`  ${pad(m.label, 18)} before: ${show(m.before)}    after: ${show(m.after)}`);
    lines.push('Recapture both sides with the same renderer, viewport, preferences, route, planet and machine.');
    lines.push(`Verdict: ${result.summary.verdict}`);
    return lines.join('\n');
  }
  lines.push(`pin: identical — ${pinSummary(result.pin)}`);
  lines.push('');
  const rows = [['stage', 'frames', 'p50 b/a', 'p95 b/a', 'p95 Δ', 'max b/a', '>50ms b/a', 'state']];
  for (const row of result.stages) {
    const b = row.before,
      a = row.after,
      d = row.delta;
    rows.push([
      row.stage,
      `${b.frames ?? '-'}/${a.frames ?? '-'}`,
      `${b.p50 ?? '-'}/${a.p50 ?? '-'}`,
      `${b.p95 ?? '-'}/${a.p95 ?? '-'}`,
      d.p95Ms === undefined ? '-' : `${d.p95Ms > 0 ? '+' : ''}${d.p95Ms} ms ${d.p95Percent > 0 ? '+' : ''}${d.p95Percent}%`,
      `${b.max ?? '-'}/${a.max ?? '-'}`,
      `${b.over50 ?? '-'}/${a.over50 ?? '-'}`,
      row.state
    ]);
  }
  lines.push(...table(rows));
  for (const row of result.stages) {
    for (const flag of row.flags) lines.push(`  ${row.stage}: ${flag}`);
    if (row.before.usable && row.after.usable)
      lines.push(`  ${row.stage}: slowest frames before ${row.before.slowest.join(', ')} | after ${row.after.slowest.join(', ')}`);
  }
  lines.push('');
  if (result.visuals.required) {
    lines.push('Screenshot pairs at the pinned stops (open both; a capture is not visual acceptance):');
    for (const pair of result.visuals.pairs)
      lines.push(
        `  ${pad(pair.stage, 8)} ${display(pair.before.file)}
${' '.repeat(10)}${display(pair.after.file)}  (${pair.identical ? 'identical bytes' : 'bytes differ'})`
      );
    if (result.visuals.missing.length)
      lines.push(
        `  missing stills: ${result.visuals.missing.map(m => `${m.stage} (${m.side})`).join(', ')} — recapture both sides with GC_SHOTS`
      );
    lines.push('  Bytes that differ may be an intended change or a regression; bytes that match may mean the change never drew.');
  } else lines.push('No screenshot pair: this run compared timings only.');
  const s = result.summary;
  const flagged = result.stages.filter(row => row.state === 'screening' && row.flags.some(f => f.startsWith('screening:')));
  lines.push('');
  lines.push(
    `Verdict: ${s.verdict} (faster ${s.faster}, slower ${s.slower}, within noise ${s.noise}, screening ${s.screening}, too few samples ${s.tooFew}).`
  );
  lines.push(`  Judged on ${s.verdictStages.join(' and ')}: warm stages that ran a fixed 120-frame sample.`);
  if (s.screening)
    lines.push(
      '  Screening rows are the cold first sample and condition-completed transitions: they inform a reviewer but never decide the verdict.'
    );
  if (flagged.length)
    lines.push(
      `  Screening moved beyond noise on ${flagged.map(row => row.stage).join(', ')}; a second pair that agrees is the evidence for it.`
    );
  if (s.tooFew)
    lines.push('  Too few samples rows are reported, not compared: a transition that ends in a handful of frames has no usable p95.');
  lines.push('These are local frame-interval samples on one machine, not an FPS target or a visual judgement.');
  return lines.join('\n');
}

function parseArgs(argv) {
  const args = { before: null, after: null, format: 'text', minFrames: MIN_FRAMES, minPercent: MIN_PERCENT, minMs: MIN_MS };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const value = argv[i + 1];
    const take = () => {
      if (value === undefined || value.startsWith('--')) throw new Error(`${flag} needs a value`);
      i++;
      return value;
    };
    if (flag === '--before') args.before = take();
    else if (flag === '--after') args.after = take();
    else if (flag === '--json') args.format = 'json';
    else if (flag === '--min-frames') args.minFrames = Number(take());
    else if (flag === '--min-percent') args.minPercent = Number(take());
    else if (flag === '--min-ms') args.minMs = Number(take());
    else if (flag === '--help' || flag === '-h') args.help = true;
    else if (flag.startsWith('--')) throw new Error(`unknown option ${flag}`);
    else if (!args.before) args.before = flag;
    else if (!args.after) args.after = flag;
    else throw new Error(`unexpected argument ${flag}`);
  }
  if (args.help) return args;
  if (!args.before || !args.after)
    throw new Error('usage: node tools/compare-conquest-baselines.cjs --before <baseline.json> --after <candidate.json>');
  for (const key of ['minFrames', 'minPercent', 'minMs'])
    if (!numeric(args[key]) || args[key] < 0) throw new Error(`--${key.replace(/[A-Z]/g, c => '-' + c.toLowerCase())} needs a number`);
  return args;
}

function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log(
      [
        'Compare two local Conquest view reports from tools/bench-conquest-views.cjs.',
        '  --before <file>  --after <file>   required; same pin or the comparison is refused',
        '  --min-frames <n>                  frames needed per stage side (default ' + MIN_FRAMES + ')',
        '  --min-percent <n>                 percent floor for a real change (default ' + MIN_PERCENT + ')',
        '  --min-ms <n>                      absolute floor for a real change (default ' + MIN_MS + ')',
        '  --json                            print the comparison object instead of the table',
        'Exit: 0 comparable, 1 not comparable or no usable samples, 2 regression beyond noise.'
      ].join('\n')
    );
    return 0;
  }
  const before = readReport(args.before),
    after = readReport(args.after);
  const result = compareReports(before, after, {
    beforeFile: path.resolve(args.before),
    afterFile: path.resolve(args.after),
    minFrames: args.minFrames,
    minPercent: args.minPercent,
    minMs: args.minMs
  });
  console.log(args.format === 'json' ? JSON.stringify(result, null, 2) : formatResult(result));
  return result.summary.exitCode;
}

module.exports = { compareReports, formatResult, readReport, PIN_FIELDS, MIN_FRAMES, MIN_PERCENT, MIN_MS };

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
