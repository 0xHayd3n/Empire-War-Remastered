# Nightly WebGPU opportunity backlog

**240 ideas for Empire at War Remastered.** This is a triage list, not a claim that an item is missing, supported by every adapter, or worth shipping. Where Nightly already has an effect or optimization, the item means measure, extend, replace, or preserve it as stated—not build a second copy. [Superpowers integration plan](superpowers/plans/webgpu-nightly-integration.md) maps every ID to a milestone and a decision gate.

**Labels:** `Build` = planned foundation or narrowly scoped integration; `Measure` = prototype only if the existing path is a bottleneck; `Look` = optional visual candidate, subject to readability and performance review; `Keep CPU` = keep the existing authority, with at most a separately approved, non-authoritative GPU experiment. IDs stay stable even if an item is rejected.

## A. Measurement and diagnostics (`Build`)

- [ ] A01 — Report the backend actually drawing the active view, not just `navigator.gpu` availability.
- [ ] A02 — Record why an adapter, device, format, or individual feature was rejected.
- [ ] A03 — Stamp reports with checkout, built artifact and mounted game identities.
- [ ] A04 — Pin edition, map, scenario, Workshop load order and camera route in run receipts.
- [ ] A05 — Record render resolution, render scale, AA, quality profile and viewport independently.
- [ ] A06 — Distinguish direct renderer, render worker, simulation worker and WebGL fallback.
- [ ] A07 — Attribute CPU time to simulation, scene traversal, command encoding, upload preparation and UI.
- [ ] A08 — Add optional GPU timestamp queries for scene, shadow, particle, post and compute pass groups.
- [ ] A09 — Resolve GPU timing queries in a delayed ring; report missing samples as unavailable.
- [ ] A10 — Record warm p50/p95/p99 frame intervals and counts above target frame budgets.
- [ ] A11 — Track cold start, first visible battle, first effect and first orbit transition separately.
- [ ] A12 — Measure bytes uploaded per frame by data family.
- [ ] A13 — Estimate owned GPU resource memory by buffer, texture and render target; don't call it device VRAM occupancy.
- [ ] A14 — Count candidates, visible instances and submitted draw calls; make debug counters opt-in.
- [ ] A15 — Show pipeline compilation latency, pending pipeline count and cache misses.
- [ ] A16 — Count dispatches, rendered passes and pass-level resolution/sample counts.
- [ ] A17 — Provide private matched stills and camera sequences, with labels for backend and feature state.
- [ ] A18 — Run repeated before/after pairs in alternating order and label same-build noise checks.
- [ ] A19 — Capture a device-loss, resize, and map-revisit resource lifetime timeline.
- [ ] A20 — Generate a copyable local diagnostic report with private inputs redacted; no automatic telemetry.

## B. Foundation, compatibility and controls (`Build`)

- [ ] B01 — Centralize capability decisions for direct and worker devices without duplicating adapter selection.
- [ ] B02 — Probe optional formats and features independently; never make optional compute a global startup requirement.
- [ ] B03 — Distinguish hardware, software and unknown adapter cases where the platform exposes reliable evidence.
- [ ] B04 — Enforce storage-binding, workgroup and buffer limits before allocating or dispatching.
- [ ] B05 — Define one versioned JS/WGSL layout contract for each shared instance buffer.
- [ ] B06 — Use feature-local resource ownership and explicit dispose hooks.
- [ ] B07 — Guard async compilation and uploads with device-generation tokens.
- [ ] B08 — Cache successful pipelines per device and variant rather than per scene object.
- [ ] B09 — Warm the first expensive pipeline behind existing load flow without delaying first reveal needlessly.
- [ ] B10 — Use bounded staging/upload pools only where counters justify them.
- [ ] B11 — Fit compute and consuming render passes into the existing frame submission when practical.
- [ ] B12 — Keep normal gameplay free from GPU result readbacks; isolate delayed diagnostics and test readbacks.
- [ ] B13 — Rebuild size-dependent resources safely after resize, DPR or render-scale changes.
- [ ] B14 — Preserve `?webgl` and the current session fallback when the device cannot be recovered.
- [ ] B15 — Give each experiment an opt-in and one-step rollback to the existing path.
- [ ] B16 — Preserve a non-bundle WebGPU path and test it separately from WebGL.
- [ ] B17 — Handle missing BC texture compression through existing fallback first; audit a compatible alternate path only if worthwhile.
- [ ] B18 — Keep reduced motion, effect density and readability controls effective on both backends.
- [ ] B19 — Add memory and work limits to quality presets rather than detecting tier from adapter brand alone.
- [ ] B20 — Rehearse background/foreground, window moves and multiple consecutive battles on the desktop app.

