# Map remaster quality workflow — implementation plan

> **For implementers:** This is a plan, not authorization to execute or promote a map. Once implementation is approved, work through the checkboxes in dependency order. Use a failing fixture before a behavior change, the smallest passing implementation, then the mounted control for any visible claim. Mark each milestone `passed`, `blocked`, or `not run` with the actual evidence. An offline fixture is not a mounted pass.

**Goal:** Turn all 170 audit ideas into a workflow that catches why a remaster looks wrong, makes the fix cheap to audition, and verifies that the result is better at real RTS camera heights without sacrificing identity, readability, compatibility, or performance.

**First deliverable the user can try:** One fresh, private Dantooine audition showing the ruin crossing and southern muster in the same mounted battle. It includes the stock, isolated and composed views and a short pan. If it cannot run, give the failed stage and private receipt path. Do not call an archived board a successful audition. Grass analysis and the badlands pilot follow; a new editor, renderer rewrite and rollout can wait.

**Architecture:** Extend the existing `plan → preflight → prep → brief → audition → verify → visual verdict → bind` path. Keep the [workbench](../../map-remaster-workbench.md) and [map-remaster skill](../../../.agents/skills/map-remaster/SKILL.md) as the workflow entry points. Reuse the same capture routes, custody of reference pins, scene review and release receipts. Add only the fields or adapters a task needs; no separate app, database, scoring engine, or duplicate map CLI. Keep all new diagnostic modes out of normal gameplay.

**Stack:** Node ESM/CJS, `node:test`, the existing Playwright mounted checkers, private local HTML/PNG evidence, and versioned JSON ledgers. Runtime rendering work, when justified, uses the existing WebGPU/WebGL terrain and scenery paths. All commands run from the Universal Nightly root. Shell examples use Git Bash.

## Implementation rules

- **Every new/reopened land binding:** identity and reference fit; stock keep list; signature area and open control; mounted playability; exact input evidence; visual verdict before default-on promotion. Use a third view only when the largest risk is not visible in the two base areas.
- **Apply branches by evidence.** Grass, prominent rock, dense foliage, buildings, water, ice/lava, phase changes, heavy reflections, and mission/Workshop differences trigger their own checks. An absent feature needs a reason and control, not a dummy screenshot. Automation flags where to look; it never judges the art.
- **Preserve:** edition and load order, installed assets, TED, collision, pathing, fog, cover, placement with gameplay semantics, forecast/clock, saves and multiplayer behavior. Stay render-only. Preserve stock and the last reviewed binding while auditioning changes. Never assume a shared donor transfers approval.
- **Keep evidence private.** Reference pixels, mounted frames, video and unredacted local paths stay in the OS-temp workbench area. Check in tools, small synthetic fixtures, allowable source links/hashes, and concise decisions. No new dependency or service unless separately justified and approved.
- **Work in slices.** Pin the actual ports/mount and the exact recipe in use. Use `http://127.0.0.1:8590/` mounted Universal (or its explicitly registered test host), not direct `play.html`. Preserve unrelated worktree changes. One writer for shared checker/contract files; parallelize only separate branches after a stable base. No deploy, default change, publishing, or commit is implied by this plan.

## Delivery order and gates

| Milestone | Do after | Exit evidence |
|---|---|---|
| A. Recover the mounted audition | None | Fresh two-area Dantooine board, or exact stage/unit of failure; cold reveal gate unchanged. |
| B. Make art choices explicit | A started; offline work can proceed if A is blocked | Cue-to-area plan, keep list, risk tags and a stock survey that choose the right next review. |
| C. Add decision-making controls | B; A must pass for mounted claims | Same-frame material/grass/landform isolation, atmosphere comparison and a playable route. |
| D. Build applicable biome review branches | B; relevant C controls when claiming visual results | A small fixture and a meaningful mounted case per applicable branch, not one massive test set. |
| E. Compare the two pilot maps | A–D for the risks actually present | An opt-in pasture candidate and an opt-in barren candidate with observed wins and unresolved issues. |
| F. Verify and make sign-off enforceable | C and E | Current-build visual, technical and playability verdicts; stale, blocked or partial evidence cannot promote. |
| G. Roll out cautiously | F | Repeatable controls on a representative and an exception; measured savings or stated unknowns. |
| H. Evaluate bigger bets | After the narrow dependency of each probe | Measured prototype result and an `adopt / defer / reject` decision for each. No prototype is a release prerequisite. |

## A. Recover the mounted audition

### Task 1: Trace and repair the first broken stage [idea 31]

**Status: passed for mounted audition.** Port 8590 reproduced `preview-route` (older host opened the title instead of forwarding Dantooine). The isolated checkout-backed host passed fresh WebGPU `run-L49zr8` and WebGL `run-CDJCyL`: correct first visible battlefield, four cameras, 28 pinned images per backend, exact rollback. The checker now rejects a blank landform panel; neutral capture keeps the actual terrain draw. No game code or binding changed. This is not the release matrix or an art verdict.

**Files:** `tools/remaster/audition.mjs`, `tools/check-yavin-remaster.cjs`, `tools/remaster/first-battlefield.cjs`; create `tools/remaster/test-audition-launch.mjs` if no existing check can carry the stage fixtures. Modify the mounted host or game only if the first failing stage proves it is the cause; follow the relevant workflow for that change.

- [x] **Baseline.** Capture checkout and mounted recipe identity, last manifest phase, selected backend/tier, and existing release flags. Reproduce against the exact FoC job. The last known result on WebGPU and WebGL was `Loading interface`; it is a symptom, not a diagnosis.

```sh
DANT=5405ae26b9d75d50938c7d4a39aa950fd85785dc826e2d82b6bdd399422f8fd4
node tools/map-remaster.mjs preflight --job "$DANT"
node tools/map-remaster.mjs audition --job "$DANT" --scene tools/remaster/scenes/dantooine.json --backend webgpu
```

