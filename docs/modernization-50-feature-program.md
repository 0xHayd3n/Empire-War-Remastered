# Universal: 50-feature program

Keep each wave independently runnable on the current Nightly checkout. Do not publish or replace the mounted game. Verify player routes with the relevant stock or installed profile before widening support.

## Wave 1 — Tactical tools (playable first versions)

In stock FoC solo tactical battles, expand **Tactical tools**. In space it is part of **Space Command Aids**; in native land RTS it sits beside the ground route tools. The drawer is closed by default. Local presentation changes never issue an order.

| # | Feature | What to try |
| --- | --- | --- |
| 1 | Selection Filters | Select a mixed force, choose a role or **Damaged**, and apply the filter to your current selection. Infantry and armor filters are available on land. |
| 2 | Tactical Camera Bookmarks | **Save view** and **Go to view** store and recall three battle-local camera poses without changing selection. Views aren't saved with a battle. |
| 3 | Weapon Range Overlay | In space, toggle the overlay and select a weapon-bearing ship. Rings display reported live weapon range and authored minimum targeting distance when present; they are estimates, not line-of-fire or hit guarantees. |
| 4 | Live Waypoint Editor | Select one moving space unit with queued moves. **Relocate** a waiting waypoint with a map click, or remove it. A stale request is rejected. The current order stays intact. |
| 5 | Ability Watchlist | Select one space unit and pin up to six abilities. Readiness stays visible after deselection and cooling-to-ready generates a quiet status message. |
| 6 | Formation Pace Control | For the next space Move or Attack Move choose native pacing, slowest unit, 75% or 50% of slowest, or free. Engine damage and other combat constraints still apply. |
| 7 | Minimap Layers | Independently toggle objectives, selected-friendly orders and allied deployment markers, plus last-known contacts in space. Space entry markers are anchors, not legal-drop areas. These overlays are separate from native radar contacts and fog. |
| 8 | Mixed-Order Preview | See how many selected friendly units are eligible for movement. In land RTS, hovering a transport also shows how many of the selected companies are individually eligible to board. The preview does not reserve shared cargo slots or issue an order. |
| 9 | Camera Obstruction Fade | In land RTS, enable **Clear foliage in front of selection**. The existing foreground foliage shader centers its fade on the leading visible member of the first selected friendly company. Only the main color pass changes; picking, collision and shadow passes are untouched. Opaque terrain and buildings aren't faded. |
| 10 | Objective Jump List | Pin and focus visible native story markers and supported scenario objectives. Friendly reinforcement points appear separately as support locations. The new list doesn't expose hidden markers or make markers targetable. |

### Wave 1 receipts

- `node tools/check-space-showcase.cjs --wave-one --checkout`: mounted stock FoC Abregado Rae (WebGL); selection and mixed Move count, camera recall, pace, native waypoint relocation and removal, range draw, cool-to-ready watch after deselection, objective fog filter and jump, independent minimap toggles.
- `EW_CHECK_WORKER_WAYPOINT=1 node tools/check-universal-space-commands.cjs --checkout foc thrawn`: deletion reached the authoritative worker queue on stock Kuat and the page-owned queue on the installed Thrawn’s Revenge profile (`1125571106`), without replacing the current move in either case. This verifies the waypoint edit only.
- `node tools/check-modern-skirmish.cjs --checkout landdesk`: mounted stock FoC Kuat (WebGPU); selected-unit offset reached the native foreground shader pass and reset afterward without changing selection. This pass checks the render state, not a measured pixel/coverage improvement.
- `node tools/test-tactical-desk.mjs` pins stale-edit rejection and active-order preservation, pace values, hidden objective filtering and WebGL/WebGPU shader offsets. Existing radar and replay/desync fixture checks are separate controls.
- `node tools/verify-nightly.mjs`: full project gate.

## Wave 2 — Campaign management (playable first versions)

Open **Droid Log → Quartermaster** in solo Universal Galactic Conquest. Select the relevant world on the galaxy map first. The feature tests pin stock FoC Rebel Equal Footing; they do not certify Workshop campaigns or multiplayer.