## C. Particles and weather

- [ ] C01 `Build` — Pilot GPU update and rendering of one existing additive spark batch in a repeatable battle.
- [ ] C02 `Measure` — Upload compact spawn events instead of uploading full particle state every frame.
- [ ] C03 `Measure` — Keep position, velocity, age and lifetime resident across frames.
- [ ] C04 `Measure` — Recycle dead slots with a bounded free list or equivalent fixed-capacity allocator.
- [ ] C05 `Measure` — Compact live particles into the GPU draw stream when sparse occupancy warrants it.
- [ ] C06 `Measure` — Generate particle instance counts for indirect draws without a CPU round trip.
- [ ] C07 `Measure` — Evaluate existing flipbook frames and color ramps on GPU where they still incur CPU work.
- [ ] C08 `Measure` — Gate off-camera cosmetic emitters conservatively without losing required re-entry effects.
- [ ] C09 `Measure` — Batch compatible emitter families while retaining blend, depth and material rules.
- [ ] C10 `Measure` — Keep long-lived engine trail segments in a bounded GPU ring.
- [ ] C11 `Measure` — Update wind advection of existing smoke sprites on the GPU.
- [ ] C12 `Measure` — Extend GPU update to existing atmospheric dust and battlefield motes.
- [ ] C13 `Measure` — Extend GPU update to rain and splash sprites independently so each can be budgeted.
- [ ] C14 `Look` — Add terrain-following drifting snow plumes in appropriate weather.
- [ ] C15 `Look` — Add restrained repulsorlift or landing dust fed by already-visible events.
- [ ] C16 `Look` — Add local wind gusts in cosmetic particle fields with smooth boundary fade.
- [ ] C17 `Look` — Add falling embers after visible vehicle or forest-side impacts.
- [ ] C18 `Measure` — Use a coarse height texture for cosmetic bounce only, with no collision authority.
- [ ] C19 `Measure` — Compare alpha-bin sorting with current CPU ordering for a bounded translucent family; preserve correct ordering if not equivalent.
- [ ] C20 `Measure` — Drive visual-only particle budgets from measured frame cost and smooth them against flicker.

## D. GPU-driven draw preparation