- [x] **Red.** Add fixtures for a missing host/frame, wrong mount/build, stalled interface, delayed donor load, missing reveal and capture failure. Each must produce a distinct blocked stage. An opted-in stock/rejected reveal must not count as a ready candidate.
- [x] **Green.** Record completed stages and last observed private diagnostic in order: host reachable → interface mounted → map identified → binding ready → captured. Keep `firstBattlefield` as its own independently recorded event. An iteration may diagnose a ready scene later only as iteration evidence; release must still reject a missing/wrong reveal. Use bounded stage timeouts, not unconditional sleeps or fallback screenshots.
- [x] **Mounted green.** Find the first broken dependency and fix or hand back the precise blocker. Run Dantooine on WebGPU and WebGL. Confirm the four named cameras (`ruin-squad`, `ruin-crossing`, `squad`, `command`), pinned references, actual shader/tier, and on/off/restored image sets. Save one board path and the report path. If only one backend works, label the other blocked; neither partial report can enter release verification.
- [x] **Check.** `REMASTER_LOOK_SELFTEST=1 node tools/check-yavin-remaster.cjs`; run the new fixture. Where cold-reveal logic changed, run `node tools/check-remaster-reveal.cjs dantooine remaster` and its original/fallback controls through mounted Universal. No later frame can repair a failed reveal receipt.

## B. Make art choices explicit

### Task 2: Capture the art direction and reference decisions [ideas 1–20]

**Status: passed.** Fresh Dantooine WebGPU audition `run-RNifif` shows three cue-to-camera decisions across both areas, the rejected apron example and an expandable full cached reference. Browser readback and exact rollback passed. Fixtures reject unsupported features, unpinned cues, negative targets and unresolved counterpoints; verification cannot proceed with a defining cue still in research. No art or binding changed.

**Files:** `tools/remaster/reference-worklist.mjs`, `tools/remaster/place-evidence.mjs`, `tools/remaster/scene-review.mjs`, `tools/remaster/prep.mjs`, `docs/map-remaster-workbench.md`. Reuse existing job/brief IDs and image hashes; do not fork the photo ledger.

- [x] **Red.** Add fixtures for a strong scenic board with no evidence for the targeted transition, a conflicting reference pair, an unpinned crop and a negative example mistakenly used as a target. None can silently resolve the relevant cue.
- [x] **Green.** Give each draft an identity sentence, three defining cues, stock keep list, do-not-add list, governing setting and feature-specific source authority, target contrasts, credible climate range, adaptation budget, stop rule, and non-negotiable tradeoff. A decision row should join `observed cue → inference/confidence → accepted or rejected treatment → region → camera → acceptance check`.
- [x] **Reference branch.** Record open research questions, scale anchors and grading/optical caveats. Cover wide/mid/close roles; don't infer area share from a close crop. Mark disagreement and uncertainty; choose which setting each cue applies to or retain an evidenced original. Add a negative anchor role and show context: full cached image on demand plus source, cropped annotation beside mounted views. Keep the existing inspected-places depth and source/license distinction.
- [x] **Check.** `node --test tools/remaster/test-scene-review.mjs`; `node tools/remaster/test-prep.mjs`; run the place-evidence test. The author can trace each Dantooine cue to a real target or evidenced rejection without opening an unrelated gallery.

### Task 3: Survey the real play space before dressing it [ideas 21–30]

**Status: passed for stock prep.** Fresh mounted Dantooine `run-tDrJs2` and Geonosis `run-IapKN5` each produced an interactive overlay from its original stock receipt. Dantooine separates the ruin approach from the bare muster and identifies water; Geonosis shows the scarp, dry wash and haze review without water or planting branches. Read-only preflight, CLI redraw, browser controls and the remaster tests passed. Route marks are review proposals; actual routes and popularity were not measured.

**Files:** `tools/remaster/scout-inventory.cjs`, `tools/remaster/prep.mjs`, `tools/remaster/preflight.mjs`, `tools/remaster/coverage.mjs`; extend the prep tests. Use one existing top-down capture/export where possible.

- [x] **Red.** A chart fixture must distinguish live ground, render-only skirt, dynamic building paint, intentionally bare deployment, and visible material misuse. A sample with no water must not schedule shore or reflection checks.
- [x] **Green.** Add an annotated top-down survey with authored routes, sites, spawns, landmarks/props, paint footprints, shore/rim and simulation-owned constraints. Mark common player cameras, the opposite approach, keep-clear ground, awkward transitions and the weakest view. Correlate material-role/prop decisions with play evidence rather than filenames. Treat actual camera/use frequency as unknown unless observed or collected with consent.
- [x] **Route branches.** Let prep suggest reasoned risk tags; let the author retain, add or clear each with evidence. `grass`, `landform`, `woodland`, `built`, `liquid`, `ice/lava`, `horizon`, `weather`, `mission`, `workshop` and `perf` are branch selectors, not quality scores. Distinguish measured, inspected and unknown values in the worksheet.
- [x] **Check.** `node tools/remaster/test-prep.mjs`; `node tools/test-map-remaster-preflight.mjs`. The Dantooine survey marks the crossing and empty muster separately; the Geonosis survey selects rock/wash/haze without requiring a planting pass.

## C. Add controls that point to a fix

### Task 4: Make scene decisions fast and reversible [ideas 32–40]

**Status: passed for the reversible material experiment.** WebGPU `run-MTc7ec` compared stock, the bound prior candidate, and a capture-only exposed-loam alternative. Both ruin views changed; both muster views and all measured restores had zero differing pixels. The choice note rejects exposed loam for weakening the pasture margin and carries the bound candidate forward only as a control, not as visual approval. `run-KYpWn9` tested the one-camera path and could not record a choice. Foliage and sky still use the existing isolation controls; neither the game recipe nor the release setting changed.

**Files:** `tools/remaster/audition.mjs`, `tools/remaster/scene-review.mjs`, `tools/remaster/decisions.mjs`, `tools/remaster/mounted-scene-audition.cjs`, `tools/remaster/verify.mjs`.

- [x] **Red.** An audition receipt must fail a release-only input check. A comparison across incompatible weather, pose, zoom, backend or mount must be labeled unmatched, not treated as proof of a change.
- [x] **Green.** Add a single question to the board; compare stock, previous bound candidate, and one or two materially different opt-in treatments. Pin what changed. Allow an isolated material/placement/sky variant for diagnosis and a composed read after selection. Reuse incremental cooks and recapture only affected cameras during iteration. Don't mutate an approved recipe or overwrite an earlier receipt.
- [x] **Record the choice.** Save the rejected treatment and what it failed to achieve, what retained stock does better, and what would reopen the choice. Finish one signature scene slice before scaling a recipe. Start the full matrix only after this artist-facing decision; test that partial formats (`partial-look`, `scene-audition`) cannot satisfy `fit`/release.
- [x] **Check.** Compare two treatments on the ruin crossing and the unchanged open control; give the exact board showing the choice. Tests: checker self-test plus `node --test tools/remaster/test-scene-review.mjs tools/remaster/test-release-review.mjs`.

