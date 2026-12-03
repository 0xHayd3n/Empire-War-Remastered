# Browser Edition v0.1.30 land Battlefront on Universal

Universal keeps its deployment screen, first-person kit, aim and roll controls, camera settings, and terrain renderer. Browser Edition's overhead space battle now runs inside an active land Battlefront match. A supported faction pair uses its own mounted space roster. Land-only and foreign detachment pairs without two usable space sides keep the existing sky without substituting another faction's ships. This does not add a fleet to ordinary RTS skirmish, replay, or benchmark sessions.

Overhead strikes enter the existing land damage and crater paths. In Battlefront multiplayer, the host publishes accepted crater stamps through `ShooterNet`: a joining peer receives the existing field, followed by live stamps. The peer draws the same surface without becoming a damage or terrain authority. This is not mixed-build interoperability. Universal still uses its own bounded crater mesh and land Battlefront implementation.

The balance port normalizes eligible hits against regular soldiers (10 infantry body hits, 4 vehicle or emplacement body hits, 3 melee hits, before bonuses). Heroes, explosives, other ineligible targets, and ordinary RTS keep authored damage. Basic rifle range is matched across the mounted sides, bots favor ranged infantry and draft vehicles by cost tier, and incoming vehicles count toward the cap. The finite Conquest deployment pool still uses its authored companies. Bots spread across posts, melee-only lineups charge instead of seeking cover, and teams out of tickets get a 90-second last stand rather than an unlimited holdout. Universal still uses its own HUD and controls.

Supported soldier models now use the full-body rig in third person: gait follows movement, hips turn without changing aim, and the skeleton handles the dive roll without the old whole-model tumble. Nearby soldiers can use the same rig. First person keeps Universal's hand kit, and unsupported bodies, melee and vehicles retain their existing presentation.

## Recheck a built candidate

Through the mounted Universal title, choose **Play → Single Player → Skirmish**, select a land map, and enable **Play this match in Battlefront mode** if needed. On stock Kuat, the space fleet starts advancing during the match while Universal deployment stays available.

```sh
BASE_URL=http://127.0.0.1:9446/ node tools/check-battlefront-overhead.cjs --balance
BASE_URL=http://127.0.0.1:9446/ node tools/check-battlefront-overhead.cjs --rig
BASE_URL=http://127.0.0.1:9446/ UI_TEST_BATTLE=1976399102 node tools/check-battlefront-overhead.cjs --fallback
npm ci --prefix lobby
BASE_URL=http://127.0.0.1:9446/ node tools/check-battlefront-crater-sync.cjs
BASE_URL=http://127.0.0.1:9446/ node tools/check-battlefront-crater-sync.cjs --direct
BASE_URL=http://127.0.0.1:9446/ node tools/check-battlefront-crater-sync.cjs --switch
npm run test:battlefront
```

The stock check observes fleet models and advancing combat ticks in the land scene and stages one impact through the production terrain path. `--balance` also stages a stock body hit (90% health remaining) and ages a real mounted game's last stand across the cutoff; it does not measure full-match faction win rates. `--rig` deploys a stock soldier, walks, rolls, and switches to the first-person kit using the normal input bindings. The Workshop control uses Fall of the Republic Kuat with the default foreign Empire/Rebel seats; it checks fallback, not the mod's native space roster. The multiplayer check compares the actual drawn height offset after a staged host stamp in two fresh local browser contexts. The default path forces the private loopback relay. `--direct` leaves ICE alone and requires actual `RTCDataChannel` delivery of the baseline, periodic roster snapshots and live crater, with zero relayed game payloads. `--switch` then breaks the host's direct connection and requires a subsequent stamp to cross the relay with both players still seated. It does not guarantee recovery of an in-flight packet, internet/NAT traversal, hot join into a running battle, every Workshop order, or cross-version sessions. The focused tests cover baseline/live ordering and duplicate suppression in process.