- [ ] D01 `Measure` — Pack static scenery bounding spheres and stable draw keys into an instance buffer.
- [ ] D02 `Measure` — Pilot compute frustum culling for one opaque instanced scenery family.
- [ ] D03 `Measure` — Compact visible instance indices into a GPU-owned list.
- [ ] D04 `Measure` — Write indirect arguments for a bounded set of existing material/geometry bins.
- [ ] D05 `Measure` — Keep stable render bundles where they help; compare their CPU cost with ordinary encoding for the pilot.
- [ ] D06 `Measure` — Choose render-only mesh LOD by projected size for one controlled family.
- [ ] D07 `Measure` — Preserve active, selected, or camera-focused units at their intended detail.
- [ ] D08 `Measure` — Apply LOD hysteresis and dither transitions to avoid zoom flicker when visually approved.
- [ ] D09 `Measure` — Add coarse cell rejection before per-instance tests in dense maps.
- [ ] D10 `Measure` — Reuse previous-camera visibility only with conservative margins and explicit invalidation.
- [ ] D11 `Measure` — Try hierarchical depth occlusion behind terrain and opaque structures; disable for invalid depth or camera cuts.
- [ ] D12 `Measure` — Use early exclusions for water reflections, shadows and secondary views independently of main-camera visibility.
- [ ] D13 `Measure` — Skip visibly empty draw bins without synchronous counter readback where command strategy permits it.
- [ ] D14 `Measure` — Batch compatible opaque units without losing custom materials or per-unit Army Painter colors.
- [ ] D15 `Measure` — Move only changed instance ranges across the CPU/GPU boundary.
- [ ] D16 `Measure` — Store static mesh attributes more compactly where precision and mod compatibility permit.
- [ ] D17 `Measure` — Evaluate clustered or meshlet-like subdivision for very large remastered meshes; no native mesh-shader assumption.
- [ ] D18 `Measure` — Test short-range visual impostors before using them for unit silhouettes important to gameplay.
- [ ] D19 `Measure` — Improve sorting/batching of transparent draws only where composition order is demonstrably preserved.
- [ ] D20 `Build` — Add CPU-reference visibility/LOD validation for sampled frozen scenes, including camera cuts and reflection views.

## E. Land terrain, foliage and water

- [ ] E01 `Measure` — Cull render-only grass cells on the GPU using the current recipe and keep-clear masks.
- [ ] E02 `Measure` — Thin grass blades by projected density without changing coverage of tactically important routes.
- [ ] E03 `Measure` — Use GPU-side foliage wind for approved families that still stream animation data.
- [ ] E04 `Measure` — Budget vegetation shadow casters separately from vegetation visible in the main view.
- [ ] E05 `Look` — Prototype distance impostors for trees with matching scale and silhouette.
- [ ] E06 `Look` — Add locally seeded canopy variation without changing stock prop placement.
- [ ] E07 `Look` — Derive render-only ground normal detail from approved terrain inputs.
- [ ] E08 `Measure` — Reuse tiled slope and material masks across terrain effects that currently duplicate work.
- [ ] E09 `Look` — Strengthen shore foam where maps actually expose water edges.
- [ ] E10 `Look` — Add local water ripples using authorized movement/effect events, never hidden x-ray wakes.
- [ ] E11 `Measure` — Reduce reflection target size or refresh rate based on visible water area and camera motion.
- [ ] E12 `Look` — Try screen-space water/ground reflections with an authored fallback at screen edges.
- [ ] E13 `Look` — Add shallow-water caustic cues where they improve depth readability.
- [ ] E14 `Look` — Add cosmetic lava flow distortion and heat shimmer on approved maps.
- [ ] E15 `Look` — Improve rain wetness variation without obscuring terrain/material landmarks.
- [ ] E16 `Look` — Add snow accumulation as a shader mask only; leave movement and cover unchanged.
- [ ] E17 `Measure` — Batch visual crater soot/decals independently of the crater gameplay state.
- [ ] E18 `Measure` — Add a bounded visual tracks and footprints cache with decay and per-view visibility.
- [ ] E19 `Look` — Add camera-friendly contact shading around roots, rocks and structures without implying blockers.
- [ ] E20 `Look` — Blend real map edges into scenic terrain without changing playable bounds or survey routes.

## F. Space battles and fleet rendering

