# Universal Workshop shader verification

This port adapts Browser Edition through `2d800490` to Universal's model and terrain renderers. It keeps the stock or rebuilt effect fallback and leaves authored mod order alone. The tested Workshop case is Forces of Corruption, Awakening of the Rebellion (`1397421866`) alone. Use the built mounted Universal title and fresh browser storage.

```sh
BASE_URL=http://127.0.0.1:9656/ node tools/check-workshop-shader-draw.cjs --fiber
BASE_URL=http://127.0.0.1:9656/ node tools/check-workshop-shader-draw.cjs --webgpu
BASE_URL=http://127.0.0.1:9656/ node tools/check-workshop-shader-draw.cjs --fiber --original
BASE_URL=http://127.0.0.1:9656/ SHADER_PROFILE=stock node tools/check-workshop-shader-draw.cjs --fiber
BASE_URL=http://127.0.0.1:9656/ node tools/check-workshop-shader-draw.cjs --terrain --fiber
```

The Alderaan space check records the translated `Planet.fx` and an actual Workshop model effect during the live render loop. Stock Alderaan and `--original` must not submit translated effects. The installed Polus land check must retain Universal ground and ice. The check observes drawing callbacks and shader errors; it is not a per-pixel parity or throughput score.

The terrain-effect inventory found no Workshop-owned terrain/liquid at the active paths among the 23 mounted profiles checked. The private fixture in the [terrain recipe](workshop-terrain-effects.md#evidence) supplies a known ground and ice effect from otherwise unused paths without changing the installed mod. Set `SWR_EFFECT_FIXTURE` to the directory containing the two `.fxo` files. It intercepts only the two mounted effect requests; `?base` requests are unmodified. The built Polus case submitted translated ground, fog and ice on Fiber and native WebGPU; `--original` restored Universal's paths on Fiber.

Private Endor and Shola fixtures submitted the translated ground and fog while correctly retaining the Universal **water** and **lava** paths. Their alternate liquid files were rebuilds, not eligible overrides. They can be rechecked with `SHADER_WORLD=Endor` or `SHADER_WORLD=Shola` and `--terrain --fiber --liquid-fallback` when the corresponding file is available in the fixture directory. Water and lava mode inputs have focused tests; a genuinely mod-owned water or lava effect has not been observed drawing on a mounted map.
