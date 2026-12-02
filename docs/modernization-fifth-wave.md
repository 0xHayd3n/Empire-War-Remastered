# Fifth Universal modernization wave

## Where to try it

| Feature | Route and first-slice limits |
| --- | --- |
| Galactic Operations Board | **Solo Universal Conquest → Droid Log → Galactic Operations Board**. Jump to an owned system with an idle fleet, no stationed defense, or an orbital job waiting for credits. A pending battle row points to the native battle location; it doesn't decide the fight. |
| Shipyard Scheduling | **Operations Board → Shipyard schedule**. Orbital queues show cumulative estimates at current build rates. Move waiting jobs earlier without moving or restarting the active job. Credits and the save use the native queue. Estimates aren't guarantees; future supply, capture and payments can change them. |
| Synchronized Fleet Arrivals | Select a friendly destination, open **Operations Board → Fleet rendezvous**, choose two to four fleets on directly connected worlds and schedule. Pending departures can be canceled; ships already in transit keep their orders. Changes to ownership, speed, or fleet position cancel invalid departures. Schedules not yet launched aren't saved. |
| Planetary Intel Age | **Operations Board → Planetary intel** distinguishes a live full report from partial information and shows the age of the last full report when known. Survey timestamps persist; the view doesn't show hidden rosters or undiscovered worlds. |
| Hardpoint Target Priorities | **Solo space → Space Command Aids → Right-click attack**. Choose Engines, Hangars, or Weapons; right-click a visible hostile hull. The initial native order picks the nearest valid matching hardpoint for each attacker, or uses normal targeting if there is none. An explicit hardpoint click wins. |
| Ground Route Preview | In solo Universal RTS land battles, check **Ground route preview**. Select a ground unit and hover a destination to preview the lead unit's route through authored terrain. The estimate ignores units, buildings, dynamic gates and fogged activity; it never issues an order. |
| Loss Breakdown | In a recorded solo space battle's report, open **Friendly loss breakdown**. Up to 40 friendly ship deaths from recorded damage show recent hits, last shield collapse when captured, and a replay jump. Hidden sources are unidentified. Individual fighters, stations, and land losses aren't included. |
| Tactical Practice Range | **Stock FoC → Abregado Rae (space) → Settings → Tactical practice range**. Choose one ship or squadron per side and a starting gap. The opposing unit attacks; **Reset matchup** reloads the same setup and seed. No save or replay for the range. |
| Capture & Extract | **Stock FoC → Kuat (land) → Settings → Capture & Extract**. Move infantry onto the neutral data core, then bring the carrier back to your marked extraction zone. A dead carrier drops it and a contested pickup waits. The other side can retrieve it; deliver within five minutes. Base destruction doesn't decide victory. No saves. |
| Workshop Conflict Inspector | **Workshop → My playset → Inspect file conflicts**. The inspector shows the winning item for each shared canonical path, including archived entries and masked paths. Reorder and inspect again to compare. It does not activate a profile, predict XML semantics, or prove the mods work together. The result lists up to 200 paths. |

## Focused checks

- `EW_CHECK_OPERATIONS=1 node tools/check-universal-vessel-window.cjs` — mounted stock FoC Equal Footing, disposable Atzerri fixture: yard stall surfaced; waiting job moved with no progress change to the active one; live intel and snapshot stamp; native arrivals one tick apart.
- `node tools/check-space-showcase.cjs --hardpoint-priority --checkout` — stock FoC Abregado Rae; a visible Calamari cruiser hull pick routes two ship orders to its engines.
- `node tools/check-modern-skirmish.cjs --checkout extract practice` — stock FoC Kuat and Abregado Rae; terrain preview found a route; core pickup → death drop → recovery → objective victory; selected practice ships and seed survive reset and damage does not.
- `node tools/check-space-showcase.cjs --loss-breakdown --checkout` exercises native damage capture; `EW_CHECK_BATTLE_REVIEW=loss node tools/check-universal-space-commands.cjs --checkout foc` exercises the report with a fixture annotation on a real worker replay and jumps to tick 330 with fog intact.
- `node tools/check-workshop-exchange.cjs` — two synthetic Workshop items share a file; reversing order changes the inspector's winner; a real prepared stack serves the predicted file. Installed overhaul compatibility is not inferred from the fixture.
- `node tools/verify-nightly.mjs` — full Nightly gate. The existing Universal mount is not replaced or deployed by these checks.
