# Thesis final checklist

| Item | Status | Evidence | Remaining action |
|---|---|---|---|
| SISD coverage | DONE | `a3-sisd-native-summary.json`, `a3-sisd-native-thesis-final.md` | Keep coverage as 27/36 = 75.00%; report 33/36 = 91.67% only as valid execution rate. |
| Pipeline 7 steps | DONE | `pipeline-final-verification.md` | Synchronize the Word diagram/numbering if it differs. |
| LLM-only baseline | DONE | `retail-four-mode-comparison.json`, `retail-four-mode-comparison.csv`, `llm-only-retail-36.jsonl` | Preserve the recorded null/provider-error cases; do not infer missing answers. |
| Multi-store rerun | DONE | `final-fix-multistore-table.csv`, `final-fix-multistore-summary.json` | Synchronize the final report table if needed. |
| Adaptive ablation | DONE | `adaptive-routing-final-summary.json`, `final-fix-v1-state-ablation-summary.json`, `final-fix-v2-summary.json` | State that RetailQA had zero route divergence; controlled degraded/recovery behavior is separate evidence. |
| Latency breakdown | DONE | `adaptive-latency-final.csv`, `adaptive-latency-final.md`, `final-fix-adaptive-timing-summary.json` | Use the instrumented run, not the superseded 43.9 s tail figure. |
| Mall mapping rerun | DONE | `final-fix-mall-7b-results.jsonl`, `final-fix-mall-7b-analysis.csv`, `final-fix-mall-summary.md`, plus `mall-final-evidence/mall-after-fix-analysis.csv` | Report the observed 3B and new 7B statuses; do not convert failures/timeouts to PASS. |
| H9 | NOT_DONE | `h9-final-status.md`, `analysis-rubric-human-scoring.csv`, `analysis-rubric-scoring.csv` | Collect real blind reviewer scores and agreement statistics. |
| Complexity | PARTIAL | `complexity-final-status.md`, `module-depth-mismatch.md` | Keep formulas theoretical unless a scaling benchmark is added. |
| Internal labels cleanup | PARTIAL | `thesis-consistency-audit.md`, `module-depth-mismatch.md`, `chatgpt-final-handoff.md` | Remove internal labels/hand-off wording from the submitted manuscript. |
| Report shortening | NOT_DONE | `final-word-correction-plan.md`, `final-limitations-and-future-work.md` | Apply the planned shortening directly in the Word document. |
| Final Word synchronization | NOT_DONE | Final CSV/JSON/Markdown artifacts in `experiment/results/` | Update figures, tables, numbering, and conclusions in Word after reviewing this checklist. |

Statuses describe the evidence available in this repository; they do not claim that the Word document has already been edited.