- [ ] F01 `Measure` — Cull instanced fighter visuals only after the CPU authorizes them for that viewer.
- [ ] F02 `Measure` — Interpolate fighter render poses from authoritative snapshots on GPU where upload cost warrants it.
- [ ] F03 `Measure` — Batch distant fighter silhouettes while preserving hostile/ally marks and squad counts in the UI.
- [ ] F04 `Look` — Improve long-range capital ship silhouette LOD before reducing fine hull geometry.
- [ ] F05 `Measure` — Instance visible turrets and hardpoint visuals where model variants share layouts.
- [ ] F06 `Measure` — Move cosmetic turret articulation to GPU only if targeting, aim and hit state stay untouched.
- [ ] F07 `Look` — Make shield impact ripples more legible on visible ships, driven by existing impact events.
- [ ] F08 `Look` — Add sector-local shield visual recovery without misrepresenting actual shield strength.
- [ ] F09 `Look` — Layer thin engine plume cores and bloom wings with clear faction color.
- [ ] F10 `Look` — Add brief animated hull power surges using already-visible ability cues.
- [ ] F11 `Measure` — Batch visible laser/tracer geometry and reduce per-projectile draw overhead.
- [ ] F12 `Look` — Improve readable beam cores at zoomed-out scales without changing hit locations.
- [ ] F13 `Look` — Use cumulative visual scorch decals on surviving hull surfaces, bounded and non-authoritative.
- [ ] F14 `Look` — Add hull breach flicker/sparks distinct from actual hardpoint loss.
- [ ] F15 `Measure` — Instance cosmetic fragments from capital ship breakup without migrating the wreck solver.
- [ ] F16 `Look` — Add planet-lit limb/color cues to orbit battles, with ship silhouette controls.
- [ ] F17 `Look` — Improve local asteroid dust and parallax fields without moving playable obstacles.
- [ ] F18 `Measure` — Reduce empty portions of the space shadow/effect passes on sparse fleet layouts.
- [ ] F19 `Look` — Add scale-appropriate capital ship blast glow with a cap on HUD washout.
- [ ] F20 `Measure` — Compare light assignment strategies for dense visible fleet combat before expanding emitter counts.

## G. Galactic Conquest, orbit and previews

- [ ] G01 `Measure` — Batch galaxy stars by screen tile or backdrop layer rather than duplicating per-view work.
- [ ] G02 `Look` — Add stable parallax dust and nebula strata at strategic zoom levels.
- [ ] G03 `Measure` — Cache or reuse static galactic background passes between idle frames.
- [ ] G04 `Measure` — Batch only visible fleet token and route accents; keep overlays and picking on the CPU.
- [ ] G05 `Look` — Offer legible visible-only route glow without inventing accessible lanes.
- [ ] G06 `Measure` — Select planet surface texture detail by screen coverage and mounted assets.
- [ ] G07 `Measure` — Retain and evict expensive globe textures by visit priority and memory budget.
- [ ] G08 `Look` — Improve planet atmosphere rims and terminators with stable zoom transitions.
- [ ] G09 `Look` — Evaluate cloud-layer parallax above high-priority surveyed worlds.
- [ ] G10 `Look` — Evaluate planet night-side lighting for supported authored portraits.
- [ ] G11 `Look` — Add lightweight rings and ring shadows to applicable worlds only.
- [ ] G12 `Measure` — Prewarm orbit pipelines on imminent transition without forcing invisible asset loads.
- [ ] G13 `Measure` — Reuse compatible render targets across strategic, orbit and surface transition passes.
- [ ] G14 `Measure` — Precompute visual globe relief maps only when it beats the existing worker/cache route.
- [ ] G15 `Look` — Improve depth continuity during the galaxy-to-orbit camera handoff.
- [ ] G16 `Measure` — Render approved home or armory previews at a separate capped budget, without moving the UI.
- [ ] G17 `Measure` — Freeze static previews while hidden or idle without stalling gameplay state.
- [ ] G18 `Measure` — Upload only dirty CPU-authorized strategic fog display tiles, where compatible with the existing renderer.
- [ ] G19 `Look` — Smooth the drawn frontier of explored space without revealing information or changing `unitVisible`.
- [ ] G20 `Build` — Treat orbit, ground return and repeat visits as separate timing, memory and visual gates.

