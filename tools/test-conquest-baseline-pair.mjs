// Synthetic, install-free checks for tools/compare-conquest-baselines.cjs.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { compareReports, formatResult, readReport } = require('./compare-conquest-baselines.cjs');

const stage = (p50, p95, max, frames = 120, over50ms = 0) => ({
  done: true,
  frames,
  intervalMs: { p50: Math.min(p50, p95), p95, max, slowest: [max, max > p95 + 1 ? p95 : max - 1] },
  over50ms,
  presentCpuMs: { p50: 2, p95: 4, max: 9, slowest: [9] }
});

const report = (overrides = {}) => {
  const base = {
    tool: 'bench-conquest-views',
    schema: 1,
    label: 'baseline',
    capturedAt: '2026-01-01T00:00:00.000Z',
    pin: {
      origin: 'http://127.0.0.1:8590/',
      userAgent: 'Mozilla/5.0 Chrome/158.0.0.0',
      hardwareConcurrency: 20,
      gpu: 'ANGLE (NVIDIA GeForce RTX 3070)',
      backend: 'webgpu',
      renderer: 'WebGPURenderer',
      viewport: [1280, 800],
      devicePixelRatio: 1,
      reducedMotion: false,
      prefs: { surveyPrint: 'relief', pausePresentation: 'frozen', labelScale: 1 },
      route: {
        stages: ['map', 'entry', 'exposure', 'landing', 'ground', 'orbit', 'exit', 'revisit'],
        direct: false,
        photo: false,
        ground: false
      },
      planet: { name: 'Alzoc III', index: 3, worlds: 56 },
      shots: false,
      profile: false
    },
    stages: {
      map: stage(16.7, 16.8, 22),
      entry: stage(12, 20, 45, 70),
      exposure: stage(14, 30, 90, 60, 2),
      landing: stage(16, 30, 31, 2),
      ground: stage(16.7, 16.9, 24),
      orbit: stage(16.7, 16.8, 25),
      exit: stage(16.7, 16.8, 20),
      revisit: stage(16.7, 16.9, 21)
    },
    shots: {}
  };
  const merged = structuredClone({
    ...base,
    ...overrides,
    pin: { ...base.pin, ...(overrides.pin ?? {}) },
    stages: { ...base.stages, ...(overrides.stages ?? {}) }
  });
  for (const [name, row] of Object.entries(merged.stages)) row.fixed ??= ['map', 'ground', 'orbit'].includes(name);
  return merged;
};

const state = (result, name) => result.stages.find(row => row.stage === name).state;
const stageRow = (result, name) => result.stages.find(row => row.stage === name);
const mismatchFields = result => result.mismatches.map(m => m.field);

// 1. Same build twice: nothing is claimed, and a two-frame transition is not timed.
{
  const result = compareReports(report({ label: 'A' }), report({ label: 'A' }));
  assert.equal(result.comparable, true);
  assert.equal(result.summary.verdict, 'equal within practical noise');
  assert.equal(result.summary.exitCode, 0);
  assert.equal(state(result, 'ground'), 'within noise');
  assert.equal(state(result, 'orbit'), 'within noise');
  assert.equal(state(result, 'map'), 'screening');
  assert.equal(state(result, 'entry'), 'screening');
  assert.equal(state(result, 'landing'), 'too few samples');
  assert.equal(result.summary.tooFew, 1);
  assert.deepEqual(result.summary.verdictStages, ['ground', 'orbit']);
}

// 2. A p95 drop beyond both floors is a speedup; the same drop on a transition is screening.
{
  const result = compareReports(report(), report({ stages: { ground: stage(16.7, 12, 20) } }));
  assert.equal(state(result, 'ground'), 'faster');
  assert.equal(stageRow(result, 'ground').delta.p95Ms, -4.9);
  assert.equal(stageRow(result, 'ground').delta.p95Percent, -29);
  assert.equal(result.summary.verdict, 'faster beyond noise');
  assert.equal(result.summary.exitCode, 0);
  const transition = compareReports(report(), report({ stages: { entry: stage(10, 15, 30, 70) } }));
  assert.equal(state(transition, 'entry'), 'screening');
  assert.equal(transition.summary.faster, 0);
  assert.equal(transition.summary.verdict, 'equal within practical noise');
  assert.match(stageRow(transition, 'entry').flags.join(), /screening: p95 -25% \(-5 ms\)/);
  assert.match(formatResult(transition), /Screening moved beyond noise on entry/);
}

// 3. A p95 rise beyond both floors is a regression, even when other stages are flat.
{
  const result = compareReports(report(), report({ stages: { ground: stage(16.7, 25, 40) } }));
  assert.equal(state(result, 'ground'), 'slower');
  assert.equal(result.summary.verdict, 'regression beyond noise');
  assert.equal(result.summary.exitCode, 2);
  assert.match(formatResult(result), /regression beyond noise/);
  assert.match(formatResult(result), /slowest frames before/);
}

