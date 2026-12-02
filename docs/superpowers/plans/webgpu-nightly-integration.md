# WebGPU expansion for Universal Nightly — Superpowers integration plan

> **For implementers:** This is a staged implementation plan, not authorization to begin coding or change a Nightly default. Work one mounted slice at a time using **red → green → refactor → mounted check**. Expand the next slice into exact tasks once its dependency produces evidence. See M0 for the first mounted receipts and remaining work.

**Goal:** Use the GPU to do more useful rendering work in Empire at War Remastered without changing gameplay, degrading image quality, or losing WebGL compatibility. Address all [240 backlog IDs](../../webgpu-opportunity-backlog.md) explicitly, but do not confuse evaluating an idea with needing to ship it.

**First result the player can verify:** A local report from mounted Universal that identifies the backend actually drawing, separates CPU work from GPU work where supported, and compares a crowded land battle with a fleet battle. It should say whether either case is particle/upload-, render-preparation-, or GPU-pass-limited, or explicitly say that the evidence is inconclusive. **First playable candidate:** one existing additive spark effect can be switched between the worker and GPU paths in a pinned battle with no gameplay or preset change.

## Architecture and guardrails

- **Extend the current renderer, don't replace it.** `public/js/gpu/renderer.js` owns the device, canvas, submission, graphics pipelines, and CPU-filled indirect buffers. `public/js/gpu/env.js` owns backend preference and session fallback. `public/js/renderworker.js` and `public/js/mirror.js` cover the worker route. Use the same frame/device for a compute pass and its consuming draw when practical. Do not add a second GPU device, engine, dependency, or generic frame graph for the first dispatch.
- **One-way dependency:** gameplay produces an already-authorized render snapshot or cosmetic event → renderer chooses CPU worker or WebGPU presentation → the result is only drawn. No normal-frame readback for a simulation, UI decision, targeting, pathing, or picking. Verify hidden units, projectiles and restricted observer data aren't fed to a cosmetic buffer just to hide them in a shader. Keep existing saves, replay/lockstep outcomes, network schema and mod semantics intact.
- **Fallback per feature first.** Missing optional feature/limits, compilation failure, dispatch overflow, and resource budget exhaustion must select the original path or a reviewed safe cosmetic cap. An experimental effect cannot make WebGPU mandatory or introduce a reload. Preserve existing renderer-level loss recovery and WebGL fallback; record if a battle cannot survive that existing route. Reset or reconstruct only cosmetic state on opt-out/loss; discard old-device async results. Do not switch an already-submitted effect a second time in the same frame.
- **Opt in before selecting defaults.** Start with a private flag; unsupported device/browser routes report why and keep the original effect. Don't add 240 toggles. Group proven changes into existing settings/presets only after default consideration, honoring reduced motion and tactical clarity. An opt-out must work immediately if the subsystem can restart safely, otherwise on the next battle with a documented explanation.
- **Keep scope realistic.** No GPU port of simulation, AI, pathfinding, authoritative fog, collision, menus or HUD input. Don't require native mesh/ray tracing APIs or treat per-pass GPU timestamps as universal. Big graphics research is not a dependency of release. More GPU load is not a success metric.
- **Work on `nightly`.** Preserve unrelated changes. One writer for shared renderer and test contracts. Verify at `http://127.0.0.1:8590/` through the redesigned Universal window and confirm it mounted the intended build. Do not substitute direct `play.html`, a standalone shader demo, or a sibling checkout for mounted evidence. No publish, deploy or commit is implied.

## Delivery order and complete backlog coverage

| Milestone | IDs covered | Depends on | Done when |
| --- | --- | --- | --- |
| M0. Measure the actual game | A01–A20, G20 | Approval to start | Matched mounted land and fleet reports, plus Conquest transition control; a defensible next bottleneck or `inconclusive`. |
| M1. Capability and lifecycle foundation | B01–B20 | M0 started; grow only as needed | Direct and worker health checks, limits and feature fallbacks; no default rendering change. |
| M2. First compute slice and effect families | C01–C20, K01–K08 | M0 + needed M1 work | Existing spark batch pilot reviewed; any particle/weather/debris extension gets its own evidence and opt-in. |
| M3. Draw prep and asset movement | D01–D20, J01–J20 | M0 + needed M1 work; reuse M2 primitives if they helped | One opaque scenery family validated against CPU; choose wider LOD, draw and asset work independently. |
| M4. Battlefields, fleets and Conquest | E01–E20, F01–F20, G01–G19 | M0; M2/M3 only for work that needs them | At least one representative mounted route per adopted domain, with controls and correct material/visibility behavior. |
| M5. Lighting, image quality and accessibility | H01–H20, I01–I20 | M0 + stable affected passes | One isolated rendering change at a time, with a visible win and a measured cost. |
| M6. Diagnostics and optional authoring/display work | K09–K20 | Relevant preceding seam | Integrate only proven tools into existing workflows; keep private tools out of ordinary play. |
| M7. Authority, compatibility and promotion | L01–L20 | Authority checks from M0 onward; final gate after each candidate | Gameplay CPU boundaries proved; candidate disposition recorded and approval obtained before any default flip. |

The table covers all 240 IDs exactly once. M2 and M3 are not compulsory serial rewrites. After M0, pick the first performance implementation based on the evidence:

1. **Particles first (recommended when simulation/upload is hot):** one spark family, low gameplay risk and a clean CPU comparison. A GPU-bound effect-heavy scene might instead get slower.
2. **Draw preparation first (when JS traversal/encoding dominates):** one high-count opaque scenery family, not all objects. May expose indirect-draw or bundle limits on some platforms.
3. **Render-pass cost first (when GPU is already the limit):** isolate the biggest shadow, reflection, AO or post pass and reduce its cost without changing the look. No need to add a compute pass just to say WebGPU is used more.

