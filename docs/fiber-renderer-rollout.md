# Nightly’s default gameplay renderer: React Three Fiber + Three r182

Nightly opens page-owned space battles, land battles, and Galactic Conquest with a real React Three Fiber root driving Three.js r182 WebGL2. This applies to stock and mounted Workshop content; game objects, commands, simulation, saves, and load-order precedence are unchanged. The desktop staging and web production builds generate their own renderer bundles and data tables from the isolated lockfile.

## Play it

Open [local Nightly](http://127.0.0.1:9380/) with no preview flag. To run it from a clean development checkout:

```sh
npm ci --prefix renderer-stack --ignore-scripts
node renderer-stack/build.mjs --minify
node server.mjs --universal --port 9380
```

Open a fresh tab (or refresh the title page) with `/#native` to compare the old automatic renderer selection, or `/#webgl` to force legacy WebGL. For a direct game URL use `?renderer=native` or `?webgl`. These overrides follow Universal profile and Workshop launches in that window; they are not saved preferences.

The cinematic space look is on by default for stock and Workshop tactical space maps, including campaign battles and replays. It uses the mounted map's own planet and textures, a fixed Terminator key derived from the map light, Takram scattering, a 9,096-star catalog, and ACES tone mapping. The planet turns at 0.30° per battle second. Full globes rotate in place; spherical caps (used for close orbital maps) scroll their surface longitude instead of exposing a cut edge. Stock FoC Abregado Rae keeps its reviewed framing and lighting.

Stock and Workshop maps keep their authored backdrops under the catalog stars, including maps with a fitted 3D planet. The reviewed stock FoC Abregado Rae shot is the exception. If there is no usable 3D planet, a separate backdrop globe adds a slowly rotating, atmospherically lit view of the nearest distinct world in the mounted chart. The battle location comes from the campaign/operation selection or authored map metadata. The globe is a procedural depiction, not transplanted terrain or canonical planet art. It sits near an edge of the authored opening view and does not follow the live camera. If the map has no charted location or neighbor, the globe is an unnamed distant world rather than a made-up named neighbor.

Planetlight is on by default in the Fiber battle draw. It measures the mounted globe’s surface color once (or uses the distant globe’s generated palette), then accounts for how much of its sunlit face the battlefield sees. The shared hull shader applies tint, apparent size and distance, and the facing of each surface, so a nearby globe can fill the shadows on ships and stations while a distant globe contributes much less. No planetlight is applied to the sky, HUD, or ground.

On devices without a floating-point color buffer, the look omits Takram scattering. Missing assets or a failed composite retain the authored image on Fiber; if Fiber itself cannot start, the native renderer is used. The look does not change the ground, Conquest galaxy view, or simulation. Explicit render-worker surfaces and auxiliary UI renderers still run on their native paths.

## Verification

- Verify Nightly and `node tools/build-app.mjs --stage` passed; the staged desktop assets are not an installed WebView rehearsal.
- Matched stock FoC space captures used the same fleet, camera, and simulation time. Native override, missing Fiber module, and missing Takram table were checked separately. Base-game EaW space, stock FoC land, and Equal Footing Conquest map, ground, and orbit transitions passed.
- The installed-era matrix passed stock and all six primary Workshop era packs on the plain URL, including Fall of the Republic. A separate ordered Workshop launch for `2083545253` also passed. The matrix checks live draws, asset precedence, and tactical save readback; it does not cover every campaign or ordered stack.
- A mounted tactical replay passed on Fiber with matching replay checksums. Globe and cap fixtures verify that centers stay fixed and rotation stops with the battle clock. Live multiplayer, recovery from an in-progress GPU context loss, and a clean installation were not verified.

### Tactical portraits and weapon feedback

For the command bar, mounted portraits win when present. Missing art can use a standalone texture or a still of the mounted unit model; a class symbol remains if neither can load. The Kuat production check removes the icon references only in a disposable session and verifies that occupied cards retain their art and prices. The fleet check covers selected units and hero portraits.

The mounted weapon check issues attack orders, measures damage, and reads back the laser and missile batches separately. It also checks decoded weapon sounds at nonzero Web Audio gain. The FotR fixture on Kuat uses a CR90 and an Arquitens, including the particle-only concussion missile; it verifies that the authored emitter attaches and the missile head paints pixels. The stock control uses the Abregado Rae fleet fixture. These cases do not audit every unit or verify physical speaker output.

```sh
node tools/check-kuat-production-art.cjs --missing-art
node tools/check-kuat-production-art.cjs --stock --missing-art --native
node tools/check-kuat-fleet.cjs --missing-art
node tools/check-battle-weapon-feedback.cjs --fotr
node tools/check-battle-weapon-feedback.cjs
node tools/check-battle-weapon-feedback.cjs --webgl
```

### Installed space coverage

The mounted Kuat check passed in both stock editions and in all six primary packs: Thrawn’s Revenge, Fall of the Republic, Revan’s Revenge, Awakening of the Rebellion, Awakening of the Clone Wars, and Empire at War: Remake. The newer distant-world check verified the added Atzerri globe on stock Bespin Beatdown and the Rendili branch on Remake Kuat. Large authored foregrounds can occlude the far world; it stays at its map-space location rather than being drawn over the battle.

Seven isolated battles using the same Universal playset game server passed: both saved multi-item collections, four Fall orders with one normally disabled add-on each, and Fall with add-on `3451902172` alone above the parent (its file is completely overridden in the saved order). Across those cases all 17 installed add-ons had effective files in a passing order. The checker validates mounted IDs, effective file bytes, live orbital frames and the visible canvas. It does not retest the Workshop desk’s preparation flow, every add-on feature, or every map and load-order permutation. Three additional Steam entries (`3553379672`, `3553379860`, `3553395026`) are retired notices with no game data and are not playable mounts.

Before the distant-world change, the wider sweep passed **100 space battles: 10 distinct maps in each of the two stock editions, six primary packs and two saved collections** (49 distinct TED filenames across all mounts). It verified the exact map, edition, mounted order, advancing orbital frames, catalog signature and non-blank canvas. 73 battles used Takram on a modeled planet; 27 used the sky-only path. Both Awakening packs were tested through the mounted Universal frame after their isolated Playset title route timed out. The other mounts used isolated playset servers; the sweep checks rendering during opening gameplay, not startup performance or hours of play.

```sh
node tools/test-renderer-stack.mjs
node tools/check-fiber-orbit.cjs
node tools/check-fiber-mod-orbits.cjs
node tools/check-fiber-mod-orbits.cjs --distant
PLANET_BOUNCE_CHECK=1 node tools/check-fiber-orbit.cjs
node tools/check-fiber-mod-orbits.cjs --bounce --only 1976399102
node tools/check-fiber-mod-orbits.cjs --distant --bounce --only 1770851727
node tools/test-planet-bounce-phase.mjs
node tools/test-orbit-neighborhood.mjs
node tools/check-fiber-addon-orbits.cjs
ORBIT_MAPS=10 ORBIT_JOBS=2 node tools/check-fiber-space-sweep.cjs
node renderer-stack/test/orbit-anchor.test.mjs
BASE_URL=http://127.0.0.1:9380/ BENCH_EDITION=eaw BENCH_BATTLE=space BENCH_BACKEND=fiber node tools/bench-universal-skirmish.cjs
BASE_URL=http://127.0.0.1:9380/ BENCH_BATTLE=land BENCH_BACKEND=fiber node tools/bench-universal-skirmish.cjs
BASE_URL=http://127.0.0.1:9380/ GC_FIBER=1 node tools/bench-conquest-views.cjs
BASE_URL=http://127.0.0.1:9380/ REPLAY_FIBER=1 node tools/check-physics-replay.cjs
COMPAT_BASE_URL=http://127.0.0.1:9380/ node tools/check-installed-compatibility.cjs --only era
COMPAT_BASE_URL=http://127.0.0.1:9380/ node tools/check-installed-compatibility.cjs --order 2083545253
```