### Task 5: Render the masks and sources that explain visible defects [ideas 131–140]

**Status: core diagnostics passed.** Dantooine WebGPU `run-3fo6rv` produced four pinned readbacks, all with zero changed pixels after diagnostics and stock restoration. The ruin crossing flagged comparable material weights and a high projection ratio; the muster command view also flagged comparable weights. These are inspection leads. The local board has native-resolution links, matched grass crops, a quiet muster control, and prompts for other defect types. It does not claim a complete good/bad image library or infer periodicity from arbitrary gameplay pixels; mount terrain-only repeat detection under Task 8. No runtime sampler or art changed.

**Files:** `tools/remaster/mounted-scene-audition.cjs`, `tools/remaster/ground-evidence.cjs`, `tools/remaster/mounted-ground-zones.cjs`, `tools/remaster/scene-review.mjs`, `tools/remaster/fit.mjs`; add `tools/remaster/test-scene-diagnostics.mjs`. Change a common sampler/shader only after a rendered control isolates it.

- [x] **Red.** Use small synthetic controls: over-blended material patch, periodic versus aperiodic field, stretched projection, floating root and uncovered seam. Detect/label the applicable defect without flagging intentionally aligned paving. Also fail incompatible shot metadata, an invisible proxy, and a stale/blank approval using the nearest existing fixture.
- [x] **Green.** Expose rendered material ID/blend coverage, plant eligibility/root/exclusion, camera coverage and slope/edge views as capture-only toggles. Read actual composed data, not intended ledger weights. Record camera/time/phase/backend/tier and diagnostic state on each frame. Restore the state and verify clean pixels and simulation guards after use.
- [x] **Review board.** Add side-by-side frames with native-resolution links, a dependency-to-view map and private gallery starter pairs. Dantooine grass isolation, neutral form and the open control are mounted; collect more matched good/bad pairs as the relevant maps are reviewed. Do not label a prompt as verified evidence.
- [x] **Check.** `node --test tools/remaster/test-scene-diagnostics.mjs tools/remaster/test-scene-review.mjs`. Each warning names a mounted view and a diagnostic layer. An intentionally uniform control and fewer changed pixels are not automatically failures. No global likeness or beauty score.

### Task 6: Make a short RTS route part of the review [ideas 111–120]

**Status: core route passed.** Dantooine WebGPU `run-NdIuBQ` and Geonosis WebGPU `run-xyy7qj` each recorded 16 matched frame pairs, including approach, reverse and return. A real move order moved the watched squad 314 and 320 world units respectively. The selector and both poses, board guards and replay controls were checked. The camera visits the landmark separately; troop passage through its entire approach was not shown. Dense combat, a second independent reviewer and non-stock/other renderer or weather routes remain unverified. No runtime art or binding changed.

**Files:** `tools/check-yavin-remaster.cjs`, `tools/remaster/audition.mjs`, `tools/remaster/verify.mjs`, `tools/remaster/scene-review.mjs`; reuse the [battle scenario lab](../../../.agents/skills/battle-scenario-lab/SKILL.md) for repeatable approaches and the [performance baseline workflow](../../../.agents/skills/performance-visual-baselines/SKILL.md) for capture discipline.

- [x] **Red.** Reject a route receipt with only fixed stills, a hidden HUD, mismatched unit or phase, or a mission identifier replaced by a skirmish ID. Use deliberately misleading terrain near a route in a fixture so a route reviewer has a concrete negative control.
- [x] **Green.** Pin first reveal, real movement order and camera checkpoints. Capture HUD-on squad scale and sparse terrain-detail controls from the same tick for each pair; approach, zoom, reverse and return. Keep the dense-fight control marked unobserved until one is mounted. Keep missions and other editions/Workshop separate.
- [x] **Playability review.** The board puts navigation prompts before the art question. Initial review: Dantooine's selected squad remains visible at command height, but the bare shoulder can blend into the crossing on the reverse view. Geonosis's spire remains recognizable in both directions, while the flats and slope are harder to separate in orange haze. Treat these as follow-up cues, not proven false paths. Board geometry, placements and per-pair poses were compared; an independent player review is still pending.
- [x] **Check.** Hand back a short matched pan or replay board and a read on the common approach in both pilot maps. Negative controls are only fixtures; do not ship misleading dress to prove a warning works.

## D. Build the applicable biome branches

Each branch starts with a fixture for its known failure and ends with one matched observable result. If a branch is unsupported, record that as blocked or feature-absent with evidence; don't start coding a bespoke per-map renderer to satisfy a checkbox.

### Task 7: Rework material selection, scale and placement [ideas 41–50]

**Status: mounted material review passed; palette follow-ups remain.** Clear-phase WebGPU: Dantooine `run-j0PenX` and Geonosis `run-4bnomA` each measured one anchored, approximately 20-world-unit mixed band on the coarse grid. Dantooine's worn crossing stays visible but the exposed ledge and ground patches separate less than in stock; Geonosis's fine foot-scale grain stays subordinate to boots, but the scarp and wash are closer in color. Both local palette comparisons flag reduced separation, including with texture relief flattened; this does not isolate the cause. Naboo `run-2lH6Ei` shows crisp aligned sett joints by the buildings and none in the wild-rock control: 802 authorized built vertices, zero unauthorized, 906 legacy vertices rerouted to natural. Naboo is a placement-only control: the broader isolation capture did not reproduce its foliage pixels on rollback. No boots-on-joint view, per-pixel mip selection, low tier, other weather phases or release matrix was verified. No donors, geometry, simulation or bindings changed.

**Files:** `tools/remaster/terrain-policy.mjs`, `tools/remaster/composition-audit.mjs`, `tools/remaster/mounted-composition.cjs`, `tools/remaster/fit.mjs`, `public/js/game/ground-composition.js` only where warranted, and the ground-material workbench sections.