// 4. Below either practical floor the row is noise: a small percentage, then a small absolute move.
{
  const percent = compareReports(report(), report({ stages: { ground: stage(16.7, 17.3, 24) } }));
  assert.equal(state(percent, 'ground'), 'within noise');
  const absolute = compareReports(report({ stages: { ground: stage(5, 5, 6) } }), report({ stages: { ground: stage(5, 5.6, 7) } }));
  assert.equal(state(absolute, 'ground'), 'within noise');
  assert.equal(stageRow(absolute, 'ground').delta.p95Percent, 12);
  assert.equal(stageRow(absolute, 'ground').delta.p95Ms, 0.6);
}

// 5. A stage that finishes in a handful of frames is reported, never compared.
{
  const result = compareReports(report(), report({ stages: { landing: stage(16, 5, 6, 2) } }));
  assert.equal(state(result, 'landing'), 'too few samples');
  assert.equal(result.summary.faster, 0);
  assert.deepEqual(stageRow(result, 'landing').flags, ['before has 2 frames', 'after has 2 frames']);
  const thin = report().stages.landing;
  const only = landing => ({ ...report(), stages: { landing } });
  assert.throws(() => compareReports(only(thin), only(stage(16, 5, 6, 2))), /warm fixed-frame stage/);
}

// Warm stages must both be complete, and missing pins or profiling cannot produce a verdict.
{
  const missing = report();
  delete missing.stages.orbit;
  assert.equal(compareReports(report(), missing).summary.verdict, 'incomplete warm samples');
  const partial = report({ stages: { orbit: { ...stage(16, 17, 22), done: false } } });
  assert.equal(compareReports(report(), partial).summary.exitCode, 1);
  const unknown = report();
  delete unknown.pin.gpu;
  assert.equal(compareReports(unknown, unknown).comparable, false);
  const profiled = report({ pin: { profile: true } });
  assert.equal(compareReports(profiled, profiled).summary.exitCode, 1);
}

// 6. A single slow frame is called out under a flat p95 rather than hidden.
{
  const result = compareReports(report(), report({ stages: { ground: stage(16.7, 16.9, 80) } }));
  assert.equal(state(result, 'ground'), 'within noise');
  assert.match(stageRow(result, 'ground').flags.join(), /one slow frame differs/);
}

// 7. The measured A/A pair: identical builds swing the transitions, so nothing is claimed.
{
  const runs = {
    map: stage(7.6, 16.4, 84.5),
    entry: stage(8.1, 42, 88.8, 47),
    exposure: stage(5.7, 40, 114, 63, 2),
    landing: stage(52.9, 52.9, 52.9, 1, 1),
    ground: stage(5.6, 6.3, 77, 120, 1),
    orbit: stage(5.6, 6.4, 27.5),
    exit: stage(9, 16.4, 33, 68),
    revisit: stage(7.7, 13.3, 26.5, 74)
  };
  const second = {
    map: stage(5.8, 9.3, 11.2),
    entry: stage(8.3, 60.9, 139.4, 43, 3),
    exposure: stage(5.6, 43.1, 116.1, 64, 2),
    landing: stage(49.8, 49.8, 49.8, 1),
    ground: stage(5.6, 6.4, 82.8, 120, 1),
    orbit: stage(5.6, 6.6, 29.6),
    exit: stage(7.8, 10.3, 15.3, 82),
    revisit: stage(6.3, 8.7, 17, 98)
  };
  const result = compareReports(report({ label: 'A/A run 1', stages: runs }), report({ label: 'A/A run 2', stages: second }));
  assert.equal(result.summary.verdict, 'equal within practical noise');
  assert.equal(result.summary.exitCode, 0);
  assert.equal(result.summary.faster, 0);
  assert.equal(result.summary.slower, 0);
  assert.deepEqual(result.summary.verdictStages, ['ground', 'orbit']);
  assert.equal(result.summary.screening, 5);
  assert.equal(result.summary.tooFew, 1);
  assert.match(formatResult(result), /Screening moved beyond noise on map, entry, exit, revisit/);
}

