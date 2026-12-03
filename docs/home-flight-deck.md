# Flight Deck: first-screen preview

Open `/#flight-deck` on a Universal launcher running this checkout. This is the first interactive Home, not the campaign survey or the matchmaking screen. The bare URL and the earlier previews are unchanged.

**Decision:** Start a new activity or resume a checkpoint without entering an intermediate Play page. The deck brings Solo and Multiplayer to Home; their buttons disclose actual modes, without opening or launching one. Workshop is a direct destination. Continue keeps its existing save revalidation. Settings remains in the existing System menu behind the gear; no duplicate control. Army Painter and the other system actions remain reachable.

| Path | Player decision and commitment | Recovery |
|---|---|---|
| Archive-defined stock | Decide Solo vs Multiplayer at title, then choose an activity in native staging. | Keep authored availability and dialog routing. |
| Default Universal | Home → Play shows Solo and Multiplayer tabs; mode activation enters its setup/lobby. | Keep the standard path and its focus returns. |
| Flight Deck | **Solo → Skirmish** on Home. Opening a gate never mounts another profile or launches a match. Activating a mode opens the same setup as before. | Esc collapses the current gate and refocuses it. Back from setup or matchmaking returns to the still-open gate and the exact mode button. |

The white type and quiet registration marks are from the mounted Galactic Conquest loading plate (`public/briefing.css`); the orbit scene stays fixed instead of being replaced by a different card image for each gate. Destination names are plain text with a chevron indicating disclosure or navigation, not invented insignia. The Overview → Detail relationship borrows from the mounted planet zoom. For behavior, the [No Man’s Sky building grid](ui-game-reference-study.md#no-mans-sky--separate-browsing-from-manipulation) separates discovery from action; we borrow that separation, not its density or copy. Here the activity list appears under its parent in the same scene and is not a second mode screen.

Run `node tools/test-home-flight-deck.cjs` for the mounted stock check; set `SWR_FLIGHT_HOME_SHOTS` to an existing absolute directory for captures. The checks cover keyboard and emulated touch, narrow/no-art/reduced-motion layouts, and returning from real Skirmish setup, Settings, Matchmaking, Custom Games, and Workshop. The default Home and earlier launch deck have separate regression suites. Joining a game, hardware controller input, and Workshop profile mounts are outside this preview's checks.
