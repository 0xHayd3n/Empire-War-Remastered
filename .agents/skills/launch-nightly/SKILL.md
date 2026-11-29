---
name: launch-nightly
description: Update or launch the local Empire War Remastered Nightly build when asked to open, run, or playtest Nightly from this repo.
---

# Launch Nightly

From this project's Git checkout, run `node tools/launch-nightly.mjs`. Use `--no-update` if the user asks to launch without pulling. Run the launcher yourself rather than handing the user Git or npm commands.

The launcher only runs on an existing local `nightly` branch. If it reports the wrong branch or checkout, ask which Nightly checkout to use. Leave the current branch and any edits in place; do not switch, reset, stash, push, or publish on the user's behalf.

Report the URL printed after the mounted Universal host responds, and whether Nightly updated or was launched as-is. If the launcher used a different port, mention that browser saves and settings stay on their original port. On failure, report the blocker rather than claiming the game opened or substituting a running server from another checkout.
