# Dantooine / Corellia reference intake — research notes (lead only)

Research sub-agent pass on the first unfinished stock land remaster candidates, 2026-11-30.
Scope: planet identity and map evidence only. **No reference image was visually inspected in
this pass** (the research model cannot read images). Nothing here is capture evidence or an
approval; the parent lead must open the boards below and pan/capture the mounted maps before
any release brief.

## Jobs

| Map | Job id | Scope | TED hash | State |
|---|---|---|---|---|
| `_MP_LAND_DANTOOINE.TED` | `5405ae26b9d75d50938c7d4a39aa950fd85785dc826e2d82b6bdd399422f8fd4` | Stock FOC | `f829c8c9ea…44300` | `unreviewed`, prep `needs-inspection` |
| `_MP_LAND_CORELLIA.TED` | `c7575deb71f8f1b39036d3a6a53dbbf50f65eb3871fa5db6f06ea6aecacdd6f2` | Stock FOC | `70fe361a9b…ca11e7` | `unreviewed`, prep `needs-inspection` |

Workshop-order duplicates of the same TED paths exist (jobs `216d87b6…` scope 3387971722,
`2289f74e…` scope 1770851727); they are separate bindings of the same art and inherit this
research. A `plan --scope all` run today reports 3035 jobs / 2231 distinct painted pairs with
these two families still unreviewed (queue sample hashes match the TED hashes above).

## First-party canonical text (starwars.com Databank, quoted via the cached intake reports)

- **Dantooine** (`https://www.starwars.com/databank/dantooine`): "an Outer Rim world, filled
  with lush forests and green landscapes"; first Rebel base site. Intake metadata signals:
  ground = "landscapes" (strong), "world", "forests" (weak); foliage = "forests", "lush",
  "green" (strong).
- **Corellia** (`https://www.starwars.com/databank/corellia`): "an ancient world in the
  galactic Core… massive shipyards… now a faded industrial planet exploited by the Empire to
  build TIE fighters and Star Destroyers." Ground metadata signal is weak ("world", "planet")
  and there is **no foliage signal at all** in the intake. Soleonis-era imagery dominates the
  official page (news source used: "Unmasking the Hounds of Corellia on The Star Wars Show").

## Cached place-first candidates (downloaded, NOT inspected by this agent)

