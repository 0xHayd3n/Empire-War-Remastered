// The rehearsal tool has to decide correctly before anyone trusts it with a release record, so every
// branch is exercised against fixtures: a shaped checkout, a synthetic installer and three records.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  INSTALLER,
  MIN_INSTALLER_BYTES,
  OBSERVATIONS,
  RECORD_KIND,
  inspectArtifact,
  judgeEvidence,
  templateRecord
} from './clean-install-rehearsal.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, 'fixtures', 'clean-install');
const fixture = name => JSON.parse(fs.readFileSync(path.join(FIXTURES, name), 'utf8'));
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ewr-rehearsal-'));
const roots = [];

// A checkout shaped like the one the release build leaves behind: app config, lockstep versions,
// staged frontend and whatever installer bytes the case needs.
function stage({
  confVersion = '9.9.9',
  cargo = confVersion,
  lock = confVersion,
  build = 'abc1234',
  deploy = 'https://lobby.playeaw.com',
  installer = true,
  nsis = true,
  installerBytes = MIN_INSTALLER_BYTES + 4096,
  feed = true,
  feedVersion = confVersion
} = {}) {
  const root = temp();
  roots.push(root);
  const write = (rel, text) => {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  const conf = fixture('tauri.conf.json');
  conf.version = confVersion;
  write('src-tauri/tauri.conf.json', JSON.stringify(conf, null, 2) + '\n');
  write(
    'src-tauri/Cargo.toml',
    fs.readFileSync(path.join(FIXTURES, 'Cargo.toml'), 'utf8').replace('version = "9.9.9"', `version = "${cargo}"`)
  );
  write(
    'src-tauri/Cargo.lock',
    fs.readFileSync(path.join(FIXTURES, 'Cargo.lock'), 'utf8').replace('version = "9.9.9"', `version = "${lock}"`)
  );
  write('dist-app/js/build.js', `export const BUILD = '${build}';\n`);
  write(
    'dist-app/js/deploy.js',
    `export const LOBBY = '${deploy}';\nexport const SITE = 'https://playeaw.com';\nexport const FFMPEG = new URL('../vendor/ffmpeg/ffmpeg-core.js', import.meta.url).href;\n`
  );
  if (installer) {
    const bytes = Buffer.alloc(installerBytes);
    bytes.write('MZ', 0, 'latin1');
    if (nsis) bytes.write('NullsoftInst', 64, 'latin1');
    const file = path.join(root, 'dist-release', INSTALLER);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
  }
  if (feed) {
    const part = fixture('feed-windows.json');
    part.version = feedVersion;
    part.platforms['windows-x86_64'].url = part.platforms['windows-x86_64'].url.replace('v9.9.9', `v${feedVersion}`);
    const file = path.join(root, 'dist-release', 'feed-windows.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(part, null, 2) + '\n');
  }
  return root;
}

const status = (report, id) => report.checks.find(c => c.id === id)?.status ?? 'absent';
const finding = (report, id) => report.checks.find(c => c.id === id);
const clone = value => JSON.parse(JSON.stringify(value));

try {
  // 1. a complete artifact passes and records what the evidence check will have to match
  const pass = inspectArtifact({ root: stage() });
  assert.equal(pass.kind, 'clean-install-artifact-preflight');
  assert.equal(pass.verdict, 'pass', JSON.stringify(pass.checks.filter(c => c.status !== 'pass')));
  assert.equal(pass.artifact.file, INSTALLER);
  assert.equal(pass.artifact.version, '9.9.9');
  assert.equal(pass.artifact.frontendBuild, 'abc1234');
  assert.equal(pass.artifact.bytes, MIN_INSTALLER_BYTES + 4096);
  assert.match(pass.artifact.sha256, /^[0-9a-f]{64}$/);
  assert.equal(status(pass, 'frontend.clean'), 'pass');
  assert.equal(status(pass, 'installer.nsis'), 'pass');
  assert.equal(status(pass, 'feed.windows'), 'pass');
  assert.equal(status(pass, 'feed.latest'), 'not-run');
  assert.ok(
    pass.notProven.some(line => /Authenticode/.test(line)),
    'signing is never claimed'
  );
  assert.equal(new Set(pass.checks.map(c => c.id)).size, pass.checks.length, 'one finding per check');

  // 2. nothing built is blocked, not failed, and carries no identity to tie a record to
  const unbuilt = inspectArtifact({ root: stage({ installer: false, feed: false }) });
  assert.equal(unbuilt.verdict, 'blocked');
  assert.equal(status(unbuilt, 'installer.present'), 'blocked');
  assert.equal(unbuilt.artifact.sha256, null);
  assert.equal(unbuilt.artifact.bytes, null);

  // 3. a folder that is not an app checkout has nothing to inspect
  const empty = inspectArtifact({ root: temp() });
  assert.equal(empty.verdict, 'blocked');
  assert.equal(status(empty, 'config.present'), 'blocked');

  // 4. version drift between the three version stamps fails
  const drift = inspectArtifact({ root: stage({ cargo: '9.9.8' }) });
  assert.equal(drift.verdict, 'fail');
  assert.match(finding(drift, 'versions.match').detail, /Cargo\.toml 9\.9\.8/);

  // 5. a file that is not the NSIS installer fails even with a PE header
  assert.equal(status(inspectArtifact({ root: stage({ nsis: false }) }), 'installer.nsis'), 'fail');

  // 6. an installer too small to carry the frontend fails
  assert.equal(status(inspectArtifact({ root: stage({ installerBytes: MIN_INSTALLER_BYTES - 1 }) }), 'installer.size'), 'fail');

  // 7. a frontend staged from a dirty working tree is not releasable
  assert.equal(status(inspectArtifact({ root: stage({ build: 'abc1234-dirty' }) }), 'frontend.clean'), 'fail');

  // 8. the packaged frontend must not point at a development lobby
  assert.equal(status(inspectArtifact({ root: stage({ deploy: 'http://localhost:8787' }) }), 'frontend.deploy'), 'fail');

  // 9. an updater feed for another version or another download fails
  const badFeed = inspectArtifact({ root: stage({ feedVersion: '9.9.8' }) });
  assert.equal(status(badFeed, 'feed.windows'), 'fail');
  assert.match(finding(badFeed, 'feed.windows').detail, /9\.9\.8/);

  // 10. a non-NSIS bundle cannot host a Windows rehearsal
  const confRoot = stage();
  const conf = JSON.parse(fs.readFileSync(path.join(confRoot, 'src-tauri/tauri.conf.json'), 'utf8'));
  conf.bundle.targets = ['dmg'];
  fs.writeFileSync(path.join(confRoot, 'src-tauri/tauri.conf.json'), JSON.stringify(conf));
  assert.equal(status(inspectArtifact({ root: confRoot }), 'config.bundle'), 'blocked');

  // 11. the passing record, tied to the preflighted artifact, passes
  const record = fixture('rehearsal-pass.json');
  record.artifact.version = pass.artifact.version;
  record.artifact.sha256 = pass.artifact.sha256;
  const linked = judgeEvidence(record, { preflight: pass });
  assert.equal(linked.verdict, 'pass', JSON.stringify(linked.checks.filter(c => c.status !== 'pass')));
  assert.equal(linked.artifact.linked, true);
  assert.deepEqual(
    linked.observations.map(o => o.id),
    OBSERVATIONS.map(o => o.id),
    'observations come back in checklist order'
  );
  for (const observation of linked.observations) assert.equal(observation.status, 'pass', observation.id);

  // 12. a record with no preflight behind it is blocked: the installer identity was never read
  const alone = judgeEvidence(clone(record));
  assert.equal(alone.verdict, 'blocked');
  assert.equal(status(alone, 'artifact.preflight'), 'blocked');
  assert.equal(alone.artifact.linked, false);

  // 13. an uppercase hash is the same hash
  const upper = clone(record);
  upper.artifact.sha256 = upper.artifact.sha256.toUpperCase();
  assert.equal(judgeEvidence(upper, { preflight: pass }).verdict, 'pass');

  // 14. a record for another installer fails against the preflight
  const stranger = clone(record);
  stranger.artifact.sha256 = 'b'.repeat(64);
  const mismatched = judgeEvidence(stranger, { preflight: pass });
  assert.equal(mismatched.verdict, 'fail');
  assert.equal(status(mismatched, 'artifact.preflight'), 'fail');

  // 15. a preflight that never passed blocks the record instead of judging it
  const previewBlocked = judgeEvidence(record, { preflight: unbuilt });
  assert.equal(status(previewBlocked, 'artifact.preflight'), 'blocked');

  // 16. honest blocking is blocked: nothing is promoted to a pass
  const blocked = judgeEvidence(fixture('rehearsal-blocked.json'));
  assert.equal(blocked.verdict, 'blocked');
  assert.equal(status(blocked, 'discovery.gold-pack'), 'blocked');
  assert.equal(status(blocked, 'skirmish.stock-playable'), 'not-run');
  assert.equal(status(blocked, 'installed.launch'), 'pass');
  assert.match(finding(blocked, 'skirmish.stock-playable').detail, /no mounted game/i);

  // 17. the pretend record fails on every claim it cannot support
  const pretend = judgeEvidence(fixture('rehearsal-pretend.json'));
  assert.equal(pretend.verdict, 'fail');
  assert.equal(status(pretend, 'installed.launch'), 'fail', 'a page is not the installed app');
  assert.equal(status(pretend, 'skirmish.stock-playable'), 'fail');
  assert.equal(status(pretend, 'first-run.clean-profile'), 'fail', 'a pass needs evidence');
  assert.equal(status(pretend, 'edition.expansion'), 'fail', 'a promise of a screenshot is not evidence');
  assert.equal(status(pretend, 'isolation.no-personal-state'), 'fail');
  assert.match(finding(pretend, 'installed.launch').detail, /development server/);

  // 18. a step nobody recorded is missing, and that blocks
  const gap = clone(record);
  delete gap.observations['edition.expansion'];
  const gapped = judgeEvidence(gap, { preflight: pass });
  assert.equal(gapped.verdict, 'blocked');
  assert.equal(status(gapped, 'edition.expansion'), 'missing');

  // 19. an unisolated target fails the record outright
  const personal = clone(record);
  personal.environment.isolated = false;
  assert.equal(judgeEvidence(personal, { preflight: pass }).verdict, 'fail');
  assert.equal(status(judgeEvidence(personal, { preflight: pass }), 'environment.isolated'), 'fail');

  // 20. the wrong record kind fails before anything else is read
  const wrong = clone(record);
  wrong.kind = 'release-notes';
  assert.equal(judgeEvidence(wrong, { preflight: pass }).verdict, 'fail');
  assert.equal(status(judgeEvidence(wrong, { preflight: pass }), 'record.kind'), 'fail');

  // 21. extra ids are recorded and never counted
  const extra = clone(record);
  extra.observations['extra.note'] = { status: 'pass', note: 'looked fine to me', evidence: ['note'] };
  const withExtra = judgeEvidence(extra, { preflight: pass });
  assert.equal(withExtra.verdict, 'pass');
  assert.equal(status(withExtra, 'extra.note'), 'ignored');

  // 22. the skeleton claims nothing: no observation passes, and the empty identity fails
  const skeleton = templateRecord();
  assert.equal(skeleton.kind, RECORD_KIND);
  assert.deepEqual(
    Object.keys(skeleton.observations),
    OBSERVATIONS.map(o => o.id)
  );
  const skeletonReport = judgeEvidence(skeleton);
  assert.equal(skeletonReport.verdict, 'fail');
  assert.equal(skeletonReport.observations.filter(o => o.status === 'pass').length, 0);
  assert.equal(status(skeletonReport, 'installed.launch'), 'not-run');

  // 23. a launch note that does not quote the app's own version line is not tied to the artifact
  const unversioned = clone(record);
  unversioned.observations['installed.launch'].evidence = ['screenshot 01-start-menu.png'];
  const versionless = judgeEvidence(unversioned, { preflight: pass });
  assert.equal(versionless.verdict, 'fail');
  assert.equal(status(versionless, 'installed.launch'), 'fail');
  assert.match(finding(versionless, 'installed.launch').detail, /version line/);

  console.log(
    JSON.stringify({
      artifactCases: 10,
      evidenceCases: 13,
      passVerdict: pass.verdict,
      passSha256: pass.artifact.sha256,
      notProven: pass.notProven.length
    })
  );
} finally {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
}
