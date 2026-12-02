# Nightly

`nightly` is the default branch of **this fork** and the branch to use for Universal development. It includes unfinished source and experiments, not just release candidates. [`remastered`](https://github.com/0xHayd3n/Empire-War-Remastered/tree/remastered) remains the earlier checkpoint; the sibling classic edition is not the Nightly upload source.

## What ships by default

Finished features and fixes ship enabled on the normal player route. Keep explicit saved choices, supported fallbacks, and replay or multiplayer rules intact. Leave previews opt-in until their feature or map passes its release checks; call out anything still waiting for sign-off.

Before handing back, start from the mounted Universal title (normally `http://127.0.0.1:8590/`) in a fresh browser profile. Check the first visible state before changing Settings or adding a URL flag. Confirm the host is serving the checkout or production build you intend to test. For shared tactical changes, repeat in Land and Space on both stock and a representative Workshop mount. Then check that switching back to the original still works. A direct `play.html` URL, the classic checkout, or a manually enabled preview is not evidence of the default.

## Incoming Browser Edition changes

[Sync Browser Edition into Nightly](https://github.com/0xHayd3n/Empire-War-Remastered/actions/workflows/sync-browser-edition.yml) fetches `Glenn332/Empire-At-War-Browser-Edition:main` every six hours, or on **Run workflow → nightly**. It tries an ordinary Git merge, runs `npm ci` and `npm run check:nightly` on the combined tree without retail data, and fast-forwards the public branch to a two-parent merge commit only if both tips and the tested tree still match. This retains both projects’ histories. The job does not rebase, force-push, change upstream, deploy a server, or download game data.

On a conflict, failed check, or sensitive workflow/publisher/hosting change, the job leaves Nightly untouched and reports the reason in Actions. It does **not** resolve conflicts by always preferring one project. To reconcile locally, fetch upstream, branch from current `origin/nightly`, merge `upstream/main`, resolve the affected systems, run the same checks and mounted gameplay checks, then submit a PR to `nightly`. For someone who just cloned the fork:

```sh
git remote add upstream https://github.com/Glenn332/Empire-At-War-Browser-Edition.git
git fetch --no-tags upstream main
git rev-list --left-right --count HEAD...upstream/main
```

The first number is fork-only commits and is expected to be nonzero. The second counts upstream commits not yet merged. A scheduled check is not a guarantee that the second number is always zero. [Compare current branches](https://github.com/0xHayd3n/Empire-War-Remastered/compare/nightly...Glenn332:Empire-At-War-Browser-Edition:main).
