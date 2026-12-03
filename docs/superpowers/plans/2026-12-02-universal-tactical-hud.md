# Universal tactical HUD — implementation plan

**Goal:** In stock and Workshop land/space battles, find the map, selected units, and orders in the same places. Present what the current battle actually supports; do not turn a mod's private controls into fake universal commands. Keep the authored interface selectable and the default until a separate rollout decision.

**First playable slice:** Universal → Single Player → Skirmish setup → Kuat Land. In a disposable battle, recenter with the minimap, select a unit and issue an order, open reinforcements, arm placement and cancel. In the same battle, switch between Mod interface and Universal command deck under **Settings → Gameplay → UI Layout → Land** and compare. The center of the map must stay usable. Use the same path on a representative installed mod, then repeat the tactical contract in Space.

## Player decisions and ownership

This is an **Act** surface. Compare the mounted authored command bar, the prior split command deck, and the bottom dock. Use the live native HUD as the visual baseline (dark backing and a clear perimeter, not frame ornament); use [Age of Empires IV → Shortcuts Revealed → Units and Buildings](https://www.ageofempires.com/news/aoeiv-shortcuts-revealed/) for stable order placement. Borrow recognizable positions, not its key grid or key assignments.

| Step | Keep / combine | State owner, commitment and recovery |
| --- | --- | --- |
| Locate a contact or change the view | Keep the actual radar input surface; group its frame with the dock | Land/space radar renderer and minimap handlers own contact and map coordinates. Pointer click/drag or an existing camera command does what it did before; decoration cannot receive input. Missing radar definition: no empty/dead map panel. |
| Identify a selected unit, then issue an order | Combine the selection, ability and order areas; preserve their control routes | Command bar and battle UI own selection, eligibility, costs, queues and bindings. Focus is not selection. Key/pointer activation still hits the original control. Keep selection and order indicators; keep the existing world click, Escape/cancel and feedback for armed orders. Empty trays are not loading states. |
| Call in a reserve or use a mod action | Dock eligible existing trays, not proxies; preserve authored fallback | The mod and game still decide whether actions/units exist. Preserve the distinct closed, available, blocked and placement states. Keep native dialogs/openers and failure messages; don't duplicate or intercept them. |
| Move or restore the controls | Reuse existing layout and geometry settings | Explicit field overrides stay portable where supported. Mod-specific artwork/geometry stays mount-local. Presentation changes don't change any gameplay state. Keep the Galaxy Map, Battlefront and native dialogs outside the tactical change. |

## A. Land pilot and reversible controls

- [x] **Baseline and focused checks:** captured the mounted authored and shared HUD in the same paused Kuat match. The preference assertions first failed on the old upper-left default, then passed. `tools/check-tactical-dock.cjs` follows authored → shared → authored, comparing camera points, original canvas identity, order arming/cancel and viewport fit. Its evidence stays in OS TEMP.
- [x] **Preferences:** `public/js/game/interfacelayout.js` and `public/js/game/settingsinterface.js` add tactical positions to the existing layout fields. Reset uses the mode's defaults. Mod interface remains the initial presentation; explicit old positions remain valid.
- [x] **Live dock:** `public/js/game/commanddeck.js` and `public/command-deck.css` align the native map, order group and selection at the bottom and reuse the context, command and widget owners. Unsupported controls stay native. Explicit upper/right/opposite placements, large cards, pinning and restoration passed the stock mounted Land layout check.
- [x] **Mounted pair:** FoC stock and Thrawn's Revenge (`1125571106`, single-item order, revision `5b2ceff618f502cf23a6d052d18d2cc895720a36462f9b4d28c5094515f311c4`) passed matching minimap clicks, keyboard Move arming/cancel on a seeded real selection, 1280px/390px fit, and authored restoration. The land renderer wrapper did not expose a backend in the receipt. The stock layout check additionally armed a disposable reserve with Enter and closed its docked tray. These checks do not verify clicking a unit or executing a world order in combat.

## B. Space and rollout

- [x] **Space:** stock Kuat passed minimap, keyboard Move arming/cancel and authored restoration on WebGPU. The existing Space override/reserve check and Galaxy Map layout regression passed with the checkout client.
- [x] **Battle tools slice:** `commandtools.js`, `commanddeck.js` and `command-deck.css` add one disclosure inside Commands. `ui.js` registers the live production summary, right-click targeting, Hold/Resume fire and Tactical tools; `landhud.js` registers the route preview, aim/pickup controls and Tactical tools. `interfacelayout.js` adds one portable placement choice. Opening or moving the group sends no command. Combat cues and the paused-move planner retain separate homes: the planner's open state arms draft capture, which must not be hidden behind a closed parent.
- [x] **Battle tools receipt:** FoC stock and Awakening of the Rebellion (`1397421866`, single-item order, revision `0feaba42d02734fbda6b56cc1bcc9376098df280cb9d7e222d66b35902d75841`) passed the Kuat solo space skirmish on WebGPU. A construction order appeared in the live docked queue; keyboard input updated the same targeting control without panning. With the drawer open at 390px, the check caught a fixed-width dropdown and now passes. Undocking restored the node and its value; disabling and re-enabling Space command aids removed and restored one drawer. FoC stock Kuat Land passed the route-preview toggle and positional restore (renderer identity unavailable). Galaxy Map layout regression passed. A private screenshot set includes collapsed, expanded and original positions. No direct hardpoint attack or hold-fire order was exercised in this pass.
- [ ] **Remaining panels and broader compatibility:** decide how to dock persistent planning modes without hiding their active cue. Exercise mod/script controls, large queues, weather/research and an actual submod order. Don't flatten a native dialog to fit the dock.
- [ ] **Review before promotion:** complete the [UI workbench gate](../../ui-workbench.md#review-gate), including visual checks with long mounted text and independent play under pressure. Do not flip defaults based on two profiles or screenshots. Multiplayer/LAN and retail-native execution require their own checks. Full Nightly verification was not run for this slice.

## C. Battle line and north-up tactical map

**Player decision:** Identify a known point or station and recenter on it, then read the selected unit cards and find its orders. Borrow the [Company of Heroes 3 battle HUD](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1677280/ss_c33d77f106318a7e3a49d87e99b127016236ebf0.1920x1080.jpg)'s terrain/marker/camera hierarchy and Total War's unit-card-centered composition. Do not borrow the angled coordinate system, proprietary imagery, or territorial sectors Empire at War does not author.

- [x] **Layout:** `interfacelayout.js`, `settingsinterface.js`, `commanddeck.js`, `commandcontext.js` and `command-deck.css` add opt-in **Battle line · tactical map** inside the existing Universal deck. Default positions form one wide map/roster/orders row; compact viewports stack the existing controls. The prior Compact deck and Mod interface remain available, with the same action owners.
- [x] **Map:** `battleline-map.js`, `landhud.js` and `radar.js` give the live north-up canvas a lower-contrast backdrop, stronger camera outline and type-specific markers. Display the ground capture-state ring only for an existing radar-enabled point the player can see. Keep coordinates, contact visibility, map commands and story markers owned by the existing radar and battle.
- [x] **Mounted check:** `check-tactical-dock.cjs --battle-line` compares actual camera targets and node identity, tests keyboard Move, three-column versus stacked fit, and exercises switch-back. In a paused land fixture, changed capture state produces different pixels in view and identical pixels through fog. Stock and Thrawn's Revenge Kuat land, and stock and Awakening of the Rebellion Kuat space, passed. Independent play under combat pressure, LAN, and submod stacks are still outside this receipt.

## D. Battle line unit portraits

- [x] Replace the Battle line selection cards with slanted parallelograms, sized against the minimap. Frame the real mounted portrait with the faction's authored palette and reuse the existing class silhouette as a lighter gradient watermark. Keep native selection and placement behavior, live health/shield values, compact build and queue cards, and both fallback HUD layouts.
- [x] Compare the same occupied slot before and after switching layouts, including backing shape, class and faction art, health fill, keyboard focus semantics, and two side-by-side units. Larger selections use the horizontal roster scroll area plus the original paging control when present.

## E. Battle controls and unit abilities

- [x] In Battle line, move the six existing tactical controls to a labelled icon row above the minimap. Respect pinning, hidden or missing mod controls, and existing hotkeys. Let the row wrap at narrow widths without covering the radar or orders.
- [x] Dock each native ability group above its first visible unit card. Show the mounted icon without native chrome, or a clean glyph for known stock skills. Retain labels, cooldown, active and auto states; use the existing action route for pointer and keyboard activation. Compact deck restores the previous positions.

## F. Selection and stances

- [x] Narrow the Battle line unit tiles with no change to their height or their shared ability/health width. Keep the mounted emblem, unit portrait and foreground class badge.
- [x] Borrow Dawn of War II's portrait-near-actions hierarchy ([manual, Unit Abilities](https://store.steampowered.com/manual/15620)). Replace the generic Commands heading in Battle line with a contextual Tactical command dossier. Display actual selected-unit and group data, put existing Fleet stances and position orders together, and keep Battle tools below the immediate orders. Compact deck and native HUD restore the same controls to their previous homes. This is a presentation change, not a new stance system.
- [x] Mounted Kuat: stock land and Awakening of the Rebellion space passed the selection, stance availability, narrow-card and original-restore assertions. Stock space also passed the Battle tools round trip. These checks do not cover LAN or additional submod stacks.

## G. Contextual utility and order grids

- [x] Battle line uses a 2×4 utility bank and a larger 4×3 Orders bank. Vacant slots are decorative. Position orders keep native Stop and Guard, targeting keeps the native select, and no tactical Rally mechanic is added. Production status and Tactical tools are directly accessible without opening Battle tools. Compact deck restores that disclosure; Mod interface restores the original controls.
- [x] Mounted checkout receipt: stock FoC Kuat land (backend not reported) and FoC Kuat space with Awakening of the Rebellion (`1397421866`, single item, revision `0feaba42d02734fbda6b56cc1bcc9376098df280cb9d7e222d66b35902d75841`, WebGPU) passed at 1280 and 390 px. Keyboard targeting changed the mode without sending an order or arming one; Escape closed the picker and restored focus. Verified the live production queue, route-preview toggle, same-node dock/undock, and Compact/Mod restoration. Local captures compare the same selection in Battle line and Compact. Independent player review, LAN, and other Workshop stacks were not exercised.

## H. Production cards and corner readouts

- [x] Battle line moves the live map/era readouts to the minimap, credits/population to stacked top-right rows, and camera/advisor/objectives/menu to the upper left. Map playback remains live; the duplicate top-center button is hidden without removing the pause effect or status. Existing build queue nodes use the roster frame and an amber bottom progress rail; compact build offers and fallback layouts are unchanged.
- [x] Mounted checkout: stock Kuat land and Awakening of the Rebellion (`1397421866`) Kuat space passed at 1280 and 390 px. Verified the map pause route, menu route, live readout placement and restoration. Space verified a real production card and its full-width live rail. Land production and independent player review were not exercised.

## I. Hologram production cards and quieter command panel

- [x] A production slot resolves the same land or space model key as the roster. It reads the prepared still first; a cold queue slot requests one through the shared baker and keeps its mounted art until the new still is ready. The portrait, faction crest and frame share a blue scanline treatment; the progress rail remains live.
- [x] Battle line keeps its command panel open with no outer heading, production summary, or stance prose. Tactical tools remains directly reachable. Compact deck and Mod interface retain their existing behavior.
- [x] Mounted checkout at 1280 and 390 px: stock Kuat land verified the panel and fallback layouts; Awakening of the Rebellion (`1397421866`) Kuat space built a TIE interceptor squadron and verified a `prepared` 3D still, scanlines, and a live build rail. Focused fixtures cover land company and nested space formation model resolution, cache reuse, and recycled-slot safety. The follow-up stock FoC Kuat land run (WebGPU) staged ownership of the neutral +3 reinforcement point to unlock the native Stormtrooper purchase at the Empire barracks. The mounted assertions passed: prepared 3D portrait, hologram, 15% progress, and the same live queue node restored in Compact deck and Mod interface. The browser teardown did not exit before the runner timeout. Independent player review was not exercised.

## J. Quick tactical tools above the roster

- [x] Battle line shows a centered icon strip above the roster instead of the Tactical tools disclosure. Foliage and range toggle directly. Filters, bookmarks, minimap layers, objectives, pace, waypoints, and ability watches open only their own controls. Escape returns focus to the opener; viewing choices does not arm or send an order. Compact and Mod interface restore the original controls.
- [x] Focused checkout runs passed at 1280 and 390 px on stock Kuat land and Awakening of the Rebellion (`1397421866`) Kuat space. They verified keyboard toggles, mutually exclusive flyouts, bookmark save, and same-input restoration. The broader tactical dock runs timed out; independent player review and multiplayer were not exercised.

## K. Role groups and stationary space movement pace

- [x] Battle line groups live roster cards by role without changing selection or ability recipients. The central camera combines cinematic view and bookmarks; map overlays and land foliage sit alongside the minimap. Space waypoints are in the utility bank, range is a read-only selection tooltip, and ability icons briefly highlight on readiness.
- [x] On open space in a local Battle line battle, right-click release uses normal pace below one second, 75% of the slowest ship after one second, and 50% after two. Pointer drift cancels the pace gesture; the existing move and formation routes still own the orders.
- [x] Focused mounted checks passed at 1280 and 390 px on stock Kuat land and Awakening of the Rebellion (`1397421866`) Kuat space. Space verification observed the native move command for each held duration and no pace override after drift. Compact and original presentation restoration passed. Full Nightly passed. Multiplayer and independent player review were not exercised.

## L. Pause planner on the map rail

- [x] In supported solo space battles, Battle line replaces the separate pause planner disclosure with a paused-only clipboard toggle on the map rail. Drafts appear beneath the orders with direct Earlier and Remove buttons. Turning drafting off preserves the drafts; the normal resume action sends them. Compact deck and Mod interface keep the original planner.
- [x] Mounted checkout at 1280 and 390 px on stock Kuat space and Awakening of the Rebellion (`1397421866`): real mouse input drafted Move and Attack Move without changing the paused unit order. Confirmed editing, native move and waypoint dispatch on resume, and preservation when switching layouts. Full Nightly and the original stock planner check passed. Independent player review was not exercised.

## M. Tactical north in land and space

- [x] Battle line rotates the native map canvas rigidly by 45°. Square battlefields fill the compass; non-square battlefields are uniformly scaled with padding. The inverse pointer mapping uses the same turn so the original pan and order handlers still target world coordinates. No stock or Workshop maps are rewritten.
- [x] The default battle view and ground/space pan both use the top of the new chart as tactical north. Camera rotation remains available. The bearing is a presentation offset, not a change to saved yaw; Compact deck and Mod interface remove it.
- [x] Mounted Kuat checks at 1280 and 390 px in FoC stock land, FoC stock space, and FoC *Awakening of the Rebellion* space (single Workshop item `1397421866`). Same native canvas and pointer destinations as the original HUD, correct camera heading and keyboard pan, and no navigation in the bezel. The geometry test covers tall and wide rectangular maps. Full Nightly built the production client, and a second mounted run through that build passed on FoC stock `_Land_Planet_Kuat_02.ted` and AOTR `_MP_SPACE_KUAT.TED` (Workshop order `1397421866` only), both on Fiber. Not a full installed-mod matrix, multiplayer check, or independent player review.

## N. Diamond controls, connected roster and pause rim

- [x] Five separate live map tools trace the lower-left rim. Play/pause, speed and the paused-only planner trace the lower-right rim. The native canvas still accepts clicks at its corners; the bezel does not navigate the camera.
- [x] Adjacent cards touch, and one continuous ability strip spans matching cards in the same native ability panel without changing the button's recipients. Enlarged class badges and chamfered, top-flush health rails keep their mounted state and art.
- [x] The pause rim is painted separately behind the HUD and breathes with motion enabled. It remains still in reduced motion. The game's existing pause and resume controls stay above it.
- [x] Full Nightly and mounted checks passed on the built FoC stock Kuat land and AOTR Kuat space (`1397421866`, both Fiber; 1280/390 px). The shared ability strip and recipients were checked on the land roster; the Workshop space opening roster did not contain a matching ability pair. Touch, multiplayer and independent player review were not exercised.

## O. Shared hologram and mission tracker

- [x] Centered minimap control clusters, slope labels for the live map name and era, centered ability glyphs without the second underline, and a recessed roster bay with empty sockets. The larger Menu leads the corner, followed by Battle camera and its original bookmark picker.
- [x] One projector hosts selection, live unit and ability tooltips, and advisor messages. An urgent message preempts a preview; dismissal returns to selection or idle. The old advisor and Holocron shortcuts are parked only in Battle line. Advisor history and the original briefing still have entry points inside their respective displays.
- [x] The objective panel reads the actual tactical story rows, including the space campaign worker's read-only view. Progress text stays authored; the panel adds a timer only from an actual armed timeout. Resolved goals and battle information are expandable; the stock/mod data does not consistently supply a parent-child hierarchy.
- [x] Full Nightly passed. Mounted validation on FoC stock Kuat land and AOTR Kuat space (`1397421866` only), including the built Fiber client at 1280/390 px. A disposable fixture exercised objective rendering and completion from the live objective list. Authored campaign progression, the worker-backed mission briefing route, multiplayer, touch and independent player review were not exercised.

## P. Capacity bay and native deployment

- [x] The roster uses ten card-shaped positions; occupied cards keep their original health, art and queue actions. Empty sockets light up to the remaining population headroom. Population is the icon and fraction at the bottom of the bay, credits sit above the utilities, and the battle clock reads simulation time at top center.
- [x] The plus socket opens the native reserve inventory in the command bank; exhausted types remain disabled. Choosing a reserve or a ready production card only arms placement. Factory choices use the existing production command and completion event: units that ordinarily enter reserve get a Deploy card, and no automatic spawn is converted to manual placement.
- [x] Each selection card hosts its own ability buttons; grouped keyboard shortcuts, Compact and Mod interface keep their original scope. The hologram is frameless with a small emitter, transparent art and an upper-left class badge. Objectives have a light fading scrim rather than a solid panel.
- [x] Full Nightly passed. Mounted production build on FoC stock Kuat land and AOTR Kuat space (`1397421866`, Fiber, 1280/390 px) confirmed the readouts, available sockets, non-spending picker cancellation and fallback restoration. Land confirmed legal deployment, depleted inventory, separate ability recipients and native barracks completion into reserve with a direct Deploy card. Workshop space exercised placement preview/cancel, not a full deployment or timed factory build. Multiplayer and independent player review were not exercised.

## Q. Edge-lit holograms and compact roster fit

- [x] The roster retains fourteen positions and restores the previous portrait dimensions at the default, small, and large card settings. The bay uses only the footprint of its cards, their badges and controls, and the centered population readout; a wider viewport does not stretch its frame past the rack.
- [x] A linear glow rises from the full edge of each frameless hologram. The command hologram displays the lead unit's name, class and authored description; health remains on the cards, not in the unit profile. Descriptions and announcements use regular weight, with heavier type reserved for headings.
- [x] Full Nightly passed. The rebuilt HUD passed stock Kuat land and AOTR Kuat space (`1397421866`, Fiber, 1280/390 px). The mounted assertions measured restored card height, socket parity, tight bay height, matching projector width, and retained card health. One Fiber land capture did not show ground terrain; the same stock HUD check also passed in the WebGPU checkout with terrain visible. No renderer changes in this pass.

## R. Ten-card rack and communications emitters

- [x] Default cards grow from 72 to 84 px at 1280×800 and from 49 to 56 px at 390×800. The dark plate ends at the bottom of the cards, class badges hang over the edge, population sits outside, and abilities sit above. The strip stays separate from utilities; narrow widths scroll through whole sockets, without hiding access to reserves when the row is full.
- [x] Both emitters have soft projection edges. The communications feed formats the visible transcript beside the mounted faction advisor portrait. A restrained tilt simulates head movement (off with reduced motion). The original `projector-droid.svg` is a small monochrome fallback for a missing helper icon. Announcements with explicit speaker art use the mounted icon or standalone texture; stock text-only records do not guess a speaker. The positive speaker test supplies an explicit source, not an authored mission transmission.

## S. Uniform bezel and support rail

- [x] The map uses concentric diamonds with a uniform bezel measured perpendicular to its edges. Labels and padded control rails sit inside the bezel, and a pointed tactical-north marker extends from the top. The native chart's aspect ratio and click inverse are unchanged.
- [x] Battle-wide special actions use a compact vertical rail 64 px below the upper-right edge. Original strike and orbital controls retain their mounted targeting, charge and fallback placements. The portrait carousel is scroll-driven, and the communications emitter follows the top of its per-unit ability row, independently of battle-wide support.
- [x] The focused stock Kuat land checkout and built Awakening of the Rebellion Kuat space (`1397421866`) checks passed at 1280 and 390 px, including equal bezel depth, control padding and Compact/Mod restore. Full Verify Nightly passed. The mounted space opening had no matching per-card ability fixture.

## T. Recessed nav console

- [x] Replaced the wide surround with a 2.5 px gunmetal diamond, shallow engraved title plates, and tactile control banks with local padding only on the lower slopes. Flush cyan tracking ticks replace the pennant at tactical north. Both controls and captions retain their native state and full text. The same rigid projection and click inverse fit the full map, independent of the smaller console footprint.

## U. Shared HUD axis and feathered projections

- [x] The roster viewport balances around occupied cards. An invisible counterweight preserves every real vacancy while keeping whole visible cards on either side. Selection changes ease surviving cards into place unless reduced motion is on. Population and the communications emitter share that axis, centered between the map and the command bank on wide screens and under commands on narrow screens. Transcript width does not depend on the number of cards.
- [x] The 2×4 Utilities and 4×3 Orders grids share a top and bottom alignment, with no separate bottom rule. Distinct original illustrations identify ground orbital bombardment and bombing runs; a mounted space weapon icon is used when supplied. The objective tracker and the two lower projectors feather their light without blurring text or hiding native state.
- [x] The focused stock Kuat land checkout and the built AOTR Kuat space profile (`1397421866`) passed at 1280 and 390 px, including occupied center, dock alignment, matching bank heights and the recessed nav geometry. AOTR also exercised its mounted long map caption and paused planner. Verify Nightly passed.

## V. Compact command fascia and tactical clock

- [x] Credits join the Utilities and Orders labels on one line, without a bank divider. Both banks keep their square action geometry, use chamfered gunmetal tiles and terminate within 4 px of the bottom of the panel on the standard Battle line dock.
- [x] The upper-slope caption plates end exactly at the diamond vertices. The top-center battle clock has bright tabular figures, a clipped console surround and two static cyan indicators. These decorations do not intercept input or change the chart or simulation clock.
- [x] Full Verify Nightly, the stock Kuat land mounted checkout, and the built AOTR Kuat space profile (`1397421866`) passed with the new compact-layout assertions at 1280 and 390 px.

## W. Matte command labels and quiet pause

- [x] Matte plates replace the diagonal slot finishes. Orders have short readable labels in the tile and the full mounted name with a plain-language description in the right hologram. Hover and keyboard focus use the existing tip priority; per-card abilities retain mounted descriptions and reserve/queue previews retain their native route. Orbital and bombing illustrations are distinct, and mounted space weapon art still takes precedence when available.
- [x] Battle line replaces its glowing pause rim with a static, noninteractive Game paused readout below the clock. Pause status, native Resume, menu/mission ownership and Compact/Mod presentation are unchanged.
- [x] Stock Kuat land checkout passed at 1280 and 390 px, including measured label fit and keyboard/hover explanations. An initial Verify Nightly passed; the final run after shortening the bombing caption stopped in `build:prod` because the generated `dist/vendor/rapier/rapier.es.js` was missing.

## X. Shared action artwork

- [x] A layered illustration library covers the fixed order cells, Position and Hardpoint pickers, tactics/stance utilities and a small set of known built-in abilities. The former single-stroke glyphs read as generic at tile scale; dense scenes would fight the caption, so the original 24×24 artwork uses three chunky layers. No retail or mod images are copied into this source.
- [x] Per-unit abilities resolve the active mount’s authored art first, including nontransparent atlas crops and standalone textures. Other known actions use the shared scene; an unmapped ability without art shows its mounted name instead of a guessed targeting glyph. Existing native text buttons, hotkeys, targets, recharge and explanations stay on the same controls. The missing-art rule has a synthetic unit check; stock land and built AOTR space passed the mounted banks check at 1280 and 390 px. AOTR did not exercise a matched pair of per-card abilities.

## Y. Roster deployment and top-left Retreat

- [x] Lit empty sockets open the existing reserve inventory without placing a unit or spending resources. Escape returns focus to the opening socket. Battle line parks the duplicate Orders button but keeps the reinforcement shortcut and the named `+` route.
- [x] The original retreat control moves between Menu and Camera with a simple exit glyph. Space keeps the authored countdown and cancellation; land keeps native retreat and evacuation reachability. Beacon and order behavior are unchanged.
- [x] Stock Kuat land mounted checkout passed at 1280 and 390 px; the lit socket opened and cancelled safely, and Retreat remained the native button. Focused retreat and deployment tests passed.

## Z. Targeting, Team Ping and evacuation cues

- [x] In Battle line, keep Move and Attack Move directly in Orders; move the original Attack control under **Targeting** next to the mounted space hardpoint priority selector. The menu does not arm an order until a choice is made. Escape closes it and restores focus. The Attack Move scene now leads with a route arrow; the full name and destination-versus-enemy explanation stay in the hologram.
- [x] The multiplayer **Team Ping** occupies the bottom-right Utilities cell only if the faction has a native beacon in that session. Cooldown keeps the cell visible but inactive. In space, **Position orders** holds the waypoint editor when Team Ping needs its cell. Clicking a ping only arms the original placement mode. Pin/strip, Compact deck and Mod interface continue using their own routes; hotkeys and authored beacon behavior do not change.
- [x] On land, the Battle line Retreat icon and help warn if the simulation currently finds no friendly reinforcement-enabled point or unit. Starting a local retreat also posts the warning. This does not alter availability, cancellation, the space countdown, or which units ultimately escape.
- [x] FoC stock Kuat land (`_Land_Planet_Kuat_02.ted`) and AOTR `1397421866` Kuat space (`_MP_SPACE_KUAT.TED`) passed the mounted Brave/WebGPU diamond HUD check at 1280 and 390 px; AOTR also passed on the built Fiber client. Tested the native Attack and Attack Move arming, focus recovery, and layout restoration. Team Ping cooldown/arming and waypoint relocation were checked with a temporary UI fixture, not a multiplayer session. The land warning was checked with a simulated risk state and a focused native-reachability test, not a live campaign retreat. Verify Nightly passed.

## AA. Space ship stacks and a spaced cylindrical carousel

- [x] In Battle line space only, exact mounted unit types and owners share one selected-roster card across ability readiness. The portrait selects that stack. A bold count inside its upper-right corner, below the health rail, opens a member list with live vitals; choosing a member makes that ship the selection and restores its native per-unit ability rack. Opening and dismissing the picker does not act on the selection. Held units, land cards, production, and the other HUD layouts retain their own routes. Native hotkey grouping still uses authored ability panels.
- [x] Both rosters reserve a gutter per slot and turn each face tangentially around a shallow vertical cylinder. The sides recede in perspective rather than rolling into adjacent lanes. Refined inset socket edges, fixed scroll lanes, and top/bottom clearance keep counts, ability racks, and class badges visible. The carousel remains scroll-driven with no idle motion; reduced motion still suppresses roster reflow animation.
- [x] Stock FoC Kuat land and space and AOTR Kuat space (`1397421866`) passed the focused Brave/WebGPU checks at 1280 and 390 px; the built Fiber AOTR client also passed. The space check stages a second copy of a real mounted hull, verifies group and single-ship selection, and checks the ability rack on the stock fixture. Horizontal lane separation, badge and ability clearance, and last-socket reachability are measured in the live HUD. Verify Nightly passed. No live multiplayer, controller, or independent player review in this pass.

## AB. Illustrated Utilities and Orders

- [x] The built-in Utilities and Orders use original three-layer scenes from `public/js/game/battleline-art.js`. Compare the old pin/reticle treatments with illustrated platforms, targeting gates, and ship formations. Broad silhouettes beat a miniature detailed stencil at the narrow tile size; muted metal, a signal color, and pale lit edges match the shared ability artwork. Add-waypoint, edit-waypoints and ground route preview have different scenes, as do Attack/Attack Move and Hold/Resume fire. Hardpoint priority has its own highlighted-hull illustration without replacing the native select.
- [x] Only known controls receive these scenes. Mounted ability/support artwork retains precedence; unrecognized actions without art keep their names. Empty sockets stay inert, and Retreat keeps the simple exit icon. No hotkeys or order handlers changed.
- [x] Verified unique visible illustrations in the live banks and in the Position/Targeting choices at 1280 and 390 px. FoC Kuat land and space (stock), and AOTR `1397421866` Kuat space passed in Brave/WebGPU; built AOTR also passed in Fiber. Verify Nightly passed. Team Ping art was checked with a temporary availability fixture, not a live network match; independent player review is pending.

## AC. Matching command box insets

- [x] The Battle line command shell has 6 px of padding on the sides and bottom. Both banks still end at the same height, with no added divider. The mounted stock Kuat land and built AOTR Kuat space checks measure the grid-to-frame clearances at 1280 and 390 px. Verify Nightly passed.

## Reproduce the mounted slice

Run against Universal on port 8590. `--checkout` uses this worktree's client in disposable Brave while keeping the mounted game metadata and assets. Omit it when the running installation already contains the change.

```sh
node tools/test-player-prefs.mjs
node tools/check-tactical-dock.cjs land --checkout
UI_TEST_BATTLE=1125571106 node tools/check-tactical-dock.cjs land --checkout
node tools/check-tactical-dock.cjs space --checkout
node tools/check-interface-layout.cjs land --checkout
node tools/check-interface-layout.cjs space --checkout
node tools/check-interface-layout.cjs galaxy --checkout
node tools/check-tactical-dock.cjs land --checkout --tools
node tools/check-tactical-dock.cjs space --checkout --tools
UI_TEST_BATTLE=1397421866 node tools/check-tactical-dock.cjs space --checkout --tools
node tools/check-tactical-dock.cjs land --checkout --battle-line
UI_TEST_BATTLE=1125571106 node tools/check-tactical-dock.cjs land --checkout --battle-line
node tools/check-tactical-dock.cjs space --checkout --battle-line
UI_TEST_BATTLE=1397421866 node tools/check-tactical-dock.cjs space --checkout --battle-line
node tools/check-tactical-dock.cjs land --checkout --battle-line --tools
UI_TEST_BATTLE=1397421866 node tools/check-tactical-dock.cjs space --checkout --battle-line --tools
node tools/check-tactical-dock.cjs land --checkout --battle-line --land-production
node tools/check-tactical-dock.cjs land --checkout --battle-line --quick-tools-only
UI_TEST_BATTLE=1397421866 node tools/check-tactical-dock.cjs space --checkout --battle-line --quick-tools-only
node tools/check-tactical-dock.cjs space --checkout --pause-plan-only
UI_TEST_BATTLE=1397421866 node tools/check-tactical-dock.cjs space --checkout --pause-plan-only
node tools/test-battleline-map.mjs
node tools/test-battleline-display.mjs
node tools/test-battleline-deployment.mjs
node tools/check-tactical-dock.cjs land --checkout --diamond-hud-only
node tools/check-tactical-dock.cjs space --checkout --diamond-hud-only
UI_TEST_BATTLE=1397421866 node tools/check-tactical-dock.cjs space --checkout --diamond-hud-only
```
