import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./triage-nightly.mjs', import.meta.url));
const run = path => spawnSync(process.execPath, [cli, path], { encoding: 'utf8' });
function triage(t, lines) {
  const dir = mkdtempSync(join(tmpdir(), 'nightly triage '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'verify.log');
  writeFileSync(path, lines.join('\r\n'));
  const { status, stdout, stderr } = run(path);
  assert.equal(status, 0, stderr);
  return stdout;
}

test('keeps the first actionable assertion and narrows a known chained script on Windows', t => {
  const output = triage(t, [
    '> empire-war-remastered@1.0.0 check:nightly',
    '> npm run test:immersive-weather && npm run build:prod',
    '',
    '> empire-war-remastered@1.0.0 test:immersive-weather',
    '> node tools/test-immersive-weather.mjs && node tools/test-sky-formations.mjs && node tools/test-land-reflection-readback.mjs && node tools/test-land-filter-job.mjs',
    '\x1b[31mAssertionError [ERR_ASSERTION]: Expected weather transition\x1b[0m',
    '    at file:///C:/nightly/tools/test-sky-formations.mjs:42:3',
    'npm error code 1',
    'Error: secondary diagnostic'
  ]);
  assert.match(output, /Phase: test:immersive-weather/);
  assert.match(output, /6: AssertionError \[ERR_ASSERTION\]: Expected weather transition/);
  assert.match(output, /7: at file:.*test-sky-formations\.mjs:42:3/);
  assert.match(output, /Suggested next check \(not run\): node tools\/test-sky-formations\.mjs/);
  assert.doesNotMatch(output, /secondary diagnostic|npm error|\x1b/);
});

test('uses TAP location to narrow a node --test batch', t => {
  const output = triage(t, [
    '> empire-war-remastered@1.0.0 check:nightly',
    '> npm run test:remaster-maps && node tools/test-player-prefs.mjs && node --test tools/test-tactical-movement.mjs tools/test-ram-impacts.mjs && npm run build:prod',
    '> empire-war-remastered@1.0.0 test:remaster-maps',
    '> node tools/test-endor-landscape.mjs',
    'TAP version 13',
    '# Subtest: deterministic impact',
    'not ok 1 - deterministic impact',
    '  ---',
    "  location: 'C:\\nightly\\tools\\test-ram-impacts.mjs:40:1'",
    '  error: invalid fixture',
    '  ...',
    '# tests 1'
  ]);
  assert.match(output, /7: not ok 1 - deterministic impact/);
  assert.match(output, /Phase: check:nightly/);
  assert.match(output, /Suggested next check \(not run\): node --test tools\/test-ram-impacts\.mjs/);
});

test('an undocumented command is not suggested or executed', t => {
  const output = triage(t, [
    '> empire-war-remastered@1.0.0 external-script',
    '> node tools/unknown.mjs',
    'Error: wrapper supplied command',
    '  at /nightly/tools/unknown.mjs:1:1'
  ]);
  assert.match(output, /No narrower check identified/);
  assert.doesNotMatch(output, /Suggested next check/);
});

test('distinguishes npm-only and logs without a recognizable failure', t => {
  assert.match(triage(t, ['npm ERR! code 1']), /Only an npm failure summary was recognized/);
  assert.match(triage(t, ['TAP version 13', 'ok 1 - fixture', '# fail 0']), /This does not establish a pass/);
});

test('reports unreadable inputs separately', t => {
  const dir = mkdtempSync(join(tmpdir(), 'nightly triage '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { status, stderr } = run(join(dir, 'missing.log'));
  assert.equal(status, 2);
  assert.match(stderr, /Could not read Nightly log/);
});
