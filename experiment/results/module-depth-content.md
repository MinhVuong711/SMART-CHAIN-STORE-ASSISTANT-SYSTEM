# H4 — Algorithmic depth of SISD, masking and semantic re-anchoring

> **Scope.** This draft is an implementation audit of the current branch. It does not claim Sentence-BERT, a trained classifier, differential privacy, Laplace noise, probability calibration, or any other mechanism that is not present in the source code. The equations below are either the exact decision rule or a formal notation for that rule.

## Module 1 — SISD (intent and query-profile construction)

### SISD CODE AUDIT

| Item | Current implementation |
|---|---|
| Files | `ai-service/services/intent.service.js`, `ai-service/services/router.service.js` |
| Intent method | Lowercase query followed by ordered `includes(...)` keyword checks. First matching branch wins. |
| Sensitivity method | No detector in `intent.service.js`. `sensitivity` is caller/context metadata; RetailQA supplies S-level metadata to the experiment runner. |
| Complexity method | No independent detector. `complexity` is caller/context metadata. |
| Confidence | `buildQueryProfile` passes `context.confidence` through, or `null`; no probability, score normalization, or calibration. |
| Ambiguous handling | Unmatched text returns `general`. A matched earlier branch takes priority over later branches. |
| Output | A `QueryProfile` containing intent, sensitivity, complexity, related domains, confidence, objectives, hard constraints, lookup, evidence availability, planning flag and optional scores. |

### Input and output contract

The implementation can be represented as:

```text
q = user question
c = caller QueryContext (only fields supplied by caller are available)
P = buildQueryProfile(detect(q), c)
```

The context fields actually consumed by `buildQueryProfile` are:

| Component | Meaning in Router |
|---|---|
| `intent` | Detector output; determines default lookup/evidence/planning behavior. |
| `sensitivity` | Caller-supplied S-level; affects privacy objective in adaptive scoring. |
| `complexity` | Caller-supplied complexity; `HIGH` can imply planning. |
| `relatedDomains` | Preserved metadata; available to downstream routing context. |
| `confidence` | Pass-through metadata; not calibrated by SISD. |
| `objectives` | Caller objectives, otherwise `[intent]`. |
| `hardConstraints` / `constraints` | Caller policy constraints, otherwise `{}`. |
| `requiresPlanning` | Explicit value, otherwise true for `general` or `HIGH` complexity except the S3 customer direct-lookup case. |
| `lookup` | Explicit value, otherwise true for S3 customer lookup or low-complexity deterministic intents (`revenue`, `revenue_daily`, `orders`, `customers`, `top_products`). |
| `evidenceAvailable` | Explicit value, otherwise `intent !== "general"`. |
| `scores` | Optional caller scores; otherwise only default Q/G seeds are provided. |

In the production `ai.service.js` path, the detector is called first and `buildQueryProfile(intent)` is called without a rich context. The experiment runner supplies RetailQA profile metadata. Therefore sensitivity, complexity and confidence are not automatically inferred by the production SISD detector.

### Rule-based feature vector

There is no semantic embedding. The effective feature vector is a rule/lexical representation:

```text
phi(q,c) = (
  lower-case keyword indicators,
  ordered intent-branch match,
  caller sensitivity/complexity,
  caller lookup/evidence/planning flags,
  caller objectives and hard constraints,
  optional caller score seeds
)
```

No query-length feature, numeric parser, embedding, classifier, or learned probability is computed in `intent.service.js`.

### Runtime intents and RetailQA mapping

| RetailQA intent | Explicit detector branch? | Current runtime mapping |
|---|---:|---|
| `revenue` | Yes | `doanh thu`, `revenue`, money/income/total-money cues; date cues route to `revenue_daily`. |
| `summary` | Yes | summary/overview/report/statistics cues. |
| `trend` | Yes | increase/decrease/trend cues. |
| `comparison` | Yes | compare/versus/change/per-store cues. |
| `top_products` | Yes | product/best-selling/stock/inventory cues. |
| `orders` | Yes | pending/completed/cancel cues and order/transaction cues. |
| `customers` | Yes | customer/customer/VIP cues. |
| `cause_analysis` | **No** | No explicit cause-analysis branch; queries fall through to the first matching lexical intent (often revenue/daily or `general`). |
| `planning` | **No** | No explicit planning branch; planning-like queries fall through to another lexical intent or `general`. |

