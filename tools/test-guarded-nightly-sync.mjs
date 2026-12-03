import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const guard = fileURLToPath(new URL('guarded-nightly-sync.mjs', import.meta.url));

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'guarded-nightly-sync-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  function git(...args) {
    return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  }
  function write(path, contents) {
    const file = join(cwd, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, contents);
  }
  function commit() {
    git('commit', '--quiet', '--no-gpg-sign', '-m', 'fixture');
    return git('rev-parse', 'HEAD');
  }
  git('init', '--quiet', '--object-format=sha1');
  git('config', 'core.autocrlf', 'false');
  git('config', 'user.email', 'nightly@example.invalid');
  git('config', 'user.name', 'Nightly fixture');
  write('README.md', 'Original documentation\n');
  write('public/js/game/terrain.js', '// Original terrain\n');
  git('add', '.');
  const common = commit();
  function branch(paths) {
    git('checkout', '--quiet', '--detach', common);
    for (const [path, contents] of Object.entries(paths)) write(path, contents);
    git('add', '.');
    return commit();
  }
  function run(...args) {
    const env = { ...process.env, LC_ALL: 'C' };
    delete env.GITHUB_STEP_SUMMARY;
    const result = spawnSync(process.execPath, [guard, ...args], { cwd, env, encoding: 'utf8' });
    if (result.error) throw result.error;
    return result;
  }
  function nightlyRemote(base) {
    const remote = join(cwd, 'origin.git');
    const ref = 'refs/heads/nightly';
    git('init', '--quiet', '--bare', '--object-format=sha1', remote);
    // Let the push helper enforce fast-forward even against a permissive remote.
    git('--git-dir', remote, 'config', 'receive.denyNonFastForwards', 'false');
    git('remote', 'add', 'origin', remote);
    git('push', '--quiet', 'origin', `${base}:${ref}`);
    return {
      head: () => git('ls-remote', 'origin', ref).split('\t')[0],
      move: (next) => git('--git-dir', remote, 'update-ref', ref, next),
      remove: () => git('--git-dir', remote, 'update-ref', '-d', ref),
    };
  }
  return { branch, commit, common, git, run, nightlyRemote };
}

function blocked(result, message) {
  assert.equal(result.status, 2, result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, message);
}

test('only the exact tested documentation merge can be reconstructed for publish', (t) => {
  const f = fixture(t);
  const base = f.branch({ 'public/js/game/terrain.js': '// Universal terrain\n' });
  const tip = f.branch({ 'README.md': 'Upstream docs\n', 'progression.svg': '<svg/>\n' });
  const result = f.run(base, tip);
  assert.equal(result.status, 0, result.stderr);
  const tree = result.stdout.trim();
  assert.match(tree, /^[a-f0-9]{40}$/);
  assert.equal(f.git('show', `${tree}:public/js/game/terrain.js`), '// Universal terrain');
  assert.equal(f.git('show', `${tree}:README.md`), 'Upstream docs');
  f.git('checkout', '--quiet', '--detach', base);
  f.git('read-tree', '--reset', '-u', tree);
  assert.equal(f.git('write-tree'), tree);
  assert.equal(f.git('diff', '--name-only'), '');
  const verified = f.run(base, tip, tree);
  assert.equal(verified.status, 0, verified.stderr);
  assert.equal(verified.stdout.trim(), tree);
  const mismatched = f.run(base, tip, f.git('rev-parse', `${base}^{tree}`));
  assert.notEqual(mismatched.status, 0);
  assert.equal(mismatched.stdout, '');
});