- [x] **Red.** Fixtures reject unauthorized paving regardless of sharpness, flag weak palette separation and broadened blend, and accept the correctly aligned masonry control.
- [x] **Green.** `materials --job … --material-plan …` pairs the legend and area budgets with masked mounted weights and matched image controls. Compare authored light, shipping atmosphere, albedo, normal/roughness/height, uploaded mip chain, projection and coarse blend width. The side pan and Geonosis squad provide tilted-rock and boots-to-grain controls. Existing native 2K and donor-lock checks stay strict.
- [x] **Check.** Material variation, patch metrics, remaster-map tests and the three private browser boards passed. Natural transitions and a crisp aligned hardscape control were observed; stock surface separation was not fully retained in either sampled natural pair.

### Task 8: Diagnose and fix grass in a rendered field [ideas 51–60]

**Status: mounted diagnostics passed; original hex/grid cause `not isolated`.** Dantooine WebGPU `run-0wp4G9` (clear) and `run-Ca3CjS` (authored rain) compare the same 112-world-unit square beside the ruin at three yaws/zooms and a sparse muster control. The visible pasture is mixed substrate (33% grass donor weight in sampled natural cells); the field kept 4,207 roots at all three stops, switching from detail to silhouette. Neither the terrain, blade difference, nor combined sample crossed the six-direction or orthogonal warning threshold. Faint parallel streaks remain at command scale even in neutral terrain with the painted instances removed, so do not attribute the original pattern to grass placement or donor sampling. The capture includes terrain, lighting, props and non-target plants; it does not isolate the remaining streaks. Naboo `run-owJyDq` was a mounted aligned control (16 authorized cells in the patch). Dry and rain diagnostic rollback had zero changed pixels; Naboo had one. No runtime, shader, height, density, footprint, or release change was made. WebGL, other patches/phases and a verified reproduction of the original defect remain open.

**Files:** `tools/remaster/mounted-scene-audition.cjs`, `tools/remaster/scan-repeat.mjs` (keep offline probe distinct), `public/js/game/painted-grass.js`, `public/js/game/painted-grass-render.js`, `public/js/endor-tiles.js` only if isolated, grass fixtures and pilot scene plan.

- [x] **Red.** Rendered-grid fixtures cover six-direction and orthogonal repeats, irregular grain, intentional paving, low signal and insufficient coverage. The DDS probe remains separate.
- [x] **Green (diagnostics).** Compare real terrain with painted blades off, the neutral terrain pair, the full candidate and the restored frame. Read the actual mask, roots, slopes and material weights. Capture the worn shoulder under clear and authored rain, compare near, mid and command LOD, and score a frame-specific direction/offset only when supported. Do not tune height, density, footprint or habitat without an isolated defect.
- [x] **Check.** Both same-field mounted boards, the aligned control and the synthetic red/green fixtures passed. Original hex/grid pattern was not isolated; residual streaks and unmeasured cases are not a clean-grass sign-off.

### Task 9: Shape landforms before dressing them [ideas 61–70]

**Status: mounted shape review passed; authored geometry retained.** Dantooine WebGPU `run-3aekM3` and Geonosis `run-9EeK58` captured two oblique azimuths, a command view and a deployment contact control. Dantooine's abrupt shelf faces and short flat crests remain with texture and dressing suppressed; this is not something extra rocks can hide. On Geonosis the silhouette separates the low eroded terrain footings from the tall authored spire meshes, but the composed cliff-to-wash distinction is still soft. The selected cuts did not trigger a repeated profile, broad cap, or mesh-foot gap warning; the warnings do not certify art or the entire map. Both sampled paths/height receipts matched stock, all 16 sampled deployed infantry contacts stayed unchanged, and every compared restoration had zero changed pixels. No new shortcut was proposed or traversed, and the Utapau sinkhole, other renderers and weather phases were not run. No gameplay or render art changed.

**Files:** `tools/remaster/mounted-scene-audition.cjs`, `tools/remaster/scenes/`, `public/js/game/endor-relief.js` and `public/js/game/scenic-outskirts.js` only for supported render-only fixes; landform workbench branch.

- [x] **Red.** Geometry fixtures separate a broad flat cap, two repeated profiles, and a detached rock envelope; reject a claimed false shortcut, mutated play surface or shifted troop contact.
- [x] **Green.** Mounted crest–face–foot plans, height cuts, opposing computed lights and matched texture/dressing isolation for the pasture and barren pilots. Record fragment span, mesh contact samples and natural projection leads. Keep a fractured sinkhole as a separate rim-and-opening review; the height field cannot establish its aperture alone.
- [x] **Check.** Compared Dantooine and Geonosis in profile and command without changing authored surfaces or populating bare rock. Preserve the blocked slopes and legible approaches; any later visual correction needs the same controls plus evidence of an actual route wherever one is implied.

### Task 10: Match foliage ecology and continuity [ideas 71–80]

**Status: mounted ecology and zoom review passed; placement retained.** Clear WebGPU: Dantooine `run-zozE4S` shows one connected grass shoulder beside the ruin, an open deployment field with readable troops, and broken lower reed groups at the inlet. The three world windows held the same generated root sets from low through maximum and back; no sampled root failed location/contact. The sampled near/far broadleaf forms share one root and retain the upper mesh envelope; this does not establish alpha cover or cast-shadow continuity. Geonosis `run-T7qt0U` confirmed the complete pinned nonliving inventory, zero allocated/drawn foliage and no generated habitat group. Exact comparison-area restoration on both maps. No habitat policy, geometry, LOD code, release setting or live art changed. Yavin, other renderers/tier, and an isolated shadow pass were not run.

**Files:** `tools/remaster/foliage-audit.mjs`, `tools/remaster/mounted-retained-plants.cjs`, `tools/remaster/mounted-habitat-detail.cjs`, `public/js/game/habitat-scatter.js`, `public/js/game/scenery-lod.js` as needed; relevant foliage tests.

