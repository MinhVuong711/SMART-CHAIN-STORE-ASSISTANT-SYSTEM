# Final experiment status

This file is the canonical status register for thesis correction. It distinguishes completed evidence from partial or blocked work. Generated benchmark outputs and raw JSONL files remain unchanged.

| Item | Status | Evidence | May thesis include numbers? |
|---|---|---|---|
| H1 Router V1/V2 | DONE | Router V1/V2 implementation/tests; sensitivity and drift artifacts | Yes, with controlled-experiment scope |
| H2 Multi-store | DONE | Six simulated stores, authorization/leakage checks, multistore draft | Yes, explicitly simulated from Country |
| H3 Consistency | DONE | Consistency/audit artifacts | Yes |
| H4 Module depth | DONE | Module-depth audit and implementation artifacts | Yes |
| H5 LLM-only | PARTIAL | `experiment/results/llm-only-full.jsonl`; only partial local baseline | No final LLM-only accuracy claim |
| H6 Mall Customer | BLOCKED | Dataset missing from workspace; no quantitative run | No fabricated numbers |
| H7 Privacy/Ablation | DONE | Offline masking ablation and synthetic canary artifacts | Yes, as synthetic canary evidence |
| H8 Drift | DONE | Seed-42 workload, 180 rows, phase and recovery artifacts | Yes, as controlled workload evidence |
| H9 Rubric | PARTIAL | Rubric framework and blind-case candidates; human scoring incomplete | Framework only; no human scores |
| H10 SISD benchmark | DONE | Controlled 360-row family-disjoint classifier benchmark | Yes, with controlled-dataset limitations |

## Interpretation rules

- H5 is not a completed same-condition baseline and must remain PARTIAL.
- H6 is BLOCKED because the Mall Customer dataset is absent; no clustering or MallQA values are invented.
- H9 is PARTIAL because the rubric is prepared but has no completed human scoring.
- No result below should be described as proof of production superiority, privacy guarantee, or deployment on six real branches.
