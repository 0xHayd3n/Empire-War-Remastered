# Browser → Universal parity

Restore one player route at a time. Browser Edition is the reference for **what the player can do**; [mounted Universal](http://127.0.0.1:8590/) is where we prove the behavior works with the current renderer and physics. Match outcomes, not implementation, pixels, or every simulation tick. An intentional change needs a rationale and its own acceptance check, not a looser definition of parity.

## Run one route

1. **Write the player contract.** Pick the shortest route and list observable checkpoints with a clear pass condition at each one. Start stock unless the report depends on a mod. Open one record per route; use later records to add coverage rather than widening the current fix.
2. **Pin both builds and the inputs.** Run the Browser Edition reference at a specific commit on a separate loopback origin. Verify that it actually passes this route; a branch name or live site is not a baseline. Open Universal through the mounted title, not direct `play.html` or a sibling checkout. Identify the served build (or the checkout overlay, if one is required), edition, data source and ordered mods, exact map, seats, relevant settings, renderer and physics rule. Use disposable profiles. For timed or deterministic claims, also pin starting state, seed, and action ticks; otherwise report the tolerances and uncontrolled inputs. If a required pin differs, that comparison is blocked.
3. **Find the first difference.** Follow the real controls on both builds. Compare the route in order: setup and mounted data → rendered battlefield and pickable unit → selected unit and issued order → simulation pose and arrival → rendered pose and feedback. A correct pose with a wrong model or marker is presentation; a missing or wrong order is upstream of physics; a correct order with a stalled authoritative pose is a movement issue to investigate. Name the first observed difference before assigning ownership. An older renderer or physics-rule control can isolate a cause, but cannot accept a fix on the default route.
4. **Fix the first blocker only.** Reproduce the exact symptom with the smallest existing mounted check or focused state test. A state test must exercise the real owner of the rule; it doesn't replace clicking the live battlefield for picking or presentation issues. See the [Gameplay Feature Lab](../.agents/skills/gameplay-feature-lab/SKILL.md) for gameplay fixes, the [Battle Scenario Lab](../.agents/skills/battle-scenario-lab/SKILL.md) for controlled tactical inputs, and the [Replay & Desync Lab](../.agents/skills/replay-desync-lab/SKILL.md) if the change touches lockstep or replay. Don't fix later symptoms in the same slice unless they have the same demonstrated cause.
5. **Accept and hand back.** Rerun the exact route in fresh mounted Universal on the required renderer and physics settings. Record the before/after outcome, focused check and required [Nightly gate](verify-pilot.md) separately. Test a matching Workshop case only when the behavior or changed code depends on it. Keep captures and installed assets out of Git.

## Route record

Record **route ID and player goal**, **reference and candidate build identities**, **common inputs**, and **run conditions**. Then record one row per checkpoint:

| Checkpoint / pass condition | Browser behavior | Universal behavior | Status / first failing boundary | Evidence or next check |
| --- | --- | --- | --- | --- |
| One action and observable result | What actually happened | What actually happened | Pass, Regression, Intentional, Blocked, or Not run | Repro step, focused test, or missing input |

**Regression** requires a verified reference pass and an observed Universal failure on comparable inputs. **Blocked** means a missing pin or environment prevents a verdict; later checkpoints that cannot be exercised are **Not run**. **Intentional** records an agreed difference and why it is acceptable. A mounted-only pass is evidence for Universal, not a parity verdict.

## Pilot: stock space skirmish

**Route `stock-space-move/1`:** Launch a normal solo stock Forces of Corruption skirmish on **Shipyards of Kuat** (`_MP_SPACE_KUAT.TED`). Play Empire against one Medium Rebel AI, with fog on and 6,000 starting credits. Use the same local stock install, no mods, and fresh browser profiles. Don't use Instant Battle, a benchmark, a minimap order or a direct simulation command.

- **Browser Edition:** Run the [pinned upstream commit `661288c0`](https://github.com/Glenn332/Empire-At-War-Browser-Edition/commit/661288c0adc51bf7177c2dd4080421a814b99303) from a separate checkout with `SWR_GAME` pointing to the local Gold Pack install and `SWR_MOD` unset. Start `node server.mjs --port 9168`, then open `http://127.0.0.1:9168/` and choose **Launch → Single Player → Skirmish → Shipyards of Kuat → Start Game**. Confirm the briefing with **Begin** (or Enter).
- **Universal:** Open the [mounted title](http://127.0.0.1:8590/) and choose **Play → Single Player → Skirmish**. Search **Kuat Forces of Corruption space**, choose the stock **Shipyards of Kuat**, and start. Record the actual renderer and build; use the existing [checkout overlay](../tools/use-checkout-universal.cjs) only in a disposable test browser if the live mount is older, and label that result integration rather than deployment.
- **Both:** At the opening, use the minimap only to center the camera on the nearer friendly TIE Interceptor squadron just below the Imperial station (opening entity `53`, around `(-4167, -3598)`). Left-click the squadron marker in the battlefield, then right-click a clear point about 420 world units east of the squadron. Inspect the issued destination and the squadron position when the move clears. The score allows 40 units of pointer-to-order error; record distance to the actual order destination at idle, not identical trajectories, speed, or individual fighter poses.

| Checkpoint | Pass condition |
| --- | --- |
| Launch | The exact stock space map is running, the battlefield is visible, and the battle clock advances. |
| Select | Clicking the squadron's visible field marker selects the matching squadron. |
| Order | Right-clicking empty space issues a move for the selected squadron, within picking tolerance of the clicked location. |
| Arrive | The same squadron traverses the lane, then clears the move order near the accepted destination without a second command. Individual fighters can keep moving in idle formation. See the separate live and fixed-tick scores below. |

### Initial live pilot (exploratory)

The plain `:8590` mount served older client files, so the Universal run used checkout code over that mount in a disposable Chrome profile. Candidate: Nightly `479ed2ee` plus local working changes, with a live Fiber/WebGL2 draw and space simulation worker (configured battle physics rule 7). The reference ran on upstream `661288c0` with native WebGL and the space simulation worker. Both used headless Chrome 158 at 1280 × 800 and the matching stock setup above. The solo seeds and precise action ticks were not matched; this was not a deterministic replay.

| Checkpoint | Browser Edition | Mounted Universal with checkout client | Verdict |
| --- | --- | --- | --- |
| Launch | Correct stock map; clock advanced after Begin. | Correct stock map; clock and Fiber frame count advanced. | Pass |
| Select | Field click selected interceptor squadron `53`. | Field click selected interceptor squadron `53`. | Pass |
| Order | Right-click issued a move less than 2 world units from the intended point. | Right-click issued a move less than 2 world units from the intended point. | Pass |
| Arrive | Traveled 432 units and returned to idle; the first idle sample was 96 units from the destination. | Traveled 431 units and returned to idle; the first idle sample was 100 units from the destination. | Both missed the 45-unit score. Precise arrival parity is blocked, not a confirmed regression. |

The live pilot did not control the starting state. Its 45-unit cutoff was exploratory; both builds missing it is not evidence of a regression.

### Matched arrival baseline

With the pinned reference server on `:9168` and mounted Universal on `:8590`, run `node tools/check-kuat-move-parity.cjs` from Nightly. This requires local Chrome, `playwright-core`, and the reference commit in local Git history. The checker launches the real solo route twice per build, then pauses a disposable page-owned battle and isolates a newly spawned native TIE Interceptor squadron. It uses seed `20261202`, starting pose `(-4170, -3590)` at heading π/2, native fighter offsets, and one real game move command to `(-3750, -3590)` before advancing 240 ticks at 30 Hz. No other units act in the lane. The checker prints its repeatability and arrival result and writes the tick traces to OS temp.

| Observation | Browser Edition (native WebGL) | Mounted Universal checkout (Fiber, physics rule 7) |
| --- | --- | --- |
| Move clears | Tick 75 (2.50 s) | Tick 75 (2.50 s) |
| Distance from target on first idle tick | 56.15 world units | 56.15 world units |
| Closest approach in the next second | 26.02 world units | 25.70 world units |

Both traces repeated within their own build. Both began idle flight from the commanded point and used the same nearby idle orbit center `(-3740, -3620)`; the lead fighter did not need to pass through the exact clicked point on the first idle tick. The controlled check now requires idle by tick 90, a first-idle distance of at most 60 units, and an approach within 30 units in the next 30 ticks. Those limits apply to this fixture only. No arrival regression was found in this lane, and no gameplay code changed. The controlled check doesn't exercise the worker or pointer path.

### Live pointer and worker check

Run `node tools/check-kuat-move-parity.cjs --live` with the same two servers. It runs the actual stock opening and uses the minimap only to center the camera. It selects squadron `53` on the battlefield and issues a right-click move to open space at `(-3750, -3590)`. No pause, forced positions, direct simulation commands, or manual ticks are used. Starting positions and solo seeds are recorded, not forced; this is an outcome check, not a replay comparison.

The worker must report a move within 40 world units of the click. The selected squadron must travel at least 300 units, return to idle within 10 simulation seconds, and come within 125 units of the accepted destination on the first idle sample or within the following second. The Universal check also requires the worker to acknowledge the configured tactical physics rule and the Fiber client to show `Now: Move · 0 queued` during the move, then clear it after arrival. This wider live envelope is separate from the isolated fixed-tick score.

**Result:** Two fresh runs passed on each build. All four right-clicks reached the worker within 2 world units of the intended destination, and each squadron returned to idle within 3.2 simulation seconds. The mounted checkout client used Fiber/WebGL2; the worker confirmed physics rule 7. Its movement readout appeared and cleared in both runs. This closes the live evidence gap for this one Kuat route, not for other maps, formation moves, multiplayer, or the older client served by the plain mount.

## Stock land skirmish: Clash on Tatooine

**Route `stock-land-move/1`:** Use the same two servers, stock FoC install, and fresh Chrome profiles as Kuat. In the Browser Edition Skirmish board select **Land → Clash on Tatooine**, start, and click **Begin**. In mounted Universal search **Tatooine Forces of Corruption land** and choose the stock **Clash on Tatooine** leaf. Both must load `_MP_LAND_TATOOINE.TED`, Empire vs one Medium Rebel AI, fog on, 6,000 credits, with Battlefront off. On the battlefield, left-click a soldier in the opening nine-member Stormtrooper company (`20`, around `(862, 1801)`), then right-click empty ground at `(987, 1801)`.

Run `node tools/check-tatooine-land-parity.cjs`. The checker requires a clear lane and visible, pickable clicks before scoring. It reads the accepted company route, then checks that the same nine soldiers stop on passable terrain without taking damage. The route must end within 24 world units of the click. The company must travel at least 95 units and settle within 12 units of the accepted anchor in 10 simulation seconds, with each soldier within 45 units of the anchor. No positions, AI, graphics options, or orders are set by the tester; Chrome issues both real clicks. The report goes to OS temp.

**Result:** Two fresh runs passed per build. All nine soldiers settled unharmed in each run. In all four runs, the company traveled about 124 world units and its anchor stopped within 1.2 units of the accepted destination. The reference used native WebGPU; mounted Universal used the Nightly `479ed2ee` checkout plus local changes on Fiber/WebGL2 with land physics rule 6. This is a live open-ground check, not a deterministic replay or a combat test.

### Obstacle detour

Run `node tools/check-tatooine-land-parity.cjs --detour` with the same servers. The same company starts at its normal opening position. Select it with a battlefield left-click, pan with the minimap while no command is armed, and right-click empty ground at `(1400, 1660)`. The checker refuses a fixture whose direct line is walkable, whose point near `(1225, 1706)` is no longer blocked, or whose destination footprint is not open. It uses the stock obstacle and never places units, changes pathfinding, or orders from the minimap.

The accepted path must end within 24 units of the click and have an intermediate waypoint. A read-only tick observer checks that the company's actual path bends at least 30 units off the direct line to the accepted destination and travels at least 10 units farther than that line. It checks every soldier's navigation cell after each advancing update. All nine must settle unharmed in the same footprint as the open-ground check, within 25 simulation seconds. The default command without `--detour` is the clear-lane control.

**Result:** Two fresh detour runs and two fresh clear-lane control runs passed per build. Both builds routed through `(1260, 1760)` and the company traveled about 569 units, about 60 units off the direct line at its widest point. All nine soldiers settled unharmed in every run; no sampled soldier entered a blocked navigation cell. This checks one Tatooine obstruction for one infantry company, not dense formations or obstacles that change mid-move.

### AT-ST detour and clear-ground control

Use the same [stock land skirmish](#stock-land-skirmish-clash-on-tatooine) and the same two local servers. The checker spawns one native `AT_ST_Walker` at `(980, 1800)` heading `0` with seed `20261202` and suspends AI in the disposable match. It uses real battlefield clicks to select and order the walker. This controls the starting unit without testing production, reinforcement deployment, or combat.

```sh
node tools/check-tatooine-land-parity.cjs --atst
node tools/check-tatooine-land-parity.cjs --atst --detour
```

The control aims at `(1120, 1800)` on a clear line. The detour aims at `(1400, 1660)` across an authored obstruction near `(1253, 1709)`. It must take an intermediate waypoint and follow a measured bend, not just end near the click. Both cases require the walker to settle unharmed within 12 units of its accepted target, with no fully blocked navigation cell sampled. The observer separately reports when the walker enters a cell that is traversable but below the width required by its route planner. That is a stricter clearance measurement, not proof the vehicle entered impassable terrain or that its model clipped the scenery.

**Result:** The detour passed twice per build. Both used the waypoint `(1300, 1760)`, traveled about 462 units, and stopped within one unit of the accepted destination without damage. Both sampled the same below-planned-width cell near `(1221, 1770)`, but no impassable cell. The clear-ground control completed in separate fresh sessions on both builds without any clearance warning; a later batch hit an intermittent Browser Edition selection timeout on its second launch, before the order. No Universal-specific detour regression was observed. Vehicle traffic and combat remain untested.

### Infantry traffic through the Tatooine pinch

Run `node tools/check-tatooine-crowd-parity.cjs` with the same two local servers. This is the cross-build companion to the [Tatooine Crowd Pinch preset](battle-scenario-lab.md#tatooine-crowd-pinch). It uses that land lane and seed, the gate from the [mixed choke preset](battle-scenario-lab.md#tatooine-mixed-infantry-and-vehicle-choke), and full nine-member Stormtrooper squads rather than the offensive showcase's single-soldier squads. It compares four squads and a one-squad control from pinned starting positions, twice per build. Each fresh stock skirmish pauses for the fixture, takes one real move order, then runs 900 simulation ticks at 30 Hz. The checker requires matched starting soldiers and lane passability, accepted slots, passage through the gate, and all soldiers settled within 42 world units of their own squad's slot without damage or blocked-cell steps. This scores traffic and movement, not mouse input or combat.

**Result:** Both builds passed both repeats: 9/9 soldiers crossed and settled in the control and 36/36 in the crowded run, with no damage or blocked-cell steps. The last soldier crossed at 9.60 simulation seconds in Browser Edition and 9.70 in Universal. The fixture pins the same 3×3 soldier spacing on both sides; the normal spawn offsets differed, so this result does not compare spawn behavior. Mounted Universal used Fiber and land physics rule 6. This covers one infantry lane, not larger crowds or mixed vehicle traffic.

### Mixed infantry and AT-ST traffic

Run `node tools/check-tatooine-crowd-parity.cjs --mixed` with the same two local servers. It applies the [mixed choke preset](../tools/scenarios/tatooine-mixed-choke.json) to each stock solo skirmish, pins the same starting soldier offsets, and scores one move over 1,500 ticks at 30 Hz. All four squads must receive slots; each soldier must reach within 42 units of its squad's slot, and each walker within 25 units of its own. The comparison records clearance and overlap separately from arrival.

| Crossed and settled, twice per build | Browser Edition `661288c0` | Mounted Universal checkout, physics rule 6 |
| --- | --- | --- |
| Stormtroopers | 18/18 | 18/18 |
| AT-STs | 0/2 | 2/2 |

The Browser Edition walkers accepted the order but stayed short of the gate; their sampled navigation cells fell below their planned width but were not impassable. Universal's walkers crossed and settled without a clearance violation. Neither build recorded damage. In the rule-6 baseline a soldier–walker pair overlapped by about 7.9 world units out of a combined gameplay radius of 12 in both Universal runs. The [standalone mixed preset](battle-scenario-lab.md#tatooine-mixed-infantry-and-vehicle-choke) measured 9.94 units of soldier–walker overlap in its distinct launch fixture.

**Rule-8 follow-up:** Moving infantry now give way locally to allied vehicles on verified mixed-formation lanes. The displacement is bounded per tick and requires an open terrain step; it does not stop the walker or change either order. The matched checker now rejects a soldier–walker overlap beyond half the combined gameplay radius. In two fresh mounted Universal repeats, all 18 soldiers and both AT-STs crossed and settled without damage or clearance violations; the measured soldier–walker overlap was indistinguishable from zero. The standalone preset also passed its all-pairs overlap check on the updated checkout, which includes a separate infantry-spacing change. The one- and four-squad infantry controls and the live single-AT-ST detour also passed twice per build. The detour still sampled the same below-planned-width cell on both builds. Verify Nightly passed.

These are gameplay-radius measurements, not a visual model-clipping verdict or a test of idle infantry, combat, or multiplayer. Verification used the mounted checkout overlay, not a deployed build.

## Ten stock FoC behavior checks

This audit uses stock *Forces of Corruption* data in Universal. It does not compare against a run of the original PC executable. A simulation pass covers the named rules, not an untested HUD or campaign route.

| Behavior | Result in Universal | Evidence |
| --- | --- | --- |
| 1. Landing zones and invalid drops | Pass: the owned-zone ring and valid/invalid placement previews appeared; rejection left the company in reserve. | Mounted [`check-tatooine-land-reinforcements.cjs`](../tools/check-tatooine-land-reinforcements.cjs), two fresh runs. |
| 2. Lost reinforcement points | Pass: the old owner cannot drop near the captured point even with spare population capacity elsewhere. | [`test-stock-land-orders.mjs`](../tools/test-stock-land-orders.mjs), capture and command validation. |
| 3. Bunker garrisons | **Fixed:** the completed boarding order left a formation route active and suppressed gunfire. Entry now clears that route; infantry fire, disembark, and take a new move order. | Mounted [`check-tatooine-land-pads.cjs`](../tools/check-tatooine-land-pads.cjs), two fresh runs, and a red/green formation test. |
| 4. Build pads | Pass: captured the pad, built an anti-vehicle turret, sold it for 500 credits and built an anti-infantry turret on the same pad. | Mounted `check-tatooine-land-pads.cjs`, real simulation commands, not HUD clicks. |
| 5. Attack-move and guard | **Fixed:** attack-move could stop short after defeating an enemy. The squad now retries a lost recovery route and reaches the original destination. Guard pursuit and return still pass in simulation. | [Mounted Tatooine attack-move check](#tatooine-attack-move), `test-land-attack-move.mjs`, and `test-stock-land-orders.mjs`. |
| 6. Stormtrooper Take Cover | Pass: the mounted HUD toggle slows squad travel and halves damage from an equal hit. Toggling off restores normal travel and damage. | [Mounted Tatooine Take Cover check](#tatooine-take-cover) and `test-stock-land-orders.mjs`. |
| 7. Ship hardpoints | **Fixed:** a bomber could target the correct hardpoint but lost its persistent target marker in the worker-backed HUD. Shield, engine, and hangar effects pass their simulation checks. | [Mounted Kuat hardpoint check](#kuat-hardpoint-targeting) and `test-space-facing.mjs`. |
| 8. Orbital support | Pass: eligible orbital units enable the correct land HUD controls and both strikes reach the ground; an ineligible fleet enables neither. | [Mounted Tatooine orbital support check](#tatooine-orbital-support), `test-galactic-autoresolve.mjs`, and `test-land-bombard.mjs`. |
| 9. Tactical retreat | Pass: mounted space retreat can be cancelled and restarted; the same surviving ships return to a friendly campaign fleet. Ground evacuation passes its simulation case. | [Mounted Kashyyyk retreat check](#kashyyyk-space-retreat), `test-retreat.mjs`, and `test-invasion.mjs`. |
| 10. Conquest aftermath | Pass: new owner, surviving garrison and orbiting fleet are retained; old production is removed. Fixed a save round-trip mismatch: an empty shipyard rally no longer gets serialized on reload. | `test-invasion.mjs` checks ownership, survivor records, production and snapshot reload. |

Run the mounted checks from Nightly with the Universal title on `:8590`. The focused stock tests can use `SWR_GAME` pointing to the Gold Pack install. Campaign, space and land results are scoped to the fixtures above; this is not multiplayer, Workshop, or native executable parity.

### Kuat hardpoint targeting

In **Play → Instant Battle → Shipyards of Kuat**, use a Rebel Y-wing squadron against an Imperial Star Destroyer. Select the squadron, hover the Destroyer to reveal its parts, then right-click its shield generator. The selected part should remain marked when you move the pointer away. **Stop** (`X` by default) should clear it.

`node tools/check-kuat-hardpoints.cjs` exercises that pointer route with Fiber and the normal space worker in two fresh stock FoC runs. Before the fix, the click sent the correct part but the page received only the ship in the bomber's attack order. The fix mirrors the part and draws its marker for selected squadrons. `node --test tools/test-space-hardpoint-orders.mjs` checks worker updates when changing parts on the same ship or losing the part. The separate stock `test-space-facing.mjs` checks that destroying the last generator drops the shield and prevents recharge; the mounted pointer check does not play the fight through to destruction.

### Kashyyyk space retreat

`node tools/check-conquest-retreat.cjs` starts a fresh stock **Heart of the Maw** campaign as the Consortium. It sends the fleet from the Maw to Kashyyyk, starts the space battle, and clicks **Retreat** after the stock 30-second restriction. The first confirmation starts a visible countdown; a second click cancels it without ending the battle. Confirm retreat again and click **Continue** on the battle report. The checker matches tactical survivors to campaign records by ID, checks that their fleet leaves for friendly territory, and verifies that Kashyyyk's surface owner did not change.

In two fresh runs, all four starting units survived and the fleet withdrew to **Nal Hutta**, not the world it departed from. No gameplay change was needed for this route. This tests the mounted checkout with Fiber and the page-owned battle simulation used by this campaign setup; it does not exercise a worker-owned or land retreat, a later save reload, or the original PC executable.

### Tatooine orbital support

`node tools/check-conquest-orbital-support.cjs` stages a stock **Heart of the Maw** land invasion of Tatooine as the Consortium. A **Skipray Squadron** supports the bombing run and a **Krayt-class destroyer** provides orbital bombardment. The check uses the actual campaign-to-battle handoff, then clicks each HUD control and aims at visible ground in Fiber. It confirms both effects hit the ground and both controls go back on cooldown. An otherwise matched **Crusader gunship** fleet gets neither command, even after the charge window.

The test stages the orbital fleets and advances the tactical clock past the initial charge; it does not score campaign travel time, visuals, damage balance, or the original PC executable.

### Tatooine attack-move

`node tools/check-tatooine-attack-move.cjs` opens **Clash on Tatooine** as the Empire. It selects the opening Stormtrooper squad, pans via the minimap, clicks **Attack Move** in the HUD, and right-clicks clear ground beyond a staged Rebel trooper. Fixed simulation ticks then score acquisition, the trooper's defeat, and arrival without a second order.

Before the fix, the squad could stop about 450 world units short after winning the fight, even though a route remained open. The order now recognizes active formation routes and makes one more recovery attempt before giving up at the same spot. The regression test verifies both a transient path loss and a persistent stall. In two fresh mounted Fiber runs, all nine Stormtroopers survived and the squad settled within one world unit of the accepted destination. Verify Nightly passed. This checks the stock, single-squad mouse route in Universal; guard and keyboard controls were not exercised in the mounted check.

### Tatooine Take Cover

`node tools/check-tatooine-take-cover.cjs` selects the nine opening Stormtroopers in stock FoC **Clash on Tatooine** and uses the **Take Cover** HUD button to turn the ability on and off. It checks the button's selected state and issues three real right-click move orders along the same open lane, measuring the squad's movement with fixed simulation ticks. A controlled, nonfatal hit after each leg isolates damage taken from weapon aim and projectile variation.

In two fresh mounted Fiber runs, covered travel averaged about 23.4 world units per second, down from 39.6 uncovered; it returned to about 39 after toggling off. The individual pace multiplier read 1, 0.5, then 1, and equal hits removed 8, 4, then 8 health. No gameplay change was needed. Verify Nightly passed. This does not test cover under live enemy fire or compare it with the original PC executable.

## Side-by-side stock compatibility sweep

This is separate from the ten Universal checks above. The reference is the [public Browser Edition repository at `661288c0`](https://github.com/Glenn332/Empire-At-War-Browser-Edition/commit/661288c0adc51bf7177c2dd4080421a814b99303), not the original PC executable. Use the same stock FoC install on both origins and compare with mounted Universal Nightly `479ed2ee` plus checkout changes. Keep Universal's current renderer and physics enabled for player-facing acceptance. Compare actions and outcomes, not identical timing or UI layout. The sweep makes no gameplay changes; a shortfall on the Browser reference is not a Universal regression.

| # | Player route | Browser Edition | Universal | Verdict |
| --- | --- | --- | --- | --- |
| 1 | Galactic Conquest save and resume | Saved through the pause menu and reopened through its native load list. Owners, credits, and fleet records survived; the restored hero shuttle arrived at Felucia from Nal Hutta. | Same state preserved and shuttle trip completed after reopening via Choose campaign. | Pass, twice per build. Each build reloads its own save; no cross-import. |
| 2 | Campaign → tactical battle | The Maw → Kashyyyk reached Begin and loaded `_Space_Planet_Kashyyyk_01.ted`, with four Consortium and two Empire fleet records. | Same map, factions, and exact rosters on both sides. | Pass, one fresh run per build. |
| 3 | Conquer a planet and return to the galaxy | On staged Tatooine, Begin → victory → Continue returned to a Consortium-owned planet with the surviving mercenary company and no Rebel production. | Same owner, garrison, and cleared queue. The repeat confirmed Fiber and land physics rule 9. | Outcome matches. Controlled damage resolves the fight; Universal logged two `isReady` page errors that did not prevent the return. |
| 4 | Cancel and restart tactical retreat | Started and cancelled the visible countdown, restarted it, and clicked Continue. The same four survivor records returned toward friendly Nal Hutta; Kashyyyk stayed Imperial. | Same controls, survivors, destination, and ownership. | Pass, twice per build; Browser worker and Universal page ownership. |
| 5 | Space reinforcement rejection, acceptance, arrival, and selection | Built a TIE Interceptor squadron at Kuat. Invalid drop kept the reserve; valid drop spent one, and the arrived squadron was selected with a real field click after the badge caught up. | Same outcome on Fiber, physics rule 9. | Pass with page-owned simulation; not a test of default worker reinforcements. |
| 6 | Shield-generator targeting and destruction | One right-click on generator index 6 led to the generator's destruction by actual Y-wing fire. After withdrawal, the live Star Destroyer did not recharge. The worker HUD did not keep the generator marked off-hover. | Same combat result, with Fiber and physics rule 9. The worker HUD kept the selected part marked. | Click-to-kill and no recharge passed twice per build; the existing HUD difference remains. |
| 7 | Lose a captured landing zone and try to deploy there | Empire → neutral → Rebel; a drag into the lost zone was rejected and left the reserve intact. | Same ownership sequence and rejection, with no transport spawned. | Pass, one fresh matched run per build. |
| 8 | Attack-move through combat | Beat the staged Rebel trooper and all nine Stormtroopers settled within 1.3 world units of the original order, twice. | Same outcome, twice. | Pass |
| 9 | Bunker garrison, fire, exit and move | All nine entered, but did not fire in the scored window, twice. A focused test confirms the squad attaches to gun ports and can exit; the stale formation route remains after boarding. | Fired, all nine exited, and took a new move order, twice. The focused test verifies that boarding clears the stale route. | Preserve the Browser's garrison and exit capability without reproducing the firing bug. |
| 10 | Toggle Take Cover on and off | HUD state toggled, squad slowed, and identical test hits removed 8, 4, and 8 health. | Same outcome. | Pass, twice per build. |

Run the Tatooine checks with `--browser` for the pinned reference and without it for mounted Universal:

- `node tools/check-tatooine-zone-takeover.cjs`
- `node tools/check-tatooine-attack-move.cjs`
- `node tools/check-tatooine-land-pads.cjs --compare-bunker` (orders use the real simulation command path, not bunker HUD input; logs firing and egress independently on the reference)
- `node tools/check-tatooine-take-cover.cjs`

Run `node tools/check-browser-campaign-parity.cjs --build be --routes N` and then the same command with `--build universal`, in separate disposable sessions. Use `N=1` for save/reload and movement, `2` for the handoff, `3` for controlled conquest aftermath, or `4` for retreat. Use `--compare <browser.json> <universal.json>` to score a pair. The repeat receipts are `repeat-browser-1.json`, `repeat-universal-1.json`, `repeat-physics-be-3.json`, `repeat-physics-universal-3.json`, `repeat-browser-4.json`, and `repeat-universal-4.json` in the sweep log folder below.

Run `node tools/check-browser-space-parity.cjs --route5` for the reserve route and `node tools/check-browser-space-parity.cjs --route6` for the hardpoint route. Route 6 reports the worker display difference and exits nonzero rather than calling the builds identical. Scored receipts: `ewr-space-parity-0tgohZ/report.json` for reinforcements and `ewr-space-parity-vtq2CO/report.json` for hardpoints, under OS temp. The reserve check uses fixed simulation ticks for arrival, then resumes the clock and clicks the actual rendered badge; it does not measure how long the badge takes to catch up at normal speed. The controlled hardpoint test runs through the real damage, destruction effects and recharge logic, but does not substitute for the clicked bomber delivering the kill.

### Kuat click-to-kill follow-up

Run `node tools/check-browser-space-parity.cjs --click-to-kill --twice`. On stock FoC Shipyards of Kuat, select 24 Rebel Y-wing squadrons against one Imperial Star Destroyer. Right-click its sole shield generator while it and the shield are live. The normal space worker resolves combat; the fixture does not inject damage or change health, weapons, or AI. After the bombers destroy the exact generator, right-click away, then confirm the hull is alive and its shield is still zero at least eight simulation seconds after the last hit, longer than the five-second shield lockout. Fast-forward is used after issuing the orders. The check records opening positions and each build's generated seed; it does not compare timing or balance.

Both fresh runs on each build passed. The original single-squadron trial did not destroy the part, so this establishes the full route for the larger stock bomber force, not for one squadron. Receipt: `ewr-space-parity-p4DXCn/report.json` under OS temp. Verify Nightly passed (`ewr-nightly-verify-E9iSmw/verify.log`). No gameplay code changed.

The staged takeover holds the population cap constant to test the location gate independently. Local sweep logs are in OS temp under `ew-parity-sweep-logs-YLbXFp`. This sweep does not verify Browser-save import, Workshop, multiplayer, or the original PC executable.