- [x] **Red.** Equal occupied cells distinguish isolated scatter from a connected clump with larger gaps. Reject roots on protected rock; flag thin overhead envelopes and shrinking proxies separately.
- [x] **Green.** Pin canopy, understory and ground-cover targets per habitat. The mounted board maps occupied and empty components, compares edge/interior bands, samples contact at exact roots and checks the same broadleaf anchor near and far. Shadow continuity is not inferred from the mesh, and the open control is not a density shortfall. Retain placement unless the evidence calls for thinning or infill.
- [x] **Check.** `node tools/test-habitat-scatter.mjs`, scoped remaster tests, and the two private browser boards passed. The sampled muster stayed open and Geonosis stayed barren. Shared canopy/understory paths were not changed, so a Yavin remount was not needed for this slice.

### Task 11: Integrate stock props and constructed ground [ideas 81–90]

**Status: stock assembly and changed-scenery fallback passed.** Dantooine WebGPU `run-JpgK8b` compared the ruin at low, short side-pan and command stops with an open muster control. The refinish preserved the stock geometry, retained material roles and measured contact; the approach remains worn soil, not paving. Naboo `run-KP4r1y` verified the registered `stone`/`wild-rock` pair: the stock dome/trim materials were retained, 63 built vs 332 natural cells were sampled at the court, and the wild control had no built cells. Map-wide: 802 authorized vertices, zero unauthorized, 906 legacy-painted vertices rerouted to natural. All final comparisons restored stock exactly in the sampled comparison area. Naboo's experimental low-oblique capture did not reproduce stock foliage/shadow pixels and is not verified. Separately, corrupting the browser response for `ruin-stone-surface.dds` produced `Changed scenery donor ruin-stone surface` and a complete stock first visible battlefield. No installed assets, runtime, placement, binding or release settings changed. Workshop, WebGL and wet conditions were not verified.

**Files:** `tools/remaster/terrain/` scenery ledgers, `public/js/game/stock-scenery-scan.js` only if needed, the existing bind and material receipt checks, and stock-scenery guidance in the workbench.

- [x] **Red.** Refuse unauthorized footprints, changed footing or silhouette, missing retained identity surfaces, and nonofficial or incomplete 2K provenance.
- [x] **Green.** `built --job … --built-plan …` pairs architecture references and assembly notes with mounted stock/candidate/restored frames, landmark bounds, material roles and actual footing samples. Separate original game surfaces, terrain donors and licensed scenery finishes. Bounds estimate review priority, not occlusion or player frequency.
- [x] **Check.** Dantooine's low/side/command ruin comparison and Naboo's court/wilderness controls passed. The existing browser-only changed-art case opened on stock at first reveal. Scoped remaster tests passed.

### Task 12: Treat sky and terrain as one pictured scene [ideas 91–100]

**Status: mounted atmosphere review passed, with a local Morning contrast lead.** Dantooine WebGPU `run-7H0YIA` captured authored/shipping/restored at squad, ruin and bank for Sunrise Clear, Sunrise Rain and Dantooine Morning. All nine paired cameras restored the authored comparison area exactly. The squad remains readable at sunrise in both phases; one Morning uniform-to-ground sample lost contrast under the shipping look while the overall formation remained legible. The bank keeps wet soil and visible water separate; this run does not isolate mirror reflectance. A separate live chronology reached authored rain, falling strength, then clear with residual wetness. Forecast/time were never overwritten; the built-in game speed advanced the long plateau and was restored before sampling the clearing. Dim conditions have a fixture but no mounted night witness in this slice. No shader, forecast, installed art, release or runtime settings changed. Tatooine dust was not remounted because no shared weather path changed.

**Files:** `tools/remaster/climate.mjs`, `tools/remaster/mounted-climate.cjs`, `tools/remaster/mounted-scene-audition.cjs`, workbench sky branch; `public/js/immersive-weather.js` only if a common render issue is proved.

- [x] **Red.** Reject a shifted phase. Fixture flags loss of relative material and unit separation and disproportionate wet highlights without imposing a minimum global exposure; the dim control remains valid.
- [x] **Green.** Mount the authored/shipping A/B at the same tick, terrain and camera in independent clear, rain and morning routes. Compare depth, silhouettes, visible reflection and local contrast rather than approving from metrics. Follow the real rain-to-clear transition separately; no forced phase or global tint correction.
- [x] **Check.** `node tools/remaster/test-climate.mjs`, remaster and immersive-weather tests, and all three private boards passed. Local readback is not release approval or a reason to alter shared weather.

### Task 13: Review water, shores, rims and distant scenery [ideas 101–110]

**Status: mounted shore and dry-rim controls passed.** Dantooine WebGPU `run-99K12A`: at the open bank and its reverse, toggling the sheet changed submerged samples without changing projected wet/dry bank points. The inlet primarily witnesses the wet margin, dry ground and plant roots, not the submerged bed. All three views observed a real reflection callback with water visible and none with it hidden; they do not verify reflected landmark pixels or LOD. Geonosis `run-oYOZYx`: no liquid sheet; zero exposed backdrop pixels in all 16 sampled rim bands and the northwest/southeast reverse bands. The hidden-perimeter control exposed 364,100 pixels; trimming the far strip changed none of the eight tested skyline bands. Orange haze still flattens some mid/far separation on Geonosis. Both boards kept bounds, height and passability unchanged and restored compared pixels exactly. No water, scenery, forecast, art or release setting changed. No wet Dantooine perimeter sweep, lava/ice capture or alternate renderer was run.

**Files:** `tools/remaster/surface-audit.mjs`, `tools/remaster/mounted-outskirts.cjs`, `tools/remaster/outskirts.mjs`, `public/js/game/liquid-sheet.js` or `scenic-outskirts.js` only when proved necessary; preserve walkable bounds.

- [x] **Red.** Distinguish a bed seam from a sheet-only seam; flag missing shore bands or a mirror submitted while hidden. Reject exposed/unmatched reverse rims and keep dry, liquid, lava and ice separate.
- [x] **Green.** Capture matched sheet/bed/restored from both open-bank directions; inspect surveyed depth, margin and plant layers at the inlet. Record actual liquid level, mirror submissions, shared far clip and potential landmark projections. Compare all Geonosis stops in two zoom bands with selected reverse views and a known exposed positive control.
- [x] **Check.** Both mounted boards, the focused fixtures and 72 remaster tests passed. No exposed backdrop or dry-bank spill was observed in the sampled controls. Visual depth and reflection identity remain review questions, not automated approval.