Observed RetailQA detector mismatches include Q002 (`summary` → `revenue`), Q003/Q004/Q008 (`revenue_daily` for date/trend wording), Q016 (`customers` → `comparison`), Q019/Q020 (`cause_analysis` → revenue variants), Q021 (`planning` → `revenue`) and Q031 (`cause_analysis` → `general`). These are consequences of the current priority rules, not evidence of a hidden semantic classifier.

### Confidence and sensitivity

The current implementation does **not** compute:

```text
conf(q) = score(intent*) / sum_i score(intent_i)
```

`confidence` is a pass-through or `null`; there is no threshold or calibration. Similarly, there is no code-level `S(q)=max(...)` sensitivity detector. S0/S1/S2/S3 values are supplied by the caller/benchmark profile. The Router consumes S2/S3 to increase LLM/HYBRID privacy penalties, but SISD does not derive those levels from fields or prose.

### SISD pseudocode (faithful abstraction)

```text
Algorithm SISD(q, context)
1. q_lower <- lowercase(q)
2. intent <- first matching ordered keyword branch
3. if no branch matches: intent <- "general"
4. sensitivity <- context.sensitivity (no local detector)
5. complexity <- context.complexity (no local detector)
6. confidence <- context.confidence or null
7. objectives <- context.objectives or [intent]
8. constraints <- context.hardConstraints or context.constraints or {}
9. requiresPlanning <- explicit value, else general/HIGH rule
10. lookup <- explicit value, else deterministic-intent/S3 rule
11. evidenceAvailable <- explicit value, else intent != general
12. profile <- {intent, sensitivity, complexity, confidence, objectives,
                constraints, requiresPlanning, lookup, evidenceAvailable}
13. return profile
```

### Complexity and limitations

For a query of length `n` and a fixed number `k` of keyword rules, ordered substring checks are representable as `O(n·k)` (with the current small constant rule set). Profile construction is constant-time in the number of fields. This is a qualitative complexity statement; no benchmark timing is implied.

Limitations are explicit: lexical priority is language/wording sensitive; `cause_analysis` and `planning` are not first-class detector branches; production context is sparse; confidence is not probabilistic; and routing quality depends on caller-provided profile metadata.

## Module 3 — Differential Masking / data minimization

### MASKING CODE AUDIT

| Item | Current implementation |
|---|---|
| Input | `mask(evidenceBundle, sensitivityConfig)` with source, period, filters, metrics and records. |
| Sensitivity source | Caller configuration merged with defaults; the masking service does not infer S0–S3. |
| Field policy | Defaults: remove `phone`,`email`; tokenize `name`,`customer_name`; generalize `age`; optional top-level `fields` allow-list; optional `required`. |
| Transformations | Suppression, deterministic customer tokenization, age decade generalization, money rounding to two decimals, date normalization to ISO date. Unlisted fields remain unchanged. |
| SafeEvidence output | Same evidence shape (`source`, `period`, `filters`, `metrics`, `records`) after recursive sanitization. |
| Reroute condition | A missing configured required metric/record field returns `{status:"REROUTE"}`. Production can then use deterministic fallback. |
| Logging | The masking service itself does not log raw evidence or masking details. |

Formal notation:

```text
M(E, s, i, p) -> E_safe
```

is a useful abstraction, where `E` is the EvidenceBundle, `s` is caller sensitivity configuration, `i` is intent context and `p` is policy. In the actual function signature, only `E` and the merged sensitivity/policy object are passed; intent is used by callers to choose the evidence and minimization policy, not inferred inside `masking.service.js`.

### Policy matrix

