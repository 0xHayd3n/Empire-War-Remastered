# Nightly

| Branch | Purpose |
| --- | --- |
| `nightly` | Default branch of this fork and where Universal development happens. It includes unfinished work and experiments. |
| `main` | Stable release branch. It changes through a pull request with passing source and no-game tests, never an upstream sync. |

The sibling classic edition is not the Nightly upload source.

## Launch from the coding chat

Open your Nightly checkout in T3/Pi and say **“Update and launch Nightly”**, or use `/skill:launch-nightly`. If the skill was just added, reopen the project (or use `/reload` in Pi). Pi loads project skills only after you trust the checkout.

The launcher fast-forwards a clean checkout and starts Universal. With local edits or diverged commits, it launches your local version without merging. It leaves other servers running and may use a different port; browser saves and settings stay on their original port. It never pushes or releases anything. You still need your local Gold Pack installation.

## What ships by default

Finished features and fixes ship enabled on the normal player route. Keep explicit saved choices, supported fallbacks, and replay or multiplayer rules intact. Leave previews opt-in until their feature or map passes its release checks; call out anything still waiting for sign-off.

Before handing back, start from the mounted Universal title (normally `http://127.0.0.1:8590/`) in a fresh browser profile. Check the first visible state before changing Settings or adding a URL flag. Confirm the host is serving the checkout or production build you intend to test. For shared tactical changes, repeat in Land and Space on both stock and a representative Workshop mount. Then check that switching back to the original still works. A direct `play.html` URL, the classic checkout, or a manually enabled preview is not evidence of the default.

## Incoming Browser Edition changes

[Sync Browser Edition into Nightly](https://github.com/0xHayd3n/Empire-War-Remastered/actions/workflows/sync-browser-edition.yml) fetches `Glenn332/Empire-At-War-Browser-Edition:main` every six hours. For an on-demand check, use **Run workflow → nightly** and leave **Report and test without publishing to Nightly** enabled. The run summary records both commit IDs and the incoming commit count even when a merge is blocked.

- **Automatic:** a clean merge may add or edit only these non-executable repository documents: `README.md`, `progression.md`, `progression.svg`. A merge with no tree changes can record history. The workflow runs `npm ci` and `npm run check:nightly` on the exact combined tree without retail data. The publish job rechecks both tips, the allowlist and the tested tree. It publishes a two-parent merge only if it is a fast-forward and remote `nightly` still equals the tested base when Git updates the ref.
- **Review:** any conflict, deletion, mode change or other changed path (including new paths) blocks the entire automatic merge before the build. A failed check also blocks publication. The Actions summary includes affected paths and Git's conflict explanations when available. The workflow never chooses a side, rewrites Nightly history, changes stable `main` or upstream, or publishes an installer.

The final read of Browser Edition `main` in the publish job is the upstream freshness cutoff. Git cannot check refs in two separate repositories in one atomic update, so upstream changes after that read are picked up by a later run.

For review work, branch from current `origin/nightly` and port one playable slice per PR using the upstream commit pinned in the report. Use the [Browser → Universal parity guide](browser-universal-parity.md): verify renderer changes on the default mounted Universal renderer (and affected Workshop data if applicable), physics changes with the default simulation and the actual player action, and multiplayer changes with two Universal clients. Add a replay or lockstep check when the port changes shared state. Keep unrelated ports out of the PR; when reconciling full history later, validate the combined tree rather than accepting either side wholesale.

For someone who just cloned the fork:

```sh
git remote add upstream https://github.com/Glenn332/Empire-At-War-Browser-Edition.git
git fetch --no-tags upstream main
git rev-list --left-right --count HEAD...upstream/main
```

The first number is fork-only commits and is expected to be nonzero. The second counts upstream commits not yet merged. A scheduled check is not a guarantee that the second number is always zero. [Compare current branches](https://github.com/0xHayd3n/Empire-War-Remastered/compare/nightly...Glenn332:Empire-At-War-Browser-Edition:main).

## Promoting Nightly to stable

1. Open a PR from `nightly` to `main` when the changes are ready. If the branches conflict, bring `main` into `nightly` and resolve the conflicts there first.
2. Let the `source` and `without-game` checks pass. Playtest the candidate through the mounted Universal window (`http://127.0.0.1:8590/`) using your Gold Pack; CI does not use retail game data. If Nightly moves after the playtest, recheck the new candidate before merging.
3. Merge with a **merge commit**, not squash or rebase, to preserve the upstream history. Merge any stable-only changes back into `nightly` so development picks them up.
4. When ready to publish installers, create the `v…` tag on the tested `main` commit. Merging the PR on its own does not publish a release. Use the manual **Release** workflow for test artifacts without publishing.