If no bottleneck is stable, retain the instrumentation, mark the candidate deferred and improve the baseline rather than guessing. Scope choices switch only the first candidate; they do not discard the rest of the backlog.

## M0. Instrument and pin the baseline

**Status: mounted fleet and ground profiling passed on the RTX 3070; global bottleneck inconclusive.** Mounted Universal at port 8590 completed the Tatooine Ground Offensive (90 units alive at opening), the four-seat stock FoC Abregado Rae space and land openings (53 and 152 units observed), and Equal Footing's Alzoc III map → orbit → ground survey → orbit → map → revisit. Abregado's reports confirmed direct hardware WebGPU in land and space and forced WebGL in space. Conquest stills showed the star map behind the opening objective dialog, the orbit globe and occupied slots, and ground relief with unit labels intact. The ground survey is a Conquest view, not a tactical land battle. These are local headless Chrome 158 runs, not performance certification.

**Local evidence:** `tools/baselines/webgpu-m0/2026-12-01-initial/` (`land-stock.json`, `pinned-space-webgpu.json`, `pinned-space-webgl.json`, `pinned-land-webgpu.json`, `conquest-stock.json` and `conquest-shots/`). Before the tool change, the fleet command ran but did not write the expected JSON; after it, the mounted checks verified active backend, visible stock mount, FoC edition, build label, and warm p99. The served build label is `dev`, not a unique artifact ID; the initial Tatooine/Conquest receipts do not pin even that label. Abregado's five-second openings are not a pinned combat-stress route. Do not compare these runs as a candidate improvement or choose particles vs. culling from their frame intervals. Pending for the full M0 matrix: packaged build identity, a foliage-heavy or Workshop ground route, lower-tier hardware, general worker fallback confirmation, and particle-worker attribution.

**Repeat the first slice** from the Nightly root in Git Bash (choose a new path per run):

```sh
BENCH_BATTLE=space BENCH_BACKEND=webgpu \
  BENCH_REPORT=tools/baselines/webgpu-m0/fleet-webgpu-new.json node tools/bench-universal-skirmish.cjs
```

Use `BENCH_BACKEND=webgl` for the control and a different output path. Worker fallback is not yet observable to this probe, so it rejects a pinned worker result rather than reporting the requested backend as active.

**Controlled fleet profiling.** The diagnostic command below uses a disposable mounted stock skirmish, a seeded fixture, and 180 fixed world ticks. It brackets world update and CPU render work separately. Optional WebGPU timestamps sample render passes on every fourth draw using bounded asynchronous query readback; the report distinguishes disabled, non-WebGPU, unsupported, measured and missing data. It counts `writeBuffer` bytes, not texture transfers or device/renderer utilization. Remove `BENCH_GPU_TIMING=1` for the instrumentation control, and use a new report/still path each run. This is a staged render workload, not real-time stock multiplayer pacing or a physics benchmark.

**Fleet evidence:** `tools/baselines/webgpu-m0/2026-12-01-engagement/v2-{a,off,b,gl}.json` and paired `.png` files. `abregado-capital-lines-v2` seeds both fleets, replaces the opening roster, fixes the camera, and issues the real attack commands. The first version had divergent projectile and roster counts; removing the original stations and their autonomous launches fixed the matched fixture. Two measured WebGPU runs, the queries-off run, and the WebGL control had identical scenario inputs, mounted source hashes (three entry/renderer files; not a complete packaged build hash) and combat observations: 69 live ships/fighters at the start, 87 at the end, 103 simultaneous projectiles at peak, 38 starting entities damaged or lost. Both backends showed the opposing hull lines, fighter markers and shield bars in the post-run stills; this is a composition check, not a full image-parity claim.

On this headless Chrome/NVIDIA machine, both measured runs completed 45 query samples with no read errors or drops. The GPU pass-sum p95 was **0.459 ms** in both; CPU render-call p95 was **2.235 ms** and **3.250 ms**. These are overlapping pieces of work—not a frame-time breakdown or a utilization percentage. GPU pass sum omits transfers and present; particle frontend time does not include the worker. The off and WebGL controls correctly reported no GPU values. Investigate the CPU render path first for this fixture, but repeat on dense land terrain and a lower-tier adapter before picking the first production optimization. Do not claim a WebGPU-vs-WebGL speedup or promote a setting from one machine and one staged scene.

```sh
BENCH_BATTLE=space BENCH_BACKEND=webgpu BENCH_ENGAGEMENT=1 BENCH_GPU_TIMING=1 \
  BENCH_REPORT=tools/baselines/webgpu-m0/fleet-engagement-next.json \
  BENCH_SHOT=tools/baselines/webgpu-m0/fleet-engagement-next.png \
  node tools/bench-universal-skirmish.cjs
```

**Dense ground profile.** `tools/ground-battle-perf.cjs` can now reuse the benchmark-only pass queries and CPU probes in `tools/webgpu-frame-timing.cjs`. It runs 12 live simulation seconds at the opening Tatooine `#ground-offensive` camera. `landFrameMs` includes simulation, HUD, and presentation work; `renderCallsMs` sums CPU time in renderer calls and submission; `instanceCollectionMs` and `worldStepMs` isolate their own calls. These are different scopes and percentiles cannot be added. The land fixture is live, not the fleet’s fixed-tick-per-draw harness: the opening army/camera/source pins matched, but shot and survival counts varied. Treat each as a workload sample, not a determinism proof or a performance promotion comparison.

```sh
node tools/ground-battle-perf.cjs --headless=1 --seconds=12 --render-profile=1 \
  --gpu-timing=1 --backend=webgpu \
  --out=tools/baselines/webgpu-m0/tatooine-ground-next.json \
  --shot=tools/baselines/webgpu-m0/tatooine-ground-next.png
```

