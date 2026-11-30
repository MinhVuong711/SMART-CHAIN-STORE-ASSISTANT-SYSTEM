# Word correction plan

| Section | Current issue | Replace/add | Source artifact |
|---|---|---|---|
| Section 2 — SISD | Implementation wording can imply ML or complete sensitivity detection | State that production SISD is keyword/priority based; add Summary/Planning mapping and H10 controlled benchmark | `sisd-benchmark-content.md`, H10 summary |
| Section 3 — Router | V1 may be described as non-adaptive because deterministic policy dominates final route | Insert V1/V2 explanation with Q/L/C/P/G, adaptive scoring, semantic overrides, and controlled sensitivity results | Router V1/V2 drafts and drift artifacts |
| Section 4 — Masking | Privacy claims need scope and algorithm detail | Add suppress/tokenize/age-generalize/money-date normalization, required-field validation, O(N·F), and synthetic-canary wording | H4/H7 masking and canary artifacts |
| Section 5 — Re-anchoring | PASS/REPAIR/FAIL semantics and Output Guard need explicit definitions | Add numeric/trend/ranking contracts, tolerance policy, repair semantics, and deterministic fallback on FAIL | Re-anchoring tests and groundedness artifacts |
| Section 6 — Experiment | Current narrative can overstate Adaptive accuracy and omit incomplete baselines | Use canonical factual metrics, common 17-query set, latency/token trade-off, H8 drift, H10 SISD, and explicit limitations | `final-thesis-synthesis.md`, canonical summaries |
| Section 7 — Multi-store | Simulated stores may be presented as real branches | Use the six country-derived mappings, authorization outcomes, and explicit “simulated from Country” scope | `section7-multistore-content.md`, multistore artifacts |
| Final conclusion | Wording may imply superiority, no hallucination, or production guarantees | Replace with the bounded trade-off conclusion in the final synthesis; state validated pipeline, controlled evidence, and remaining gaps | `final-thesis-synthesis.md` |
| Headings | Bold-only headings reduce Word structure | Convert main chapters/sections to Heading 1, x.1 to Heading 2, x.x.1 to Heading 3 | This plan |

## Required wording corrections

- Do not write “Adaptive is more accurate,” “Adaptive is faster,” or “Adaptive reduces cost.”
- Do not equate `FAIL` with hallucination.
- Do not call synthetic canary masking Differential Privacy.
- Do not call six simulated country groups six real branches.
- Do not add LLM-only, Mall Customer, or human-rubric numbers until those tasks are complete.

## Scope

This plan prepares content only. It does not edit the `.docx`; Word should be updated once after review of these artifacts.
