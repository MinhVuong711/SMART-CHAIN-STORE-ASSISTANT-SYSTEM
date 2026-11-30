# Online Retail II four-mode comparison

This table is a transcription of `retail-four-mode-comparison.json`/`.csv`. `Coverage` is evaluable (`correct + incorrect`) over 36; `Null` remains in the denominator and is not silently discarded.

| Mode | Correct | Incorrect | Null | Coverage | Evaluable accuracy | Mean latency (ms) | P50 (ms) | P95 (ms) | LLM calls |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| RULE_ONLY | 27 | 4 | 5 | 86.11% | 87.10% | 899.25 | 101 | 4043 | 0 |
| STATIC_HYBRID | 17 | 3 | 16 | 55.56% | 85.00% | 4848.50 | 3407 | 13427 | 28 |
| ADAPTIVE_RULE_LLM | 20 | 1 | 15 | 58.33% | 95.24% | 7491.17 | 3806 | 43916 | 24 |
| LLM_ONLY | 5 | 10 | 21 | 41.67% | 33.33% | 2070.28 | 1437 | 4396 | 36 |

LLM_ONLY has a 36-query artifact, but its six provider-error records remain represented through the null count and are not reinterpreted as correct or incorrect answers. The table is descriptive; it does not claim that Adaptive reduces total cost or latency.
