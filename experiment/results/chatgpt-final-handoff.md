# CHATGPT FINAL HANDOFF

This handoff is documentation-only. Do not run experiments, call an LLM, mutate raw results, modify production code, modify evaluator/ground truth, or invent missing values.

## A. Canonical status

### DONE

- H1 Router V1/V2
- H2 Multi-store
- H3 Consistency audit
- H4 Module depth
- H7 Offline privacy/ablation
- H8 Drift workload
- H10 SISD classifier benchmark

### PARTIAL

- H5 LLM-only: incomplete; do not use partial baseline as a final result.
- H9 Human rubric scoring: framework and blind cases prepared, human scoring incomplete.

### BLOCKED

- H6 Mall Customer: dataset missing; do not fabricate clustering or MallQA values.

## B. Section 2 - SISD

### Production implementation

Production SISD is a keyword/priority rule detector. It does not use Sentence-BERT, Logistic Regression, Random Forest, MLP, or another embedding/ML classifier. Confidence is pass-through or null and is not calibrated. Sensitivity and complexity are not fully automatic production detectors; `cause_analysis` and `planning` do not have complete explicit intent branches in the current implementation. Keep this distinction from the H10 offline experiment.

### QueryProfile fields used by routing/evidence code

Use the fields present in the audited code and runner: `intent`, `sensitivity`, `complexity`, `relatedDomains`, `confidence`, `lookup`, `evidenceAvailable`, `requiresPlanning`, `objectives`, and hard-constraint inputs. Keep the canonical intent set: `revenue`, `summary`, `trend`, `comparison`, `top_products`, `orders`, `customers`, `cause_analysis`, `planning`.

### SISD pseudocode

```text
normalize query
apply ordered keyword/priority rules
return the first matching canonical intent
otherwise return general/unknown
pass through confidence when supplied; otherwise null
```

Complexity notation from the audited implementation may be stated as `O(n*k)` only where the thesis already defines `n` and `k`; do not introduce a stronger complexity claim than the audit supports.

### H10 controlled benchmark

Dataset: 360 queries, 54 template families, 9 intents x 40. Family-disjoint split: train=189, validation=54, test=117. Family leakage=0 and duplicate leakage=0.

| Model | Accuracy | Macro-F1 |
|---|---:|---:|
| Rule | 52.99% | 0.4948 |
| Logistic Regression | 66.67% | 0.6591 |
| Random Forest | 61.54% | 0.5832 |
| MLP | 57.26% | 0.5788 |

Conclusion: Logistic Regression performed best on this controlled template-labeled benchmark. Do not write that it is best for production.

Sensitivity experiment: LR macro-F1=0.1509, S3 recall=0%, underclassification=48.72%; RF macro-F1=0.1388, S3 recall=0%, underclassification=58.97%; MLP macro-F1=0.1491, S3 recall=0%, underclassification=48.72%. The experimental classifiers are not sufficiently reliable for sensitivity detection, especially because S3 recall is 0%. Production Rule sensitivity is unavailable, not zero.

## C. Section 3 - Pareto Router

Canonical notation: `Q=Quality`, `L=Latency`, `C=Cost`, `P=Privacy`, `G=Groundedness`. Route set: `RULE`, `HYBRID`, `LLM_ASSISTED`.

Canonical utility weights are `wQ=.30`, `wL=.15`, `wC=.15`, `wP=.15`, `wG=.25`; preserve the implementation formula and do not replace these numbers. Router evidence is in `router-v1-v2-content.md`.

### Routing pipeline

```text
Hard constraints
 -> eligible routes
 -> semantic prior/override (V1) or semantic prior (V2)
 -> operational adjustment
 -> Pareto front
 -> utility
 -> final route
```

Operational adjustments:

```text
Latency penalty = min(0.2, avgLatencyMs/10000)
Failure penalty = providerFailureRate * 0.2
Grounding penalty = (1-groundingSuccessRate) * 0.2
```

V1 has adaptive scoring and RoutingState, but deterministic semantic policy still strongly influences the final route: lookup -> RULE, evidence-backed analysis -> HYBRID, and requiresPlanning -> LLM_ASSISTED. RetailQA divergence was 0. Do not write that V1 has no adaptive state.

