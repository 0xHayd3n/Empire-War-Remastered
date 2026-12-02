# Whole-map remaster rollout

**Goal:** cover both stock editions and each installed Workshop playset without flattening their visual identities. Ship reviewed terrain, scenery, shorelines and horizons together. Reuse the art and tools where appropriate, not another map’s approval. Preserve authored layout, collision, paths, deployment, weather, and mod overrides. [Map remaster workbench](map-remaster-workbench.md) owns the per-map release gate.

## Coverage snapshot

The local scan found **5,569 map/mount combinations**: 3,035 land and 2,534 space. This is not a count of unique maps or completed remasters. The scan covers 2 stock editions, 6 installed primaries and 2 explicit Workshop orders. Four installed add-ons are outside the scanned orders; identify their valid parents or saved playsets before planning them. Do not generate dependency combinations or count uninstalled mods as covered.

| Stock land | Total in catalog | Existing bindings | Remaining | Remaining with ordinary Instant Battle headers |
| --- | ---: | ---: | ---: | ---: |
| Empire at War | 85 | 1 | 84 | 14 |
| Forces of Corruption | 135 | 7 | 128 | 17 |

The remaining 181 stock land rows need their real mission/custom launch route rather than an Instant Battle substitute. Existing bindings are Endor in both editions and six FoC landscapes. Preflight identified 24 drawn-slot missing-asset findings across all installed scopes; affected jobs keep their original look pending investigation. Space rows are tracked but follow their own scenery workflow, not a land material recipe.

```sh
node tools/map-remaster.mjs catalog --scope all
node tools/map-remaster.mjs plan --scope all
node tools/map-remaster.mjs coverage --catalog <printed-catalog.json> --plan <printed-plan.json>
node tools/map-remaster.mjs preflight --plan <printed-plan.json>
```

`coverage` joins exact map paths and ordered mount identities, lists each map's launch route and tracks existing source bindings separately from the backlog. The report goes to OS temp. It does not approve or make a mod binding. `existing-binding` is not a new technical, visual, or playability verdict. For a new promotion keep the exact matrix, audition, route and both verdicts together; a passing technical matrix with art or route `rework` stays on the previous binding. Rebuild the catalog and plan together after install or order changes.

## Reuse a relationship, not a look

Add `--cohort tools/remaster/cohorts/land-pilots.json` to the same `coverage` command for a **research-only** shortlist. Every case needs an exact planned job, a distinct receipt and a next check. Mark it `retained` (keep the previous binding) or `blocked` (evidence or mount stopped the check). Classify the reason as `reference`, `donor-license`, `unsupported-mount`, `playability`, `visual`, `technical` or `other`. An unchanged inventory row is not an acceptance. Rank by player impact first, then uncertainty, then shared renderer or material risk (each 1–3; 3 is high). These are review priorities, not computed quality scores.

| Cue | Representative: Dantooine, FoC stock | Exception: Geonosis, FoC stock |
| --- | --- | --- |
| Reusable material and scale | Slot 28 uses the native 2K `fan-gravel` cook (`dry_ground_rocks`, 4 m repeat) in worn ground beside turf and 2 m loam. Keep the bare muster distinct. | Slot 2 uses the same cooked color/surface hashes and 4 m repeat as angular lag below the scarp, against 2.48 m fine alluvium. More gravel in the toe trial did not separate it from the wash. |
| What not to transfer | Don't spread gravel across the pasture or use the dry-basin treatment to hide an unresolved grass streak. | Don't import rooted turf, shrubs, wet reflections, or Dantooine's warm shoulder palette. Keep stock's clear rubble edge and the quieter ground under deployed troops. |
| Exact private evidence | `run-dB09sa`: two rainy WebGL capture writes failed; existing default stays. Art remains `rework`. | `run-FYaTZJ`: technical matrix passed, visual `rework`, route not accepted. Opt-in stays. |

The useful relationship is **coarser exposed material beside a quieter, legible route**. Repeat size here means the pinned donor scale visible in the mounted comparison, not a universal scale recommendation or a pass on the transition. Endor's woodland depth is a separate target; compare it with the two pilots to catch a repeated palette, not to match their colors. The earlier Corellia comparison below is a separate intake pair, not a third accepted biome.

**Changed-path probes.** Use the nearest inspected scene pair as a positive/negative control before reopening a cohort. For terrain weights or projection, compare the two scarp/ruin pans and controls at low and command heights; inspect the original, bound and flattened-relief states before blaming the texture. For painted grass, use Dantooine's combined/grass-off/neutral patch and muster; Geonosis only needs a barren control if a shared path could allocate plants. For atmosphere, pair the actual authored sky with shipping look on both directions where haze threatens the route; add wet bank or dry rim only if affected. Don't turn an unresolved streak, diagnostic warning, or pixel diff into proof. Reopen only the changed look or shared dependency's affected bindings. Full promotion gates for the exact mount still apply.

**Triage order.** Start with the representative's existing worst view and one exception. Skip scans that can't answer the current question, such as grass density on a dry barren board or water reflection on dry rim. Reuse the matched diagnostic stills instead of repeating a stock-only tour. Keep independent visual, playability and technical decisions; no runtime setting or gate is demoted by this triage.

