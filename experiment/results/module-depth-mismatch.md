# H4 implementation/documentation mismatch audit

This file records places where a thesis/draft should be corrected to match the current source code. It does not modify the thesis or production behavior.

## 1. SISD described as semantic ML

**Current statement:** SISD is described as using semantic embeddings, Sentence-BERT, or a trained classifier.

**Code behavior:** `intent.service.js` lowercases the question and applies ordered keyword `includes(...)` rules. No embedding, classifier, training step, or semantic vector is used.

**Required correction:** Describe SISD as rule-based lexical/structural intent detection. Mark Sentence-BERT/Logistic Regression/Random Forest/MLP as future work or “Chưa hiện thực”.

## 2. Confidence described as calibrated probability

**Current statement:** `confidence` is a probability produced by SISD or a calibrated score.

**Code behavior:** `buildQueryProfile` copies `context.confidence` or sets `null`; there is no probability formula, threshold, or calibration.

**Required correction:** Call it caller-supplied pass-through metadata. Do not use a normalized confidence equation.

## 3. Sensitivity described as automatically inferred

**Current statement:** SISD computes S0/S1/S2/S3 from query wording, requested fields, and context using a max/priority formula.

**Code behavior:** The masking service merges caller-provided policy. `buildQueryProfile` only consumes `context.sensitivity`; production does not derive it from text.

**Required correction:** State that sensitivity is profile/context metadata in the current implementation. A max-priority detector is not implemented.

## 4. Complexity described as an SISD detector

**Current statement:** Complexity is inferred by a dedicated SISD algorithm.

**Code behavior:** `complexity` is passed through from caller context. Router reacts to `HIGH`, but no complexity classifier exists in `intent.service.js`.

**Required correction:** Treat complexity as caller/benchmark metadata and document Router consumption separately.

## 5. Cause analysis and planning described as explicit intents

**Current statement:** The detector has explicit `cause_analysis` and `planning` branches.

**Code behavior:** No such branches exist. Queries fall through to an earlier lexical intent or `general`; `requiresPlanning` is a QueryProfile default for `general`/`HIGH` context, not a planning intent detector.

**Required correction:** Include the actual fallback mapping and its known RetailQA mismatches.

## 6. Masking described as Differential Privacy

**Current statement:** The module adds DP noise, epsilon/delta guarantees, or Laplace noise.

**Code behavior:** `masking.service.js` performs deterministic suppression, tokenization, age generalization, money/date normalization, field allow-listing and required-field checks. No randomness or privacy budget exists.

**Required correction:** Use “Differential Masking / data minimization”. Do not claim Differential Privacy.

## 7. Masking described as the aggregator/truncator

**Current statement:** The masking service itself aggregates or truncates all evidence according to intent.

**Code behavior:** Intent-aware ranking/trend/customer truncation is implemented in experiment runner `minimizeEvidence`; masking then sanitizes the minimized bundle.

**Required correction:** Separate runner evidence minimization from the generic masking service in diagrams and formulas.

## 8. SafeEvidence utility/privacy score presented as measured

**Current statement:** The implementation computes a formal privacy-utility score.

**Code behavior:** It checks required fields and can return `REROUTE`; it does not compute epsilon/delta or a utility ratio.

**Required correction:** Label `required claims retained / required claims before masking` as a proposed metric only. Keep Q022/Q025 byte/record reductions as observed minimization measurements.

## 9. Re-anchoring gamma presented as a logged algorithm output

**Current statement:** A numeric `gamma` score is produced and thresholded by the service.

**Code behavior:** The service returns per-claim outcomes and aggregate `PASS`, `REPAIR` or `FAIL`; no gamma field is calculated or persisted.

**Required correction:** If gamma is shown, label it as a descriptive ratio `verified_claims / total_claims`, not a runtime output.

## 10. Numeric verification described as exact-only or metric-specific without evidence

**Current statement:** Every numeric claim must be exact, or each metric has a separately learned tolerance.

**Code behavior:** Exact equality is PASS; otherwise a 5% relative band with a 0.01 floor is REPAIR; values outside the band FAIL.

**Required correction:** Document the actual fixed tolerance rule and avoid invented metric-specific tolerances.

## 11. Trend value semantics are ambiguous

**Current statement:** A trend claim may put the metric name in `value`.

**Code behavior:** `metric` is the canonical metric key and `value` must be `increase`, `decrease` or `stable`; invalid values are rejected.

**Required correction:** Keep one shared trend contract in schema, prompt, validator and re-anchoring.

## 12. Ranking described as correlation/full-list matching

**Current statement:** Ranking is evaluated with a full-list correlation metric or unspecified top-k similarity.

**Code behavior:** Evidence records are sorted descending by the claim metric. Actual identifiers are compared position-by-position; all matching positions PASS, near-complete overlap can REPAIR, otherwise FAIL.

**Required correction:** Describe the positional prefix/overlap rule exactly; do not claim Spearman/Kendall/full-rank correlation.

## 13. FAIL equated with hallucination

**Current statement:** Every `FAIL` is a hallucination.

**Code behavior:** FAIL also covers no claims, unsupported types, missing evidence, invalid trend direction, insufficient series, and other unverifiable/incomplete responses.

**Required correction:** Distinguish factual mismatch, unverifiable/incomplete output and non-deterministic criteria. Use `FAIL != hallucination`.

## 14. Output Guard omitted from architecture

**Current statement:** The LLM response is returned directly after generation.

**Code behavior:** Production returns anchored PASS, deterministic repaired REPAIR, or Rule/backend fallback for FAIL/provider errors. The experiment runner retains structured audit fields.

**Required correction:** Include the Output Guard mapping in the pipeline description without claiming that fallback changes the original LLM claim.

## 15. Q025 evidence wording introduces unsupported PII

**Current statement:** Q025 is explained with synthetic phone/email/customer identity data.

**Code behavior:** The relevant evidence uses aggregate/customer-history metrics and masking tokens such as `CUSTOMER_###`; there is no basis in this audit for claiming synthetic phone/email generation.

**Required correction:** Limit the case study to `customer_count = 5878`, `customer_records_truncated = 0`, and evidence truncation metadata. Do not add PII claims.

## 16. Complexity claims overstate indexing

**Current statement:** Re-anchoring is `O(C)` because evidence is indexed by metric.

**Code behavior:** Numeric/trend lookup scans metrics/records and ranking sorts records; no general evidence index is maintained.

**Required correction:** Use naive `O(C·E)` lookup (plus ranking sort cost) unless an actual index is added later.