Local receipts: `tools/baselines/webgpu-m0/2026-12-01-ground/` (`gpu-a`, `gpu-off`, `gpu-b`, `gl-control` plus stills). All began with 90 units and recorded live projectile activity and damage. The two WebGPU timing runs returned 389 and 419 valid query samples without overflow, pending readbacks, or read errors. Instance collection p95 was 2.365/2.270 ms; GPU pass-sum p95 was 1.573/1.442 ms; buffer writes p95 were about 1.81/1.53 MB per draw. This makes land instance collection and uploads the next CPU costs to attribute by family, not proof that a compute port will help. Keep a separate eye on slow frames: the largest RAF gap in one timed run exceeded 900 ms and is unattributed. The WebGL control rendered units and the HUD and returned no GPU timestamp values, but its terrain surface looked pale/flat vs. the WebGPU stills; visual parity is not established. Neither Chrome power preference selected a distinct adapter; Windows listed an RTX 3070 and virtual displays, so lower-tier hardware is untested. Legacy ground and the fixed-step fleet receipt both passed after sharing the timer.

**Ground upload attribution.** A separate `--breakdown=1` run classifies `GPUQueue.writeBuffer` by owner and buffer kind. Actual arena writes are reconciled with byte ranges; shared draw uniforms, indirect records and alignment padding stay shared. Unidentified writes remain unclassified, not assigned to the last drawn object. The CPU split times unit and scenery pool insertion within collection, not full per-owner CPU work. The shared remainder includes visibility, poses, traversal and finalization. Worker compute and texture uploads are not counted. Run this heavier census separately from GPU timestamp timing:

```sh
node tools/ground-battle-perf.cjs --headless=1 --seconds=12 --render-profile=1 \
  --breakdown=1 --backend=webgpu \
  --out=tools/baselines/webgpu-m0/tatooine-attribution-next.json
```

Two mounted runs with matching opening pins (`tools/baselines/webgpu-m0/2026-12-01-attribution/final-{a,b}.json`) reconciled every measured byte over 1,786 and 1,951 draws. Aggregate shares, rounded: units **30–31%** (unit bone rows alone **23–24%** of total), particle batches **30–31%**, scenery **18–21%**, shared **11–12%**, unclassified **7%**. Ground geometry accounted for **160–180 MB per run** (161.2/180.0 MB measured), almost all scenery geometry uploads. The two stills show textured ground and active combat, but combat counts varied; no visual equivalence or speedup is claimed. Forced WebGL reported attribution unavailable as expected. Tatooine recorded no calls through the scenery pool-insertion path; that is not zero scenery CPU cost. The next narrow candidate is to determine why ground geometry is re-uploaded and whether it is safe to upload just changed terrain regions. Preserve visible deformation and legacy rendering; compare in a matching impact/no-impact route before considering adoption. Particles and unit bone rows remain independent candidates.

**Touch points:** `public/js/perfsampler.js`, `public/js/perfreport.js`, `public/js/gpu/renderer.js`, and `public/js/renderworker.js` only if needed for correctness. Reuse `tools/ground-battle-perf.cjs`, `tools/bench-conquest-views.cjs` and the existing fleet/Workshop checkers. Add a small focused report validator test if a current one cannot carry the new assertions.

- [ ] **Pin real routes.** Use one busy stock ground battle (forest/grass or smoke with a pan from command to squad height), one crowded fleet battle (fighters and visible combat impacts), and the Conquest galaxy → orbit → ground → return route. Add quiet land/space controls. Reuse a pinned scenario from the [Battle Scenario Lab](../../../.agents/skills/battle-scenario-lab/SKILL.md) or author the smallest repeatable one if missing. Capture a suitable stock/Workshop pair before any candidate is promoted.
- [ ] **Red.** Add tests for mismatched build or mount, wrong actual backend, different camera/preset, missing warm samples, invalid GPU timing and omitted passes. A direct land scene can keep a WebGL renderer object while WebGPU draws the live canvas; test active route selection explicitly. A renderer lacking timestamps must not report `0 ms` as its GPU time.
- [ ] **Green.** Fix active renderer identification for land, space, galaxy and worker views. Break out simulation/worker time, traversal/encoding, upload bytes, present intervals and pass counts using existing instrumentation where possible. Report source of each metric; do not infer GPU execution time from JS `render()` duration or from a blocking queue wait.
- [ ] **Optional timing.** Request `timestamp-query` only if supported and when timing is enabled. Tag pass families, resolve into bounded delayed slots, and use asynchronous readback without waiting before an ordinary frame. Add a missing-sample/capability reason. Compare diagnostics off/on separately so instrumentation overhead doesn't become the reported speedup. Estimate owned bytes only; do not invent whole-device utilization numbers.
- [ ] **Mounted.** Capture matched WebGPU, then WebGL and WebGPU-no-bundle sanity legs where supported. Inspect stills or matching captured camera frames, not hashes alone. First warm pair can be baseline/baseline to estimate noise; it cannot prove improvement. Keep evidence in OS temp or the existing ignored baseline directory.

**Existing commands** (Git Bash; run the same command against the intended mounted build for each leg; use unique output paths):

```sh
npm run bench:ground-battle
GC_LABEL=baseline GC_REPORT=tools/baselines/conquest-views/before.json \
  GC_SHOTS=tools/baselines/conquest-views/before-shots node tools/bench-conquest-views.cjs
# After collecting a pinned candidate with matching routes/settings:
node tools/compare-conquest-baselines.cjs \
  --before tools/baselines/conquest-views/before.json \
  --after tools/baselines/conquest-views/after.json
```