## H. Lighting, shadows and atmosphere

- [ ] H01 `Measure` — Use tiled/clustered culling for cosmetic dynamic lights after a dense-light cost baseline.
- [ ] H02 `Measure` — Cap per-tile light list overflow predictably and keep gameplay effect cues visible.
- [ ] H03 `Measure` — Refresh static and dynamic shadow layers on separate schedules where the existing split allows it.
- [ ] H04 `Measure` — Resize sun shadow targets per preset and projected coverage rather than defaulting upward.
- [ ] H05 `Look` — Improve shadow filtering at hull and building edges before adding more shadow distance.
- [ ] H06 `Look` — Try screen-space contact shadows with a stable low-quality fallback.
- [ ] H07 `Look` — Prototype horizon-aware ambient occlusion with a control for busy terrain textures.
- [ ] H08 `Measure` — Reduce AO sample count or run at half resolution where image edges remain clean.
- [ ] H09 `Look` — Add an optional froxel fog prototype (a coarse 3D grid) in one dense ground scene.
- [ ] H10 `Look` — Use restrained light shafts in forest clearings with stationary and RTS-pan controls.
- [ ] H11 `Look` — Add localized light scattering through cosmetic battle smoke without improving visibility of concealed units.
- [ ] H12 `Measure` — Use temporal filtering for volumetric noise only with motion, cut and pause handling.
- [ ] H13 `Look` — Improve dawn/dusk transitions on compatible maps without changing mission time.
- [ ] H14 `Look` — Add sky-light color separation on terrain and hulls with an existing look as reference.
- [ ] H15 `Look` — Improve lightning light decay where the existing weather design supports it.
- [ ] H16 `Measure` — Reuse sky/cube environment captures across static periods with explicit invalidation.
- [ ] H17 `Measure` — Prefilter reflections or environment mips on GPU only where upload and cold cost improve.
- [ ] H18 `Look` — Try grazing-angle highlight treatment for metallic hulls without repainting Army Painter colors.
- [ ] H19 `Look` — Tune HDR sunlight/effects against an SDR control instead of raising every emitter.
- [ ] H20 `Look` — Add gameplay-readable smoke depth and silhouette separation in one marked difficulty case.

## I. Image quality, compositing and accessibility

- [ ] I01 `Measure` — Profile the cost of current MSAA, supersampling and resolve choices at shared resolution pins.
- [ ] I02 `Measure` — Fuse compatible full-screen passes if timing improves without changing order or color space.
- [ ] I03 `Measure` — Choose an edge-aware low-cost upscale path when presets intentionally lower resolution.
- [ ] I04 `Look` — Prototype temporal AA only after establishing motion vectors, reactive masks and ghosting controls.
- [ ] I05 `Measure` — Upsample bloom, AO or volumetrics from lower resolution using appropriate edge/depth inputs.
- [ ] I06 `Look` — Tune anti-shimmer for thin ship rails, high-detail grass and wires at command zoom.
- [ ] I07 `Measure` — Try bounded dynamic render scale with hysteresis, retaining an explicit fixed-scale mode.
- [ ] I08 `Look` — Adjust tone mapping for bright planets and dark ships in the same frame.
- [ ] I09 `Look` — Test localized exposure adaptation without pulsing or delaying the first useful frame.
- [ ] I10 `Measure` — Measure compute histogram exposure only if ordinary reductions are inadequate.
- [ ] I11 `Look` — Test an unobtrusive sharpening profile that doesn't amplify sizzle or label contrast artifacts.
- [ ] I12 `Look` — Tune bloom threshold and shoulder so ability cues remain distinct on bright backgrounds.
- [ ] I13 `Look` — Add optional color grading presets that preserve team colors and selection marks.
- [ ] I14 `Look` — Offer a reduced-flash effects path whose eligibility is honored in all render paths.
- [ ] I15 `Look` — Review silhouette contrast for small units in heavy fog/vegetation under accessibility presets.
- [ ] I16 `Measure` — Suppress history updates while paused where it avoids ghosting without stale imagery after unpause.
- [ ] I17 `Measure` — Track disocclusion masks for temporal effects and reset history on camera cuts.
- [ ] I18 `Measure` — Prototype weighted blended transparency for a specifically approved cosmetic family, not globally.
- [ ] I19 `Look` — Add diagnostic heatmaps for overdraw, exposure clipping or reconstruction failure, hidden from normal gameplay.
- [ ] I20 `Build` — Keep the existing HUD/input layer native-resolution and responsive while the 3D scene scales independently.

