# Universal Nightly Verify pilot

Use T3 **Project Scripts → Verify Nightly (quiet)**, or run `node tools/verify-nightly.mjs` from this checkout. It runs the full `npm run check:nightly` unchanged. The summary includes the original exit status on failure and an absolute `Log:` path. Read the relevant excerpt of that local log if the summary is insufficient. **Verify Nightly** remains the unfiltered action.

The agent records outcomes; running Verify by itself does not add a pilot row. Keep the gate and test scope required by the task. Do not run extra checks just to log metrics.

## Record one row per qualifying delivery

1. At the start of a comparable, low-risk Nightly implementation task, note an elapsed-time start point. Skip research, status, setup and maintenance-only turns. Include failed or blocked outcomes.
2. Before handing back, append one row to `.verify-pilot/milestones.md`. Create the Git-ignored file with the header below if needed. Record the verification mode and acceptance outcome, time, and all retries or rework. Use non-sensitive task labels and check names only.
3. Record observed lead and delegate usage separately, with provider and units. Include failed attempts. Use task- or session-scoped token counts or a comparable provider allowance delta; separate unlike units. If usage is missing or mixed with another task, write `unavailable`. T3's USD estimates are not actual subscription quota; do not infer savings from a shorter terminal log.
4. After five rows, stop the pilot. Report elapsed time, first-pass acceptance, reruns, and any comparable usage difference. Call it inconclusive if task mix or missing usage prevents comparison.

```markdown
| Task | Verify mode / acceptance / first pass | Reruns or rework | Elapsed (min) | Lead usage (provider + units) | Delegate usage (provider + units) |
| ---- | ------------------------------------- | ---------------- | ------------- | ----------------------------- | --------------------------------- |
```