For a WebGL Conquest control use `SURFACE_GL=1` and different paths. Reuse the [performance baseline workflow](../../../.agents/skills/performance-visual-baselines/SKILL.md); a same-build pair measures noise and a cold/transition result is screening until repeated. Link the exact fleet route, command and receipt in M0 before calling it verified.

## M1. Prove feature fallback and resource ownership

**Touch points:** `public/js/gpu/env.js`, `public/js/gpu/renderer.js`, `public/js/renderworker.js`; a small feature-local helper is allowed when it has an actual caller. Do not repurpose the existing renderer startup compression requirement as part of this slice.

- [ ] **Red.** Test missing optional features, low binding/buffer limits, init or compilation failure, device generation change during asynchronous setup, resource disposal, and allocation caps. Model both direct and worker capability reporting. A missing advanced path must leave the old path active.
- [ ] **Green.** Add only the capability, lifetime and ordering support required for the selected candidate. Validate buffer usages and WGSL layout, bound all counts by device and effect limits, and release resources on scene exit, resize where relevant, and loss. Keep feature-specific allocations private and charge them to the existing quality budget where applicable.
- [ ] **Mounted.** Start a stock battle using the original route, then with the feature force-disabled, then on opted-in supported WebGPU, worker/no-bundle variants as applicable, and forced WebGL. Verify pause/resume, resize, return/restart and forced/observed loss cases where possible. Report actual coverage, including whether a real device was lost or only a stub path exercised.

## M2. One GPU particle update, then expand only proven families

**Profiling result: defer the spark compute prototype for this workload.** Two mounted, 12-simulation-second Tatooine Ground Offensive runs (90 opening units, stock FoC, hardware WebGPU on the RTX 3070, headless Chrome) measured 2,019 and 1,703 particle worker replies with no missing timing IDs. The private probe times the existing worker inside its own clock; worker simulation p95 was **0.39/0.57 ms**, packing **0.03/0.045 ms**, whole handler before posting **0.43/0.62 ms**. Main-thread application p95 was **0.055/0.080 ms**. End-to-end reply p95 was **5.36/6.90 ms** and includes browser scheduling; it is not worker CPU or a render-thread wait. No live update call in these two runs found the worker busy. Worker RNG and live combat outcomes vary between runs; this is not a deterministic gameplay test or a performance promotion comparison.

Two independent upload-census runs reconciled all measured buffer bytes. Non-additive batches dominated; additive batches were only **about 13–14% of particle writes**. The narrow lead is the direction stream: unstretched particle batches still stream four direction floats per particle into the WebGPU frame arena. In two separate runs the probe counted **62.9/64.8 MB** of that stream (**23.5% of particle writes; 6.4–6.7% of all measured buffer writes**). Texture transfers were excluded, and this is potential avoidable traffic, not a measured speedup. The mounted stills show live walkers/tanks, smoke, blasts, sparks and HUD; they aren't a before/after visual comparison. Keep worker simulation unchanged for now. Consider spark compute only if another pinned workload shows worker pressure or a distinct benefit that this smaller upload change cannot address.

Receipts: `tools/baselines/webgpu-m0/2026-12-01-particles/`. Run the two probes separately to avoid deep-census overhead in timing:

```sh
node tools/ground-battle-perf.cjs --headless=1 --seconds=12 --render-profile=1 \
  --backend=webgpu --particle-profile=1 --out=tools/baselines/webgpu-m0/particles-worker-next.json
node tools/ground-battle-perf.cjs --headless=1 --seconds=12 --render-profile=1 \
  --backend=webgpu --breakdown=1 --out=tools/baselines/webgpu-m0/particles-uploads-next.json
```

The worker probe instruments the mounted, unminified worker response only inside the disposable browser session; it is not a gameplay setting or release instrumentation.

**Particle direction candidate: verified opt-in, no repeatable frame-time win yet.** With `sessionStorage['swr-webgpu-particle-compact-direction'] = '1'` before loading the mounted game origin, the direct WebGPU renderer omits the `dir` vertex input only from batches explicitly described as unstretched by the existing worker. The shader, vertex layout and cache key change together. Stretched and unspecified batches retain the old WebGPU variant; WebGL, worker simulation and worker data layout are unchanged. The flag is off by default.

- `node tools/check-particle-direction.cjs` and `node tools/check-particle-direction.cjs --webgl`: mounted, frozen ordinary/additive/heat/dust cases render visibly on both backends. The unstretched comparisons had zero RGB differences on each backend. Positive direction visibly stretched the legacy variant and was ignored only by the compact WebGPU variant; WebGL still stretched it. This does not compare WebGL pixels to WebGPU pixels.
- Two alternating Tatooine pairs with the same opening and checkout source pins reconciled all classified bytes. The control legs uploaded **57.0 MB / 66.0 MB** of unused direction data (about **23.5%** of particle buffer writes); both opt-in legs uploaded **zero** of that stream while particle batches still drew. Stills show smoke, sparks, walkers and ground detail in both legs. Frame pacing varied across live runs: RAF p95 went from 16.690 to 11.205 ms in one pair, 11.155 to 11.170 ms in the other. These runs measure bytes with a heavy census and different live outcomes, not a repeatable speedup. Worker-rendering opt-in, release package, and lower-tier devices are not qualified by these tests.
- Shader layout, particle energy, render-memory/module-graph checks and `npm run build:prod` passed. The asset-backed vertex cadence check could not load `pe_Z95engines`; the same assertion reproduced with `HEAD`'s `particles.js`. The rain fixture skipped because the asset was unavailable. Full Nightly verification was not run for this opt-in candidate.

Rerun a census leg with `--particle-direction=1` (or `0` for control), using a new output path each time:

