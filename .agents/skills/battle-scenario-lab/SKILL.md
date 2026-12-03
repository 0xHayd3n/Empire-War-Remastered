---
name: battle-scenario-lab
description: Create or replay a repeatable tactical battle setup for playtesting, balance comparisons, or a battle regression.
---

# Battle Scenario Lab

1. **Choose one battle question.** Name the map, sides, unit mix and the action or event that answers it. State the expected observation before the run; for regression checks use a threshold, a control, or both.
2. **Pin the starting state.** Use a fresh mounted Universal session at `http://127.0.0.1:8590/`. Record edition, order (stock or ordered Workshop IDs), exact map and chosen units, starting positions, seed and action sequence. Record the renderer for visual evidence. Keep presets free of player saves and retail asset bytes. If a pin no longer matches, mark the run blocked rather than accepting a nearby setup.
3. **Run the smallest preset twice.** For the pilot use [Tatooine Crowd Pinch](../../../docs/battle-scenario-lab.md). Use real game orders and simulation steps; any direct positioning is starting setup only. Confirm the scored outcomes agree across fresh runs. Use interactive play for feel and readability, not as a substitute for the controlled run.
4. **Hand back a reusable case.** Give the preset file, command, pinned inputs, observed result and limitations. Reuse that preset for future comparisons. Keep broader regression results separate; the passing preset proves only its lane, formation and action.