| # | Feature | What to try |
| --- | --- | --- |
| 11 | Treasury Reserve Floor | **Treasury & repeats** sets the floor. The surface construction panel asks before queuing a build under it. Repeats wait. It does not gate every scripted or campaign purchase. |
| 12 | Repeat Production Orders | At an owned yard, set a ship and a count of 1–20. The order submits one native orbital job at a time, when the queue is empty and native prerequisites and funding permit. Stop prevents new jobs; it does not cancel an existing one. |
| 13 | Transfer a Waiting Build | Select an unstarted orbital job behind the active one. Review the destination cost, immediate price difference, and estimated finish time. Transfer moves one reservation rather than queuing a second build. |
| 14 | Ground Reinforcement Convoys | **Troop lift** loads multiple selected, transportable companies onto native transports for one safe direct lane to a friendly landing world. Companies that cannot land at arrival remain aboard. |
| 15 | Recon Flybys | At an owned base world, send a lone, stealth-enabled scout to one discovered neighbor. It observes for two seconds, reports temporary intel, and returns via the native lane. If its safe return or stealth is lost before the report, it holds position instead. |
| 16 | Forward Supply Depots | With fleet supply lanes enabled, build a 750-credit depot at a friendly station. After eight seconds it supplies its own world and up to three adjacent friendly uncontested worlds. Losing the site ends that coverage. |
| 17 | Planetary Evacuation Plan | Choose **Priority evacuation** in Troop lift. Click companies in the order they should leave; selection, transport eligibility and destination capacity determine who fits. This is a deliberate evacuation, not a surrender or an automatic retreat. |
| 18 | Fleet Callsigns | Name a stationed fleet. The callsign follows its native fleet record into orbit tooltips, outbound and arrival notices, and saves. When fleets merge, one name is retained. |
| 19 | Captured Yard Recommissioning | Opt in to a 30-second pause on **new** orbital ship queues following capture. At an owned station, pay 400 credits to resume early. Existing fleets are unaffected. |
| 20 | Campaign Victory Tracker | Read your registered native victory conditions and available progress, including credits, cycle targets and named worlds. Known targets link to the map. Hidden opponents' progress is not exposed, and story-specific objectives still come from the story log. |

### Wave 2 receipts

- `EW_CHECK_WAVE_TWO=1 node tools/check-universal-vessel-window.cjs --checkout` exercises the Quartermaster in a disposable stock Equal Footing campaign with controlled fleet/yard state. It verifies reserve-floor waiting, one paid queue entry, a native waiting transfer and troop lift with selection priority, depot warm-up, early recommissioning, callsigns, victory panel, and flyby/return via a fixture stealth-enabled scout. OPFS reload keeps the original job and the remaining count without a second charge. The disposable checkout host applies the supply-lanes toggle through its start endpoint; the older running mount initializes that same rule in the test session when the start endpoint omits it.
- `node tools/test-quartermaster.mjs` checks the exact reserve boundary, save validation, capture-delay expiry, local-only scope, and victory rows.
- `node tools/verify-nightly.mjs` runs the full project gate. No deployment to the existing mount.

## Wave 3 — Tactical choices (playable first versions)

21. Emergency Tow
22. Carrier Sortie Assignments
23. Damage Control Teams
24. Counter-Battery Estimates
25. Suppressive Fire Orders
26. Combat Smoke
27. Emergency Dismount
28. Forward Aid Stations
29. Minefield Clearance
30. Fighter Intercept Zones

**Player route:** Universal → Play → Single Player → Skirmish. Choose stock FoC **Abregado Rae (space)** or **Kuat (land)** and enable **Settings → Tactical choices**. In battle, open **Space field orders** or **Ground field orders**. These variants are solo and stock-only; saves and replay recording are unavailable while enabled. The regular skirmish remains the default.

| Choice | What it does, and what stops it |
| --- | --- |
| Emergency tow | Select a working escort and an engine-disabled hull. Use the map to choose a destination. The tow uses native navigation and leaves the engine broken. Breaking formation, losing the escort's engines, or issuing it a new order breaks the tow. |
| Carrier sorties | Assign the selected carrier's next and subsequent native launches to defend, screen a selected ally, or assemble at a map point. No instant launch or extra craft. If the screened ship dies, subsequent sorties defend the carrier. |
| Damage control | Each capital can patch hull, a surviving engine, or a surviving weapon once. Destroyed hardpoints stay destroyed; choosing one repair spends the team. |
| Counter-battery estimate | An enemy lobbed shot that damages a friendly produces a coarse, twelve-second origin marker, not a target or reveal. Direct fire and misses do not produce an estimate. |
| Suppressive fire | Armed infantry can suppress a visible enemy infantry company. Hits slow its members for three seconds; break contact or use smoke to stop refreshing the effect. |
| Combat smoke | Infantry can place a ten-second screen on a nearby point. Direct ground shots through it do 40% damage; close fire, air fire, and lobbed shots bypass it. |
| Emergency dismount | Arm an occupied transport. At or below 45% hull its passengers use the native exit when clear. Above the threshold or with an obstructed exit they stay aboard. |
| Forward aid station | Establish at a friendly capture point. Nearby surviving infantry heal out of combat. Enemy presence pauses healing; losing the point removes the station. |
| Minefield clearance | Infantry outside a visible proximity mine's trigger area can disarm it one at a time. It does not detonate. Hidden mines and remote bombs cannot be cleared this way. |
| Fighter intercept zone | Place a 720-unit patrol zone for selected non-bomber squadrons. They only acquire visible enemy squadrons inside the zone and break pursuit when contact leaves it; this is not a physical boundary. |