```sh
node tools/ground-battle-perf.cjs --headless=1 --seconds=12 --render-profile=1 \
  --breakdown=1 --backend=webgpu --particle-direction=1 \
  --out=tools/baselines/webgpu-m0/particle-direction-on-next.json
```

Receipts and visual-check logs: `tools/baselines/webgpu-m0/2026-12-01-direction-opt/`.

**Touch points:** `public/js/particles.js`, `public/js/particlesim.js`, `public/js/particleworker.js`, `public/js/gpu/renderer.js`, and existing particle shader families under `public/js/gpu/`. Keep the current worker intact as the reference and fallback. Introduce the GPU updater as a feature-local module only if the pilot is approved.

- [ ] **Red.** Pin one representative emitter that is actually visible in the mounted stress case. Use fixtures for spawn, expiry, pause, clamp/overflow, emitter stop, hide/reveal, repeated battles, disposal, and setting off/on. Assert that WebGL/unsupported WebGPU still sends that family to the worker exactly once; the opt-in must not double-spawn.
- [ ] **Green.** For one existing additive family, upload bounded visible spawn commands, update position/velocity/age in a fixed-capacity GPU buffer, then draw from the same device. Start with the simplest correct live-slot strategy; add compaction, free lists or GPU-owned indirect count only when that version is measured. Preserve billboard blend, depth/soft fade, color, size and sprite timing. Do not move alpha-sorted smoke, collision, main effect eligibility or Rapier in this first pass.
- [ ] **Mounted.** Compare CPU worker versus feature-on with identical settings, seed/tick, emitter count, camera and quality. Capture fixed frames and a short pan; check clear/visible effects, caps, pause and no leakage for hidden events. Report CPU worker/upload, GPU pass and frame intervals, plus the change in estimated GPU memory owned by the renderer, not whole-device usage. Check GPU-limited controls for regressions.
- [ ] **Decision.** Integrate opt-in if the first family clears the compatibility and visual gates and demonstrates a meaningful benefit. If it doesn't, keep the reference path and record why. Repeat independently for smoke, dust, rain, trails or cheap fragments; don't change the real wreck solver or assume savings transfer to alpha-blended effects.

## M3. One GPU-culled draw family and independent asset slices

**GPU culling screening: defer the prototype; no safe single-family win demonstrated.** Two fresh mounted stock FoC Endor Ultra sessions, `Noon_Clear`, hardware WebGPU, shadows on, 1080×640 viewport (2160×1280 drawing buffer). Each measured 132 real game draws after warm-up at a frozen simulation time on a forest pan, bank pan and fixed forest view. Separately counted actual CPU frustum tests without changing the predicate, and verified matching counts and output populations across fresh sessions. The route stills show canopy cutaways and shadows in the forest, and water/shadow detail at the bank. This is a camera-cost profile, not a gameplay or GPU-candidate A/B.

| Existing CPU step (p95) | Forest pan | Bank pan | Fixed view |
| --- | ---: | ---: | ---: |
| Map-wide stands | 3.76–4.41 ms | 2.89–3.35 ms | 0.17–0.20 ms |
| Authored vegetation (1,410 instances) | 0.60–0.72 ms | 0.53–0.65 ms | 0.21–0.22 ms |
| Near-ground grove | 0.70–0.74 ms | 0.31–0.43 ms | 0.01–0.02 ms |

The map-wide stand step (`public/js/game/endor-thicket.js`) combines chunk filtering, frustum testing, detail selection, canopy cutaway, and packing both the visible and sun-view instance lists. Its total is not a culling-time estimate. The forest pan recorded **356,850** sphere tests (14,165 in the camera frustum), including **10,398 offscreen shadow-eligible test events** across every family tested, not unique plants or actual shadow draw counts. The bank recorded 160,724 tests and 2,730 offscreen shadow-eligible events. Moving all of that logic or removing offscreen roots before the caster decision would broaden the pilot; the cheaper authored/grove paths don't justify compute on these measurements. No shader, renderer, vegetation or defaults changed in this slice; no GPU candidate, parity claim or speedup measured.

```sh
node tools/bench-endor-scenery-cull.cjs
node tools/bench-endor-scenery-cull.cjs --census
```

Reports and stills from this checkout: `tools/baselines/webgpu-m0/2026-12-01-endor-cull-final/`. The query-counting run is separate from the timing run; the benchmark instruments only the browser's disposable module responses. Lower-tier hardware, packaged Nightly, extra views and Workshop remain untested for this candidate.

**Phase follow-up: do not port the sphere test.** Two fresh runs each of the control, census, and new `--phases` mode matched source/settings pins, route populations and end-of-route color and shadow instance-stream SHA-256s. The forest pan rebuilt the stands on 66 of 132 measured draws, including 17 caster rebuilds; the bank pan rebuilt on 36 draws, including 9 caster rebuilds; the fixed view did neither. In one full forest route, the existing loop visited 1,304,702 candidates before distance filtering, including 1,117,880 brush/bracken visits (about 86%). Only 170,028 of those undergrowth visits reached the sphere test. These are repeated test events, not unique plants or counts of objects drawn.

The phase probe samples every eighth visit per family. The root/distance filter was consistently its largest sampled phase; bounds/caster eligibility came next, followed by the sphere predicate, with detail/transform, cutaways and packing smaller. Fine timers and sampling substantially perturb the update; these phase durations are **not** additive baseline or potential frame-time savings. To check the sphere math without per-object timers, replayed captured frusta and bounds outside the frame loop with the original `intersectsSphere` and verified the hit counts. Median equivalent cost per draw was **0.050–0.079 ms** on the forest pan and **0.020–0.033 ms** on the bank pan across both runs. This replay does not measure in-frame cache effects, GPU overhead or a p95 gain. It does not support a standalone GPU frustum pass for this workload.