Dantooine — 2 images, from the official Databank only
(`…\references\planets\dantooine\images\`):
1. `6233c1bf…faa0.jpg` — `https://lumiere-a.akamaihd.net/v1/images/image_4edae237.jpeg` (2892×1627, record image)
2. `6b5a3ca8…ca20.jpg` — `https://lumiere-a.akamaihd.net/v1/images/dantooine_f1c04676.jpeg` (1560×918, databank hero)

Corellia — 3 images, Databank + one news article
(`…\references\planets\corellia\images\`):
1. `63698440…98cf.jpg` — `corellia-main_b70b23a7.jpeg` (1280×712)
2. `c5ecef78…160e.jpg` — `corellia-main_621fbca8.jpeg` (1280×542)
3. `0745d2ac…d503.jpg` — `5b21778dc40db40001d4c3fb-image_f011be68.jpeg` (1536×864, Star Wars Show news)

Both cached intakes self-report **status "partial"** with warnings: "Ground is missing: no
downloaded candidate carries a ground signal. Do not decide ground from this intake alone"
and the same for foliage. The `place-candidates.json` "Earth analogue" entries (NPS/BLM
badlands, Kasha-Katuwe, Death Valley, glaciers, Antarctica/Mawson) are the tool's **generic
default analogue pool, identical for both planets** — glaciers/Antarctica are irrelevant to
both; do not count them toward the ten-image gate or as planet identity.

## Map evidence from the local scout packets (text fields, reliable)

Dantooine (prep `run-aTnxMx`): 6200×6200 span, pivot margins 400/380, edge heights
−128.7…+136.1 with **0 holes, 144 wet rim cells** — the board has standing water at the rim
(cattails `W_Temp_Cattail` ×27 and `W_Waterfallspray_top` ×9 in inventory corroborate
streams/ponds). Dominant paint: temperate green grounds (`W_TempGrnd01/06/07/12`) and
green-tinted rock (`W_TempRockGrn00`, 16.4k vertices slot 4; `W_EndrRock01` 5.2k slot 3).
Landmark identity: **ancient ruins cluster** (`w_ruins00–03`, 16 instances around
x≈1350–2460, y≈2250–3330) plus a pirate base (`NB_PirateBase_Sml` ×2) and scattered crates —
this is the recognizable Jedi-ruin clearing the remaster must keep legible. Foliage is sparse
in props (7 deciduous `W_Tree_Dec_00_HI`) — the green character comes from painted ground and
ground-cover clusters (`W_GrndCvr_*`), not a forest of tree props. Skies: `Dantooine_Morning`
(EVENING_DESERT_SKY!) plus generic clear/rain — note the authored morning uses a *desert* sky,
worth checking against the canon green identity. 21 stock photos captured, uninspected.
Foot cover: 36 + 30 perimeter objects, no sites.

Corellia (prep `run-ND7WQQ`): 6200×6200 span, margins 640/620, edge heights −50…+574.5 —
**a steep authored rim rising ~575 m**, 0 holes, 61 wet cells. Dominant paint: temperate sand
(`w_temperate_sand00`, 12.5k vertices), moss (`W_GrndMoss00`), pine/rock-green. Foliage props
are a real forest here: pines `W_TreePine01` ×215, evergreens ×213+243+13, swamp trees ×88,
swamp grass ×287+42, cattails ×77, cypress ×16 — a temperate/swamp mixed woodland. Built
identity: a **train yard / industrial district** — `W_UrbanTrainTunnel*` ×14, street lights,
walls, urban blocks, `W_UrbanPipes`, fuel pipes/cells, plus 4 `NV_Sandspeeder` wrecks.
Skies: Sunrise/Noon clear and rain, with clear Noon using **DAY_STORM_SKY** (a storm-lit
clear phase — re-check which phase the authored default is). 22 stock photos captured,
uninspected.

## Gap to the ten inspected place-first images per planet

- Dantooine: 2 candidates cached, 0 visually inspected → **10/10 uninspected; 8 additional
  distinct candidates still needed** beyond the current pair (both may prove to be crops of
  one scene).
- Corellia: 3 candidates cached, 0 visually inspected → **10/10 uninspected; 7 more needed**,
  and none of the three is likely to show natural ground or foliage (Databank hero +
  promotional news still). The intake's own warning: no ground signal, no foliage signal.

## Exactly what blocks a full release brief

1. **No image inspection possible in this pass.** This research model cannot render images;
   the cached boards (`references\planets\{dantooine,corellia}\board.html`) and the 21/22
   mounted stock photos in each prep evidence folder await the parent's eyes. Until a human
   or vision-capable agent inspects them, no ground/foliage decision may be written into
   `brief-draft.json` (both drafts are currently empty — correct).
2. **Dantooine reference depth below gate.** Two same-scene Databank images cannot evidence
   ground texture, growth forms, wide vs ground-height coverage, or outskirts treatment.
   Need ≥8 more distinct place-first sources (KOTOR-era Dantooine plain/ruin exteriors,
   official gallery/news pages, documented filming/physical analogues for lush-grass plains
   with ruin clearings).
3. **Corellia reference depth below gate.** Official first-party imagery of *exterior*
   Corellia (Coronet spaceport grounds, Coronet City outskirts, grass/scrub land, shipyard
   apron edges) is thin on starwars.com; the intake found no nature imagery at all. Need ≥7
   more place-first images; the industrial train-yard identity of the stock map is *better*
   evidenced by the map's own props than by any official image found so far.
4. **Sky/identity contradictions to resolve by inspection**: Dantooine's authored
   `Dantooine_Morning` uses a desert sky; Corellia's clear noon uses a storm sky. Decide
   whether these are intentional art direction to preserve or authored-placeholder to
   document, only after looking at the mounted board.
5. **Poly Haven donor matching not started** — the packets' flat-scan libraries are the
   generic shared pool (Tatooine/Geonosis/Hoth/Naboo/Yavin/Endor/Utapau families); no
   temperate-grass or mossy-sand donor family has been trialed for either map. A gap in the
   donor families blocks the remaster per workbench rules.
6. Nothing in this pass touched game mounts, Steam, TEDs, slot assignments, or images;
   Xerj discovery was attempted but abandoned within the time budget (grep/read used instead).

**Shortlist for the lead:** inspect both cached boards first (5 images, ~2 min), then
pan/capture the two mounted stock boards against the ruins/waterfall clearing (Dantooine) and
train-yard rim (Corellia), and expand each planet's reference search to reach ten inspected
place-first images before writing decisions into the two `brief-draft.json` files.
