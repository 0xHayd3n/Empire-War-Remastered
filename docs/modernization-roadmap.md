# Ten-feature modernization roadmap

All ten now have a first playable slice on Nightly. Optional match and campaign objectives do not replace authored stock or Workshop rules. The checks below cover specific mounted routes, not every map, renderer, or load order.

| Feature | Where to try it |
| --- | --- |
| 1. After-action timeline | In a recorded solo space skirmish, open **Battle report → Flagship timeline**. Select a friendly capital-ship event to replay and pause at its tick. |
| 2. Replay takeover | In the same timeline, choose **Try from before this event**. At the pause, select **Take command**, issue new orders, then **Download branch replay**. **Download original replay** exports the original separately. A drifted or finished playback cannot hand over control. |
| 3. Last-known enemy contacts | Tactical overview shows a fixed, untargetable **Last seen** marker for 20 battle seconds after losing sight. The toggle is under **Settings → Gameplay → Space battle orders**. |
| 4. Branching mini-operations | **Custom Campaign → Equal Footing → Rebel → Settings → Objective → Operation Relief Line.** Manually attack the Empire at Sullust. Win to deploy a friendly repair shipyard by your entry point in the next Rebel attack on another Imperial world; a loss opens the same follow-up without it. Near the yard, friendly ships recover hull and surviving hardpoints, not destroyed hardpoints. |
| 5. Scouting-driven adaptive AI | **Stock FoC → Abregado Rae (space) → Settings → Scouting AI.** Sighting two hostile bomber squadrons gives the bot a temporary preference for a fighter purchase. It still pays native prices and observes build prerequisites. |
| 6. Shareable battle challenges | **Solo space skirmish → Settings → Battle challenges.** Download the setup as a `.swrchallenge`, then open it on a matching installation and select **Start imported challenge**. For an authored battlefield, select that battlefield before opening the card. Cards include the map, native factions/seats, starting rules and content requirements—not an ongoing battle, assets, guest rosters or a replay. |
| 7. Playable counter drills | **Stock FoC → Abregado Rae (space) → Rebel vs Empire → Settings → Fighter Screen drill.** Keep the cruiser alive for 45 seconds using two fighter squadrons. Destroying every bomber is not required. Use **Restart drill** in battle or **Retry drill** from the results. The drill has no saves. |
| 8. Emergency power routing | In the Fighter Screen drill, choose **Balanced**, **Engines**, **Shields** or **Weapons**. All presets spend the same three power points. Focusing one subsystem puts it at 140% output and the other two at 80%, relative to their normal output. You can reroute every four battle seconds. |
| 9. Terrain-changing objectives | **Stock FoC → Kuat (land) → Settings → Signal Gate.** Use **Find gate controls** to locate the control point. Holding it opens a shortcut for tracked units; losing the point closes it once the lane clears. Saved games restore the gate from the capture state. |
| 10. Fleet readiness | Before a Universal solo campaign space battle, the pending-battle window shows friendly ships present and elsewhere. Where persistent damage is enabled (for example, the Rebel flagship commission), it also reports hull, hardpoint damage and whether a valid repair quote is available. |

## Verification scope

- Worker-backed stock FoC Kuat space: the report fixture annotates one event in a real recording. The takeover check passes a checkpoint, retains fog, records a new order only in the branch, and replays the branch without drift. The Abregado-rae fixture separately exercises real damage and fog-contact hooks.
- Challenge cards: mounted stock Empire at War, stock Forces of Corruption, and Fall of the Republic (`1976399102`) over WebGL. Each recipient starts with a fresh browser profile. A missing mod blocks launch; schema checks also cover unavailable maps and factions, wrong editions, and changed revisions.
- Stock FoC scenarios: Abregado Rae drill scoring, retry and live power multipliers; the same bomber squads hidden and sighted, with a paid AI response only after sighting. Kuat `_Land_Planet_Kuat_02.ted`: native capture opens the tracked lane, OPFS reload retains it, and loss closes it.
- Stock Rebel Equal Footing: both Relief Line openings, tactical repair, and branch continuity across OPFS saves. Fleet readiness reads the damaged flagship after a tactical result and galactic reload.

These are focused fixtures, not full campaigns or full-length competitive balance tests. The stock scenario offerings are intentionally restricted to the maps above. Arbitrary Workshop stacks, other replay engines, and additional hardware/renderer combinations are not verified for these features.

```sh
node tools/test-battle-review.mjs
node tools/test-battle-challenges.mjs
node tools/check-space-showcase.cjs --modern --checkout
node tools/check-modern-skirmish.cjs --checkout drill scout gate
BASE_URL=http://127.0.0.1:8641/ EW_CHECK_BATTLE_REVIEW=fork node tools/check-universal-space-commands.cjs foc
BASE_URL=http://127.0.0.1:8641/ EW_CHECK_CHALLENGE=1 node tools/check-universal-space-commands.cjs eaw foc fall
EW_CHECK_RELIEF=win node tools/check-universal-vessel-window.cjs
EW_CHECK_RELIEF=loss node tools/check-universal-vessel-window.cjs
EW_CHECK_READINESS=1 node tools/check-universal-vessel-window.cjs
node tools/verify-nightly.mjs
```
