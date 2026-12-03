# Battlefield First · Home flow preview

Open `/#battlefield-first` on a Universal launcher running this checkout. The first interactive Home lets the player compare installed battlefields before visiting setup. The standard Home, Campaign Survey and Flight Deck still use their existing routes. Here **Set up skirmish** opens setup; only Start in the existing setup can start gameplay.

## Flow trace

| Route | First meaningful decision | State and commitment | Verdict |
|---|---|---|---|
| Stock archive-defined browser staging | Single Player → Skirmish → map. Staging owns scenario availability, teams and rules. | Picking a map is not the Play action. Evidence: archive-defined browser staging (`public/js/game/lobby.js`), not a retail executable run. | **Keep** the distinction between choosing and starting. |
| Default Universal | Home → Play → Skirmish. Its battlefield atlas uses the installed catalog, exact TED leaves and existing setup. | `operationatlas.js` validates the selected profile/world/domain/file before `skirmishbriefing.js` enables Start. | **Keep** setup, validation and all other modes; **move earlier** the same-profile map choice. |
| Preview | Land/Space and a searchable-by-name native select or previous/next from Home. Map art is the existing preview for that map when available, not a decorative substitute. | Home holds a read-only selection. Configure passes the exact world ID, domain and filename to the real Skirmish route in the same runtime. Back restores the same selection and opener, not the mode list. | **Combine** map discovery and arrival without reselecting; keep teams, rules and Start in setup. |

The decision borrows the **Overview → Detail** rhythm of the live planet zoom: a world choice changes the useful view. The white readout and restraint come from the mounted loading plate. The shipped [No Man’s Sky building grid](ui-game-reference-study.md#no-mans-sky--separate-browsing-from-manipulation) illustrates separating inspection from action. This preview uses labels, the existing gear, and actual map art instead of inventing logos or showing a fictitious briefing.

Home uses the current mounted profile's catalog and verifies the map header. If a map thumbnail is missing, the battlefield name stays and a valid map can still open setup. If the catalog fails, the button is disabled and Retry reloads the catalog. Workshop map browsing across profiles, generated maps and multiplayer remain in their existing routes; cross-origin remounts and live match launch are outside this pilot.

## Verify

From the checkout, `SWR_BATTLEFIELD_HOME_URL=http://127.0.0.1:8770/ node tools/test-home-battlefield.cjs` drives an already running launcher in fresh Chrome contexts (default test URL is the standard `:8590` launcher). `SWR_BATTLEFIELD_HOME_SHOTS` optionally saves captures. The check compares Land and Space entries and two TEDs for the same world, then verifies Back, touch and failed-catalog recovery; it never launches a match. `npm run test:title-menu` covers the untouched default route. Hardware controller input and an independent player test were not exercised.