This phase measurement changed no game code. It motivated a CPU bucket skip rather than a GPU prototype.

```sh
node tools/bench-endor-scenery-cull.cjs --phases
```

Phase receipts, control, census and `comparison.json`: `tools/baselines/webgpu-m0/2026-12-01-endor-phases-final/`. Control and counting modes above remain separately runnable.

**CPU follow-up: keep the undergrowth bucket skip opt-in.** Set `sessionStorage['swr-endor-undergrowth-buckets'] = '1'` in the game origin before loading the updated module. An existing stand chunk can skip brush and bracken only when the closest point of their root bounds is beyond the maximum tone-scaled reach plus the 12-unit hysteresis margin. On that transition it clears stale brush flags; it never clears them on an original landmark-only visit. Surviving roots keep their order and the original sphere, cutaway and caster decisions. Gameplay and renderer passes are unchanged.

| Mounted Endor route | Net root visits (off → on, including reset scans) | Stand-update p95 off → on (timing repeat) |
| --- | ---: | ---: |
| Forest pan | 1,304,702 → 538,235 (−58.7%) | 4.075 → 2.285 ms; 3.615 → 2.300 ms |
| Bank pan | 665,037 → 248,207 (−62.7%) | 3.420 → 1.620 ms; 2.545 → 1.375 ms |
| Rapid cut/zoom/reentry | 1,489,238 → 662,482 (−55.5%) | Untimed |

The separate census matched sphere and offscreen caster-eligibility counts and hashed identical active color matrices/tints and shadow matrices on all 132 draws of each of four routes, including the fixed view and reentry. Paired forest stills show the same undergrowth and cutaways; the bank stills retain the canopy shadows over water. The mounted `dev` build was older, so both sides used the same explicitly substituted checkout stand module; executed and served hashes are recorded. These are RTX 3070 hardware WebGPU results, not a packaged-build check.

All four alternating timing pairs cleared **10% and 1 ms for the stand update** on both pans, including the repeat above. The first control pair ran noticeably slower; excluding it still clears the stand gate. Whole-frame CPU and RAF p95 did **not** improve consistently across both routes, and fixed-view RAF varied. Do not claim a frame-rate win or enable by default. Forced WebGL, a dedicated reflection-view test, lower-tier hardware, Workshop and Windows packaging remain unqualified. The GPU frustum pilot remains deferred; profile a different workload rather than porting the same predicate.

```sh
node tools/test-endor-thicket.mjs
node tools/bench-endor-scenery-cull.cjs --compare-buckets --checkout-stands
node tools/bench-endor-scenery-cull.cjs --compare-buckets --checkout-stands --census
```

Use `--checkout-stands` only when the local mount has not picked up the checkout's stand module. Timing and census reports, paired PNGs and `comparison.json`: `tools/baselines/webgpu-m0/2026-12-01-endor-buckets/`.

**First upload candidate (J08/J19, not GPU culling):** Crater retirement already records six-entry updates to the coarse terrain index for WebGL; WebGPU was rewriting the complete index for each published version. The Nightly checkout now has a private WebGPU experiment (`sessionStorage['swr-webgpu-terrain-index-ranges'] = '1'` in the mounted game origin, then reload). It transfers only merged, aligned spans when it has the immediately previous version of the same index array. Missing, skipped, broad and first-fill updates still take the full path. The change does not touch replacement crater vertices, authoritative height, fog, save data, or the WebGL upload path. Default remains off. The opt-in mounted crater checker and forced WebGL passed the existing contact, scorch, persistence, save/restore and infantry gait tests. The controlled mounted A/B (`node tools/bench-terrain-index-ranges.cjs`) used identical checkout renderer sources and the same three stock grenade sites. Each of two measured impacts reduced **coarse-index** writes from **830,304 to 96 bytes**. Both paths wrote zero index bytes on the unchanged frames. The GPU crater image matched a full-index re-upload in the same frozen scene (zero differing pixels); the visible crater bowls, dark scorch and ground texture were checked in the PNGs. Independent browser sessions can have different lighting, so cross-session image hashes are not the parity gate. See `tools/baselines/webgpu-m0/2026-12-01-terrain-index/controlled-ab.log` for the private OS-temp receipt. This controlled test is not a total-terrain upload or live-frame measurement. Additional maps, actual device recreation, long-session soak and lower-tier hardware remain untested.

**Live check: passed for this one workload; retain as opt-in.** Four alternating off/on pairs, 15 simulation seconds each, freshly mounted stock FoC Tatooine `#ground-offensive`, 90 opening units, identical camera/roster/graphics/source pins, 1280×800, uncapped game settings, headless Chrome 158 on the RTX 3070 with hardware WebGPU. Warm intervals were counted only between frames that actually drew, starting three simulation seconds in. No GPU timestamps or deep census changed the timing path. Live outcomes and impact counts varied, so normalize upload traffic by draws that rewrote the coarse index; do not compare unnormalized bytes as if the combat were identical.

| Pair | Warm draw p95 off → on | Coarse index bytes per update draw off → on |
| --- | ---: | ---: |
| A | 16.655 → 11.150 ms | 830,304 → 289,845 |
| B | 44.425 → 11.180 ms | 830,304 → 265,118 |
| C | 16.635 → 11.165 ms | 830,304 → 271,256 |
| D | 16.700 → 11.165 ms | 830,304 → 223,759 |

