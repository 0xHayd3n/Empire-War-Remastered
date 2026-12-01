# Clean-install rehearsal

One question: does the **packaged Windows app**, installed on a profile that has never seen it, guide a new player from "no game found" to a playable stock battle using their own Gold Pack? This rehearsal answers the installer, first launch, missing-game guidance, Gold Pack discovery, edition and one stock skirmish. It says nothing about signing, the updater, other platforms, or installing over a personal copy.

Two people are needed and only one is you: the agent reads and judges files, and a human runs the installer inside an isolated target. No step of this rehearsal installs, launches, unpacks or downloads anything on its own.

## Isolation

The rehearsal target is user-supplied: a Windows Sandbox or VM instance the human creates, a spare machine, or a temporary local user deleted afterwards. The agent never creates it, never asks for admin rights, and never starts the app.

| Boundary | Why |
| --- | --- |
| A disposable target, not the personal profile | First launch, "no game folder" and folder discovery only mean something without earlier state. |
| A **read-only** Gold Pack copy, outside Steam's folders | The app indexes the game and Workshop folders; a rehearsal never writes to either, so point it at a copy and compare listings before and after. |
| The built artifact, carried in by hand | No installer download, no publishing, no signing keys, no `gh`. The artifact is whatever the release build left in `dist-release/`. |
| No dev server, no `play.html`, no port 8590 | The page and the development server answer different questions; a step recorded against one is rejected, and a rehearsal that can only reach one is reported `blocked`. |
| Observed by a human, judged by the tool | The record carries what was seen; the tool rejects a claim that has no note, no evidence or that names a page instead of the app. |

## Steps

1. **Freeze the artifact.** `node tools/build-app.mjs --stage` produces `dist-app/`, the release build produces `dist-release/EmpireAtWarBrowserEdition-setup.exe`. Then:

   ```sh
   node tools/clean-install-rehearsal.mjs artifact --json dist-release/preflight.json
   ```

   The report names the version, the frontend build stamp, the installer sha256 and size, and whether the bytes are an NSIS installer. `pass` means the artifact is internally consistent with `src-tauri/tauri.conf.json`, `Cargo.toml` and `Cargo.lock`; `blocked` usually means it is not built yet, `fail` means the identity is wrong (`-dirty` frontend, version drift, a feed for another release).

2. **Fill in the record template.**

   ```sh
   node tools/clean-install-rehearsal.mjs template --out rehearsal.json
   ```

   Put the preflight's version and sha256 in `artifact`, describe the isolated target in `environment`, and answer every observation below. Leave an observation `not-run` with a reason rather than inventing one.

3. **Install and launch on the clean target.** Install with the default options, start the app from its Start menu shortcut, and read the setup page's version line: `Desktop app <version> · <stable|nightly> build <stamp>`. Both halves must match the preflight's version and frontend build stamp, and the version belongs in the `installed.launch` note — the tool rejects a launch claim that does not quote it.

4. **First launch without a game copy.** With no Gold Pack reachable — no Steam or GOG install on that target and no `SWR_GAME` — the app must open and say so. Expected in **Your game**:

   - `No game folder was found. Choose the folder the game is installed in (the one with GameData and corruption):`
   - the summary line `No game folder found. Choose it under Your game below.`
   - a console line `no game install found: serving the app alone` if the log is visible.

   A folder that exists but is incomplete must instead say `This folder does not have the files the game needs to run, so the game cannot start from it.` with the missing count. Never a blank page or a silent failure.

5. **Gold Pack discovery.** Put the read-only game copy somewhere outside Steam's directories, then use **Choose your game folder…**. The app must name the folder back, label how it found it, and open it. Acceptable labels for a rehearsal: `found through Steam`, `found through GOG` or `chosen by you`. `set by SWR_GAME` and `the copy next to the app (development)` are development overrides: record them as `blocked`, not a discovery pass.

6. **Edition.** The expansion is the edition the app opens (Forces of Corruption over the base game), and it stays selected after the game folder is accepted.

