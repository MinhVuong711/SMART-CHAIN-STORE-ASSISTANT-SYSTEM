# Controlled four-mode rerun

- Run timestamp: 2026-11-16 (Asia/Saigon client time; local run artifacts were generated in one sequential session).
- Dataset: canonical RetailQA, 36 queries per mode.
- Mode order: RULE_ONLY → STATIC_HYBRID → ADAPTIVE_RULE_LLM → LLM_ONLY.
- Provider: local Ollama only; model `qwen2.5:3b-instruct`; temperature 0; timeout 120000 ms; max attempts 1.
- Warm-up: one direct local Ollama request before the first mode; warm-up was excluded from benchmark timings.
- Adaptive implementation: current benchmark Router V1 (`router.service.js`); V2 artifacts remain a separate controlled analysis.
- Exact invocation: `node -e "require('./experiment/run-experiment').runExperiment({modes:[MODE],output:OUTPUT,preflight:false})"` with the environment above and an internal admin `EXPERIMENT_TOKEN`; no token/secret is stored in results.

## Quality

| Mode | Attempted | Valid | Ground truth | Correct | Incorrect | Null | Evaluable coverage | Evaluable accuracy |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| RULE_ONLY | 36 | 36 | 36 | 27 | 4 | 5 | 86.11% | 87.10% |
| STATIC_HYBRID | 36 | 36 | 36 | 11 | 6 | 19 | 47.22% | 64.71% |
| ADAPTIVE_RULE_LLM | 36 | 36 | 36 | 14 | 6 | 16 | 55.56% | 70.00% |
| LLM_ONLY | 36 | 36 | 36 | 6 | 11 | 19 | 47.22% | 35.29% |

## Latency

| Mode | Mean ms | P50 ms | P95 ms | Max ms |
|---|---:|---:|---:|---:|
| RULE_ONLY | 782.19 | 97.00 | 3571.00 | 3882.00 |
| STATIC_HYBRID | 1713.53 | 1517.00 | 3942.00 | 3961.00 |
| ADAPTIVE_RULE_LLM | 1517.39 | 820.00 | 4045.00 | 4353.00 |
| LLM_ONLY | 1719.22 | 895.00 | 4045.00 | 4132.00 |

## LLM usage

| Mode | Calls | Input tokens | Output tokens |
|---|---:|---:|---:|
| RULE_ONLY | 0 | 0 | 0 |
| STATIC_HYBRID | 28 | 24505 | 1674 |
| ADAPTIVE_RULE_LLM | 24 | 20320 | 1534 |
| LLM_ONLY | 36 | 26814 | 2004 |

## Common evaluable set (16 queries)

Q001, Q002, Q005, Q006, Q009, Q011, Q012, Q013, Q015, Q025, Q026, Q027, Q028, Q033, Q035, Q036

- RULE_ONLY: 15/16 (93.75%)
- STATIC_HYBRID: 10/16 (62.50%)
- ADAPTIVE_RULE_LLM: 11/16 (68.75%)
- LLM_ONLY: 6/16 (37.50%)

## Runtime anomalies

The first attempt was discarded from the controlled artifact because analytics was started without downstream URLs and returned 403/500 resolver errors. The final run used the corrected local runtime, resolved ground truth 36/36 for every mode, and recorded no provider/network errors. This is a runtime correction, not a change to ground truth or evaluator.

The controlled run permits latency comparison under the stated local conditions only. It does not establish external pricing, production throughput, or model superiority.
