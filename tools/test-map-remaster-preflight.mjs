// No game install, mount, browser or licensed art. Synthetic plan/job/packet records that follow
// the schemas `plan` and `prep` write: one good fixture must pass with repeated art, holes, an
// empty bump name and an unpainted slot; one bad fixture must report each broken reference once;
// a cleared cache must be an unreadable input, not a passing check.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fingerprint, pairId } from './remaster/survey.mjs';
import { preflight, formatReport, preflightExit } from './remaster/preflight.mjs';

const cli = fileURLToPath(new URL('./map-remaster.mjs', import.meta.url)),
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'remaster-preflight-')),
  sha = c => c.repeat(64);

const art = (name, hash = sha('a')) => (name == null ? null : { name, key: hash ? 'DATA\\ART\\TEXTURES\\' + name + '.DDS' : null, hash });
const slot = (index, { texture = art('SAND'), bump = art('SAND_B'), vertices = 100, hole = false } = {}) => ({
  index,
  tile: 215,
  hole,
  vertices,
  texture,
  bump,
  pair: pairId(texture, bump)
});
function jobOf({ map = 'DATA\\ART\\MAPS\\TEST.TED', slots, order = [], edition = 'foc', scopeKey = edition }) {
  const identity = {
      edition,
      order,
      path: map,
      ted: sha('c'),
      slots: slots.map(s => [s.index, s.texture?.key ?? null, s.texture?.hash ?? null, s.bump?.key ?? null, s.bump?.hash ?? null])
    },
    id = fingerprint(identity);
  return {
    format: 1,
    state: 'unreviewed',
    id,
    identity,
    scope: { key: scopeKey, edition, order, name: 'Synthetic' },
    file: map.split('\\').pop(),
    slots
  };
}
const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
};
const packetOf = (job, dir, slots) => ({
  kind: 'scouting-only',
  job: job.id,
  state: 'needs-inspection',
  board: path.join(dir, 'prep.html'),
  stock: path.join(dir, 'stock'),
  references: path.join(dir, 'refs', 'board.html'),
  library: { images: [{ image: path.join('scans', 'scan.png'), asset: 'synthetic' }], misses: [] },
  slots
});
const worksheet = (job, indexes) =>
  indexes.map(index => {
    const s = job.slots.find(x => x.index === index);
    return {
      slot: index,
      texture: s.texture?.name ?? null,
      bump: s.bump?.name || null,
      vertices: s.vertices,
      diffuseHash: s.texture?.hash ?? null,
      bumpHash: s.bump?.hash ?? null
    };
  });