## E. Run two opt-in pilots

### Task 14: Dantooine Uprising — continuous pasture without closing the fight

**Files:** `tools/remaster/scenes/dantooine.json`, the exact Dantooine direction/terrain ledgers and scoped visual recipe if the treatment is approved for an opt-in build. No stock or live default change in this task.

- [x] **Capture baseline and competing treatments.** Compare the rooted short pasture shoulder, drier exposed loam, stock and the current binding at both heights. Use the pinned grass isolation, neutral summit, ground weights and authored clear-sunrise views. Review the HUD-on route separately and keep the stock muster open.
- [ ] **Accept the pilot only if:** pasture reads continuously where the reference calls for it at both heights; no visible hex/grid dominates an undisturbed field; rock reads as broken ledges with grounded runout; deployment stays recognizably open; the trail and ruin read in both directions. Note any remaining issue as `rework`; don't widen the scope by copying a farmstead or altering the authored terrain.
- [x] **Hand back:** existing scene JSON, private board and route report, one visible before/after improvement and one retained tradeoff. If capture is still blocked, retain the map and start only independent work.

**Status: comparison complete; art verdict `rework`.** Mounted WebGPU `run-5iMrG7` (additional turf only under dense existing grass beside the tread) and `run-o5pXNv` (exposed loam) each matched four cameras in `Sunrise_Clear`; both muster frames and every measured restore had zero changed pixels. The current binding makes the worn crossing beside the ruin easier to trace from above than stock's scattered bare patches. Extra turf strengthens the existing patch but does not carry the pasture through the low approach; dry loam loses the shoulder without making the path clearer. Stock's bare muster and readable formations remain the control. Ground weights and neutral summits (`run-NiyCH2`) plus the prior pinned grass isolation leave directional streaks and abrupt crests unresolved. The reverse route still loses shoulder-to-tread separation. `run-ypeJme` recorded 16 matched HUD-on pairs and a real squad moving about 314 world units out of the muster; the camera visits the ruin separately. Neither capture-only treatment was tested in motion or in rain, nor was a complete ruin traversal shown. Keep the existing binding for comparison, not promotion; no gameplay data, runtime art or default changed. Start verification only after the rework and a normal audition, not with these experiment receipts.

### Task 15: Marooned on Geonosis — structure and contrast on a barren map

**Files:** `tools/remaster/scenes/geonosis.json`, `geonosis-experiment.json`, `geonosis-atmosphere.json`, and the mounted checker. Use the exact Geonosis direction and terrain ledgers; reuse the tooling, not Dantooine's palette or decision.

- [x] **Capture baseline and competing treatments.** Compare broken benches and coarser foot debris against a fine wash, preserving a readable open battlefield. Compare authored and shipping atmosphere at the same phase with near surfaces visible; look from the scarp back toward the flats. No planting pass.
- [ ] **Accept the pilot only if:** ledges, fragment deposits and fine ground stay distinct in motion; dust supports depth without orange wash in the near field; the open route is clear; there is no generic distant ring, false blocker or gratuitous vegetation. Dantooine must not become less legible because a shared ground path changed.
- [x] **Hand back:** private board and route report, a stock win retained, and one example of a badlands-specific decision that would be wrong for Dantooine.

**Status: comparison complete; art verdict `rework`.** WebGPU `run-fPFdYr` is the four-view baseline audition; `run-yemALq` compared the bound view with a local scoured-crust-to-fan-gravel swap. Both signature views changed, the squad and eastern wash changed by zero pixels, and the restores matched. Added gravel did not make a clear toe-to-wash transition at command height. Stock gives the rock shoulder and rubble a clearer edge against the wash, while the current binding's calmer sediment makes the deployed formations easier to pick out. Keep both standards rather than copying stock texture noise. Keep Geonosis bare and use mineral grain to mark the toe; that would erase Dantooine's short pasture cue. Atmosphere `run-1diseE` matched authored, shipping and restored states in the naturally selected `Noon_Clear` at deployment, the scarp and its reverse. Shipping deepened the shadows without losing the squad, and increased one local near-surface display-distance sample, but both looks still compress the rock-to-wash contrast under warm haze. A first launch landed on a different sky than the requested label; the final tool records the actual supported clear environment rather than forcing it. The HUD-on route `run-WR15dv` has 16 matched pairs and a squad moving about 320 world units on the flats; the camera visits the scarp separately. Prior dry-rim and barren witnesses apply to the unchanged binding, not new art. No full scarp traversal, material alternative in motion, other atmospheric pairs or other backends were verified. Keep the binding as a baseline; no live art, forecast, terrain, planting or defaults changed.

## F. Verify and enforce review before promotion

### Task 16: Baseline performance and hardware behavior [ideas 121–130]

**Files:** `tools/remaster/{performance-review.mjs,mounted-performance.cjs,test-performance-review.mjs}`, the existing mounted checker and the workbench. Performance stays separate from `verify`.

- [x] **Red.** A benchmark fixture rejects incompatible hardware/backend/tier/scenario/timing. Report cold reveal, steady draws and remount/disposal separately so a throughput win can't hide a long launch or a frame spike.
- [ ] **Green.** Pin a common route and worst view, renderer/tier, visibility, simulation conditions and size. Report per-system cost when measurable and frame-time distribution/spikes under pan, zoom, weather, reflection and combat. Rehearse repeated battle mounts/disposal and relevant renderer swaps. Compare scene identity, route/readability cues, ground contrast and proxy transitions at full and 512-tier; simplify expensive representation or invisible work before removing whole layers. Set provisional budgets from measured baselines before accepting a treatment; report unsupported metrics as unknown.
- [x] **Check.** Matched stock/candidate mounted draws and visuals on WebGPU 2K, WebGL 2K and WebGL 512 for both pilots. Added worst-view guidance; no tier received release approval.