**Checkpoint:** `node tools/check-modern-skirmish.cjs --checkout spaceorders groundorders spaceorders-off groundorders-off` on mounted Universal at `127.0.0.1:8590` uses pinned native FoC units and controlled starting/damage states. It checks tow motion and release without engine repair, a carrier's native launch receiving the screen assignment, the one-use engine patch, boundary and visibility limits, smoke and suppression damage/pace rules, station contest and loss, blocked and clear exits for a boarded HAV Juggernaut, plus clearance of one live native Underworld Merc mine. Both opt-out cases retain the normal save permission and omit the field orders. The back-calculated shot estimates and smoke comparisons test the damage rules, not artillery balance or concealment visuals. `node tools/verify-nightly.mjs` passed (`ewr-nightly-verify-CYEqml/verify.log`). No Workshop, campaign or multiplayer claim.

## Wave 4 — Scenarios (playable first versions)

31. Fleet Budget Draft
32. Flagship Duel
33. Silent Insertion
34. Rolling Front
35. Resource Rush
36. Endurance Gauntlet
37. Uncharted Front
38. Three-Way Standoff
39. Side-Swap Series
40. Weekly War Game

**Player route:** Universal → Play → Single Player → Skirmish. Choose stock Forces of Corruption **Abregado Rae (space)** or **Kuat (land)**, open **Settings → War Games · stock scenarios**, select a card, and choose **Launch scenario**. The card supplies its own roster and rules rather than applying normal skirmish settings. War Games are local solo battles without save or replay recording; the normal launch button still starts ordinary skirmish.

| Scenario | Launch map and objective |
| --- | --- |
| Fleet Budget Draft | Abregado Rae. Spend up to 12 points on an Imperial fleet and defeat a fixed Rebel force. |
| Flagship Duel | Abregado Rae. Star Destroyer vs. Mon Calamari cruiser; no reinforcements or carrier launches. |
| Silent Insertion | Kuat. Take infantry to the relay and bring the courier home before the alarm fills or time runs out. Break observation to cool the alarm. |
| Rolling Front | Kuat. Capture and hold two authored sectors in order, eight uncontested seconds each. |
| Resource Rush | Abregado Rae. Bank 24 salvage at uncontested sites, or lead at the deadline. A tie at the deadline does not satisfy the objective. |
| Endurance Gauntlet | Abregado Rae. Defeat three waves with the same surviving fleet and damage, without replenishment. |
| Uncharted Front | Abregado Rae. Survey three sectors, one marked at a time, with normal battle fog. |
| Three-Way Standoff | Abregado Rae. Empire, Rebels, and Consortium have separate teams; be the last fleet standing. |
| Side-Swap Series | Abregado Rae. Fight the same matchup from both sides, with a two-leg result and retry of the active leg. |
| Weekly War Game | Abregado Rae. UTC Monday rotation through Duel, Resource Rush, Endurance, and Uncharted; retry preserves the selected week and seed. This is a local card, not a leaderboard. |

**Checkpoint:** `node tools/check-modern-skirmish.cjs --checkout war-draft war-duel war-silent war-rolling war-rush war-endurance war-uncharted war-standoff war-swap war-weekly` exercised all ten mounted stock FoC launches and terminal states. The fixtures pinned damage, visibility, and positions for repeatability; they also used a real space move for the first survey leg, native ground capture for both rolling sectors, and UI actions for objective focus, side swap, and retry. Results include contested salvage not scoring, out-of-order sectors not counting, no replenishment between waves, a 1–1 series with the first result retained through retry, and identical selected-week seed/result on replaying the card. `spaceorders-off groundorders-off` checked ordinary launch on both maps. `node tools/verify-nightly.mjs` passed (`ewr-nightly-verify-Xxq618/verify.log`). These are controlled rules checks, not full AI balance runs or Workshop/multiplayer coverage.

## Wave 5 — Replays, co-op, and Workshop (playable first versions)

41. Replay Scrubbing
42. Replay Perspective Switch
43. Replay Bookmarks
44. Co-op Seat Reclaim After Restart
45. Co-op Unit Assignments
46. Delayed Match Spectating
47. Workshop Dependency Diagnostics
48. Portable Playset Lockfiles
49. Playset Safe Start
50. Portable Controls & Accessibility Profiles

