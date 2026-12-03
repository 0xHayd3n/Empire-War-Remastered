# Browser Edition v0.1.30 land Battlefront on Universal

Universal keeps its deployment screen, first-person kit, aim and roll controls, camera settings, and terrain renderer. Browser Edition's overhead space battle now runs inside an active land Battlefront match. A supported faction pair uses its own mounted space roster. Land-only and foreign detachment pairs without two usable space sides keep the existing sky without substituting another faction's ships. This does not add a fleet to ordinary RTS skirmish, replay, or benchmark sessions.

Overhead strikes enter the existing land damage and crater paths. In Battlefront multiplayer, the host publishes accepted crater stamps through `ShooterNet`: a joining peer receives the existing field, followed by live stamps. The peer draws the same surface without becoming a damage or terrain authority. This is not mixed-build interoperability. Universal still uses its own bounded crater mesh and land Battlefront implementation; upstream's separate soldier rig, balance rewrite, and HUD were not substituted for it.

## Recheck a built candidate

Through the mounted Universal title, choose **Play → Single Player → Skirmish**, select a land map, and enable **Play this match in Battlefront mode** if needed. On stock Kuat, the space fleet starts advancing during the match while Universal deployment stays available.

```sh
BASE_URL=http://127.0.0.1:9446/ node tools/check-battlefront-overhead.cjs
BASE_URL=http://127.0.0.1:9446/ UI_TEST_BATTLE=1976399102 node tools/check-battlefront-overhead.cjs --fallback
npm ci --prefix lobby
BASE_URL=http://127.0.0.1:9446/ node tools/check-battlefront-crater-sync.cjs
node --test tools/test-battlefront-overhead.mjs tools/test-battlefront-crater-sync.mjs
```

The stock check observes fleet models and advancing combat ticks in the land scene and stages one impact through the production terrain path. The Workshop control uses Fall of the Republic Kuat with the default foreign Empire/Rebel seats; it checks fallback, not the mod's native space roster. The multiplayer check opens two independent clients through a private reliable loopback relay and compares the actual drawn height offset after a staged host stamp. It does not test direct peer-to-peer links, late-join transport, every Workshop order, or cross-version sessions. The focused tests cover baseline/live ordering and duplicate suppression in process.
