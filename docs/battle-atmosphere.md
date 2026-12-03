# Battle lighting and atmosphere

In the Universal Nightly window, open **Settings → Video → Graphics Quality → All battles → Battle lighting and atmosphere → Atmospheric**. The setting takes effect in the current battle. **Current** is the default; it restores your existing lighting choices without changing their saved values. **Battle realism → Off** bypasses the new mode even if Atmospheric is saved.

- **Land:** sunlight and sky fill light terrain and units together, and local ground color fills the undersides of nearby objects. On maps with authored fog, the depth of the air between the camera and each surface controls the haze. Low ground is hazier than ridges, and the near camera stays clear. A map without enabled fog gains lighting but no invented mist.
- **Space:** the Deep space lighting response and the authored sky light the fleet. A modeled planet gives directional bounce and a sunlit limb where supported; a flat backdrop does not add fictional bounce. Linear incident lighting keeps the color of engines and explosions before display on devices with floating-point blending. The existing display-space path remains the fallback.
- **Both:** a shared SDR highlight roll-off scales RGB together rather than whitening individual channels. The calibrated HDR output bypasses that curve. Models, team paint, orders, fog of war and HUD are not replaced. Shadows and bloom still have their own switches. There is no DLSS or RTX requirement.

## Compare at battle zoom

Use stock Forces of Corruption **Endor** (land) and **Abregado Rae** (space). Compare Current and Atmospheric in the same battle and at the same zoom, then pan and check that silhouettes and team markers remain legible. The mounted stock checks need Chrome and Playwright Core. Captures contain installed game assets and stay outside the repository.

```sh
LOOK_DOMAIN=land node tools/check-battle-atmosphere.cjs
LOOK_DOMAIN=space node tools/check-battle-atmosphere.cjs
# Repeat both with LOOK_BACKEND=webgl.
```

Set `BASE_URL` if the Nightly launcher uses a different local port. The check exercises the real setting, captures both looks, and switches back to Current. It prints the capture directory and writes current, atmospheric and restored PNGs plus a JSON report. `npm run test:battlefield-look` checks the override and fallback choices without requiring installed assets.

In the local 1280×720 comparison, Endor on WebGPU showed lighter shadows and more separation between the near squads and the distant tree line. In the 100-entry-per-side Abregado Rae case, both renderers showed more distinct ships against a darker sky; the modeled planet probe and floating-point blend were active. On the test machine, forced WebGL drew part of Endor's ground as flat blue in both modes. The older mounted build reproduced it in live play, so the new mode's WebGL ground appearance was not visually accepted there even though the setting, render and reset checks passed.

Short matched pans (120 warm browser intervals per mode) did not show a consistent regression on this test machine. They are not a sustained-combat or low-end benchmark. Physical HDR and Workshop campaigns were not tested.

This is a battle renderer option, not a global post-process on the menus or a map or model pack. Test on your own hardware with your usual settings. The land setup still composites legacy decals and effects; it is not a scene-linear land renderer rewrite.
