# Universal development workflows

Start with the smallest change a player can try. Pick the workflow that fits the work; combine only the checks needed for the change.

| When | Start here | Hand back |
| --- | --- | --- |
| Make an original crest or livery | [Content Foundry](../.agents/skills/content-foundry/SKILL.md) · `/skill:content-foundry` | One integrated asset, editable source and a mounted visual check. |
| Add a player-facing mechanic or flow | [Gameplay Feature Lab](../.agents/skills/gameplay-feature-lab/SKILL.md) · `/skill:gameplay-feature-lab` | One playable slice, a focused regression test and a verified player route. |
| Restore a player route that worked in Browser Edition | [Browser → Universal Parity](browser-universal-parity.md) | A paired run with pinned inputs, the first failing step, and a mounted retest if fixed. |
| Design or critique a menu, setup screen, loading card, or HUD component | [Game UI workbench](ui-workbench.md) · `/skill:remastered-ui` | A player-decision brief, a component contract and a mounted before/after with a focused test. |
| Change a behavior that depends on stock or Workshop data | [Stock + Workshop Compatibility](../.agents/skills/stock-workshop-compatibility/SKILL.md) · `/skill:stock-workshop-compatibility` | A stock/Workshop comparison and a fallback result, with the tested inputs identified. |
| Build a repeatable battle for balance or regression checks | [Battle Scenario Lab](../.agents/skills/battle-scenario-lab/SKILL.md) · `/skill:battle-scenario-lab` | A runnable preset, starting conditions and a scored observation. |
| Compare frame pacing or rendering before and after | [Performance & Visual Baselines](../.agents/skills/performance-visual-baselines/SKILL.md) · `/skill:performance-visual-baselines` | Matching capture conditions, frame-time comparison and paired views. |
| Change how a campaign is saved, resumed or recovered | [Campaign Continuity Lab](../.agents/skills/campaign-continuity-lab/SKILL.md) · `/skill:campaign-continuity-lab` | An isolated checkpoint round-trip and the state that persisted. |
| Author a playable Galactic Conquest mission | [Campaign Mission Foundry](campaign-mission-foundry.md) · `/skill:campaign-mission-foundry` | A selectable mission with checked starting data and demonstrated win and loss paths. |
| Find the first difference between deterministic game runs | [Replay & Desync Lab](../.agents/skills/replay-desync-lab/SKILL.md) · `/skill:replay-desync-lab` | A pinned replay and the first differing tick and state field. |
| Rehearse a Windows release on a fresh profile | [Clean-Install Release Rehearsal](clean-install-rehearsal.md) · `/skill:clean-install-release-rehearsal` | A pinned installer and evidence from first launch through a stock skirmish. |
| Remaster a battlefield or review a batch | [Map Remaster Workbench](map-remaster-workbench.md) · `/skill:map-remaster` | Preflight, a mounted visual gate and a keep/retain decision per map. |

## Browser runs

Install Brave Browser and run `npm ci`. Tests, walkthroughs, benchmarks, and captures use [the shared Brave launcher](../tools/brave-browser.cjs) with extensions disabled and disposable browser storage. For a nonstandard installation, set `BRAVE_EXECUTABLE_PATH` to the absolute path to Brave. There is no Chrome or bundled Chromium fallback. Run `node tools/test-brave-browser.cjs` to check the browser, extension flags, profile isolation, and shutdown.

`npm run universal` and `npm run workshop` open a separate, persistent Brave game profile with extensions disabled. This profile keeps its own browser saves and settings between launches. Existing saves in your regular browser profile aren't moved or deleted; open the printed game address in that profile if you need them. On Windows the project profile is at `%LOCALAPPDATA%\EaWBrowserUniversal\brave-profile`.

[Verify Nightly](verify-pilot.md) remains the full project gate where required. [Smoke checks](../.agents/skills/universal-ui-smoke/SKILL.md) and [failure triage](../.agents/skills/nightly-failure-triage/SKILL.md) are shorter checks, not substitutes for it.
