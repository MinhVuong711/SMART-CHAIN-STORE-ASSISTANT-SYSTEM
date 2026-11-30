# Final rerun thesis update (offline/local evidence)

This file records the exact numbers to update in the thesis. It does not edit the Word document and does not replace canonical artifacts.

## 1. Four-mode benchmark

Controlled rerun: 36 RetailQA queries per mode, sequential, local Ollama `qwen2.5:3b-instruct`, temperature 0, 120 s timeout, one warm-up excluded, current Router V1 for Adaptive.

| Mode | Old correct/incorrect/null | New correct/incorrect/null | New mean / p50 / p95 ms | New LLM calls | New input/output tokens |
|---|---|---|---:|---:|---:|
| RULE_ONLY | 27/4/5 | 27/4/5 | 782.19 / 97 / 3571 | 0 | 0/0 |
| STATIC_HYBRID | 17/3/16 | 11/6/19 | 1713.53 / 1517 / 3942 | 28 | 24505/1674 |
| ADAPTIVE_RULE_LLM | 20/1/15 | 14/6/16 | 1517.39 / 820 / 4045 | 24 | 20320/1534 |
| LLM_ONLY | 5/10/21 | 6/11/19 | 1719.22 / 895 / 4045 | 36 | 26814/2004 |

Historical token figures from the prior canonical (non-controlled) comparison were STATIC_HYBRID 28 calls / 123360 input / 3691 output and ADAPTIVE_RULE_LLM 24 calls / 159005 input / 3295 output. The controlled rerun instead measured 28 / 24505 / 1674 and 24 / 20320 / 1534. Therefore, use the controlled figures for within-rerun comparison and do not mix token totals across runs; no total-cost claim is made without pricing/runtime cost.

For the controlled rerun, Adaptive used 4 fewer LLM calls than Static (14.29% lower), 17.08% fewer input tokens and 8.36% fewer output tokens. These percentages are run-specific usage measurements, not cost reductions.

Replace any previous four-mode quality, latency and token tables with the controlled rerun values above. Keep Null as a reported outcome; do not compare partial or differently configured historical runs as if they were controlled.

### Common evaluable set

The controlled common evaluable set contains 16 queries: Q001, Q002, Q005, Q006, Q009, Q011, Q012, Q013, Q015, Q025, Q026, Q027, Q028, Q033, Q035, Q036. Accuracies are RULE_ONLY 15/16 (93.75%), STATIC_HYBRID 10/16 (62.50%), ADAPTIVE_RULE_LLM 11/16 (68.75%), and LLM_ONLY 6/16 (37.50%).

For the three production configurations only, the common evaluable set contains 17 queries: Q001, Q002, Q003, Q005, Q006, Q009, Q011, Q012, Q013, Q015, Q025, Q026, Q027, Q028, Q033, Q035, Q036. On this same 3-mode denominator, RULE_ONLY is 16/17 (94.12%), STATIC_HYBRID is 11/17 (64.71%), and ADAPTIVE_RULE_LLM is 12/17 (70.59%). The four-mode set above is the stricter comparison because it also requires LLM_ONLY to be evaluable.

### Safe conclusion

Adaptive does not show a factual-accuracy or latency advantage in this controlled rerun. The results show trade-offs among evaluable coverage, groundedness, LLM calls, token usage and latency. No external cost or production-throughput claim is supported.

## 2. Mall 7B

The prior Mall 7B distribution was 3 PASS / 1 REPAIR / 1 FAIL / 1 N/A. MLLM003 was rerun once at 240 s and once at 300 s with the same qwen2.5:7b evidence/prompt/verifier and timed out both times (`LOCAL_LLM_TIMEOUT`). The final distribution remains 3 PASS / 1 REPAIR / 1 FAIL / 1 N/A. This is a local runtime limitation, not a factual FAIL, and does not justify a 7B-versus-3B superiority claim.

## 3. Multi-store Hybrid

The canonical 12-query regression remains 9 ALLOW / 3 DENY, authorization 12/12, violations 0, leakage 0, with MS011/MS012 RULE and correct. A separate four-query cause-analysis set (MSH001–MSH004) routed HYBRID 4/4, authorization 4/4, leakage 0, and produced 0 PASS / 0 REPAIR / 4 FAIL. The latter result demonstrates HYBRID route exercise and real aggregate evidence retrieval, but not causal-analysis correctness; observed metrics should be described as descriptive evidence rather than causal proof.

## 4. Regression

Regression commands and results are recorded in the final response. No production source was changed for this rerun.

## 5. Files changed

- New experiment artifacts: `final-rerun-*` result/summary/report files and the separate multi-store query fixture.
- New analysis scripts: four-mode analysis and multi-store hybrid analysis.
- Production code: none.
- Word/Google Docs: none.

## 6. Thesis-safe conclusions

Do not claim that Adaptive is superior, that 7B is better than 3B, that latency is lower, or that cause analysis is accurate. The defensible statement is that the controlled local rerun exposes routing, grounding, coverage, token and latency trade-offs, while the separate multi-store run confirms authorized HYBRID execution but not causal correctness.

## Appendix: Mall rerun detail

# Mall MLLM003 local 7B rerun

## Configuration

- Query: `MLLM003` only, using the existing Mall evidence, masking, prompt, re-anchoring and evaluator.
- Provider/model: local Ollama `qwen2.5:7b`; temperature 0; no external API.
- Attempts: one run with a 240,000 ms timeout and one run with a 300,000 ms timeout.
- No prompt, evidence, verifier, threshold or ground-truth changes were made.

## Results

| Attempt | Elapsed ms | Status | Error |
|---|---:|---|---|
| 240 s | 240037.1716 | N/A | `LOCAL_LLM_TIMEOUT` |
| 300 s | 300039.5932 | N/A | `LOCAL_LLM_TIMEOUT` |

Both attempts timed out before a structured answer/claims were available. They remain `N/A`; they are not converted to factual `FAIL`.

## Mall 7B distribution

Before rerun: 3 PASS / 1 REPAIR / 1 FAIL / 1 N/A.

After incorporating the two MLLM003 rerun attempts: 3 PASS / 1 REPAIR / 1 FAIL / 1 N/A.

The rerun demonstrates a local runtime limitation for this query. It does not support a model-superiority claim over the 3B run; no accuracy comparison is made from this six-query set.

