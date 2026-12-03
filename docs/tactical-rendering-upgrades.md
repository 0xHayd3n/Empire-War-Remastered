# Tactical rendering upgrades

Three independent options in **Settings → Video → Graphics Quality**. They default off and do not change orders, stats, or installed assets.

| Section | Option | What changes |
| --- | --- | --- |
| Image quality | **Steady battle image** | Filters unresolved texture detail and uses more samples around thin silhouettes at native resolution with Standard AA. At reduced resolution it keeps the selected input size and upscaler. No frame history, motion blur, or frame generation. |
| All battles | **Enhanced combat effects** | Adds short, expanding shock rings and light on nearby units and eligible smoke for large visible blasts. Keeps existing smoke, shield and explosion assets and the battle simulation. |
| Land battle lighting | **Linear land lighting** | WebGPU preview: mixes terrain, units, water reflections, and additive effects into a floating-point scene before bloom and display. WebGL and first-person battles keep the current path. A physical HDR display is not required. |

## What to look for

Use a stock space battle over **Abregado Rae**. Move the camera slowly over fighters at command zoom, then try **Balanced 67%**. Steady battle image does not change the render-scale setting or upscale the HUD. Native overhead is bounded by the device limits and a 2560×1440 internal scene pixel budget; whole-frame supersampling and low-scale presets take precedence. The extra native samples still cost GPU time.

In an **Endor** land battle, compare the route past the shallows, squads, and tree line on WebGPU. Linear land lighting preserves the opacity and stencil/depth masks. Ground decals and water transmission still use the existing multiplicative blend factors; reflections are rendered on the original reflection target, then converted when composited as light. This is linear scene compositing, not a rewrite of every archive material or a release-certified HDR pipeline.

## Verification

```sh
LOOK_FILTER=steady node tools/check-fleet-coverage.cjs
LOOK_FILTER=steady LOOK_BACKEND=webgl node tools/check-fleet-coverage.cjs
LOOK_DOMAIN=land node tools/check-tactical-image.cjs
node --test tools/test-fleet-coverage.mjs tools/test-blast-field.mjs tools/test-battle-impact-fx.mjs
```

The mounted 1080p Abregado Rae check measured about **28% lower fighter-edge variation** on both backends in its subpixel pan, with no residual image when fighters left. It also ran a brief live pan while fighters moved. This is not a low-end hardware benchmark or an FPS guarantee.

A 15-blast presentation fixture in Endor and Abregado Rae showed at most 10 rings at once on WebGPU, with the image returning to the baseline when the rings were hidden. This isolates the visual path; it is not a sustained-combat benchmark. Shield ripples and volumetric smoke are not part of this pass.

A mounted Endor check confirmed a 16-bit floating-point scene, an extended WebGPU canvas with values above SDR white, and return to SDR. It emulated only the display capability signal; physical HDR output was not tested. On WebGL the switch now leaves the original path active. Endor's preexisting WebGL terrain issue remains outside this change.