All pairs cleared the 10% and 1 ms screening floors. Discarding pair B as a sensitivity check (off-leg maximum warm gap 1.356 s, cause unassigned) leaves three pairs improving warm p95 by about 5.5 ms, roughly 33%. Median warm draw interval remained near 5.6 ms in those pairs. Mean bytes per updating draw fell 65–73%. Initial buffer fills still wrote 830,304 bytes, and a number of updates continued to use the full fallback (26–35% on the four on-legs). Stills show intact textured ground, scorch marks, tracks and unit silhouettes/HUD in both paths. Different battle outcomes and lighting preclude live pixel parity; the separate controlled same-frame crater test passed again. This is not a hardware-wide or FPS guarantee. Before proposing default-on, the lower-tier device and Windows packaged-app performance checks remain open, followed by the M7 gates. See the second-map production-web result below. The opt-in stays off by default.

Receipts, paired stills and `paired-summary.json`: `tools/baselines/webgpu-m0/2026-12-01-live-terrain/`. To repeat one leg, use a new report/still path and run each setting twice, alternating order across pairs:

```sh
node tools/ground-battle-perf.cjs --headless=1 --seconds=15 --render-profile=1 \
  --backend=webgpu --terrain-index-ranges=1 \
  --out=tools/baselines/webgpu-m0/tatooine-live-on-next.json \
  --shot=tools/baselines/webgpu-m0/tatooine-live-on-next.png
```

Use `--terrain-index-ranges=0` for the reference leg, with the same checkout modules and mounted assets. Check `warmDrawIntervalMs`, `warmDrawsOver33ms`, `terrainIndex.updateBytes / terrainIndex.updateDraws`, and the receipt pins. A run with no changed index buffer is inconclusive.

**Second map and package status.** The production web build (`8003a44-dirty`, local Nightly checkout) passed the controlled crater stress fixture on mounted stock FoC Geonosis Remaster without JS substitution. The fixture pins a 24-site grid inside the playable area, one stock grenade and a fixed overhead camera; the first hit warms the index and the remaining 23 are measured. Both off → on and on → off yielded **53,047,200 → 2,520 coarse-index bytes**, zero writes on unchanged frames, identical depths and zero pixel differences against a full re-upload in the same frozen scene. The after/reference images both show the scorched crater grid over the same ground texture. Built Tatooine also passed **1,660,608 → 192 bytes** over two measured hits. This is a production-web upload/visual verdict; do not claim live Geonosis p95 or desktop/WebView performance from it.

```sh
npm run build:prod
node server.mjs --universal --built --port 8750  # separate terminal; keep port 8590 untouched
node tools/bench-terrain-index-ranges.cjs --built-url=http://127.0.0.1:8750/ --map=geonosis
node tools/bench-terrain-index-ranges.cjs --built-url=http://127.0.0.1:8750/ --map=geonosis --reverse
```

The benchmark hashes the served renderer, crater module and range helper against `dist/` and checks the mounted build label. Evidence: `tools/baselines/webgpu-m0/2026-12-01-packaged/` (build and test logs point to the private JSON/PNG receipts). Chrome low-power and high-performance both exposed the same NVIDIA Ampere hardware; the only physical GPU listed locally was the RTX 3070. **Lower-tier hardware untested. Windows installer/WebView untested:** `npm run app -- --stage` built `dist-app/`, but the Windows preflight had no installer and flagged dirty/frontend-deploy checks (`windows-artifact.json`). An isolated install target and a clean, identified installer are still required. No defaults, installed files or player profiles changed.

**Touch points:** `public/js/gpu/renderer.js`, `public/js/game/scenery-lod.js`, `public/js/dds.js`, and the actual selected model/texture owner. Use one opaque, non-colliding scenery family with fixed draw bins. An indirect draw existing in the renderer is not proof it is GPU-generated.

- [ ] **Red.** Freeze CPU reference candidates and compare visible IDs/counts against the proposed GPU path in repeatable scenes. Cover empty/max bins, cut, near/far edge, zoom, reflection/shadow cameras, device restart and unusual asset bounds. For opaque culling, false negatives (missing visible objects) fail; conservative extras can pass if bounded and cheaper overall. Check per-instance transforms, Army Painter and custom materials if scaling beyond the pilot.
- [ ] **Green.** Feed conservative bounds for pre-authorized objects, compact visible indices, and populate only the fixed indirect records needed for that family. Keep sorted transparency on the prior path. Query optional features and keep per-bin base offsets compatible with the supported device path; don't require optional indirect first-instance for the initial family. Independent paths for main, reflection and shadow visibility. No synchronous readback of visibility to decide what to draw.
- [ ] **Mounted.** Compare identical command/squad-level pans and zooms in dense scenery and a quiet scene. Count candidates and submissions; look for popping, missing silhouettes, and unstable shadow/reflection edges. Compare worker/direct encoding and bundle/no-bundle where available. Advance depth/occlusion only after an A/B proves the simpler culling slice and tests cover the cut/disable path.
- [ ] **Assets.** Split J into compression/mips, lifetime/pooling and pose/animation. Each slice must show its own memory, upload, first-reveal or steady-frame win and preserve stock/Workshop loads. Stress revisit/recreate; enforce a plateau after caches have warmed, accounting for deferred destruction.

## M4. Integrate one demonstrated win per domain

- [ ] **Land.** Start with one approved forest/grass scene or one costly reflection case. Touch only the needed `public/js/game/terrain.js`, `painted-grass-render.js`, `ground-composition.js`, `liquid-sheet.js` or other owning module. Use the [Map Remaster Workbench](../../map-remaster-workbench.md) for per-map look/placement changes; preserve walkability, terrain cover, readable routes and last accepted recipes. Check playable bounds, wet/dry or woodland/open control, shadows and fog.
- [ ] **Space.** Pilot one fighter-batch or beam/engine-effect improvement on visible events in a fleet engagement. Start with `public/js/game/render.js`, `public/js/gpu/programs-space.js`, and the existing fleet/showcase route. Check selected units, distant silhouettes, hardpoint aim/cues and replay parity; include a quiet fleet and a busy Workshop fleet before any general default.
- [ ] **Conquest/orbit.** Pilot one globe-target or static backdrop reuse change in `public/js/game/galactic.js` or the owning view; avoid touching `galacticfog.js` authority. Measure orbit/ground return separately and include a repeat-visit resource timeline. Keep fog, picking, routes, state and campaign controls unchanged; a smooth first transition doesn't prove repeated visits are healthy.

