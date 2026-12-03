import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

// Repository-only documents, not served by Universal or consumed by the build.
// Everything else needs review, including new paths and changes to this policy.
const automaticPaths = new Set(['README.md', 'progression.md', 'progression.svg']);
const oid = /^[0-9a-f]{40}$/;

function git(args, statuses = [0]) {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  if (result.error) throw result.error;
  if (!statuses.includes(result.status)) throw new Error(`Git ${args[0]} failed (${result.status}): ${result.stderr}`);
  return result;
}

function plan(base, tip) {
  if (!oid.test(base) || !oid.test(tip)) throw new Error('Expected pinned Git commit IDs');
  if (git(['merge-base', '--is-ancestor', tip, base], [0, 1]).status === 0) return { state: 'current' };

  const merge = git(['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', base, tip], [0, 1]);
  const [tree, ...conflicts] = merge.stdout.split('\0').slice(0, -1);
  if (!oid.test(tree)) throw new Error('Expected a merge tree ID');
  if (merge.status === 1) return { state: 'conflict', paths: conflicts };

  // Inspect the real tree delta, with renames split into deletion + addition.
  // Raw records include file modes, so even an allowlisted path cannot become
  // a symlink, executable or submodule. Deletions also require review.
  const raw = git(['diff-tree', '-r', '--raw', '--no-renames', '-z', base, tree, '--']).stdout.split('\0');
  if (raw.pop() !== '' || raw.length % 2) throw new Error('Unexpected Git tree diff records');
  const paths = [];
  for (let i = 0; i < raw.length; i += 2) {
    const [before, after, , , status] = raw[i].slice(1).split(' ');
    const path = raw[i + 1];
    if (!automaticPaths.has(path) || after !== '100644' || !['000000', '100644'].includes(before) || !/^[AM]$/.test(status)) paths.push(path);
  }
  return paths.length ? { state: 'review', paths } : { state: 'automatic', tree };
}

function summary(result) {
  if (result.state === 'current') return 'Already up to date.';
  if (result.state === 'automatic') return 'Eligible for automatic sync after Verify Nightly: only allowlisted repository documents or merge history changed.';
  const heading = result.state === 'conflict' ? 'Merge conflict — manual review required' : 'Clean Git merge — manual review required';
  const list = result.paths.map((path) => `    ${JSON.stringify(path)}`).join('\n');
  return [
    `### ${heading}`,
    'Universal Nightly was not changed. Review these paths:',
    list,
    'Port one playable slice at a time from the pinned upstream tip into a PR targeting `nightly`. A clean Git merge is not gameplay evidence.',
    '- Renderer or terrain: check the mounted stock route on Universal’s default renderer and the affected Workshop asset if mod-facing.',
    '- Physics, AI or pathing: check the real mounted movement/combat route and simulation state on Universal’s current rules.',
    '- Multiplayer: check the affected route with two mounted Universal clients; add lockstep or replay evidence when those paths change.',
    '[Compare branches](https://github.com/0xHayd3n/Empire-War-Remastered/compare/nightly...Glenn332:Empire-At-War-Browser-Edition:main) · [Universal parity guide](https://github.com/0xHayd3n/Empire-War-Remastered/blob/nightly/docs/browser-universal-parity.md)',
  ].join('\n\n');
}

const [base, tip, expectedTree] = process.argv.slice(2);
const result = plan(base, tip);
if (expectedTree !== undefined) {
  if (result.state !== 'automatic' || result.tree !== expectedTree) throw new Error('The verified tree is no longer eligible for automatic sync');
} else if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary(result)}\n\n`);
} else {
  console.error(summary(result));
}
// Report review as an actionable failure, not a green sync. Only a full tree
// ID on stdout can reach GITHUB_OUTPUT and enable the publish job.
if (result.state === 'automatic') console.log(result.tree);
if (result.state === 'review' || result.state === 'conflict') process.exitCode = 2;
