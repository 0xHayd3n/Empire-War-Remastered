# Universal Workshop model and planet effects

This change adapts Browser Edition's model and planet effect support through `2d800490`. It translates supported, mod-owned effects for those surfaces and keeps Universal's material for stock bytes, rebuilds and unsupported effects. It does not change Workshop load order, terrain, fog-of-war terrain passes, reflections on the stock liquid sheets, or the water, lava and ice renderers.

## Mounted verification

Use the production build of the merge candidate with a fresh browser profile. Start at the mounted Universal title and select **Play → Single Player → Skirmish → Alderaan (space)**. Use Forces of Corruption with Awakening of the Rebellion (`1397421866`) alone. The check pins `/build.json`, the mounted profile revision, the map and the actual renderer. Nothing substitutes or modifies installed assets.

```sh
export BASE_URL=http://127.0.0.1:9656/ SHADER_BUILD=$(git rev-parse --short HEAD)
node tools/check-workshop-shader-draw.cjs
node tools/check-workshop-shader-draw.cjs --webgpu
node tools/check-workshop-shader-draw.cjs --stock
node tools/check-workshop-shader-draw.cjs --original
```

Expect `Planet.fx` and `MeshBumpSpecGlowColorize.fx` on installed AotR. Fiber checks live material submissions; native WebGPU checks successful renderer draw calls. Stock and `--original` must render the fallback planet without submitting translated effects. The check is not a per-pixel comparison or throughput test. `node tools/verify-nightly.mjs` also exercises the standalone model-effect tests, including fixed-function stages, blend/depth state, skinned inputs and extra passes.

## Follow-ups excluded from this change

- **Terrain and fog.** Prior mounted AotR Polus fixtures supplied eligible ground and ice effects at the exact active paths without editing installed assets. Translated ground, fog and ice reached the live render loop on Fiber and native WebGPU; `?nomodshaders` restored Universal's paths on Fiber. Unmodified Polus kept Universal's ground and ice. Before shipping terrain translation, find a naturally installed, eligible ground effect in an active path. Verify the ground/fog draw and fallback on that load order, including paving and Universal's terrain and crater behavior.
- **Water, lava and ice.** Earlier private Endor and Shola inputs classified as rebuilds and kept Universal's water and lava. On the terrain/liquid test build `1a0226f0`, test-only effects generated from the installed game drew Endor water and Shola lava on native WebGPU and plain WebGL (12 sheet draws each in the sampled frames). Fiber showed submissions, not device counts. Endor bound and filled both scene targets. A cross-slot Shola fixture requesting both targets originally threw on missing region bounds; after the fix it drew the sheet and filled reflection and refraction on both native renderers. Opt-out restored Universal's water without fetching the fixture. These tests verify the draw path, not authored looks or pixel parity. Before shipping liquid translation, exercise genuinely mod-owned liquids at active paths and check shore fade, animation, and reflection/refraction for effects that use them, plus fallbacks.

None of the 23 previously mounted Workshop profiles had an eligible terrain or liquid override at an active path. The full terrain/liquid implementation and private probe code are preserved separately; no fixture asset bytes are part of this change.
