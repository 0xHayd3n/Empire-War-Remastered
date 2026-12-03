# Convoy Run, fleet stances, and land command cues

Try these in the [local Universal Nightly build](http://127.0.0.1:8641/). They do not change the victory condition of a standard skirmish.

## Convoy Run · Abregado-rae

Open **Play → Single Player → Skirmish** and select the stock **Abregado-rae** space field in *Forces of Corruption*. Use two stock factions, Empire and Rebellion, with one human and one bot. Open the setup’s **Settings** tab and enable **Convoy Run** before using **Start battle**. The side comes from your Teams seat: Rebels escort, Empire intercepts. Leave the checkbox off for standard station destruction.

Three Rebel Gallofree transports start moving toward the marked extraction zone. Escort wins when two escape; intercept wins when two are lost or 150 battle seconds elapse. The objective is independent of station destruction. The opposing bot receives scenario orders to escort or intercept. The scenario is stock-only, solo, and has no mid-battle saves. This first map has not had a full balance pass.

## Fleet stances · solo space skirmish

Select your ships. **Hold position** guards their current area. **Stay with flagship** sends eligible escort hulls to guard the nearest owned capital ship; **Screen fleet** does the same for selected fighter squadrons. Both require a live flagship. The panel reads back the actual order, including when it is mixed or replaced by a direct order. Native squadron moves may retain a guard target to return to once the move finishes. These are shortcuts to native Guard orders, not new target selection or formation AI. The existing **Remastered command aids** setting controls the panel.

## Ground command cues · solo land skirmish

With several ground squads selected, right-drag as usual. On visible terrain, **Tight landing area** warns about the destination footprint; **Tight approach** warns about samples along the straight approach. It is an advisory, not a path guarantee. **Falling behind** appears above a squad trailing its selected shared formation. **Contested** appears above an unlocked visible point when opposing, visible capture-capable troops are within its radius. The cues do not pathfind, change capture rules, or reveal hidden units. Turn them off under **Gameplay → General → Strategy camera and selection → Land skirmish movement and capture cues**. Battlefront, campaign and multiplayer are outside this pilot.

## Verification

```sh
node tools/check-modern-skirmish.cjs --checkout
node tools/check-modern-skirmish.cjs
node tools/verify-nightly.mjs
```

The first command uses checkout code with the mounted stock library on port 8590; the second checks the built client on 8641 (`BASE_URL` can override either). Scored checks cover short escort extraction and native transport loss fixtures, real Guard orders and direct overrides, and land obstacle/fog/readout checks on stock `_MP_LAND_TATOOINE.TED`. Straggler progress is pinned in the fixture; this is not a benchmark or a full playthrough. The UI follows the existing Universal command-aids readout: show a named state near the point of decision, as in the project’s Age of Empires IV and Dead Space reference notes, without replacing the native command bar or terrain interaction.