| Field/value class | Operation in code | Result |
|---|---|---|
| `phone`, `email` | suppress/remove | Key omitted. |
| `name`, `customer_name` | deterministic tokenization | `CUSTOMER_001`, `CUSTOMER_002`, ... per sanitization traversal. |
| `age` when configured and numeric | generalize | Decade interval such as `30-39`. |
| keys matching amount/price/revenue/money/total | normalize | Numeric value rounded to two decimal places. |
| keys matching date/created_at/updated_at/period | normalize | ISO `YYYY-MM-DD` when parseable. |
| configured top-level `fields` | allow-list | Non-listed top-level fields omitted. |
| configured `required` fields | validate | Missing from metrics and records → `REROUTE`. |
| all other fields | preserve | No implicit privacy transform. |

The experiment runner has a separate, intent-aware `minimizeEvidence` step before masking: ranking keeps top five, trend keeps at most 31 points, and customer-history evidence keeps at most 50 projected records plus supporting metrics. This is evidence minimization/truncation, not an operation implemented by `masking.service.js` and not Differential Privacy.

### Validity and utility

The implementation-level validity rule can be written:

```text
valid(E_safe) = requiredEvidenceRetained AND maskingCompleted
```

The concrete failure signal is `status = "REROUTE"` when a required field is absent. The service does not calculate a formal privacy budget, epsilon/delta, noise distribution, or utility score.

For reporting only, a proposed task-utility metric is:

```text
task_utility_retention =
  required verifiable claims retained after masking /
  required verifiable claims before masking
```

This is a proposed metric, not a metric currently benchmarked by the code.

Actual reduction examples from the benchmark audit:

| Query | Records before → after | Bytes before → after | Record reduction | Byte reduction |
|---|---:|---:|---:|---:|
| Q022 | 5,878 → 5 | 484,097 → 643 | 99.915% | 99.867% |
| Q025 | 5,878 → 50 | 752,502 → 3,674 | 99.149% | 99.512% |

These are Differential Masking/data-minimization measurements, not Differential Privacy guarantees.

### Masking pseudocode

```text
Algorithm DifferentialMasking(E, sensitivity, policy)
1. config <- defaults merged with caller policy
2. normalize remove/tokenize/generalize lists
3. for each required field: check metrics or records
4. if a required field is absent: return REROUTE
5. recursively visit filters, metrics and records
6. suppress configured fields
7. tokenize configured customer-name fields
8. generalize configured age fields
9. normalize money/date-like fields
10. preserve all other values
11. return source, period, sanitized filters/metrics/records
```

For `N` records and `F` visited fields, recursive sanitization is representable as `O(N·F)` (plus nested-object traversal). Ranking sort/trend truncation/customer projection are separate runner operations and may have their own costs.

Limitations: unknown fields are preserved unless explicitly configured; no epsilon/delta privacy accounting; no random noise; no formal utility optimization; and caller policy determines which fields are required or minimized.

## Module 4 — Semantic Re-anchoring

### REANCHOR CODE AUDIT

| Item | Current implementation |
|---|---|
| Claim types | `numeric`, `trend`, `ranking`; at most five normalized claims. |
| Evidence matching | Canonical metric lookup, explicit `customer_history` supporting metrics, then record-field scan. |
| Numeric tolerance | Exact equality first; otherwise `max(0.01, 0.05 * abs(expected))` is a repair band. Outside the band is FAIL. |
| Trend | Series first-to-last delta; direction must be `increase`, `decrease`, or `stable`. |
| Ranking | Evidence records sorted descending by claim metric; positional prefix overlap determines PASS/REPAIR/FAIL. |
| PASS | Every claim verifies exactly under its type. |
| REPAIR | No FAIL, but at least one deterministic replacement exists. |
| FAIL | No claims, unsupported/invalid claim, missing evidence, or factual mismatch without safe replacement. |
| Output | `{status, answer, issues}`; a repaired answer appends a deterministic correction note. |

### Claim model and verification

Each normalized claim is represented as:

```text
c_j = (type, metric, value)
```

The current trend contract is `value ∈ {increase, decrease, stable}`; the metric name belongs in `metric`, never in `value`.

For a numeric claim:

```text
expected = evidence[metric]
actual = Number(claim.value)
tolerance = max(0.01, 0.05 * |expected|)
```

