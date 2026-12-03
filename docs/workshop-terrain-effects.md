# Workshop terrain and liquid effects

A mod may ship its own copies of the game's terrain effects. The original game draws the ground with
`Terrain/TerrainRenderBump.fx` — a pass per ground layer, each over the cells that layer touches, blended by that
layer's blend texture — and the water, lava and ice with `Terrain/TerrainWater.fx`, `TerrainLava.fx` and
`TerrainIce.fx`. This port draws those effects for the maps of a mod that genuinely owns one, and leaves Universal's
own ground and liquids in place everywhere else.

## What draws what

| Case | The ground | The liquids |
| --- | --- | --- |
| No mod at all, stock or Universal packs | Universal's terrain program | Universal's own water, lava and ice shaders |
| A mod's copy of a terrain effect that is **identical** to the game's | Universal's terrain program | Universal's own shaders |
| A mod's copy that is a **rebuild** of the game's (same material values, same shader model) | Universal's terrain program | Universal's own shaders |
| A mod's copy that **adds material values** or needs a **newer shader model**, and translates at this shader detail | The mod's own passes | The mod's own sheet |
| The same file under `Terrain_Unused/`, or anywhere else | Universal's terrain program | Universal's own shaders |
| Universal's own reviewed landscape (`endor-ultra`, `*-remaster`) | Universal's reviewed recipe | Universal's own shaders |

The rule is the one `public/js/d3d9/material.js` already applies to every other shader: a mod owns an effect when its
mounted copy differs from the original game's and either takes material values the original does not or needs a newer
shader model, and the technique at the current shader detail is a single pass that translates. Nothing in this port
widens that rule, and a file merely existing at an active path is not enough.

Universal keeps, in every case:

- its ground mesh, its material and the uniforms the rest of the battle reads from it (`groundWet`, `cloudAt`,
  `clouds`, `soil`), its soil grid and its lowland value;
- its apron round the map, drawn with Universal's own terrain program;
- its reviewed landscape recipes, which keep the ground themselves;
- its crater surface, crater pits and the walking rule over them (craters are their own meshes and
  `heightAt` offsets, never a deformation of the drawn ground);
- its paving: `paveTerrain` tells the effect ground to rebuild its blend textures and cells.

When a mod's own effect does draw, Universal's ground mesh steps aside (`visible = false`) and the effect group is
added to the scene beside it, so every reader of `game.ground` still finds what it expects.

## Evidence

- `node tools/check-workshop-terrain-effects.mjs` (needs `SWR_GAME`): the installed library, file by file. Against the
  23 mounted Workshop items on this machine that ship the five terrain effects under `Data/Art/Shaders/Terrain/`, all
  115 files are either byte-identical to the original game's (90) or a rebuild of it (25). **No installed mod owns a
  terrain or liquid effect at the paths the runtime reads**, so the port changes nothing that ships today.
- `SWR_URL=… node tools/check-terrain-effect-draw.cjs`: a real land battle. Fallback (the shipping case) is checked on
  `endor-ultra` (water, landscape), `endor-original`, `yavin-remaster` and `tatooine-remaster` (recipes): Universal's
  ground mesh is the one drawn, no effect ground exists, and Universal's own water passes carry the reflection.
- `EXPECT=effect` is the positive: the ground mesh steps aside and the mod's passes and sheet are the ones in the
  scene. Building a fixture that owns them does not need a new shader: AotR's `Terrain_Unused/TerrainRenderBump.fxo`
  and `TerrainIce.fxo` copied to `Data/Art/Shaders/Terrain/` in a scratch mod folder are their own effects (shader
  model 2, and material values the original does not take) and translate, while the same mod's fog, water and lava
  copies are rebuilds. That positive cannot be observed until the mod-effect layer below is ported; until then `terrain.js` resolves
  that layer on demand, finds it incomplete, and draws Universal's own ground and liquids.
- `node --test tools/test-workshop-terrain-effects.mjs`: the layer passes, blend alphas, holes, paving rebuild, water
  parameters per mode, the shore fade and the sliding axes, without a graphics device.

## Deliberate limits

- A map drawn with a mod's own ground effect does not also run a Universal landscape recipe: the recipe replaces
  Universal's material and the mod's effect is the look the mod asked for. Recipes are chosen first, so a recipe map
  keeps Universal's ground.
- `terraindig` (digging) writes Universal's ground vertices directly and is not wired to a battle; a mod's effect
  ground is built from the map's heights and would not follow it. Nothing sets `t.dig` today.
- The reviewed shore continuation (`attachExterior`, `scenic-outskirts.js`) clones Universal's water passes onto a
  different sheet. A mod's own water has vertex colours and axes built for this map's sheet, so the continuation is
  not offered while a mod's water draws; the scenic routes then report the shallows unavailable instead of drawing
  them wrongly.

## What this needs from the mod-effect layer

`public/js/game/terrain.js` asks for these, and draws Universal's own ground and liquids while any is missing:

- `public/js/d3d9/material.js`: `loadGameEffect(shader, detail)`, `alphaBlendedEffect(compiled)`,
  `CHANGING_VALUES`, and the reflection/refraction samplers fed from `params.reflection` / `params.refraction`;
- `public/js/model.js`: `gameEffectMaterial(compiled, params, format)`.
