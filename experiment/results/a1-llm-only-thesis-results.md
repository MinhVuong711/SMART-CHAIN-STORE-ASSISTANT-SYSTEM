# A1 LLM-only RetailQA baseline

## LLM-only baseline

The experimental LLM-only baseline executed the canonical 36 RetailQA queries with local Ollama qwen2.5:3b-instruct. Evidence was resolved through the existing Retail services, masked with the existing policy, and passed through the same structured response, semantic re-anchoring, and evaluator contracts used by the other modes. No external provider was used.

- Valid records: 36/36
- Correct/incorrect/null after current offline re-evaluation: 5/10/21
- Evaluable accuracy: 33.33%

## Four-mode comparison

| Mode | Correct/36 | Coverage | Evaluable Accuracy | Avg (ms) | P50 (ms) | P95 (ms) | LLM calls | Input | Output |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| RULE_ONLY | 27/36 | 86.11% | 87.10% | 899.25 | 101.00 | 4043.00 | 0 | 0 | 0 |
| STATIC_HYBRID | 17/36 | 55.56% | 85.00% | 4848.50 | 3407.00 | 13427.00 | 28 | 123360 | 3691 |
| ADAPTIVE_RULE_LLM | 20/36 | 58.33% | 95.24% | 7491.17 | 3806.00 | 43916.00 | 24 | 159005 | 3295 |
| LLM_ONLY | 5/36 | 41.67% | 33.33% | 2070.28 | 1437.00 | 4396.00 | 36 | 14514 | 1280 |

## Common evaluable set

The four-mode common evaluable set contains **13** queries. Accuracy comparisons on this subset use the same query IDs for all four configurations. IDs are stored in `retail-four-mode-common-set.csv`.

## Groundedness

LLM-only re-anchoring and evaluation outcomes are recorded in `llm-only-groundedness.csv`. FAIL is not treated as synonymous with hallucination: factual mismatches, unverifiable/incomplete claims, and qualitative/non-deterministic answers are kept as separate categories where the available evidence supports that distinction.

## Notes

This baseline is an experimental comparison, not a production routing policy. The results should be interpreted with the observed coverage, null rate, groundedness, token usage, and latency together. No claim of lower cost, stronger factual accuracy, or lower latency is made without a common evaluable denominator and measured runtime pricing.