V2 makes routes eligible, applies semantic priors, adjusts operationally, then uses Pareto/utility for the final route. Do not claim V2 is more accurate than V1.

### Controlled sensitivity evidence

108 decisions were evaluated. Q001 switched from LLM_ASSISTED to RULE at 1000 ms/failure=1.0 with margin 0.007. Q005 switched from LLM_ASSISTED to HYBRID at 2000 ms/failure=1.0 with margin 0.001. Q019 did not switch at 10000 ms/failure=1.0 (LLM utility 0.6745, HYBRID 0.661, margin 0.0135). State divergence was 10 decisions; static state-driven changes were 0. These are controlled experiments, not factual benchmark accuracy.

## D. Section 4 - Differential Masking

Canonical transform:

```text
M(E,s,i,p) -> E_safe
```

Transforms: suppression, deterministic tokenization, age generalization, money/date normalization, and required-field validation. Complexity is `O(N*F)` where N is evidence records and F is processed fields. No Laplace noise is used.

State explicitly: **Differential Masking is not Differential Privacy.** It is data minimization/masking by sensitivity and policy; it has no privacy budget epsilon and must not be presented as a formal DP guarantee.

Evidence reduction: Q022 record reduction=99.915%, byte reduction=99.867%; Q025 record reduction=99.149%, byte reduction=99.512%. Do not claim that Q025 removed phone/email; H3 found no evidence supporting that claim.

H7 is a synthetic privacy canary test: 60 synthetic records and 180 sensitive canaries. NO_MASKING leaked 180/180 (100%); FULL_MASKING leaked 0/180 (0%); required fields retained 3/3 (100%). Name -> `CUSTOMER_###`, email removed, phone removed, negative control preserved, recursive nested masking passed. This is not a privacy guarantee, anonymity guarantee, or Differential Privacy result, and the canary is not Online Retail II data.

## E. Section 5 - Semantic Re-anchoring

Claim types: `numeric`, `trend`, `ranking`.

Numeric: exact -> PASS; within `max(0.01, 5% expected)` -> REPAIR; outside -> FAIL. Trend values are `increase`, `decrease`, or `stable`. Ranking uses positional comparison after evidence sorting; do not call it rank correlation. Gamma is conceptual notation only, not a current runtime field.

PASS means the claim is supported. REPAIR means the claim is wrong but a deterministic replacement is available. FAIL means the claim remains unsupported or wrong and cannot be safely repaired. `FAIL != hallucination`.

Output Guard:

```text
PASS -> verified answer
REPAIR -> repaired answer
FAIL -> deterministic Rule/backend fallback
```

Groundedness: Static PASS=7, REPAIR=2, FAIL=19, factual failures=3, unverifiable/incomplete=12, qualitative/non-deterministic=4. Adaptive PASS=6, REPAIR=2, FAIL=16, factual failures=1, unverifiable/incomplete=11, qualitative/non-deterministic=4. Repairs: Q026 and Q034. Confirmed factual failure: Q025. Do not label all FAIL rows hallucinations.

## F. Section 6 - Experimental results

### RetailQA factual benchmark

| Mode | Correct | Incorrect | Null | Evaluable | Correct/36 | Coverage | Evaluable accuracy |
|---|---:|---:|---:|---:|---:|---:|---:|
| RULE_ONLY | 27 | 4 | 5 | 31 | 75.00% | 86.11% | 87.10% |
| STATIC_HYBRID | 17 | 3 | 16 | 20 | 47.22% | 55.56% | 85.00% |
| ADAPTIVE_RULE_LLM / Router V1 | 20 | 1 | 15 | 21 | 55.56% | 58.33% | 95.24% |

Common evaluable set: 17 queries; each mode evaluates 16/17 = 94.12%. Required wording: “On the common evaluable set, the three configurations each evaluate 16/17 queries; the evidence is insufficient to conclude that Adaptive has superior factual accuracy.” Do not call route-label match “routing accuracy”; `expectedRoute` is a manual policy label.

### Latency and tokens

