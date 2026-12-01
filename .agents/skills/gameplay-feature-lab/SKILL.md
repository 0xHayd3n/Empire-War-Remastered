---
name: gameplay-feature-lab
description: Build one playable Universal slice for a new mechanic, control, balance rule, or player flow. Prototype only the risky unknown and verify the visible result in mounted Universal.
---

# Gameplay feature lab

**Outcome:** one playable slice that fixes a named player problem on the mounted Universal route (http://127.0.0.1:8590/), with a focused check and the required gate. Commands run at the Universal checkout root. This is a workflow, not a new harness: use the existing test and check tools.

1. **Name the problem and its acceptance.** Write one sentence for what the player cannot do or sees wrongly, the exact mounted route that shows it (stock or installed profile, edition, mode, map), and the before/after observation. List what can wait. Done when an independent person could run that route and decide whether the problem is fixed. A request that is really a visual remaster belongs to [map-remaster](../map-remaster/SKILL.md) or the relevant renderer doc instead.

2. **Prototype only the risky part.** When the slice's shape is uncertain (unknown engine hook, unclear simulation ownership, an algorithm with live-timing risk), build one throwaway probe that answers that single question, then discard it. Skip this step when the slice is already clear; a prototype is not a deliverable and never enters the diff. Done when the risk is answered or explicitly carried as a known limit in step 1.

3. **Build one end-to-end slice.** Take the shortest vertical path through the real route: UI control → state → simulation or renderer → visible result, with save/network behavior left simulation-owned unless the feature is about them. Keep one writer per file; prefer extending a shared module over a per-map or per-mod copy. Done when the mounted route in step 1 produces the intended result for the named case, with authored content, saves and other profiles unchanged.

4. **Add the focused check.** Use the existing tool for the route: a headless `node tools/test-*.mjs` for deterministic state or computation, or a mounted `node tools/check-*.cjs` for the real browser path. Choose the exact file rather than a new wrapper. For deterministic behavior, write the failing case first (optional TDD) and show it red before the fix. Done when one command exercises the changed behavior and fails on the old code or passes only with the fix; record the command and result.

5. **Accept on the mounted window.** Run the step-1 route at `http://127.0.0.1:8590/` with the named profile. Check the affected controls and result; for tactical mechanics use the units, HUD and renderer in the actual battle. Use a route-specific check or drive the exact path in a fresh browser context. A navigation smoke check is useful when explicitly requested, but it cannot pass a changed behavior it never exercises. Record the visible result and any remaining difference.

6. **Cross mods deliberately.** If the feature changes file resolution, load order, mod-facing interpretation or a behavior that must survive an installed Workshop item, run [stock-workshop-compatibility](../stock-workshop-compatibility/SKILL.md) on one matching stock + installed pair and carry its receipt. Otherwise skip; routine stock-only behavior does not need a mod matrix.

7. **Run the required gate.** Run `npm run check:nightly` and keep its result separate from mounted acceptance. If the gate fails, fix the failure or report it and leave acceptance open.

8. **Hand back.** Give the player route, the before/after observation, the focused command with its expected result, the gate result, and what remains untested. State what was actually observed, not what the diff implies.

Keep captures, saves and any licensed art out of the tree; store private evidence under OS TEMP.