// 7. Identity: renderer, viewport, preferences, route, planet, profiling, machine and GPU
//    each refuse the comparison instead of reporting a speedup.
{
  const cases = [
    [{ backend: 'webgl', renderer: 'WebGLRenderer' }, ['backend', 'renderer']],
    [{ viewport: [1600, 900] }, 'viewport'],
    [{ prefs: { surveyPrint: 'photo', pausePresentation: 'frozen', labelScale: 1 } }, 'prefs'],
    [{ route: { stages: ['map', 'entry', 'ground'], direct: false, photo: false, ground: false } }, 'route'],
    [{ planet: { name: 'Bestine IV', index: 9, worlds: 56 } }, 'planet'],
    [{ profile: true }, 'profile'],
    [{ gpu: 'ANGLE (AMD Radeon)' }, 'gpu'],
    [{ hardwareConcurrency: 8 }, 'hardwareConcurrency'],
    [{ reducedMotion: true }, 'reducedMotion'],
    [{ origin: 'http://127.0.0.1:8600/' }, 'origin']
  ];
  for (const [pin, field] of cases) {
    const expected = [].concat(field);
    const result = compareReports(report(), report({ pin }));
    assert.equal(result.comparable, false, expected.join());
    assert.deepEqual(mismatchFields(result), expected);
    assert.equal(result.summary.exitCode, 1);
    const text = formatResult(result);
    assert.match(text, /NOT COMPARABLE/);
    assert.match(text, /Recapture both sides/);
  }
  const prefs = compareReports(report(), report({ pin: { prefs: { ...report().pin.prefs, surveyPrint: 'photo' } } }));
  assert.match(formatResult(prefs), /differing options: surveyPrint/);
}

// 8. A pin mismatch outranks a report the tool cannot classify, so it still says why.
{
  const unmarked = report({ pin: { viewport: [1600, 900] } });
  for (const row of Object.values(unmarked.stages)) delete row.fixed;
  const result = compareReports(report(), unmarked);
  assert.equal(result.comparable, false);
  assert.deepEqual(mismatchFields(result), ['viewport']);
  assert.equal(result.summary.exitCode, 1);
}

// 9. Screenshot pairs are referenced for review, compared by bytes, and never graded.
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'conquest-baselines-'));
  const write = (name, body) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, body);
    return file;
  };
  const beforeShot = write('before-map.png', 'map-a'),
    sameAfter = write('after-map-same.png', 'map-a'),
    diffAfter = write('after-map-diff.png', 'map-b');
  const shots = file => ({ pin: { shots: true }, shots: { map: file } });
  const paired = compareReports(report(shots(beforeShot)), report(shots(sameAfter)));
  assert.equal(paired.comparable, true);
  assert.equal(paired.visuals.pairs.length, 1);
  assert.equal(paired.visuals.pairs[0].identical, true);
  assert.match(formatResult(paired), /identical bytes/);
  assert.match(formatResult(paired), /a capture is not visual acceptance/);

  const changed = compareReports(report(shots(beforeShot)), report(shots(diffAfter)));
  assert.equal(changed.visuals.pairs[0].identical, false);
  assert.match(formatResult(changed), /bytes differ/);

  const absent = compareReports(report(shots(beforeShot)), report({ pin: { shots: true }, shots: {} }));
  assert.deepEqual(absent.visuals.missing, [{ stage: 'map', side: 'after' }]);
  assert.match(formatResult(absent), /missing stills: map \(after\)/);

  const gone = compareReports(report(shots(beforeShot)), report(shots(path.join(dir, 'missing.png'))));
  assert.deepEqual(gone.visuals.missing, [{ stage: 'map', side: 'after file' }]);

  const timingOnly = compareReports(report(), report());
  assert.equal(timingOnly.visuals.required, false);
  assert.match(formatResult(timingOnly), /this run compared timings only/);
  fs.rmSync(dir, { recursive: true, force: true });
}

// 10. Reject anything that is not this report format, and keep the CLI exit codes honest.
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'conquest-baselines-'));
  const file = (name, data) => {
    const target = path.join(dir, name);
    fs.writeFileSync(target, JSON.stringify(data));
    return target;
  };
  assert.throws(() => readReport(file('wrong.json', { tool: 'other', schema: 1 })), /not a bench-conquest-views/);
  assert.throws(() => readReport(file('old.json', { tool: 'bench-conquest-views', schema: 0 })), /schema 1/);

  const baseline = file('baseline.json', report({ label: 'baseline' }));
  const equal = file('equal.json', report({ label: 'candidate' }));
  const slower = file('slower.json', report({ label: 'candidate', stages: { ground: stage(16.7, 25, 40) } }));
  const other = file('other.json', report({ label: 'candidate', pin: { backend: 'webgl', renderer: 'WebGLRenderer' } }));
  const run = (...args) => spawnSync(process.execPath, ['tools/compare-conquest-baselines.cjs', ...args], { encoding: 'utf8' });
  const ok = run('--before', baseline, '--after', equal);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /equal within practical noise/);
  assert.equal(run('--before', baseline, '--after', slower).status, 2);
  const refused = run('--before', baseline, '--after', other);
  assert.equal(refused.status, 1);
  assert.match(refused.stdout, /NOT COMPARABLE/);
  assert.match(refused.stdout, /renderer backend/);
  assert.equal(run('--before', baseline).status, 1);
  assert.match(run('--before', baseline).stderr, /usage:/);
  const json = run('--json', '--before', baseline, '--after', equal);
  assert.equal(json.status, 0);
  assert.equal(JSON.parse(json.stdout).summary.verdict, 'equal within practical noise');
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log('Conquest baseline pairing: identity, verdict-stage, screening, noise, too-few-sample, slow-frame and still-pair rules hold.');
