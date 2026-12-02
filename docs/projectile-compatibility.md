# Projectile feedback compatibility

Run the mounted checks with Universal open on `http://127.0.0.1:8590/` and Chrome installed. The runner uses fresh browser contexts and checkout modules with mounted retail/Workshop data. It does not edit installed mods, save games or collections.

```sh
node tools/check-projectile-matrix.cjs --domain space --jobs 2
node tools/check-projectile-matrix.cjs --domain land --jobs 1
node tools/check-projectile-matrix.cjs --domain land --only foc,1770851727
node tools/check-projectile-matrix.cjs --saved-stacks --only stack-1770851727,stack-1976399102 --jobs 1
node tools/check-battle-weapon-feedback.cjs --fotr
node --test tools/test-weapon-feedback.mjs
```

The matrix writes a JSON receipt to OS TEMP. It records the edition, highest-priority-first Workshop order, pack revisions when available, exact map, renderer, unit types, starting positions, seed, observed projectile definitions and sound events. It issues real attack orders and observes damage, projectile render batches/objects, impact callbacks and decoded samples with positive gain. Land checks keep startup enabled and wait for scripted companies to deploy. Revan’s Revenge and both Awakening overhauls use a 55-unit ground lane rather than testing an inconclusive shot across much of their weapon range. The opening roster supplied by Instant Battle can vary; compare the recorded engagements before comparing results. The dedicated weapon-feedback check separately reads projectile-render pixels for pinned laser and missile cases.

`--saved-stacks` opens each exact saved multi-item order on its own temporary Universal playset server, with its native title UI. It uses Instant Battle for space and Skirmish for land. It verifies which order actually loaded and never enables a disabled add-on or edits a saved collection.

The asset inventory checks projectile definitions and references against the effective mount. `unresolved` and `missingSamples` are **leads**, not blanket failures: optional/cinematic assets, aliases, localized audio and unused definitions can require different lookups. Conversely, a matching filename or event registration does not prove playback or correct visuals. A `PASS` applies only to the sampled engagement. A fixture that could not start or find a suitable pair is not evidence that the mod's weapons are broken.

## Mounted Fiber results, 2026-12-01

The mounted probe reproduced the missing space impact cue before the fix in stock FoC and Fall of the Republic, then observed registered impact events requested and decoded after it. Ground uses the same authored cue lookup and no longer drops requests through an extra random roll before the mixer.

| Edition and Workshop order | Space | Land |
| --- | --- | --- |
| Empire at War, stock | Pass: Kuat | Pass: Tatooine |
| Forces of Corruption, stock | Pass: Kuat | Pass: Tatooine |
| FoC `[1125571106]` Thrawn’s Revenge | Pass: Kuat | Pass: Ambush at Mos Eisley |
| FoC `[1976399102]` Fall of the Republic | Pass: Kuat | Pass: Ambush at Mos Eisley |
| FoC `[3417277973]` Revan’s Revenge | Pass: Kuat | Pass: Ambush at Mos Eisley; Navy vs Sith troopers |
| FoC `[1397421866]` Awakening of the Rebellion | Pass: Kuat | Pass: Tatooine; Tauntaun trooper vs Army trooper |
| FoC `[3387971722]` Awakening of the Clone Wars | Pass: Kuat | Pass: Tatooine; B1 commander vs Republic defense trooper |
| FoC `[1770851727]` Empire at War: Remake | Pass: Kuat | Pass: `L FRONTLINE MOS ALAMOS.TED`; Remake’s own Imperial and Rebel detachments |
| FoC saved Remake stack `[2794270450,1770851727]` | Pass: `ALZOC OUTPOST.TED` | Pass: `L FRONTLINE AUTUMN FIELDS.TED` |
| FoC saved Fall stack (`stack-1976399102`) | Pass: `_MP_SPACE_ATRAVIS_MADNESS.TED` | Pass: `_MP_LAND_ALDHANI.TED` |

For standalone Remake, open the Remake profile, choose **Instant Battle**, then select the land battlefield **Frontline Mos Alamos**. **Forces** defaults to Remake’s Galactic Empire and Rebellion, with a company selector for each side. No land add-on is needed. These are solo Instant Battle detachments from the same mounted Remake revision, not an implementation of the Remake land build tree or campaign rules. The previous no-companies block is resolved by using those revision-pinned detachments; their firing and impact media come from the same local Remake pack.

The tested Fall order, highest priority first: `3341658151,2083545253,2338236635,2544515545,2763504686,2999856791,3342617317,3451902172,3454095734,3466466881,3475591180,3475705333,1976399102`. A stack pass does not guarantee every layer changed projectile behavior; the [file precedence check](installed-compatibility.md) identifies shadowed files.

This does not cover every projectile, map, campaign/scripted effect, multiplayer route, disabled add-on, or reordered stack. Nothing here validates playback on a user's audio device. Verify Nightly passed separately.
