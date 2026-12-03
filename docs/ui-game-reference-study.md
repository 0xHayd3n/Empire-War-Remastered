# Game UI reference study

Five shipped games, selected to cover different problems rather than to rank popularity or crown a single “best UI.” Each entry separates what the source shows from what we should try in Remastered. These are developer or publisher sources, not claims about player preference or measured results. For the visual target, compare against the mounted Remastered loading card and close-orbit view in [art direction](ui-art-direction.md); don't copy another game's screens, assets or proportions wholesale.

## Strategy: scan, choose, act

### Age of Empires IV — commands that stay learnable under pressure

[World’s Edge: Shortcuts Revealed](https://www.ageofempires.com/news/aoeiv-shortcuts-revealed/), **General** and **Units and Buildings**. The published grid assigns positional keys to building commands; the same page documents numbered control groups, an idle-villager shortcut, cycling selected types, and the route to remap commands under Controls.

**Borrow:** Keep familiar command positions where possible. Derive the visible hint from the active binding, and keep the same action reachable through the visible controls. Inspect a busy land battle, not just an idle command bar. **Don't copy:** A grid isn't a license to remap a mod's controls, force a different keyboard arrangement, or require users to memorize shortcuts. The source lists commands; it doesn't establish that every default is discoverable.

### Civilization VII — what to test in a dense strategy interface

[Firaxis/2K: Update 1.1.0](https://civilization.2k.com/civ-vii/game-update-notes/2025-mar-04-patch-1-1-0/), **UI → Tooltips** and **General**. Fixes include keeping unit-action tooltips inside the screen, scaling Tech and Civic Tree tooltip text, and making Civilopedia search results navigable with a controller.

**Borrow:** Make these failure modes pre-release checks. Open the longest tooltip at an edge with scaled text; move through filtered results and back without a mouse. Publish fixes in terms of what the player can now do. **Don't copy:** This is evidence of problems and fixes, not an endorsement of the launch UI. Don't assume a neat-looking tree or mouse-only screenshot demonstrates input parity.

## World and information: when UI should live in the scene

### Dead Space — use in-world UI selectively

[GDC: Crafting Destruction, Dino Ignacio](https://www.gdcvault.com/play/1017723/Crafting-Destruction-The-Evolution-of), session abstract. The franchise's lead UI designer describes the early attempts and concepts that led to the shipped diegetic interface. The public abstract establishes that direction and process; it doesn't provide usability results.

**Borrow:** Compare scene-anchored information with a fixed instrument before choosing. A fleet leader line can make an orbit target easier to locate. Keep a readable fixed cue when the target leaves the view or the background makes the marker hard to see. **Don't copy:** A horror game can spend the player's attention differently. Keep warnings, comparisons and command feedback readable at RTS speed instead of moving them into the fiction for atmosphere.

### No Man’s Sky — separate browsing from manipulation

[Hello Games: Frontiers Update](https://www.nomanssky.com/frontiers-update/), **Base building grid menu**, **Streamlined building interface**, and **Advanced building controls**. Players pick parts from a grid, then use a contextual placement menu for scale, rotation and colour. Free placement is an optional alternative to snapping.

**Borrow:** Separate finding a unit or item from operating on it. Offer the most likely valid next action first and put specialist controls where they become relevant. **Don't copy:** A grid is useful for visually distinct items; aligned rows are better when the decision depends on comparing cost, readiness or names. Splitting an existing flow can cost experienced players speed, so compare the actual route.

## Accessibility: information survives a change in presentation

### The Last of Us Part II — presets and alternate channels

[Naughty Dog/PlayStation: Accessibility](https://www.playstation.com/en-us/games/the-last-of-us-part-ii/accessibility/), **Accessibility presets**, **Alternate controls**, and **Magnification and visual aids**. The game documents presets for vision, hearing and motor needs, plus controller remapping, magnification and a high-contrast display that changes how important scene elements read. The page also includes example clips.

**Borrow:** Test a reading aid in the scene it is meant to clarify. Document what a preset changes and leave its settings adjustable. A selected faction, valid target or incoming warning must have a shape, label or other cue in addition to colour. **Don't copy:** A preset is not evidence that a strategy task is usable. Test it with moving units, overlapping labels and the specific inputs players actually use.

## Use these references in review

Record **the exact screen and player task**, **one pattern to borrow**, and **one reason not to copy the whole thing**. Then state the check that would tell us whether the transfer works. Use [the workbench](ui-workbench.md) for component behavior and acceptance. If a patch note or talk description is the only evidence, say so; record a fresh hands-on reference before making a claim about visual quality or speed.
