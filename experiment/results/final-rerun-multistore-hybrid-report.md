# Multi-store Hybrid cause-analysis rerun

This is a new four-query set, separate from the canonical 12-query authorization benchmark.
Provider: local Ollama `qwen2.5:3b-instruct`; no external API.

- Queries attempted: 4
- HYBRID routes: 4/4
- PASS / REPAIR / FAIL / N/A: 0 / 0 / 4 / 0
- Authorization violations: 0
- Unauthorized leakage: 0
- Mean latency (ms): 2143.69

## Per-query results

| Query | Route | Auth | Ground truth | LLM | Re-anchoring | Correct | Evidence records | Safe records | Latency ms |
|---|---|---|---|---|---|---:|---:|---:|---:|
| MSH001 | HYBRID | ALLOW | true | true | FAIL | false | 2 | 2 | 2648.1 |
| MSH002 | HYBRID | ALLOW | true | true | FAIL | false | 2 | 2 | 1549.8 |
| MSH003 | HYBRID | ALLOW | true | true | FAIL | false | 2 | 2 | 2927.8 |
| MSH004 | HYBRID | ALLOW | true | true | FAIL | false | 2 | 2 | 1449.1 |

The four questions all routed HYBRID and used authorized aggregate evidence for the requested store pairs. The local model responses in this run did not pass semantic re-anchoring; these are factual/grounding outcomes for this run, not evidence that the backend retrieval or authorization failed.

## Limitations

The questions establish that cause-analysis profiles can exercise the HYBRID route with multi-store evidence. They do not establish causal truth beyond the observed aggregate metrics, and the four-query sample is not a model-quality benchmark.
