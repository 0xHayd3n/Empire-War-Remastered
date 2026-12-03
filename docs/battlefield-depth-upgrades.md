# Battlefield depth upgrades

In Universal Nightly, open **Settings → Video → Graphics Quality → All battles**. The three controls default off and are independent. The shadow and material upgrades target strategy battles; first-person land combat keeps its prior lighting and material path. Switching them does not change orders, fog of war, damage, saved games, or installed art.

- **Layered blast smoke** adds depth-tested plumes to large visible explosions on land and in space. The effect is local; there is no fog layer over the fleet. It supplements the original explosion and smoke effects. Up to six plumes use three independently placed layers each, with baked density and a warm sun side. This is a depth-layered approximation, not runtime volumetric scattering or sun shafts.
- **Contact shadows and bounce** adds a short depth trace toward the sun over the existing cast shadows. The trace only uses nearby surfaces visible to the camera. It skips the sky and the submerged bed; it does not replace the cast maps or darken the HUD. It also enables local painted-ground fill on land and bounce from a modeled planet in space when available. Turning off **Shadows** leaves the bounce but skips the depth trace.
- **Battlefield material response** uses the authored highlight mask on compatible opaque meshes so unpolished paint doesn't get a bright edge as soon as it grazes the camera. It varies the sample footprint on eligible loose terrain, using the same paint and normal maps, to break up repetitions. It does not change terrain paint boundaries or alignments on paving, replace texture packs, infer metalness, or modify any art. Remaster-specific terrain paths retain their own treatment.

## Mounted comparison

Use Chrome and the mounted Universal stock profile. Art and comparison images stay local; the check prints the output path in the OS temp directory.

```sh
LOOK_PASS=contact node tools/check-battle-atmosphere.cjs
LOOK_PASS=materials node tools/check-battle-atmosphere.cjs
LOOK_PASS=smoke node tools/check-battle-atmosphere.cjs
# Add LOOK_DOMAIN=space for stock Abregado Rae (100 roster entries per side).
# Repeat with LOOK_BACKEND=webgl; use LOOK_WORLD=Tatooine for a dry land control.
```

Use `BASE_URL` to select the Nightly launcher if it runs on a separate local port. The check uses the real option, verifies keyboard and reload behavior, and captures off/on/off at the same camera and battle time. The 1280×720 stock comparisons covered Endor on WebGPU, Tatooine on WebGL, and Abregado Rae on both. Terrain repetitions and hull highlights changed without moving paint boundaries; the contact pass used actual scene depth and restored the baseline when disabled. Its test also switches off just the directional trace during composition to distinguish it from the ground or planet bounce. The smoke check triggered one controlled blast through the normal effect hook, then confirmed that an opaque surface in front of it blocked the plume on both backends. Brief matched pans are not sustained-combat or low-end benchmarks. No RTX hardware is required for these effects.
