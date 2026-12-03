---
name: performance-visual-baselines
description: Capture and compare pinned frame times and paired screenshots for a performance or rendering change. Use for Conquest camera transitions or before claiming an optimization is faster or visually unchanged.
---

# Performance & Visual Baselines

1. **Pin the case.** Name the scene, renderer, settings, camera route and visible detail that should stay intact. Capture each build from the mounted Universal window (`http://127.0.0.1:8590/`) on the same machine under similar load. Record both build labels; a same-build pair measures noise, not a speedup. If only one build is mounted, keep its report and mark the other side unmeasured.
2. **Capture the pilot.** Run the existing Conquest benchmark in a fresh context, using unique report paths and still directories for both builds. Keep `GC_PROFILE` off. `GC_DIRECT_LAND`, `GC_SURVEY_PHOTO` and `SURFACE_GL` change the case and must match across a pair.

   ```sh
   GC_LABEL=baseline GC_REPORT=tools/baselines/conquest-views/before.json \
   GC_SHOTS=tools/baselines/conquest-views/before-shots node tools/bench-conquest-views.cjs
   # Repeat with candidate label, after.json and after-shots.
   node tools/compare-conquest-baselines.cjs --before tools/baselines/conquest-views/before.json \
     --after tools/baselines/conquest-views/after.json
   ```

3. **Read the timings.** Unmatched pins and incomplete warm samples produce no verdict (exit `1`). Ground and orbit use 120-frame warm samples; a p95 change must clear both 10% and 1 ms by default. Exit `2` flags a warm regression; `0` means neither warm stage regressed beyond those floors. Read the slowest frames as well. Cold and transition rows are screening only, with rows under 20 frames skipped. Repeat matched pairs before making a transition or improvement claim; a short transition needs a longer or repeated measurement.
4. **Inspect the stills.** Open both map, ground and orbit images. Record a visible difference or a preserved detail at each stop. File hashes report matching bytes, not visual quality. Missing stills mean there is no visual verdict.
5. **Hand back the evidence.** Give the command, build labels, timing verdict, any outliers and what the stills show. Note untested routes and renderers. Store evidence in the ignored `tools/baselines/conquest-views/` directory or OS temp. See [Conquest view performance](../../../docs/conquest-view-performance.md) for the existing renderer checks.
