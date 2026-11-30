# Final thesis evidence synthesis

## Canonical factual benchmark

All three completed RetailQA configurations use the canonical 36-query benchmark and current deterministic evaluator.

| Mode | Correct | Incorrect | Null | Evaluable | Correct/36 | Coverage | Evaluable accuracy |
|---|---:|---:|---:|---:|---:|---:|---:|
| RULE_ONLY | 27 | 4 | 5 | 31 | 75.00% | 86.11% | 87.10% |
| STATIC_HYBRID | 17 | 3 | 16 | 20 | 47.22% | 55.56% | 85.00% |
| ADAPTIVE_RULE_LLM / Router V1 | 20 | 1 | 15 | 21 | 55.56% | 58.33% | 95.24% |

The common evaluable set contains 17 queries; all three configurations are evaluable on 16/17 (94.12%). Therefore the defensible conclusion is: **on the same common evaluable subset, the three configurations have comparable factual accuracy; the evidence does not establish that Adaptive is factually superior.**

## Latency and token trade-off

| Mode | Average | P50 | P95 | LLM calls | Input tokens | Output tokens |
|---|---:|---:|---:|---:|---:|---:|
| RULE_ONLY | 899.25 ms | 101 ms | 4043 ms | 0 | 0 | 0 |
| STATIC_HYBRID | 4848.5 ms | 3407 ms | 13427 ms | 28 | 123,360 | 3,691 |
| ADAPTIVE V1 | 7491.17 ms | 3806 ms | 43916 ms | 24 | 159,005 | 3,295 |

Adaptive reduces LLM activations by approximately 14.29% versus Static Hybrid, while input tokens increase by approximately 28.90%. The supported claim is: **Adaptive reduces the number of LLM activations but does not yet demonstrate lower total cost or latency.**

## Groundedness and output safety

Static Hybrid: 28 responses, PASS=7, REPAIR=2, FAIL=19, factual failures=3, unverifiable/incomplete=12, qualitative/non-deterministic=4, factual failure rate=23.08%, verification coverage=46.43%.

Adaptive: 24 responses, PASS=6, REPAIR=2, FAIL=16, factual failures=1, unverifiable/incomplete=11, qualitative/non-deterministic=4, factual failure rate=10.00%, verification coverage=41.67%.

`FAIL` is a deterministic grounding/evidence outcome, not synonymous with hallucination. The production output guard is PASS -> grounded answer, REPAIR -> repaired answer, FAIL -> deterministic Rule/backend fallback. The experiment runner retains raw responses for audit only.

Q026 and Q034 were repaired in both configurations (2/2 successful repair cases). This must not be generalized into system-wide repair accuracy.

## Privacy and data minimization

The H7 result is a synthetic canary privacy test, not Differential Privacy and not a privacy guarantee: 60 synthetic records × 3 sensitive fields = 180 canaries; NO_MASKING leaked 180/180, FULL_MASKING leaked 0/180, while required fields were retained 3/3. Name values are tokenized (`CUSTOMER_###`), email and phone are removed.

Evidence minimization reduced Q022 by 99.915% of records and 99.867% of bytes; Q025 by 99.149% of records and 99.512% of bytes. No claim is made that phone/email were removed in Q025 without supporting evidence.

## Multi-store scope

Six stores were simulated from country mapping: UK=1, Germany=2, France=3, EIRE=4, Netherlands=5, Other=6. Authorization tests passed same-store access, denied cross-store staff access with 403, defaulted missing store_id to user.store_id, allowed admin cross-store access, and recorded zero authorization violations and unexpected leakage. These are **simulated stores derived from Country, not real branches**.

## Router and drift evidence

Router V1 has adaptive scoring, but final routing remains strongly constrained by deterministic semantic policy; RetailQA divergence was 0. Router V2 sensitivity used 108 controlled decisions: Q001 switched LLM_ASSISTED -> RULE at 1000 ms/failure=1.0 with margin 0.007; Q005 switched LLM_ASSISTED -> HYBRID at 2000 ms/failure=1.0 with margin 0.001; Q019 did not switch under the tested condition. State divergence was 10 decisions; static-state-driven change was 0. These are controlled experiments.

The H8 drift workload used seed 42 and 180 queries (60 normal, 60 degraded, 60 recovery), with faults only on LLM_ASSISTED. V2 produced 7/180 state-driven divergences affecting Q009,Q012,Q013,Q015,Q028,Q030,Q035. Adaptive-vs-static divergence was 122/180, mostly policy divergence rather than state-driven adaptation. Arithmetic-mean RoutingState produced noticeable inertia. Recovery was observed for Q009 (19 observations), Q012 (18), Q028 (54), and Q030 (44); Q035/Q013/Q015 lacked sufficient recovery observations. This is not a production performance claim.

## H10 SISD benchmark

The controlled dataset has 360 queries (9 intents × 40), 54 template families, and a family-disjoint split of train=189, validation=54, test=117 with zero family/text leakage.

| Model | Accuracy | Macro F1 |
|---|---:|---:|
| Production Rule | 52.99% | 0.4948 |
| Logistic Regression | 66.67% | 0.6591 |
| Random Forest | 61.54% | 0.5832 |
| MLP | 57.26% | 0.5788 |

Logistic Regression has the best macro-F1 in this controlled split. Sensitivity classification is not deployment-ready: LR/RF/MLP S3 recall is 0%, with underclassification rates of 48.72%, 58.97%, and 48.72%. Production SISD is still keyword/priority based, with no calibrated confidence, complete sensitivity/complexity detector, or explicit cause_analysis/planning branch.

## Contribution table

| Contribution | Evidence | Strength |
|---|---|---|
| Rule–LLM routing architecture | Router V1/V2 implementation and tests | Implemented / Validated |
| Privacy and data minimization | Q022/Q025 minimization and synthetic canary 0/180 leakage | Validated / Controlled experiment |
| Groundedness | PASS/REPAIR/FAIL contract and output guard | Implemented / Validated |
| Adaptive routing | Sensitivity and drift workloads | Controlled experiment |
| Multi-store authorization | Six simulated stores and leakage tests | Controlled experiment |
| SISD evaluation | Rule vs LR/RF/MLP family-disjoint benchmark | Controlled experiment |

No contribution is described as “proven superior.”

## Final conclusion

The project implements an adaptive Rule–LLM pipeline with deterministic routing, masking/data minimization, evidence-grounded claims, semantic re-anchoring, an output guard, and multi-store authorization logic. Privacy and groundedness have explicit test evidence, including synthetic canary results and deterministic PASS/REPAIR/FAIL handling.

The benchmark shows a trade-off rather than a universally winning mode. Adaptive reduces LLM activations relative to Static Hybrid, but its measured latency and input-token profile do not establish lower cost or faster responses. On the common evaluable factual subset, the available evidence does not justify claiming Adaptive is more accurate. Router adaptation is demonstrated in controlled sensitivity and drift workloads, while the RetailQA workload shows no state-driven divergence.

The scope is bounded by a simulated country-derived multi-store mapping, UK-heavy data distribution, incomplete LLM-only baseline, incomplete human rubric scoring, missing Mall Customer dataset, and weak sensitivity classification. The contribution is therefore a validated pipeline and evidence framework with measured trade-offs, not a claim of universal superiority or production privacy/performance guarantees.
