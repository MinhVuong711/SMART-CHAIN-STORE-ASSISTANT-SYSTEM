# A4 Mall Customer — Ollama qwen2.5:7b audit

## Scope
Six Mall Rule–LLM queries (MLLM001–MLLM006) were rerun with the local Ollama model `qwen2.5:7b`, temperature 0, retry 0, timeout 120000 ms. Evidence adapter, SafeEvidence, routing, schema, claims contract, re-anchoring and output guard were kept unchanged from the 3B V2 run.

## Results

| Query | Route | 3B V2 | 7B | 7B latency (ms) | Root cause assessment |
|---|---|---|---|---:|---|
| MLLM001 | HYBRID | FAIL | FAIL | 34622.3 | EVIDENCE_SHAPE_BUG |
| MLLM002 | HYBRID | FAIL | FAIL | 32813.9 | EVIDENCE_SHAPE_BUG |
| MLLM003 | HYBRID | FAIL | FAIL | 28211.8 | EVIDENCE_SHAPE_BUG |
| MLLM004 | LLM_ASSISTED | FAIL | REPAIR | 17665.8 | NONE_REPAIRABLE |
| MLLM005 | LLM_ASSISTED | FAIL | FAIL | 14943.3 | CLAIM_CONTRACT_BUG |
| MLLM006 | LLM_ASSISTED | NOT_APPLICABLE | FAIL | 13782.8 | EVIDENCE_SHAPE_BUG |

### Aggregate

- 3B V2: PASS 0, REPAIR 0, FAIL 5, NOT_APPLICABLE 1.
- 7B: PASS 0, REPAIR 1, FAIL 5, NOT_APPLICABLE 0.
- 7B claims checked: 29; claims with verifier issues: 22.
- 7B latency mean/p50/p95/max: 23673.3 / 17665.8 / 34622.3 / 34622.3 ms.
- 7B token usage: input 9085, output 1764.

## Root-cause interpretation
The observed failures are not all model hallucinations. Claims referring to per-cluster age or flattened cluster customer-count fields are derivable from the records but are not exposed under the exact metric keys expected by the verifier; these are evidence-shape/mapping limitations. Ranking failures using bracketed string values are claim-contract/verifier-shape issues. MLLM004 is a successful repair path. No provider or transport error occurred in this run.

A single six-query run is insufficient to claim that 7B is universally better than 3B. It does show higher local inference latency and more structured claims, while the unchanged evidence/re-anchoring contract remains a material determinant of PASS/REPAIR/FAIL outcomes.
