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

The terrain-effect inventory found no Workshop-owned terrain/liquid at the active paths among the 23 mounted profiles checked. To exercise the positive ground and ice path without changing the installed mod, set `SWR_EFFECT_FIXTURE` to a private disposable directory containing the two files in the [terrain fixture recipe](workshop-terrain-effects.md#evidence). That test intercepts only the two mounted effect requests in the disposable browser; `?base` requests are unmodified. It does not establish that the stock Workshop package uses those effects. Water and lava mode inputs are covered by focused tests; the ice draw is not a claim that every mod's water and lava render correctly.
