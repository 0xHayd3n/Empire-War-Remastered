---
name: campaign-mission-foundry
description: Author one start-to-finish Galactic Conquest mission with a briefing, pinned starting forces, and tested win and loss paths.
---

# Campaign Mission Foundry

1. **Brief the mission.** Name the player faction, decision, starting forces, objective, and distinct win/loss conditions. Pick an exact stock or Workshop campaign variant. Route a one-off test battle to [Battle Scenario Lab](../battle-scenario-lab/SKILL.md).
2. **Pin inputs before extending rules.** Check the actual campaign graph, faction records, starting units and map names. If required inputs are missing, block instead of swapping in a similar map or faction. Reuse authored starts, assets, the campaign clock, and the score screen. Use [Hold the Frontier](../../../docs/campaign-mission-foundry.md) for the launch, preflight, and runtime seams.
3. **Test one complete mission.** Require an opt-in start, visible briefing and progress, save-safe objective state, and one terminal verdict. Cover early loss, exact win threshold, restore, and normal campaigns as controls. In mounted Universal, launch from the chooser and check both score screens. Label any forced state used to reach them; separately playtest the opposition before claiming the mission is balanced.
4. **Hand back the playable route.** Give the mission name, launch instructions, tested outcomes and any balance risks. Reuse this pattern for the second mission; defer editors and batch generation until two authored missions need the same tooling.
