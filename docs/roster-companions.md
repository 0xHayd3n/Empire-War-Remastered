# Roster portraits for the stock game and overhaul packs

Universal mounts a private portrait companion beside each existing parent pack. The stock companion contains separate Empire at War and Forces of Corruption scopes. Thrawn’s Revenge, Fall of the Republic, Revan’s Revenge, Awakening of the Rebellion, Awakening of the Clone Wars and Remake each have their own ZIP. Open the overhaul normally in **Universal → Workshop → Play this overhaul**. It needs no extra load-order entry. A launcher that predates portrait companions must be reopened after saving your game.

**On the galaxy map:** Fleet and garrison markers, the hero strip, build choices and queues look up the reported unit in the current mount’s portrait library. A carried company shows its ground member; a squadron normally shows its own hull. Ship and vehicle heroes keep the installed character icon or a verified character portrait, not a render of their ride. The same choice applies to orbital fleet cards, garrison tiles and build choices; dragging a card uses the art currently on that card. Stack frames still indicate allegiance, counts and orders do not change, and an unidentified contact stays unidentified. Missing pictures keep the original art while you play; no model is rendered to fill a map icon. To switch back, turn off **Settings → Gameplay → UI Layout → Galaxy Map → Use rendered unit portraits on the galaxy map**.

**Location:** `%LOCALAPPDATA%\EaWBrowserUniversal\library-v1\profiles\<Workshop ID or stock>\addons\roster-portraits.zip` (or the configured Universal library). This ZIP is the add-on: the server reads individual PNGs straight out of it; the capture cache can be absent. Back up the whole ZIP privately. Restore it to the same location with the matching parent revision. Move it out of `addons` and reopen the view to stop using the companion. Separately generated local stills and the original mounted art remain available. A different revision, loose override or ordered Workshop stack does not silently borrow a parent capture.

**What’s inside:** `addon.json` identifies the required parent, revision, editions and art recipes. Scope directories contain an index and the actual transparent PNGs. With the coverage audit, `coverage/foc.json` (also `coverage/eaw.json` for stock) maps strategic definitions to their artwork, names the mounted icon when that is the fallback, and lists unresolved entries. The census includes shared types, dummy/template definitions and station roles. Neither the row count nor the PNG count is a count of unique people. Each faction paint, edition and framing can require its own picture.

Photographic likenesses use [local BiRefNet cutouts](character-portrait-sources.md); 3D models are rendered against transparency and don’t need a background remover. A model capture belongs only to the parent revision and edition it came from. No matching picture or drawable model means the mod’s own icon or label stays visible. Shared uniforms and similarly named ships are not identity matches.

**Rebuild** from the Universal checkout, with a current launcher and `playwright-core` available:

```
node tools/install-character-portraits.mjs --images <private-reviewed-PNG-folder>
node tools/refresh-roster-companions.mjs
npm run check:roster-companions
```

The first command is optional. The refresh command captures actual models, audits the mounted roster and packages each installed parent in turn. To re-audit and package existing captures without starting a renderer, use `node tools/refresh-roster-companions.mjs --from-cache`. Set `BASE_URL` if testing a separately launched Universal window.

The capture pass can report unsupported models; those remain named gaps, not successful captures. Interrupted jobs can resume without rebaking finished PNGs. Packaging is atomic per parent; it never patches parent XML, changes a save or writes into Steam. These are local **Universal** add-ons, not retail `STEAMMOD=` uploads. Do not publish the ZIPs containing game, mod or Databank artwork. The repository only contains tooling and source references.
