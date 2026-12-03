---
name: campaign-continuity-lab
description: Check that a Galactic Conquest checkpoint still loads, plays, and saves. Use for save format or restore changes, missing fleet or credit state, and checkpoint recovery.
---

# Campaign Continuity Lab

1. **Name the format and state at risk.** Use a known, redistributable checkpoint from the affected version or a synthetic shape grounded in the actual migration/defaults. Cite [`savegame.js`](../../../public/js/game/savegame.js) and [`galaxy.js`](../../../public/js/game/galaxy.js) for the fields or migration under test. Never claim historical compatibility from a synthetic fixture alone.
2. **Load in disposable storage.** Use a fresh browser context on mounted Universal at `http://127.0.0.1:8590/`. Seed a uniquely named test slot, not a player's saves or browser profile. Reload through **Choose campaign**; record the restored owner, fleet location and credits before taking an action. A parsed file is not a successful resume.
3. **Make one meaningful move and reload again.** Order a fleet to an uncontested friendly world, wait for arrival, then save and reopen the new checkpoint. Assert its destination, ownership, units and credits. Add one negative for unreadable storage or a rejected version relevant to the change. Close the test context on success or failure.
4. **Run the pilot and scope the verdict.** `node tools/check-campaign-continuity.cjs` tests stock Heart of the Maw in a throwaway Chrome profile. `--offline` tests schema and storage only; `--json <path>` keeps a local receipt. The fixture is synthetic sparse galactic v2, not a save from an older release. Version 1 migration covers tactical saves, not Galactic Conquest. Name the campaign, restore route and what remains untested (e.g. Workshop, multiplayer or another save format).