## J. Assets, animation and memory

- [ ] J01 `Measure` — Upload compatible compressed DDS mips directly where the existing path still expands them unnecessarily.
- [ ] J02 `Measure` — Compare fast mip generation against shipped mips for applicable uncompressed textures.
- [ ] J03 `Measure` — Stream high-resolution cosmetic mips independently of compulsory first-reveal assets.
- [ ] J04 `Measure` — Reuse identical textures across maps only when mount identity and content keys permit it.
- [ ] J05 `Measure` — Budget local GPU texture caches by measured reuse rather than asset count.
- [ ] J06 `Measure` — Pool transient render targets with compatible size, format, usage and sample count.
- [ ] J07 `Measure` — Release unused battle targets and staging buffers promptly on return to menus or Conquest.
- [ ] J08 `Measure` — Repack compatible instance color and pose attributes to reduce traffic.
- [ ] J09 `Measure` — Audit current GPU skinning coverage before considering compute pre-skinning for multiple passes.
- [ ] J10 `Measure` — Reuse visual skinning results across main, shadow and reflection passes only if faster overall.
- [ ] J11 `Measure` — Keep bounded cosmetic pose palettes resident for repetitive formations.
- [ ] J12 `Measure` — Batch animation palette uploads by dirty range without affecting gameplay clip timing.
- [ ] J13 `Measure` — Evaluate lower visual animation rates at distance with interpolation and selected-unit exceptions.
- [ ] J14 `Measure` — Update visual-only flag/antenna/banner motion from GPU time instead of uploading per-frame deformation.
- [ ] J15 `Measure` — Try bounded GPU morph/deformation for cosmetic damage where approved assets have data.
- [ ] J16 `Measure` — Pack compatible effect sprites into arrays only when dimensions, formats and mip rules agree.
- [ ] J17 `Measure` — Limit variant explosion and warm only active material families after inspecting cache data.
- [ ] J18 `Build` — Test missing, malformed and overridden art with the current placeholder policy and stock/Workshop precedence.
- [ ] J19 `Measure` — Detect gratuitous buffer churn across direct/worker routes and retire old allocations safely.
- [ ] J20 `Build` — Check memory plateaus on consecutive battles, revisits and device recreation.

## K. Cosmetic physics, editor and display experiments

