# Battle Scenario Lab

## Tatooine Crowd Pinch

Can eight allied Stormtrooper squads take one shared path through a terrain pinch and reach their own formation slots without clipping or stalling? The [versioned preset](../tools/scenarios/tatooine-crowd-pinch.json) pins the stock Forces of Corruption Tatooine map, lane endpoints and heading, simulation seed, and trial length. It selects the first eight eligible friendly Stormtrooper squads by ID from the existing offensive scene; the opposing forces and terrain come from that scene.

From the Nightly checkout with mounted Universal available:

```sh
node tools/check-crowded-formation.cjs --preset tatooine-crowd-pinch
node tools/check-crowded-formation.cjs --preset tatooine-crowd-pinch --grid
node tools/check-crowded-formation.cjs --preset tatooine-crowd-pinch --play
```

- **Score:** starts a fresh browser, arranges the initial formation, issues one real group order and steps 700 simulation ticks at 30 Hz. A pass requires each squad to be within 30 world units of its slot, with at least 90% progress and no clipping, stalls, excessive overlap or casualties. The JSON report prints its path under OS temp and includes the actual map, edition, renderer, squad IDs, initial time, starting layout, orders and results. Use different `EW_OUT` prefixes if choosing where to keep paired runs.
- **Play:** opens a fresh visible Chrome window, pauses with all eight squads selected and queues the same move. Resume to watch, or issue your own order. Close the test window to reset; launch the command again for a fresh start. This route doesn't use your browser profile and saving is disabled. It is a dev preset, not an editor or a substitute for a scored run.

`--grid` starts the same squads in a tight grid rather than the game’s formation layout. This reproduces the backward entry turn that could send infantry back through their own ranks. Set `EW_FIBER=1` to load the checkout client over the mounted game files and require the Fiber renderer to draw frames.

For before/after evidence, match the preset revision and observed map, squad IDs, initial state and renderer. Don't compare a different lane or renderer as if it were the same input. The no-flag `npm run test:physics-crowds` still runs the original wider matrix, including grid-start, single-squad and open-lane controls.

## Tatooine Crowd Column

A second [preset](../tools/scenarios/tatooine-crowd-column.json) starts 16 allied Stormtrooper squads in a tight grid on the same stock FoC lane. It issues one real move order and scores arrival, clipping, overlap, casualties and stalls after 900 simulation ticks. The narrow-turn policy also runs in the original matrix’s independent second pinch; open ground remains a control.

```sh
EW_FIBER=1 node tools/check-crowded-formation.cjs --preset tatooine-crowd-column
EW_FIBER=1 node tools/check-crowded-formation.cjs
node --test tools/test-land-formation-traffic.mjs
```

New solo battles with tactical movement use the new traffic rules. Squads that use an authored shared team anchor still use the original team movement. On mounted Fall of the Republic Coruscant (FoC, Workshop order `1976399102`), four Phase One clone companies took real orders but did not all finish the obstructed route from around `(3520, 3160)` toward `(3100, 3160)`. An open-lane walker trial showed all three walkers leave their starts without clipping or losses, but did not establish precise slot arrival. These cases do not establish general Workshop or multiplayer parity.

## Tatooine mixed infantry and vehicle choke

The [mixed preset](../tools/scenarios/tatooine-mixed-choke.json) uses the same stock FoC Tatooine pinch, but starts two authored nine-soldier Stormtrooper squads and two AT-STs. The mounted check loads the checkout over the installed game data and requires a live Fiber draw. It sends one real move order and scores each body for crossing the pinned corridor, reaching its assigned squad's footprint, stopping there, maintaining its movement-class clearance, and taking no damage. Vehicle arrival is measured against each walker's own destination. The fixture covers a relocation out of combat, not combat maneuvers or multiplayer.

```sh
node tools/check-crowded-formation.cjs --preset tatooine-mixed-choke
node tools/check-crowded-formation.cjs --preset tatooine-mixed-choke --play
```

**Before (movement rule 3):** All 18 soldiers crossed and settled, but neither AT-ST crossed. One walker entered a cell below its required clearance and both stopped short. **After (rule 4):** All 20 units crossed and settled without clearance violations or damage. Walkers used verified lanes to their existing slots and yielded to the hull ahead rather than backtracking through a shared gathering point. The check writes its per-body report under OS temp. This does not establish parity for other maps, Workshop units, or combat maneuvers.

## Kuat Instant Battle HUD and fleet movement

[`check-kuat-fleet.cjs`](../tools/check-kuat-fleet.cjs) starts a disposable space Instant Battle on Fall of the Republic’s Kuat (FoC, Workshop order `1976399102`). It checks decoded portrait pixels, on-field markers and minimap contacts on Fiber. `--stock` selects the FoC control. `--missing-art` removes portrait lookups only in the test page so the selection bar, hero row and field can be checked without modifying the mod. `--move` adds a real group order and checks that each surviving member leaves its starting spot; it does not prove arrival at every slot. Instant Battle has no campaign retreat.

```sh
node tools/check-kuat-fleet.cjs --missing-art --move
node tools/check-kuat-fleet.cjs --stock
node --test tools/test-space-formation-slots.mjs
```

The formation test is separate: a 25-ship column must receive distinct, spaced destinations in open space and near a map edge. It does not run live combat.