| Mode | Avg | P50 | P95 | LLM calls | Input tokens | Output tokens |
|---|---:|---:|---:|---:|---:|---:|
| RULE_ONLY | 899.25 ms | 101 ms | 4043 ms | 0 | 0 | 0 |
| STATIC_HYBRID | 4848.5 ms | 3407 ms | 13427 ms | 28 | 123,360 | 3,691 |
| ADAPTIVE V1 | 7491.17 ms | 3806 ms | 43916 ms | 24 | 159,005 | 3,295 |

Derived: LLM calls decrease by 14.29%; input tokens increase by 28.90%. Wording: “Adaptive reduces LLM activation frequency but has not demonstrated lower total cost or latency.” Do not claim Adaptive is faster or cheaper.

### Router V2 sensitivity and H8 drift

H8 uses seed 42, 180 queries (60 normal, 60 degraded, 60 recovery), with faults only on LLM_ASSISTED. V2 has 7/180 state-driven divergences: Q009,Q012,Q013,Q015,Q028,Q030,Q035. First switch: sequence 115, phase B step 55, Q012, LLM_ASSISTED -> RULE. Detection: Q009=55 degraded observations, Q012=54. Recovery: Q009=19, Q012=18, Q028=54, Q030=44; Q035/Q013/Q015 lack enough observations. Q001/Q005/Q019 show no state-driven switch in this workload. Arithmetic-mean RoutingState creates noticeable inertia. The 122/180 adaptive-vs-static divergence figure is mostly policy divergence, not state-driven adaptation, and must not be presented as production performance.

H5 LLM-only: incomplete; retain “not completed under the same local conditions” or N/A and do not use partial values. H9: Q019,Q020,Q021,Q031 and 12 blind cases are prepared with R1-R4 (factual consistency, coverage, evidence-supported insight, causal restraint), score 0-2; human scoring is required and no scores may be invented.

## G. Section 7 - Multi-store application

Use `section7-multistore-content.md`; call these **simulated stores from Country**, not real branches.

Mapping: UK->1, Germany->2, France->3, EIRE->4, Netherlands->5, Other->6.

| Store | Orders | Details | Products | Customers | Revenue |
|---:|---:|---:|---:|---:|---:|
| 1 | 33,541 | 711,882 | 4,631 | 5,349 | 14,444,491.71 |
| 2 | 789 | 16,456 | 2,172 | 107 | 425,578.38 |
| 3 | 614 | 13,544 | 2,003 | 93 | 348,967.05 |
| 4 | 567 | 15,579 | 2,792 | 5 | 616,897.33 |
| 5 | 228 | 5,086 | 1,246 | 22 | 554,039.74 |
| 6 | 1,230 | 28,498 | 3,075 | 302 | 1,041,576.95 |

Scope flow: Authentication -> QueryContext/storeScope -> SISD -> Router -> scoped retrieval -> EvidenceBundle -> Masking -> Re-anchoring -> Output Guard. Authorization/storeScope occurs before EvidenceBundle. Staff same-store PASS; staff cross-store DENY 403; missing store_id -> user.store_id; admin cross-store ALLOW; authorization_violation_count=0; unexpected_leakage=0. Manager is NOT IMPLEMENTED. RoutingState is shared by provider/model/config and not keyed by store. A direct cross-store compare endpoint is not implemented; backend aggregates are used for validation.

## H. Final conclusion

The project implements a Rule–LLM pipeline with deterministic SISD routing inputs, Pareto-based route selection, masking/data minimization, evidence-grounded claims, semantic re-anchoring, output guarding, and multi-store authorization logic. Privacy and groundedness have explicit test evidence, including synthetic canaries and deterministic PASS/REPAIR/FAIL handling.

The experiments show trade-offs rather than a universally winning configuration. Adaptive reduces LLM activation count relative to Static Hybrid, but its measured latency and input-token profile do not establish lower total cost or faster responses. On the common evaluable factual subset, the evidence does not justify claiming Adaptive is more accurate. Controlled sensitivity and drift workloads demonstrate that the router can adapt under accumulated observations, while the RetailQA workload shows no state-driven divergence.

The scope remains bounded by simulated country-derived stores, UK-heavy data, incomplete LLM-only baseline, incomplete human rubric scoring, missing Mall Customer dataset, and weak sensitivity classification. The defensible contribution is an implemented and tested pipeline with measurable trade-offs, not universal superiority or a production privacy/performance guarantee.

## I. Limitations

