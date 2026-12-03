---
name: universal-ui-smoke
description: Smoke-check a changed flow in the mounted Universal UI and report what still needs a human eye.
disable-model-invocation: true
---

# Universal UI smoke

1. Name the requested screen, the shortest real user path to it, and the visible result that would prove the change works. With no arguments, check Home → Play → Back.
2. From the Nightly checkout, run `node tools/smoke-universal-ui.mjs --help` for built-in routes. Run the closest route against `http://127.0.0.1:8590/`; add `--screenshot` for local evidence. The script uses a fresh Brave context with extensions disabled, doesn't start a server, and stops before launching a game. Exit `0` means the listed assertions passed, `1` a UI check failed, and `2` the run was blocked or the arguments were invalid.
3. If the built-in route doesn't exercise the change, inspect the route-specific checks in `tools/`. Reuse one if it targets the mounted window and covers the requested behavior; otherwise drive the missing steps with the shared [`launchBrave`](../../../tools/brave-browser.cjs) helper in a fresh context against the same window. Use actual controls in `#game` and assert the visible result. Close the context after the check. Keep smoke actions away from live accounts, player saves and shared state. If the mount or a route prerequisite is missing, report it rather than substituting `play.html` or starting a different server.
4. Report the actual path, each observation as **passed**, **failed** or **blocked**, and what remains **unchecked** for a human (for example, layout, motion, or styling). A passing baseline doesn't pass an untested change. Include local screenshot paths if captured.