**Status: mounted render baseline complete; live-play stress coverage remains open.** Dantooine `run-eoVJM4` (full tiers), `run-sQXE2F` (512; rerun after fixing the report folder), `run-7BDg5v` (authored rain WebGPU); Geonosis `run-BYVc8c`. The same frozen deployed battle tick feeds 120 measured draws per side in a named worst-view hold and a pan/zoom/reverse route. First visible battle, disposal and same-context reload are recorded separately. On this device Dantooine WebGPU pan/zoom p95 browser interval went 5.6 → 11.1 ms in both the clear and rain screens; the fixed clear hold stayed about 5.6 ms. Geonosis stayed about 5.6 ms at p95 in the sampled camera stages, although CPU frame-call time rose on the low-tier pan. These single pairs are leads, not repeatable FPS or impact claims. First WebGL remaster reveals took roughly 46–48 seconds in the final selected runs; remounts were much shorter, and cache conditions were not normalized. Geonosis 512 landed on different authored skies in the independent cold legs; do not compare those times. Full/512 scarp and ruin frames retain their main landmarks and persistent local contrast problems. Shadow and mirror hooks report overlapping CPU callback time, not GPU time or actual reflection submissions. No real-time combat, other hardware, per-pass GPU timing, leak check or complete proxy-transition census; remain opt-in. Provisional same-host screening threshold is p95 above stock by both 10% and 1 ms, followed by repeat with reversed order before any regression claim.

### Task 17: Make visual, playability and technical verdicts independent [ideas 141–150]

**Files:** `tools/remaster/release-review.mjs`, `tools/remaster/test-release-review.mjs`, `tools/remaster/verify.mjs`, `tools/remaster/bind-land.mjs`, `tools/remaster/coverage.mjs`, `tools/remaster/fit.mjs`, workbench and rollout docs.

- [x] **Red.** Fixtures reject blank/rework, mismatched scene, edits to reviewed art or affected renderer contracts, an incomplete tier, swapped captures/route, and missing visual or playability acceptance. Flipping only the release flag does not change the art pin. Existing generated bindings remain untouched.
- [x] **Green.** Pin the scoped terrain renderer and cook contracts in fresh auditions, routes and matrices. Seal the exact scene, reports, boards and linked capture bytes; keep `technical`, `visual` and `playability` separate. Visual review records a stock win, compromise and second-review disposition. Playability records an independent verdict and a risk checkpoint.
- [ ] **Mounted gate.** Geonosis passed the complete matrix with a fresh renderer-pinned audition and route. Dantooine's equivalent matrix is blocked on two rainy WebGL capture writes. Complete it without waiving the required phase or renderer. Both runs left separate blank review templates, not auto-approval.
- [ ] **Promotion rehearsal.** Only in an isolated authorized test candidate: confirm a valid receipt allows an explicit default-on request, and the normal mounted picker plus packaged route selects it, with original override and damaged-donor fallback intact. Follow the [clean-install workflow](../../../.agents/skills/clean-install-release-rehearsal/SKILL.md) for packaging claims; no production promotion or publication in this task. If producing public comparisons later, use approved gameplay views and cleared art, never private reference pixels.
- [x] **Check.** Focused release/scene fixtures, all 75 remaster tests and full Verify Nightly passed. Nightly used a disposable snapshot so its production build could not replace the `dist` used by the older host. Current defaults stay as they are if new evidence is missing.

**Status: gate implemented and exercised; neither pilot is promotion-ready.** Geonosis `run-FYaTZJ` passed WebGPU, WebGL, WebGL 512, original and damaged-donor controls. With recorded visual `rework` and no playability acceptance, the current binder check still rejected promotion. Dantooine `run-dB09sa` produced the WebGPU board, but `webgl-low-Noon_Rain` and `webgl-Sunrise_Rain` could not write `climate-start.png` (`ENOENT`); no waiver or fallback substitution. Its existing binding is unchanged. The complete synthetic fixture exercised the acceptance path without writing a recipe. A genuine promotion through the normal picker and isolated packaged install was not run: neither pilot is visually accepted and no clean Windows rehearsal target was authorized. No independent second visual review was available.

## G. Adopt the workflow across cohorts

### Task 18: Reuse relationships and keep exceptions visible [ideas 151–160]

**Files:** `tools/remaster/{coverage,decisions}.mjs`, `tools/remaster/cohorts/land-pilots.json`, `tools/map-remaster.mjs`, coverage fixture, rollout, workbench and skill.

- [x] **Red.** Queue fixture covers a shared donor, a changed Workshop winner and a quieter bare exception. Same-byte Workshop orders do not inherit a stock hint either. Maintains independent reasons and receipts.
- [x] **Green.** `coverage --cohort` adds a research-only shortlist ranked by player impact, uncertainty and shared risk without changing inventory totals. A learned candidate on a matching pair can carry only a donor pointer, not a decision or artistic rationale. The rollout records the 4 m fan-gravel cook shared by Dantooine and Geonosis and their different placement cues and limits; Endor remains a distinct woodland benchmark.
- [x] **Feedback.** Added the private repro form and pointers from symptoms to exact mount, route, and diagnostic fixtures. Pilot triage skips irrelevant grass work on barren ground and water work on dry rim. The release gate is unchanged.
- [x] **Check.** Coverage fixture and all 75 remaster tests passed. Read-only cohort join against the existing catalog/plan matched representative Dantooine `run-dB09sa` (technical block) and exception Geonosis `run-FYaTZJ` (technical pass, visual rework). Confirmed exact recipe donor hashes and repeat, without remounting. The Workshop exception is synthetic; no broad installed compatibility, live art or promotion claim.

## H. Run bounded research probes, one at a time

### Task 19: Prototype the ten larger ideas with go/no-go gates [ideas 161–170]

**Files:** Separate disposable prototype paths only after each probe is approved. Reuse actual workflow formats for small inputs; keep runtime/editor changes out of the core plan. One pilot scene, one baseline, one risk and one named time budget per probe. If the result is inconclusive, record what is missing and stop. Adopt only through a separate tested implementation slice.