Exact equality yields PASS. A non-exact value within tolerance yields REPAIR with the evidence value as replacement. Otherwise FAIL.

For a trend claim, let `v_1` and `v_T` be the first and last finite values in the evidence series:

```text
direction(evidence) = increase if v_T-v_1 > 0
                      decrease if v_T-v_1 < 0
                      stable otherwise
```

An invalid direction is FAIL; a valid but wrong direction is REPAIR; a matching direction is PASS.

For ranking, the implementation sorts evidence rows descending by the claim metric and compares the submitted sequence position-by-position:

```text
overlap = count_i(actual[i] == expected[i])
PASS   if overlap == |actual|
REPAIR if overlap >= max(1, |actual|-1)
FAIL   otherwise
```

This is positional prefix-style checking, not rank correlation or a full statistical ranking metric.

### Claim verification ratio γ

The code returns deterministic statuses per claim and does not log a numeric gamma. For exposition, a compatible descriptive ratio is:

```text
gamma = verified_claims / total_claims
```

This is a reporting interpretation only. The implementation decides PASS/REPAIR/FAIL from individual claim outcomes; it does not threshold or persist `gamma`.

### Failure categories and Output Guard

| Category | Meaning |
|---|---|
| Factual mismatch | Claim conflicts with available evidence. |
| Unverifiable/incomplete | Missing claim, unsupported type, missing metric or insufficient series/records. |
| Qualitative/non-deterministic | No deterministic claim criterion is available for the answer. |

Therefore `FAIL` is not synonymous with hallucination: it can mean that verification is impossible or the structured contract is incomplete. In production, PASS returns the anchored answer, REPAIR returns the corrected answer, and FAIL triggers deterministic Rule/backend fallback. The experiment runner retains the response metadata for audit rather than treating fallback as a new LLM claim.

### Re-anchoring pseudocode

```text
Algorithm ReAnchor(response, evidence)
1. parse response and claims
2. if claims is empty: FAIL
3. for each claim c:
4.   resolve canonical/supporting evidence for c.metric
5.   verify numeric, trend or ranking semantics
6.   collect PASS/REPAIR/FAIL issue
7. if any claim is FAIL: return FAIL with original answer
8. if any claim is REPAIR: append deterministic correction note; return REPAIR
9. otherwise return PASS with original answer
```

With `C` claims and `E` evidence entries, current lookups are generally naive `O(C·E)` (ranking additionally sorts evidence, `O(E log E)` per ranking claim). No general metric index is maintained by `reanchoring.service.js`.

### Concrete examples

| Query/example | Claim/evidence relationship | Result |
|---|---|---|
| Q005-style numeric claim | Numeric value exactly agrees with the canonical evidence metric. | PASS. |
| Q026 | The response contained a deterministic claim that could be corrected from evidence. | REPAIR; final answer uses the evidence-backed replacement. |
| Q034 | Same repair path: valid evidence supplied a safe replacement for a mismatched claim. | REPAIR. |
| Q025 | `customer_count = 5878` agrees, but `customer_records_truncated = 0` conflicts with evidence indicating truncation. | FAIL; factual error remains. |

No phone/email or synthetic customer identity is needed for the Q025 explanation; `CUSTOMER_###` values are masking tokens, not source PII.

## Relationship between the three modules

| Module | Input | Decision | Output |
|---|---|---|---|
| SISD | Query plus caller context | Ordered lexical intent and profile defaults | `QueryProfile` |
| Masking/minimization | EvidenceBundle plus caller policy | Suppress/tokenize/generalize/normalize and required-field check | `SafeEvidence` or `REROUTE` |
| Semantic re-anchoring | Structured response plus original EvidenceBundle | Per-claim deterministic verification | `VerifiedResponse` with PASS/REPAIR/FAIL |

### Explicitly unimplemented items

The current branch does not implement Sentence-BERT, Logistic Regression, Random Forest, MLP/neural intent classification, probability calibration, Differential Privacy, Laplace noise, privacy-budget accounting, or a learned utility model. Those may be future experiments, but they must be labelled “Chưa hiện thực” rather than described as current behavior.