| Feature | Player route and scope |
| --- | --- |
| Replay scrubbing | Open a recorded space replay (or jump from its battle report), then use **Replay desk → Recorded tick → Seek to tick**. Seeks reconstruct the tick in a new worker from the original inputs. This is an exact seek, not instant video scrubbing. Review is read-only; explicit Replay Takeover still creates a separate branch. |
| Replay perspective | In the same desk choose **Team perspective** on a fogged recording. The page switches the contact mask, not the worker’s recorded perspective or input stream. A no-fog original cannot be turned into a fogged simulation. |
| Replay bookmarks | Name the current tick, then jump from the list or **Download with bookmarks**. Up to 24 names travel as metadata in the replay file; the recording’s inputs are unchanged. |
| Co-op restart reclaim | Relay-connected Support opts in and bookmarks **Reclaim Support shortcut**. On the same profile, reopen it within the relay’s 45-second absence grace while the Commander remains in battle. The credential is stored locally for at most an hour, not embedded in the link. The host restores a turn-boundary snapshot. No host migration, direct WebRTC restart, or campaign reclaim. |
| Co-op unit assignments | Commander selects arrived friendly field units and uses **Assign selection to Support** or returns them. The host accepts supported movement, attack, guard, and ability orders only from the assigned seat. Support still controls reserve drops; newly arrived units remain with Commander unless assigned. A battle resync clears assignments rather than guessing restored IDs. |
| Delayed spectating | In an unranked fogged space skirmish with no ordinary spectators, the host opens **Delayed spectators → Enable and create invite**. The separate page shows a tactical contact map from the host team’s viewpoint, held by the host for at least 60 seconds. It is not a 3D stream. A compatible relay is required; a stop or host battle restart cancels the invitation. Viewers have neither a player seat nor a command/lockstep connection. |
| Workshop dependencies | In **Workshop → My playset → Playset safety & portability → Check dependencies**, inspect local `modinfo.json` declarations (`requiredWorkshopItems`): missing/unready IDs, order, and cycles. No declaration means unknown, not dependency-free. Nothing is subscribed, downloaded, or reordered. |
| Playset lockfile | **Export playset lockfile** writes ordered IDs and SHA-256 Data revisions for installed FoC Workshop items. Import previews the order. Exact prepare uses a separate origin and refuses an installed revision mismatch. |
| Playset Safe Start | **Prepare clean stock game** opens a separate FoC origin with no Workshop layers and browser overlays bypassed. It never deletes or migrates data in the current profile. |
| Controls and accessibility | **Settings → Controls → General → Portable controls & accessibility** exchanges `.swrsettings` files. Import previews the changes, applies only on confirmation, and can be undone in the open settings panel. Includes key bindings and selected readability, caption, shake/flash and touch preferences; excludes saves, account details, network and graphics settings. |

**Verification:**
- `EW_CHECK_BATTLE_REVIEW=loss EW_CHECK_FINAL_REPLAY=1 node tools/check-universal-space-commands.cjs --checkout foc`: mounted stock FoC Kuat worker/WebGL, tick **330 → 30 → 330**, identical tick-330 simulation hash and no checkpoint drift after swapping team view; exported a bookmark without rewriting inputs.
- `EW_CHECK_FINAL_COOP=1 node tools/check-coop-arrival.cjs --checkout`: mounted stock FoC **Shipyards of Kuat** with a disposable loopback relay and three browser contexts. Support reclaimed the same authenticated seat from a new document. Both peers observed an assigned-unit move; mixed orders were rejected and return revoked permission. First spectator frame arrived **60.448 seconds** after the invite was ready; an early host frame and a viewer command were rejected and viewers got no lockstep traffic.
- `EW_CHECK_FINAL_WORKSHOP=1 node tools/check-workshop-exchange.cjs`: disposable two-item synthetic FoC stack. Verified exact order, revision mismatch refusal, separate clean stock origin and no working-order change. Separately read the actual installed FoC Thrawn’s Revenge ID `1125571106`: one-item lockfile digest `inv1:8fcc27e3e1158e0b32c8d0c547919f99aca9963149bbdc2708100a10a5ef7741`; no local dependency declaration. This is a file-inventory receipt, not a gameplay or broad compatibility claim.
- `node tools/check-modern-skirmish.cjs --checkout portable-settings`: mounted stock settings preview made no changes, explicit confirmation applied controls and captions, undo restored the original values, and malformed input made no changes. `node tools/test-final-wave.mjs` covers bounds and validation. `node tools/verify-nightly.mjs` passed (`ewr-nightly-verify-FAJEqj/verify.log`). The mounted Replay Takeover regression also passed.
