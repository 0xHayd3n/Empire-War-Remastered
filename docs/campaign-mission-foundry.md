# Campaign Mission Foundry

## Hold the Frontier

**Brief:** defend Rebel Bespin for three completed income cycles. You start with two X-wing squadrons, two Y-wing squadrons and two Nebulon-B frigates in orbit. Sullust is a connected Imperial approach; Hoth is friendly. Hold Bespin to win. If its ownership is lost before or at the final cycle, the mission ends in defeat instead of falling back to the normal conquest objective.

**Player route:** Home → Play → Solo → Custom Campaign → **Equal Footing** → **Faction: Rebel** → **Settings → Objective: Hold the Frontier** → start. Open the droid log for progress and the Bespin locator. The mission changes the objective, not the authored starting forces, assets, or AI.

```sh
node --test tools/test-frontier-mission.mjs
node tools/check-frontier-mission.cjs --preflight
node tools/check-frontier-mission.cjs
```

Preflight opens the stock campaign in a disposable browser and checks the factions, connected approach, initial fleet and mounted Bespin TED. The full check advances real fiscal cycles for victory and supplies a controlled ownership change for defeat. Both paths must show the campaign score screen. This checks outcomes, not the difficulty of a live AI playthrough.

If the current mount still serves an older build, add `--checkout` to use checkout frontend code and the local launch-plan validation in that browser only. Add `--play` instead of `--preflight` to try the mission in a disposable visible window; close the droid log and resume campaign time. The override is a local integration check, not a deployment.

**Next mission:** use [`frontiermission.js`](../public/js/game/frontiermission.js) as the example for data and progress. Select an exact opening in `tools/universal-atlas.mjs`, gate the same option in the chooser, and persist only validated objective state through `universalrules.js`. Keep the default authored path unchanged. This pilot does not add a mission editor, install content, or write retail game files.
