# Content Foundry

## Pilot: Split Pennant

**Brief.** Replace the two-chevron fallback for **Empire at War: Remake → Imperial Defectors**, not a supplied insignia. Keep the exact roster, fleet/army rules, roster green, and **Universal marker** credit. Read the outline at 24 px and leave enough negative space to survive projection behind the commander.

| Candidate | Decision at thumbnail size |
| --- | --- |
| Open Gate | The blocky arch stays readable but looks like an entrance icon. |
| Signal Bars | Easy to count, but resembles rank or a connectivity indicator instead of a crest. |
| Split Pennant | Selected: two solid halves and a diagonal break suggest a fractured banner; the break and outer silhouette remain distinct without thin strokes. |

**Editable source:** [`commandmarkdesigns.js`](../public/js/game/commandmarkdesigns.js), original vector paths authored for Universal under the repository's GPL-3.0-or-later license. No donor art, external references, or pack files were used to make the mark. The selected vector is already in the native 24 × 24 viewBox, so no separate raster, cook or export is needed. Keep the path as the single source for both the flat mark and the projector. The binding in `skirmishcommandpicker.js` applies to profile `1770851727`, seat `Warlords`, family `Imperial Defectors`, after the verified-emblem branch.

```sh
node tools/preview-command-mark.mjs > crest-preview.svg
node tools/check-foundry-crest.cjs
```

Write the preview outside the repo or remove it after inspection. The mounted test uses the actual skirmish picker at `http://127.0.0.1:8590/` and needs the Remake pack ready. For a mount serving an older revision, `node tools/check-foundry-crest.cjs --checkout` substitutes only the two changed UI modules in one test browser; this proves integration, not deployment. Set `SHOT` to an absolute PNG path for a local stage screenshot.

**Player route:** Home → Play → Solo → Skirmish → Teams → open the first faction picker → search `Imperial Militia Commander`. Expect the split green marker beside **Imperial Defectors**, **Universal marker** below it, and the same silhouette projecting behind the commander. No battle launch or save is needed to inspect it.

**Pilot receipt:** In mounted Universal with checkout modules, the two filled halves stayed distinct in the 24 px raster and the diagonal gap was visible in the header and projection. The starting roster retained its original mark; a same-seat fixture with verified art kept its emblem. The check used reduced motion; it did not assess the animated projection.