- [ ] K01 `Measure` — Prototype visually cheap GPU ballistic fragments driven by existing visible destruction events.
- [ ] K02 `Measure` — Update weather-driven leaf debris independently of collision-aware custom props.
- [ ] K03 `Measure` — Try heightfield bounce for tiny cosmetic debris while preserving the current wreck path.
- [ ] K04 `Measure` — Prototype cosmetic cloth sway; leave collision meshes, attachment points and action timing alone.
- [ ] K05 `Measure` — Prototype break-up dust and tiny surface fragments, not an alternate authoritative physics solver.
- [ ] K06 `Look` — Trial smoke/steam ribbons at low resolution before considering 3D fluid simulation.
- [ ] K07 `Look` — Trial superficial wake or puddle particles with a small fixed resource cap.
- [ ] K08 `Look` — Trial GPU-driven sparks on visible impacts when private particle pilot passes.
- [ ] K09 `Measure` — Compare CPU terrain-mask preview and GPU preview for map-remaster audition latency.
- [ ] K10 `Look` — Add on-demand slope/blend/plant eligibility debug views through the existing remaster workflow.
- [ ] K11 `Look` — Display projected texture density and unintended out-of-bounds scenery as author-only overlays.
- [ ] K12 `Measure` — Compare GPU vs worker visual thumbnail contact-sheet capture with bounded readbacks.
- [ ] K13 `Look` — Add a GPU-driven comparison wipe to private art audition views, not normal gameplay.
- [ ] K14 `Measure` — Bake visual-only terrain macro masks on GPU only when recipes remain reproducible and inspectable.
- [ ] K15 `Look` — Add render-only, visibility-safe range/route decals fed from existing tactical decision data.
- [ ] K16 `Measure` — Consider a cached backdrop beneath the minimap only if Canvas 2D work is material; keep clicks and real contact data unchanged.
- [ ] K17 `Measure` — Test instanced display of dense spectator battle markers with spectator visibility permissions enforced upstream.
- [ ] K18 `Look` — Add an offline photo-mode depth blur experiment, not a default RTS camera effect.
- [ ] K19 `Measure` — Compare private GPU occlusion debug views against scene geometry to diagnose culling artifacts.
- [ ] K20 `Look` — Prototype game-authoring live effect intensity previews with isolated before/after snapshots and an explicit restore.

## L. Game authority boundaries (`Keep CPU`)

These are ideas to evaluate, not ports to schedule. A GPU visual consumer must accept CPU-approved data and produce no values used by game rules, replays, saves, lockstep or AI.

- [ ] L01 — Keep authoritative pathfinding on CPU/WASM; a visual route ribbon can consume its result.
- [ ] L02 — Keep unit movement, formation steering and authoritative pose on CPU; allow visual interpolation only.
- [ ] L03 — Keep movement collision, occupancy and crossing rules on CPU; no visual mesh decides passability.
- [ ] L04 — Keep AI planning and orders on CPU; optional debug visualization consumes preapproved output.
- [ ] L05 — Keep tactical sight/line-of-sight tests authoritative on CPU; GPU may shade already-approved fog masks.
- [ ] L06 — Keep strategic discovery and stealth on CPU; GPU draws only the authorized view.
- [ ] L07 — Keep targeting, hardpoint selection and range checks on CPU; overlay shows the accepted result.
- [ ] L08 — Keep projectile/hit/line-of-fire results on CPU; visual trails cannot determine hits.
- [ ] L09 — Keep health, shield values and damage rolls on CPU; GPU receives visible presentation cues.
- [ ] L10 — Keep orders, click picking and selection authority on CPU; GPU cues must agree with the existing pick path.
- [ ] L11 — Keep economy, production and campaign progression on CPU; chart/preview rendering is independent.
- [ ] L12 — Keep AI fleets, path lanes and reinforcements on CPU; GPU tokens never advance campaign state.
- [ ] L13 — Keep scripted mission triggers and objectives on CPU; shaders cannot drive event completion.
- [ ] L14 — Keep Rapier/WASM wreck solver as the source for existing cosmetic rigid-body effects until a separate review proves replacement worthwhile.
- [ ] L15 — Keep craters' gameplay height edits, map cover, terrain identity and placement on CPU; visual marks are separate.
- [ ] L16 — Keep lockstep ticks, hashes and net protocol independent of GPU state and support.
- [ ] L17 — Keep replay and save schemas free of transient GPU state; reconstruct cosmetic state or restart it cleanly.
- [ ] L18 — Keep hidden, enemy and observer-only information out of buffers a viewer is not permitted to see, not merely masked at draw time.
- [ ] L19 — Keep menus, accessibility semantics, keyboard focus and HUD input in existing browser UI.
- [ ] L20 — Keep extended offline GPU simulations separate from normal play; require a new design decision for any future authority change.
