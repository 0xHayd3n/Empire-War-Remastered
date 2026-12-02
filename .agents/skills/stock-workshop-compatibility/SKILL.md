---
name: stock-workshop-compatibility
description: Check load-order precedence, asset resolution, or mod-facing behavior on one stock and one Workshop case. Pin the inputs and verify the missing or changed source fallback.
---

# Stock + Workshop compatibility

**Outcome:** one behavior verified on stock and one relevant installed Workshop case, with edition, ordered IDs, renderer and actual results. Read [installed compatibility](../../../docs/installed-compatibility.md) before reusing the mounted matrix; read [fork mod compatibility](../../../docs/fork-mod-compatibility.md) for the synthetic file-precedence profiles.

1. **Pin one invariant and its pair.** Write the single observable behavior in one sentence (which file wins, which texture paints, which cap applies, which label appears). Name the stock control and one relevant installed Workshop item that should exercise the same behavior, the edition (`eaw` or `foc`), the IDs in highest-priority-first order, the renderer (`webgpu` or `webgl`), and the launch route. Done when that sentence and the exact order can be rerun verbatim by someone else. Do not pick a second item to make a case pass.

2. **Take the receipt.** For a supported space battle and load-order probe, use `node tools/check-installed-compatibility.cjs --order <ids> --backend <webgpu|webgl>` against the mounted host. For another mechanic, run the route-specific check on `http://127.0.0.1:8590/`. When file precedence matters, record the winning path, source layer and SHA-256; use `sourceOracle` in `tools/compatibility-orders.mjs` as the independent expected winner, not as proof that the runtime loaded it. A `FILES ONLY` result carries no gameplay claim.

3. **Run the stock control.** Repeat the same assertion on stock with the same renderer and equivalent conditions. Expected values can differ (e.g. stock art versus the Workshop override); both cases must satisfy the same rule. If the case comes only from a synthetic fixture, label the installed case blocked or not verified.

4. **Fall back with a synthetic fixture.** When the input is missing or changed, do not edit an installed mod, its files or player saves. Build the case from `tools/submod-fixture.js` (or the existing `tools/test-submod-stack.mjs` / `tools/submod-browser.html` route), remove or alter one fixture input, and show the original behavior returns when it is restored. Record which source was tested. Done when the fallback and the restore both produce the expected result without touching installation or player data.

5. **Classify each case.** Use `PASS` (invariant observed), `FAIL` (observed mismatch), `BLOCKED` (prerequisite or route prevents the check, e.g. two primary overhauls in one playset) and `NOT VERIFIED` (run did not finish or its sources changed). A setup or adapter error is not a pass. Keep the claim to the tested pair: no all-mod, all-version, campaign-progression or multiplayer parity.

6. **Report and hand back.** Give the invariant, stock and mod cases, edition, ordered IDs, renderer, the command(s), winner receipt, classification and any remaining difference. If the invariant belongs to a gameplay feature, pass this receipt to [gameplay-feature-lab](../gameplay-feature-lab/SKILL.md) for its mounted acceptance and required gate.

Keep evidence in OS TEMP or the tool's local baseline path; include no licensed assets, local saves or paths outside the workspace.