7. **One stock skirmish.** Single player → **Skirmish** → a stock land battle with stock factions, no mods and no Workshop order. It must reach playable combat: units deploy and take orders. Entering the setup screen is not the observation.

8. **Close the loop.** Judge the record against the artifact and report the verdict, what was blocked and why.

   ```sh
   node tools/clean-install-rehearsal.mjs evidence rehearsal.json --artifact dist-release/preflight.json --json dist-release/rehearsal.json
   ```

## What the record has to say

One observation per step, each with `status` and a note; a `pass` also needs at least one evidence reference, a `fail`/`blocked`/`not-run` needs a reason.

| Observation | Proves |
| --- | --- |
| `installed.launch` | The installed app starts on a clean profile, and its version line names the artifact's version. |
| `first-run.clean-profile` | There were no settings, saves or library from an earlier install. |
| `first-run.missing-game` | The packaged app's own missing-game guidance appeared. |
| `discovery.gold-pack` | A Gold Pack copy is found or accepted, and named. |
| `edition.expansion` | The expansion is the edition that opens. |
| `skirmish.stock-playable` | One stock skirmish is playable. |
| `isolation.no-personal-state` | Nothing personal or Steam-owned was written. |

```json
{
  "kind": "clean-install-rehearsal-record",
  "environment": {
    "isolated": true,
    "sandbox": "Windows Sandbox, temporary instance",
    "windowsVersion": "Windows 11 24H2 (26100.1742)",
    "gameCopy": "read-only Gold Pack copy at D:\\Rehearsal\\GoldPack",
    "notes": "Fresh profile, no app installed before, no settings folder."
  },
  "artifact": { "file": "EmpireAtWarBrowserEdition-setup.exe", "version": "0.1.21", "sha256": "…64 hex…" },
  "observations": {
    "installed.launch": { "status": "pass", "note": "Installer completed; the shortcut opened the title screen.", "evidence": ["01-title.png", "version line: Desktop app 0.1.21 · stable build abc1234"] },
    "first-run.clean-profile": { "status": "pass", "note": "Settings folder absent before, created empty by the launch.", "evidence": ["02-settings.png"] },
    "first-run.missing-game": { "status": "pass", "note": "Your game asked for the folder holding GameData and corruption.", "evidence": ["03-your-game.png"] },
    "discovery.gold-pack": { "status": "pass", "note": "The picker accepted the copy and labelled it chosen by you.", "evidence": ["04-folder.png"] },
    "edition.expansion": { "status": "pass", "note": "Forces of Corruption stayed the opened edition.", "evidence": ["05-edition.png"] },
    "skirmish.stock-playable": { "status": "pass", "note": "Stock land skirmish started; units took move orders.", "evidence": ["06-battle.png"] },
    "isolation.no-personal-state": { "status": "pass", "note": "Game copy listing and timestamps unchanged.", "evidence": ["07-listing.txt"] }
  }
}
```

Statuses are `pass`, `fail`, `blocked` (could not be attempted) and `not-run` (not attempted). The tool returns `pass` only when every observation passes and the record names the preflighted artifact; any `fail` is `fail`; a `blocked`, `not-run` or missing observation is `blocked`. Exit codes: `0` pass, `1` fail, `2` blocked. Extra ids are recorded as `ignored` and never counted.

Rejected outright: a `pass` with no note or no evidence, a placeholder like "no screenshot taken", a claim that names `localhost`, `:8590`, `play.html`, `server.mjs` or `SWR_GAME` for a step that has to happen inside the installed app, a launch note that does not quote the app's own version line, an unisolated target, and a record whose sha256 or version is not the preflighted one.

## Never proven here

The tool prints this list into every report so a green preflight is not read as a green release: Authenticode signature and publisher identity, the in-app updater, the macOS/Linux/Android bundles, installing over a personal copy with its settings and saves, Workshop content and multiplayer, and the honesty of the isolation claim itself — that rests on the record and its evidence.

Neither this rehearsal nor its record replaces a development-server check: `play.html` on port 8590 stays the place to verify player-facing changes, and a packaged-app rehearsal is the extra step before a Windows release, not instead of it.