try {
  // Good: one job that repeats a pair across two slots, holds a TED hole, names no bump on one
  // slot and carries an unpainted but paintable slot. None of that is a finding.
  const goodHome = path.join(root, 'good'),
    good = jobOf({
      slots: [
        slot(0),
        slot(1),
        slot(2, { hole: true, texture: art('UNUSED', null), bump: art('UNUSED_B', null) }),
        slot(3, { texture: art('ROCK'), bump: { name: '', key: null, hash: null } }),
        slot(4, { vertices: 0, texture: art('MEADOW'), bump: art('MEADOW_B') }),
        slot(6, { vertices: 0, texture: null, bump: null })
      ]
    }),
    goodPacket = path.join(goodHome, 'run-good', 'packet.json');
  writeJson(path.join(goodHome, 'plan-aa.json'), {
    format: 1,
    scopes: [{ scope: good.scope, land: 1, space: 0, other: 0, matching: 1, jobs: [good.id] }],
    failures: [],
    queue: [{ pair: good.slots[0].pair, name: 'SAND', vertices: 250, maps: 1, sample: good.id, jobs: [good.id] }]
  });
  writeJson(path.join(goodHome, 'jobs', good.id + '.json'), good);
  for (const f of ['prep.html', 'stock/report.json', 'refs/board.html', 'scans/scan.png']) {
    fs.mkdirSync(path.dirname(path.join(path.dirname(goodPacket), f)), { recursive: true });
    fs.writeFileSync(path.join(path.dirname(goodPacket), f), 'synthetic');
  }
  writeJson(goodPacket, packetOf(good, path.dirname(goodPacket), worksheet(good, [0, 1, 3, 4])));
  const plan = path.join(goodHome, 'plan-aa.json'),
    ok = preflight({ plan, packet: goodPacket, home: goodHome });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.findings, []);
  assert.equal(ok.summary.holeSlots, 1);
  assert.equal(ok.summary.paintedSlots, 3);
  assert.equal(ok.summary.emptySlots, 1);
  assert.ok(
    ok.notes.some(n => /reuse .* diffuse source/.test(n)),
    'repeated art is reported as an alias note'
  );
  assert.match(formatReport(ok), /PASSED/);
  assert.equal(preflightExit(ok), 0);
  const okRun = spawnSync(process.execPath, [cli, 'preflight', '--plan', plan, '--packet', goodPacket, '--json'], { encoding: 'utf8' });
  assert.equal(okRun.status, 0, okRun.stderr);
  assert.equal(JSON.parse(okRun.stdout).ok, true);

  // Bad: each broken reference and duplicate id the schemas define, with sentinels still skipped.
  const badHome = path.join(root, 'bad'),
    bad = jobOf({
      slots: [
        slot(0, { texture: art('SAND', null) }),
        slot(0),
        slot(7, { texture: art('GRASS') }),
        slot(8, { texture: null, bump: null, vertices: 5 })
      ],
      order: ['42'],
      scopeKey: '42'
    }),
    unknown = sha('f'),
    ghost = sha('e');
  bad.identity.slots[0][4] = sha('b'); // an edited pin no longer hashes to the id
  writeJson(path.join(badHome, 'jobs', bad.id + '.json'), bad);
  const badPacket = path.join(badHome, 'run-bad', 'packet.json'),
    badSlots = [
      { slot: 0, texture: 'SAND', vertices: 100, diffuseHash: sha('d'), bumpHash: sha('b') },
      { slot: 0, texture: 'SAND', vertices: 100, diffuseHash: sha('a'), bumpHash: sha('b') },
      { slot: 99, texture: 'GHOST', vertices: 1, diffuseHash: sha('a'), bumpHash: null },
      { slot: 255, texture: null, vertices: 0, diffuseHash: null, bumpHash: null }
    ];
  writeJson(badPacket, packetOf(bad, path.dirname(badPacket), badSlots));
  writeJson(path.join(badHome, 'plan-bb.json'), {
    format: 1,
    scopes: [
      { scope: bad.scope, land: 1, space: 0, other: 0, matching: 1, jobs: [bad.id, bad.id, unknown] },
      { scope: { key: 'eaw', edition: 'eaw', order: [], name: 'Stock EAW' }, jobs: [unknown] }
    ],
    failures: [{ scope: 'foc', error: 'No decoded land terrain' }],
    queue: [
      { pair: sha('a') + ':' + sha('b'), name: 'SAND', vertices: 100, maps: 1, sample: bad.id, jobs: [bad.id] },
      { pair: sha('a') + ':' + sha('b'), name: 'SAND', vertices: 100, maps: 2, sample: ghost, jobs: [bad.id, bad.id, ghost] }
    ]
  });
  const badRun = preflight({ plan: path.join(badHome, 'plan-bb.json'), packet: badPacket, home: badHome }),
    codes = new Set(badRun.findings.map(f => f.code));
  for (const code of [
    'plan.duplicate-job',
    'plan.duplicate-pair',
    'plan.queue-unknown-job',
    'plan.queue-pair-mismatch',
    'job.missing',
    'job.identity',
    'job.slot.identity-mismatch',
    'job.duplicate-slot-index',
    'job.slot.missing-asset',
    'job.slot.unnamed-paint',
    'packet.duplicate-slot',
    'packet.unknown-slot',
    'packet.slot-mismatch',
    'packet.path-missing',
    'packet.slot-unlisted',
    'plan.failure'
  ])
    assert.ok(codes.has(code), 'expected finding ' + code);
  assert.equal(badRun.ok, false);
  assert.equal(preflightExit(badRun), 1);
  assert.ok(badRun.coverage.some(c => c.status === 'unavailable' && c.input === 'packet evidence'));
  assert.ok(
    badRun.notes.some(n => /sentinel slot skipped/.test(n)),
    '255 padding is skipped'
  );
  assert.equal(badRun.summary.holeSlots, 0);
  const badCli = spawnSync(process.execPath, [cli, 'preflight', '--plan', path.join(badHome, 'plan-bb.json'), '--packet', badPacket], {
    encoding: 'utf8'
  });
  assert.equal(badCli.status, 1, badCli.stderr);
  assert.match(badCli.stdout, /FAILED/);

  // Packet-only drift: a blocked scout and a packet for a job this plan never selected.
  const blocked = path.join(goodHome, 'run-blocked', 'packet.json');
  writeJson(blocked, { ...JSON.parse(fs.readFileSync(goodPacket, 'utf8')), state: 'blocked', reason: 'capture found no army' });
  assert.ok(preflight({ plan, packet: blocked, home: goodHome }).findings.some(f => f.code === 'packet.blocked'));
  const stray = path.join(badHome, 'run-stray', 'packet.json');
  writeJson(stray, { kind: 'scouting-only', job: ghost, state: 'needs-inspection', slots: [] });
  const strayFindings = preflight({ plan: path.join(badHome, 'plan-bb.json'), job: bad.id, packet: stray, home: badHome }).findings.map(
    f => f.code
  );
  assert.ok(
    strayFindings.includes('packet.job-unknown') && strayFindings.includes('packet.job-mismatch') && strayFindings.includes('job.missing')
  );

  // A cleared cache is an unreadable input: never a silent pass.
  const orphan = path.join(root, 'orphan');
  writeJson(path.join(orphan, 'plan.json'), { format: 1, scopes: [{ scope: bad.scope, jobs: [bad.id] }], queue: [] });
  assert.throws(() => preflight({ plan: path.join(orphan, 'plan.json'), home: path.join(root, 'empty') }), /Job records unavailable/);
  for (const args of [
    ['preflight', '--plan', path.join(orphan, 'plan.json'), '--home', path.join(root, 'empty')],
    ['preflight', '--job', 'not-a-job'],
    ['preflight', '--plan'],
    ['preflight', '--wat'],
    ['preflight']
  ]) {
    const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 2, args.join(' ') + ' → ' + r.stdout + r.stderr);
  }

  // A single job from an explicit cache, and a packet alone, both work without a plan.
  const solo = preflight({ job: good.id, home: goodHome });
  assert.equal(solo.ok, true);
  assert.equal(solo.summary.jobs, 1);
  assert.deepEqual(
    solo.coverage.filter(c => c.status === 'skipped').map(c => c.input),
    ['plan', 'packet', 'live mount and placed objects']
  );
  assert.equal(preflight({ packet: goodPacket, home: goodHome }).summary.jobs, 1);

  console.log('PASS read-only preflight: missing art, broken refs, duplicate ids, sentinels, aliases, coverage and exit codes');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
