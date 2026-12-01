# Graphics and navigation reference review

**Recommendation:** Keep Universal's existing renderer and ground pathing. Use Shade to inform a focused performance experiment, Ashes to inform lighting, Learn Wgpu as an implementation reference, and the other two as tooling references. This was a source review, not a new benchmark.

## Shade — strongest performance reference

[Usnul's thread](https://discourse.threejs.org/t/shade-webgpu-graphics/66969) describes GPU-resident draw preparation, conservative occlusion culling, visibility-buffer shading, and several post effects. Later posts include [a public demo](https://discourse.threejs.org/t/shade-webgpu-graphics/66969/173) and identify [the engine's intended license as commercial](https://discourse.threejs.org/t/shade-webgpu-graphics/66969/159); this is a reference, not an open-source drop-in. The often-quoted [million-object demonstration](https://discourse.threejs.org/t/shade-webgpu-graphics/66969/7) was an artificial scene on the author's RTX 4090, not a prediction for Universal or lower-tier hardware.

Universal [already uses CPU frustum tests, CPU-populated indirect arguments, and render bundles](../public/js/gpu/renderer.js), and the [painted grass path already instances blades by tile](../public/js/game/painted-grass-render.js). The potential win is doing less CPU selection/upload work for a proven hot family, not merely adding instancing or indirect draws. If a dense land profile confirms that overhead, test GPU frustum culling and compaction for one opaque instanced scenery family. Compare CPU-visible IDs, CPU render time, GPU pass time and frame-time tails against the existing path at matching settings. Start with frustum culling before adding depth-based occlusion; check zoom, camera cuts and secondary views. Keep WebGL on the current path and keep simulation and fog-of-war eligibility on the CPU.

The [existing staged Abregado Rae receipts](superpowers/plans/webgpu-nightly-integration.md#m0-instrument-and-pin-the-baseline) point to looking at CPU render work first on that one machine. They do not establish a game-wide bottleneck. Profile dense land and a lower-tier adapter next. If the GPU is already the limit, reduce the cost of the measured hot pass rather than adding compute by default.

## Ashes — lighting reference, not a renderer replacement

The [Ashes README](https://github.com/but0n/Ashes) shows a WebGL2 engine with PBR, HDR and ray-tracing and dynamic-GI demos. [GitHub metadata](https://api.github.com/repos/but0n/Ashes) lists the last push as November 2022; the [repo license](https://github.com/but0n/Ashes/blob/master/LICENSE) is MIT. The useful visual idea is indirect fill that makes shaded objects feel grounded. Test an improvement to the [existing atmospheric light and contact/bounce settings](battlefield-depth-upgrades.md) on Endor, at both command and squad zoom. Look for distinct silhouettes and team colors without crushing shadows during a pan; measure the cost at matched settings and keep the existing fallback. A full GI or ray-traced-shadow implementation is not the first step.

## Learn Wgpu — useful documentation, not a migration

[Learn Wgpu](https://sotrh.github.io/learn-wgpu/) teaches Rust's `wgpu`. Its [WGSL memory layout](https://sotrh.github.io/learn-wgpu/showcase/alignment/), [instancing](https://sotrh.github.io/learn-wgpu/beginner/tutorial7-instancing/) and [compute](https://sotrh.github.io/learn-wgpu/compute/introduction/) chapters translate conceptually to Universal's JavaScript/WGSL. Cross-check actual buffer layouts and API behavior against the [WebGPU](https://www.w3.org/TR/webgpu/) and [WGSL](https://www.w3.org/TR/WGSL/) specs. There is no reason to port the renderer to Rust to apply those patterns.

## recastCLI.js — possible offline map check

The [wrapper README](https://github.com/but0n/recastCLI.js) documents native CLI/Node tooling that bakes navigation geometry; [Recast upstream](https://github.com/recastnavigation/recastnavigation) separates baking from Detour's runtime queries and DetourCrowd's movement. The [wrapper last pushed in June 2022](https://api.github.com/repos/but0n/recastCLI.js); its [license file](https://github.com/but0n/recastCLI.js/blob/nodejs/LICENSE) says MIT while its [package metadata](https://github.com/but0n/recastCLI.js/blob/nodejs/package.json) says ISC, so verify terms before reuse. If map authors need a second opinion on static route clearance, compare an offline overlay with the game's [authored passability and dynamic gates](../public/js/game/landpath.js) for two unit widths on a known choke point. Use [Tatooine Crowd Pinch](battle-scenario-lab.md) to distinguish a bad static route from a formation or local-movement issue. No runtime pathing replacement or speedup follows from the bake.

## React Three Fiber — borrow preview patterns

[React Three Fiber](https://r3f.docs.pmnd.rs/getting-started/introduction) is a React renderer for Three.js. Its optional [WebGPU example](https://r3f.docs.pmnd.rs/api/canvas#webgpu) initializes Three.js's WebGPURenderer; it would not optimize Universal's custom renderer. Its [render-on-demand pattern](https://r3f.docs.pmnd.rs/advanced/scaling-performance) is useful for an idle ship or asset preview, but can be applied without bringing React into the battle loop or rewriting the UI. Only test it where a preview still redraws while idle.