| Run | Idea | Smallest useful probe | Adopt if… |
|---|---|---|---|
| [ ] | 161 · Interactive visual authoring | One preview-only grass/soil boundary painted beside deployed infantry; export/reload the existing recipe format. | It shortens the edit-to-view cycle, round-trips deterministically, and cannot write the TED or simulation. |
| [x] | 162 · Geology-aware controls | Approved slice: one Geonosis scarp, a temporary topography-gated beds and lag treatment versus the current binding. | No-go: the flank gained some grain, but the toe and dry wash did not separate clearly from both directions. |
| [ ] | 163 · Reference-to-map annotation | Link one existing reference cue to a drawn region and two registered cameras; export `scene-review.json`. | It removes hand-copy errors without duplicating the brief or retaining reference pixels outside the private cache. |
| [ ] | 164 · Exposure/deposition fields | Paintable slope, water, shelter or wind inputs for one bank/wash; compare with a human mask. | Outputs are editable, reproducible, visibly better, and still respect keep-clear and authored weather. |
| [ ] | 165 · Canopy-aware far proxy | One Yavin-like stand at three zooms against its existing far LOD. | Overhead gaps, footprint, color and shadow mass improve at an acceptable measured pan cost. |
| [x] | 166 · Organic-material fixture scene | Approved slice: one mounted Dantooine pasture shoulder, unmodified control versus a deliberately repeated albedo chart at fixed yaws and tiers. | Go as a warning smoke check; no-go as a calibrated fundamental-spacing measurement. |
| [x] | 167 · Material-risk heatmap | Approved slice: rank the six mounted Dantooine scouting views by measured blend, projection and root-eligibility leads. | No-go: it found no distinct new issue and flagged cells in the quiet muster. |
| [ ] | 168 · Private scene timeline | Step through one short matched pan and its linked stills. | Reviewers can locate LOD/weather/texture motion issues faster, without public upload. |
| [ ] | 169 · Blind player comparison | Small opt-in A/B on one route. Ask what world reads, where troops stand, and why; collect only necessary anonymized feedback. | Players expose actionable identity/readability differences; votes alone don't decide approval. |
| [ ] | 170 · Biome benchmarks | Start with Endor woodland, Dantooine pasture and Geonosis badlands; add snow and a built edge only with distinct verified controls. | Examples communicate different quality targets and catch copying, not encourage one universal palette. |

**166 outcome (45-minute cap; completed within the cap):** Private WebGL 2K `remaster-prototype-166-fQxrp9` and 512 `remaster-prototype-166-FBNvS9`. In the same 112-world-unit Dantooine patch at clear sunrise, the unchanged detector flagged all six injected renders and none of the blade-off controls. Color was temporarily substituted only in the test patch; board heights, passability, troop state, sky, phase and camera matched. The unmodified blade-off baseline and both restored states matched their corresponding originals with zero changed pixels. Five views reported the injected 16.8-unit spacing. Full-tier near chose valid 23.8-unit diagonal lattice steps, missing the preset spacing gate. Use the result as a smoke check only; do not ship a spacing estimator or tune thresholds from this one loud pattern. No original grass cause, natural false-positive rate, WebGPU, normal-channel, or hardscape behavior was tested by this slice. The disposable runner, frames and board remain in OS temp; no runtime or release change.

**167 outcome (45-minute cap; completed within the cap):** Private `remaster-prototype-167-OKER2A` used the same six WebGPU 2K clear-sunrise mounted views in normal scout order and heatmap order. Reviewer labels were recorded before opening the score, but this was one unblinded review of a familiar map. The heatmap put the already-known ruin contrast issue first instead of third, found no distinct new issue, and assigned zero leads to the low ruin view despite the visible pasture break. The bare muster remained readable with zero grass roots, yet 15 of 529 sampled cells inside the documented box got blend leads. The raw grids are world-space frustum samples, not screen or occlusion masks. Periodicity was unmeasured; injected 166 results were excluded. No mounted aligned-paving control was attempted. Keep the separate diagnostics, not a combined priority score. Private board, labels and runner stay in OS temp; no runtime or release change.

**162 outcome (45-minute cap; completed within the cap):** Private `remaster-prototype-162-rE4gtj`, WebGPU 2K `Sunrise_Clear`. The first runner stopped because the landform checker restores stock; the retry explicitly rebound the reviewed material before cloning it. The disposable weight rule strengthened 151 bedrock cells and 60 discontinuous lag cells on one scarp. The reverse flank showed a little more grain; neither direction gave a clear wash-to-debris boundary at command scale, and the two existing approach probes returned the same local RGB distance (4.97). Matched heights, paint, passability, bounds, mesh geometry, 64 sampled line points, 36 deployed infantry contacts and 11 scoped prop transforms/bounds. The deployment frame and all four restores matched pixel-for-pixel. No traversal, independent reviewer, other renderer/sky, or release claim. Retain the current binding; no terrain or material change persisted.

## Final acceptance and handoff

- [ ] **Early milestone:** task 1 produces a fresh Dantooine board or concrete blocker; do not report a sample/archive as proof of live controls. With A blocked, B and synthetic tests can continue but E/F cannot pass.
- [ ] **Art milestone:** show the two opt-in pilot comparisons with player-height evidence, one retained stock win, one clear improvement and one compromise each. The verdict can be `rework` if the map misses the target; tools shipping does not make a map shippable.
- [ ] **Workflow milestone:** run focused tests, `npm run test:remaster-maps`, and the required Nightly gate for technical implementation. Report exact observed matrix states, baseline and costs only from matched cases. No automated technical result may stand in for a visual/playability approval.
- [ ] **Rollout milestone:** provide playable routes only for verified authorized binds; list unchanged/retained/blocked routes, why, and what check is next. Research proposals retain explicit go/no-go outcomes; unresolved spec or licensing decisions go back to the lead.

### Coverage index for the audit backlog

| Original ideas | Tasks |
|---|---|
| 1–20 · identity and references | Task 2 |
| 21–30 · stock survey | Task 3 |
| 31 · recover live audition | Task 1 |
| 32–40 · iteration | Task 4 |
| 41–50 · materials | Task 7 |
| 51–60 · grass | Task 8 |
| 61–70 · landforms | Task 9 |
| 71–80 · foliage | Task 10 |
| 81–90 · built and retained props | Task 11 |
| 91–100 · atmosphere | Task 12 |
| 101–110 · water and horizon | Task 13 |
| 111–120 · actual RTS play | Task 6 |
| 121–130 · hardware and budgets | Task 16 |
| 131–140 · defect diagnostics | Task 5 |
| 141–150 · review and promotion | Task 17 |
| 151–160 · cohort lessons | Task 18 |
| 161–170 · prototype decisions | Task 19 |
| Contrasting application of the workflow | Tasks 14–15 |