## M5. Lighting and image work with matched controls

**Touch points:** `public/js/game/post.js`, `public/js/sceneenergy.js`, `public/js/gpu/programs*.js`, and existing HDR/graphics settings code only when required. Use the [Remastered UI workflow](../../../.agents/skills/remastered-ui/SKILL.md) for user-facing settings or HUD changes.

- [ ] **Red/green.** First isolate a proven costly existing pass or clearly identified visual issue. Pin render resolution, AA, settings, visible cues and relevant history resets. Implement one variant: e.g. lower-cost shadow refresh, lower-resolution AO resolve, bounded reflection refresh, or a better edge filter. Keep default off while reviewing. No global temporal AA, renderer rewrite or HDR default bundled with an unrelated fix.
- [ ] **Mounted.** Run both stills and camera pans; measure busy/faint/cold scenes with HDR and SDR where relevant. Exercise camera cuts, pause/resume, reduced motion/flash settings, disocclusion, window resize, and a no-HDR/non-WebGPU fallback. Check player visibility at actual RTS camera heights, not just photo mode. Reuse `tools/check-tactical-image.cjs` and `tools/check-battle-atmosphere.cjs`; those accept `LOOK_DOMAIN` and `LOOK_BACKEND` for applicable routes. Add pass-specific tests when the existing check doesn't actually enable the candidate.

## M6. Only adopt tools that shorten an existing workflow

- [ ] **Red/green.** Pick a real remaster or display diagnosis for K09–K20. Start with existing remaster audition/diagnostic tooling, not a second editor. Add a fixture that catches a real defect and verifies restoration. For a performance tool, measure whole-turn time including readback and private image generation; normal battle frames must not take that hit.
- [ ] **Mounted.** Compare one defective scene and one unchanged control. Verify fog/observer permissions, that the overlay is private/opt-in, and that screenshots and local paths stay in the existing private evidence location. Leave photo-mode and speculative previews out of the release path if they don't solve a current problem.

## M7. Release gates for every adopted item

- [ ] **Correctness and coverage.** Run the focused fixture and live mounted comparison. Report direct, worker, no-bundle and forced WebGL outcomes, plus unsupported optional-format/limit cases. On the rollout matrix include one integrated or low-end reference device and one discrete reference device; include the packaged Windows WebView and affected browser platforms. Unsupported or untested configurations don't qualify for default-on. No software adapter result stands in for a hardware performance claim.
- [ ] **Determinism and privacy.** Run the relevant subset of `npm run test:lockstep`, `npm run test:lockstep-land`, `npm run test:lockstep-galaxy`, `npm run test:space-mirror` and `npm run test:space-direct` as integration dictates. Compare matched game ticks/state with feature off and on, not just whether the match boots. Use the [Replay & Desync Lab](../../../.agents/skills/replay-desync-lab/SKILL.md) to locate a differing authoritative field. For visibility changes, inspect GPU input eligibility, not just final pixels. Add one stock and one pinned Workshop case from the [compatibility workflow](../../../.agents/skills/stock-workshop-compatibility/SKILL.md).
- [ ] **Performance.** Verify each intended build identity; match data, route, settings, seed/game tick, viewport, backend, adapter, client, power mode and frame cap between legs. Record warm p50/p95/p99, repeated runs (at least two matched pairs in alternating order), cold/reveal samples, uploads and owned bytes. Use the existing p95 comparison floors (10% **and** 1 ms by default) as a starting decision threshold, with baseline noise and repeated results. For a performance promotion, require a repeatable frame improvement on a target busy case and no harmful regressions in quiet/fallback cases. If a frame cap hides the effect, use a pinned uncapped comparison and describe the normal capped behavior separately. Visual candidates need a visible win and a predeclared cost budget; do not market them as optimizations unless measured.
- [ ] **Visual.** Open matched screenshots/pans. Inspect silhouettes, fog, team colors, readability, shadow/reflection continuity, flicker, and off/restored behavior. Record key differences and whether they are intended; never use checksum equality as the only art review. Any change affecting first battlefield reveal must preserve an actual first visible frame, not only a later warm shot.
- [ ] **Operational.** Soak repeat battles and Conquest revisits; test pause, resume, device-loss handling, resize and disabled/re-enabled paths. Ensure sizes and allocations plateau, no validation spam, no indefinite `mapAsync`/pipeline wait, and no unintended full-site fallback on a local failure. Exercise a reduced-motion/low preset and an unsupported renderer control.
- [ ] **Nightly gate.** Before promotion run the required project gate via `node tools/verify-nightly.mjs` ([Verify pilot](../../verify-pilot.md)), record exact status/log, plus the mounted results. A failing full Verify is not a pass because a focused test is green. Default-on or publishing needs separate approval.

**Disposition per backlog ID:** `baseline → eligible → opted-in → proposed default → shipped`, or `retain / defer / reject / blocked` with reason. Record `ID | scoped files and flag | baseline and candidate build labels | evidence paths | compatibility/fallback result | measured or unknown | rollback`. Items can share one receipt only if it exercises each claimed behavior. A rejected idea with evidence counts as evaluated, not implemented. Preserve the last known-good renderer path until a default has passed and its rollback is known.