## First stock cohort: temperate ground, different landscapes

**Dantooine Uprising (FoC)** leads; **Corellian Countdown (FoC)** is the contrasting case. Both maps share five painted material pairs, so grass/dirt/rock research can be reused, but their mounted screenshots justify different scenery. The prep packets passed preflight. Captured original squad, command, surface and shore views through Universal on WebGPU and WebGL. Dantooine's EAW variant was also mounted through the EAW edition route; it needs its own recipe and sign-off.

| Map | Mounted observations to preserve | First art question |
| --- | --- | --- |
| Dantooine | Broad red-brown foreground under warm morning light; scattered rock and ground cover, wet rim, authored ruins and pirate base. | Can shorter grass, exposed earth and separated rocky rises keep the ruin and crossing legible without turning the field into a dense forest? Check the same soil in clear and rain. |
| Corellia | Steep tan rock faces, patches of grit/moss, conifer clusters, a wet rim and the train infrastructure. | Can the industrial approach read as built ground while banks and open routes remain natural? Inspect the train-yard edge and a different forested slope. |

Use the [SWTOR composition study](swtor-environment-observations.md) on both pilots. For Dantooine, frame the ruin crossing with broad grassy shoulders and a lower distant ridge; keep the muster ground open as the comparison. For Corellia, use the built-to-natural boundary along the rail edge and compare it with the forested slope. These are testable compositions, not imported MMO layouts.

The [Dantooine Databank](https://www.starwars.com/databank/dantooine) supports the green landscape but its inspected images were interior and orbit, not ground evidence. The [Corellia Databank](https://www.starwars.com/databank/corellia) dock and skyline support only the built exterior. Corellia’s natural slopes still need their own reference set.

**Dantooine state: default-on for the exact stock FoC skirmish on `nightly`.** The [FoC brief](../tools/remaster/directions/5405ae26b9d75d50938c7d4a39aa950fd85785dc826e2d82b6bdd399422f8fd4.json) has ten inspected exterior and physical-analogue views. The [SWTOR farmstead exterior](https://www.swtor.com/info/news/article/20190604) is the main composition anchor. The remaster uses native 2K [terrain scans and rooted grass](../public/art/dantooine-ground/SOURCES.md), eight broadleaf anchors in small groups on soil, a wet-rim extension and [distinct finishes for the original boulders and masonry](../public/art/dantooine-scenery/SOURCES.md): 521 rock clusters and 16 ruin placements. No added procedural stones, gameplay-terrain edits, or prop relocation. Select **Dantooine Uprising** from the FoC Instant Battle picker, or compare `#dantooine-remaster` and `#dantooine-original` on the checkout-backed Universal host. The EAW, story/TED and Workshop variants are separate jobs and remain unchanged.

| Area and reference cue | Mounted verdict |
| --- | --- |
| Ruin approach: worn way running past a landmark under an exposed rock face | **Match** for the route/landmark relationship. Stock ridges are steeper and more fragmented; **adapted** by connecting the exposed material along the existing slope rather than rebuilding the landform. |
| Ruin approach: a continuous low pasture framing the route, with taller silhouettes behind it | **Reworked; look review pending.** Shorter curved blades have shaded bases and drier tips. The same emitted root field governs where turf can remain; unplanted ground reads as loam. The added saplings form pairs on soil benches beside the pasture, with exposed rock and the crossing left open. |
| Southern muster: broad foreground-to-ridge layering, with a quiet open field distinct from planted margins | **Preserved** the compacted dirt under the starting Stormtroopers and left their open deployment unplanted. The old blend weights remain exact in the pinned dirt control; the new loam and generated grass begin outside it. |
| East inlet comparison: mixed grasses and reeds give way to wet sediment without moving the shoreline | **Match** for the material and planting transition; keep the authored shallows and timing. |

The revised planting remains on the exact default-on FoC binding. Use the [grass material and blade coverage review](map-remaster-workbench.md#painted-grass-zones-and-generated-blades) and the mounted original/remaster/restored comparison to judge the new look separately from renderer checks. The RTS terrain retains the authored steeper ridge breaks and a wider usable crossing than the farmstead in the reference. Future remasters follow the [default-on release gate](map-remaster-workbench.md#default-on-release), not a blanket substitution on stock or mod maps.

**Corellia state: scouting and reference intake.** Its brief has not met the reference gate. Complete it and review the wooded slopes and rail-yard edge separately; don't copy Dantooine's planting or approval.

```sh
BASE_URL=http://127.0.0.1:8810/ node tools/map-remaster.mjs prep --job 5405ae26b9d75d50938c7d4a39aa950fd85785dc826e2d82b6bdd399422f8fd4
BASE_URL=http://127.0.0.1:8810/ node tools/map-remaster.mjs prep --job c7575deb71f8f1b39036d3a6a53dbbf50f65eb3871fa5db6f06ea6aecacdd6f2
```

Use the launcher port serving the current Nightly checkout. If a cached job is absent or changed, regenerate with `plan --scope foc --match DANTOOINE` or `--match CORELLIA`; use the `_MP_LAND_…` job, not a story map with the same planet name. Captures and external reference bytes stay private.