1. Multi-store behavior is simulated from Country, not measured on real branches.
2. Online Retail distribution is strongly UK-heavy.
3. Common evaluable set is 17/36.
4. Human rubric scoring is incomplete.
5. LLM-only baseline is incomplete.
6. Mall Customer experiment is blocked by missing dataset.
7. V2 adaptation is mainly demonstrated in controlled experiments.
8. SISD sensitivity classifiers have 0% S3 recall.
9. Production SISD remains rule-based and lacks calibrated confidence plus complete sensitivity/complexity branches.

## J. Future work

- Complete a local LLM-only baseline under identical service, evidence, timeout, and evaluator conditions.
- Add the approved Mall Customer dataset and run MallQA/KMeans without fabricated records.
- Use two human scorers and report inter-rater agreement.
- Compare arithmetic-mean RoutingState with EMA/windowed estimates.
- Collect real user SISD queries and build an explicit sensitivity detector.
- Validate with genuine branch identifiers rather than country-derived store simulation.

## K. Claims that must be removed

Remove or replace: “Adaptive is more accurate”; “Adaptive is faster”; “Adaptive reduces cost”; “no hallucination”; “absolute privacy”; “Differential Masking = Differential Privacy”; “six real stores/branches”; “routing accuracy 100%”; complete LLM-only result; complete Mall Customer result.

Replacement language: “controlled evidence,” “policy consistency,” “synthetic canary privacy test,” “simulated stores from Country,” “partial/incomplete,” and “trade-off rather than universal superiority.”

## L. Canonical numbers

| Metric | Canonical value |
|---|---|
| RetailQA queries | 36 |
| Common evaluable queries | 17 |
| Common evaluable per mode | 16/17 = 94.12% |
| RULE correct/incorrect/null | 27/4/5 |
| STATIC correct/incorrect/null | 17/3/16 |
| ADAPTIVE correct/incorrect/null | 20/1/15 |
| RULE evaluable accuracy | 87.10% |
| STATIC evaluable accuracy | 85.00% |
| ADAPTIVE evaluable accuracy | 95.24% |
| STATIC/ADAPTIVE LLM calls | 28 / 24 |
| STATIC/ADAPTIVE input tokens | 123,360 / 159,005 |
| STATIC/ADAPTIVE output tokens | 3,691 / 3,295 |
| Synthetic canaries | 180 |
| FULL_MASKING leakage | 0/180 |
| Router V2 sensitivity decisions | 108 |
| H8 drift workload | 180 |
| H8 state-driven divergences | 7/180 |
| H10 dataset/split | 360; train 189, validation 54, test 117 |
| H10 best macro-F1 | LR 0.6591 |
| H10 S3 recall | 0% for LR/RF/MLP |

## M. Tables/content to preserve

Use the Word source as structural authority. Preserve the number/order of existing tables, rows, columns, merge cells, widths, borders, alignment, style, and relative position in Sections 1-6. Only replace text/numbers inside existing cells or add a short note below a table when necessary. Do not create, split, merge, add, or remove tables in Sections 1-6. Section 7 may add only the minimum mapping/distribution, authorization, and validation tables from `section7-multistore-content.md`.

## N. References needed

Find and verify sources for: Pareto optimization; LLM routing (RouteLLM/FrugalGPT); groundedness/factual consistency; privacy/data minimization; Differential Privacy terminology; Online Retail II; TF-IDF; Logistic Regression; Random Forest; MLP. Do not fabricate DOI or bibliography entries.

## O. Open/incomplete work

```text
LLM-only: incomplete
Mall Customer: blocked - dataset missing
Human rubric: incomplete
```

## Artifact index

Canonical source artifacts include: `router-v1-v2-content.md`, `section7-multistore-content.md`, `thesis-consistency-audit.md`, `h3-corrections-content.md`, `module-depth-content.md`, `module-depth-mismatch.md`, `privacy-ablation-content.md`, `adaptive-drift-content.md`, `analysis-rubric-content.md`, `sisd-benchmark-content.md`, `final-experiment-status.md`, `final-thesis-synthesis.md`, `final-limitations-and-future-work.md`, `final-word-correction-plan.md`, and `reference-needs.md`. All were present when this handoff was assembled.