test('publish accepts the tested merge only while Nightly still equals the expected base', (t) => {
  const f = fixture(t);
  const base = f.branch({ 'public/js/game/terrain.js': '// Universal terrain\n' });
  const tip = f.branch({ 'README.md': 'Upstream docs\n' });
  const result = f.run(base, tip);
  assert.equal(result.status, 0, result.stderr);
  const tree = result.stdout.trim();
  const candidate = f.git('commit-tree', tree, '-p', base, '-p', tip, '-m', 'Tested merge');
  const remote = f.nightlyRemote(base);

  assert.equal(remote.head(), base);
  // A plain push would accept this from the rewound ref: it's still a fast-forward.
  remote.move(f.common);
  const rewound = f.run('--push', base, candidate);
  assert.notEqual(rewound.status, 0);
  assert.match(rewound.stderr, /stale info/);
  assert.equal(remote.head(), f.common);

  remote.remove();
  const missing = f.run('--push', base, candidate);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /stale info/);
  assert.equal(remote.head(), '');

  remote.move(base);
  const divergent = f.run('--push', base, tip);
  assert.notEqual(divergent.status, 0);
  assert.match(divergent.stderr, /not a fast-forward/);
  assert.equal(remote.head(), base);

  const published = f.run('--push', base, candidate);
  assert.equal(published.status, 0, published.stderr);
  assert.equal(remote.head(), candidate);
  const repeated = f.run('--push', base, candidate);
  assert.notEqual(repeated.status, 0);
  assert.match(repeated.stderr, /up to date/);
  assert.equal(remote.head(), candidate);
});

test('up-to-date pins do not produce a publish candidate', (t) => {
  const f = fixture(t);
  const result = f.run(f.common, f.common);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Already up to date/);
});

test('clean merges touching Universal runtime or unknown paths require review', (t) => {
  const f = fixture(t);
  const base = f.branch({ 'README.md': 'Universal documentation\n' });
  const tip = f.branch({
    'progression.md': 'Progress notes\n',
    'public/js/game/physics.js': '// physics\n',
    'public/js/game/multiplayer.js': '// networking\n',
    'public/js/game/terrain.js': '// Browser Edition terrain\n',
    '.github/dependabot.yml': 'version: 2\n',
    'docs/README.md': 'Not the allowlisted README\n',
  });
  const result = f.run(base, tip);
  blocked(result, /Clean Git merge/);
  for (const path of ['physics.js', 'multiplayer.js', 'terrain.js', '.github/dependabot.yml', 'docs/README.md']) {
    assert.ok(result.stderr.includes(path), result.stderr);
  }
  assert.doesNotMatch(result.stderr, /"progression\.md"/);
  const actualTree = f.git('merge-tree', '--write-tree', base, tip);
  const verified = f.run(base, tip, actualTree);
  assert.notEqual(verified.status, 0);
  assert.equal(verified.stdout, '');
});

test('even an allowlisted path cannot publish when it conflicts', (t) => {
  const f = fixture(t);
  const base = f.branch({ 'README.md': 'Universal documentation\n' });
  const tip = f.branch({ 'README.md': 'Upstream documentation\n' });
  blocked(f.run(base, tip), /Merge conflict[\s\S]*CONFLICT \(content\): Merge conflict in README\.md/);
});

test('directory rename conflicts include Git’s explanation and both paths', (t) => {
  const f = fixture(t);
  f.git('mv', 'public/js/game', 'public/js/world');
  const base = f.commit();
  const tip = f.branch({ 'public/js/game/new.js': '// Upstream addition\n' });
  const result = f.run(base, tip);
  blocked(result, /Git merge details:[\s\S]*public\/js\/game\/new\.js.*directory.*renamed.*public\/js\/world\/new\.js/);
});

test('allowlisted deletions require review', (t) => {
  const f = fixture(t);
  f.git('rm', '--quiet', 'README.md');
  blocked(f.run(f.common, f.commit()), /README\.md/);
});

for (const [mode, change] of [['100755', 'becoming executable'], ['120000', 'becoming a symlink']]) {
  test(`an allowlisted document ${change} requires review`, (t) => {
    // Use a fresh repo: the index-only change leaves the working copy out of sync.
    const f = fixture(t);
    const blob = f.git('rev-parse', `${f.common}:README.md`);
    f.git('update-index', '--cacheinfo', `${mode},${blob},README.md`);
    blocked(f.run(f.common, f.commit()), /README\.md/);
  });
}
