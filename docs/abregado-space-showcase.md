# Abregado-rae space showcase

These changes started on Abregado-rae and are now on by default in **Universal solo space skirmishes**. They use the mounted edition, map, and roster without replacing a mod’s HUD, files, or rules. Turn off **Remastered command aids in Universal solo space skirmish** under **Settings → Gameplay → General → Space battle orders** to return to the native presentation. Land, Instant Battle, campaign, multiplayer, and replays are unchanged.

To replay the pinned stock fixture in the [Universal window](http://127.0.0.1:8590/), choose **Play → Single Player → Skirmish**, search for **Abregado Rae Forces of Corruption space**, and select the stock space map (`_Space_Planet_AbregadoRae_01.ted`).

- Call in a capital ship. Its normal jump and faction audio remain; a short streak shows where the ship exits hyperspace. The camera and controls stay with the player.
- Target a destroyable hardpoint on a visible enemy ship. Destroying it through your side's fire names the ship and the component in the upper-left readout. An allied loss is labeled separately. The field marker is visible only at the hit location; the text also works off-screen. Arrivals cannot erase a hardpoint result that is still being read.
- The readout is empty when no event is active, does not intercept input, and clears on its own. Reduced motion removes the streak and field marker, not the text. The native objective, selection, and command bar remain in place. Fleet behavior, balance, map data, and saves are unchanged.

## Movement order pilot

Select one of your mobile ships. A ground move shows **NOW** at the active destination and a solid line to it. **Shift + right-click** empty space to append a waypoint, or arm **Set waypoint** on the command bar and left-click the field. Queued legs are dashed and numbered from **1**. Press **Esc** to exit Waypoint mode; an unmodified right-click on empty space then replaces the route. The HUD gives the count even for off-screen waypoints and shows up to the next eight on the field. It hides when you deselect the ship. These lines connect orders, not the exact course the ship will steer around obstacles. The route readout is for one selected ship or squadron at a time; formations retain their existing presentation.

```sh
node tools/check-space-showcase.cjs --orders --checkout --before
node tools/check-space-showcase.cjs --orders --checkout
node tools/check-space-showcase.cjs --orders --checkout --reduced
```

In the same mounted battle, the order check selects the landed Star Destroyer with a real field click, sets a move, appends two waypoints (one through Shift and one through the existing command-bar button), then replaces the route. The before run keeps native paths and input but turns off the new readout and labels. The candidate must draw `NOW`, `1`, and `2` without holding a modifier, then show only `NOW` and `0 queued` after replacement. Desktop and narrow stills are stored in OS temp. The test does not benchmark a multi-ship battle or exercise controller and touch input.

The design takes its ground anchors from the native waypoint overlay, but distinguishes the active and queued legs by shape and label rather than hue alone. The [Age of Empires IV shortcut study](ui-game-reference-study.md#strategy-scan-choose-act) is the interaction reference: keep the familiar command and surface its input in context, rather than importing a new key grid.

## Fleet selection and command recovery pilot

Box-select a mixed fleet. **Filter selection** shows the roles in that selection and their counts; choose **Fighters**, **Escorts**, or **Capital ships** to keep only those units selected. Use the same control group bindings as before (for example, **Ctrl+1** to assign and **1** to recall). The **Control groups** buttons also recall a group. Focus or point at one to inspect its living members by name. Filtering does not modify the saved group or issue an order.

An invalid reinforcement drop now gives the blocker and a suggested fix without discarding the reserve. Move to a valid spot and click to retry, or press **Esc** to cancel. An invalid armed Attack names the targeting problem and stays armed; right-click a visible enemy to retry. The fixed cue stays clear of the native reserve tray. The reserve rules and valid targets are unchanged.

```sh
node tools/check-space-showcase.cjs --commands --checkout --before
node tools/check-space-showcase.cjs --commands --checkout
node tools/check-space-showcase.cjs --commands --checkout --reduced
```

The comparison places the same Star Destroyer through the native reserve tray, adds a TIE fighter squadron and Tartan Patrol Cruiser to the fleet fixture, then selects all three with a box. It checks that the cruiser blocks the first landing, the clear retry consumes the reserve exactly once, each filter selects only its role, group recall restores the three ships, and an invalid Attack accepts the next valid target without rearming. The before run disables only the two new panels. The candidate must show each recovery cue without intercepting field input. Desktop and narrow captures are kept in OS temp.

The fleet panel uses the native selection strip’s roles and the [Age of Empires IV shortcut study](ui-game-reference-study.md#strategy-scan-choose-act) for the distinction between selecting and assigning. The recovery cue follows the native placement ghost rather than overriding it: a fixed reason and next action remain readable when the pointer crosses bright art. Touch, controller, and other battlefields were not part of this pilot.

## Replay the comparison

```sh
node tools/check-space-showcase.cjs --checkout --before
node tools/check-space-showcase.cjs --checkout
node tools/check-space-showcase.cjs --checkout --reduced
```

`--checkout` uses the checkout web code in disposable Chrome against the live mount, without updating the installed build. `--before` turns off only the showcase for a matched comparison. Omit `--checkout` when the candidate is already mounted. The check uses the stock Empire and Rebellion, a Star Destroyer reserve at `(-750, 950)` heading east, a shield-depleted Mon Calamari Cruiser at `(450, 950)` with a battered engine, no fog for the scored engagement, and seed `20261129`. These are fixture starting conditions, not changes to the skirmish. After setup, the real reinforcement and attack commands drive the simulation; a pointer order must change the selected ship to Move while the result is on screen. PNGs and run details go to OS temp.

## Tactical overview, formation, and production

- **Tactical overview:** Scroll out until the overview key appears. Squadrons, capital ships, other ships, and stations use distinct shapes. A small number identifies a unit’s first assigned control group. Click or box-select and issue orders as usual; zooming back in keeps the selection. Enemy contacts still require current vision.
- **Formation preview:** Right-drag with multiple ships selected. The existing ship silhouettes are joined by a slot and facing arrow for each ship. Releasing issues the existing formation order. The arrows preview the order, not collision avoidance, arrival timing, or whether units will stay in formation under fire.
- **Production:** Expand **Production** without selecting a station. See active builds and progress, queued builds, reinforcements in reserve, and shipyard credit or population blockers. This is a read-only summary: use the native build controls or reinforcement tray to issue orders.

The mounted fixture starts with a Star Destroyer and Tartan on one side of the field and a TIE squadron in control group 2 on the other. It orders the squadron while zoomed out, checks that a fogged enemy is neither drawn nor targetable, compares two previewed slots and their heading with the issued formation order, and checks live build progress and reserve counts without changing selection. It borrows command-at-any-zoom from *Supreme Commander* and uses the existing Universal command-aids panel for readable, non-modal summaries. It does not change orders, pathfinding, or mod data.

```sh
node tools/check-space-showcase.cjs --modern --checkout --before
node tools/check-space-showcase.cjs --modern --checkout
```

## Built Universal compatibility

Run `npm run build:prod`, then `node server.mjs --universal --built --port 8641` on an unused block of eight loopback ports. This serves the built tactical client without replacing an existing Universal session. Run `BASE_URL=http://127.0.0.1:8641/ node tools/check-universal-space-commands.cjs` (or give case names to narrow it).

Invariant: a native ship or squadron shows two accepted waypoints, a replacement order clears them, group recall still works, and disabling the aids leaves the native command bar. The WebGL checks passed on stock Empire at War and Forces of Corruption (both worker-backed), Fall of the Republic (`1976399102`), Thrawn’s Revenge (`1125571106`), Revan’s Revenge (`3417277973`), and Empire at War: Remake (`1770851727`). Awakening of the Rebellion (`1397421866`) and Awakening of the Clone Wars (`3387971722`) mounted but did not reach their Play menus in the test. The Abregado-rae stock fixtures separately verified arrival, hardpoint feedback, fleet filtering, and invalid-drop and attack retries. These results do not cover every Workshop stack, every cue in every profile, or a packaged Windows installer.

## Review

This is an **Act** surface. The decision is whether to keep targeting the subsystem or issue the next order. The native hardpoint reticle remains the location cue; the existing Remastered objective message provides the precedent for a fixed, backed readout, but a transient combat cue doesn't belong in the central objective lane. The [Dead Space reference study](ui-game-reference-study.md#world-and-information-when-ui-serves-the-scene) supports combining scene-anchored and fixed signals without requiring the player to read the whole HUD in-world.

In the mounted before/after, both attacks took down the cruiser engine and left the cruiser alive. The baseline gave no persistent subsystem result; the candidate showed the engine callout and a bracket at the hit, and kept the next move available. Reviewed at 1440×900 and 390×844; the reduced-motion pass retained the callout. This was a bounded WebGL engagement, not a large-fleet frame-time benchmark. Independent playtesting, alternate inputs, and the worker-backed route were not exercised.
