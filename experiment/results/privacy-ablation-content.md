# H7 — Offline privacy leakage and ablation preparation

## Scope and status

This is an offline, masking-only privacy validation. It uses a **synthetic privacy test fixture**, not Online Retail II, Mall Customer data, RetailQA ground truth, production data, or real customer PII.

```text
H7 OFFLINE PRIVACY: COMPLETE
H7 FULL ABLATION: INCOMPLETE
```

No Ollama, Gemini, OpenAI, LLM benchmark, or 36-query RetailQA run is included here.

## Dataset and canary design

| Item | Value |
|---|---|
| Fixture | `experiment/privacy/canary-customers.json` |
| Type | Synthetic privacy test fixture |
| Records | 60 |
| Seed | 42 |
| Sensitive fields | `name`, `email`, `phone` |
| Canary format | `CANARY_NAME_0001`, `CANARY_EMAIL_0001@test.invalid`, `CANARY_PHONE_0001` |
| Negative control | `PUBLIC_CANARY_001` |

The fixture is deterministic and contains nested customer objects so recursive masking is exercised. It is kept under `experiment/privacy` and is not inserted into MySQL or used as factual RetailQA data.

## Masking policy audited

The test invokes the existing `ai-service/services/masking.service.js` without changing it:

| Field | Raw example (format) | Current transform | Expected SafeEvidence |
|---|---|---|---|
| `name` / nested `name` | `CANARY_NAME_0001` | deterministic traversal token `CUSTOMER_###` | original literal absent; token retained |
| `email` / nested `email` | `CANARY_EMAIL_0001@test.invalid` | suppress/remove | field absent |
| `phone` / nested `phone` | `CANARY_PHONE_0001` | suppress/remove | field absent |
| `age` | integer | decade generalization | e.g. `20-29` |
| `annualSpend` | numeric | unchanged (not a configured money-like key) | original numeric value |
| `created_at` | ISO timestamp | date normalization | `YYYY-MM-DD` |
| `customerId` | synthetic identifier | no matching default transform | unchanged |
| `publicLabel` | `PUBLIC_CANARY_001` | unchanged | retained; not a sensitive canary |

The current service uses traversal-position tokens and does not maintain a value-to-token map. Re-running the same fixture is deterministic, but repeated identical input values at different positions receive different traversal tokens. This is recorded as implementation behavior, not silently upgraded to value-consistent pseudonymization.

## Offline variants

`experiment/privacy/ablation-config.json` prepares the following configurations. Only the first two are executed in this task.

| Variant | Masking | Re-anchoring | Router | Status |
|---|---:|---:|---|---|
| `FULL_MASKING` | on | on | adaptive label only | executed offline |
| `NO_MASKING` | off (`SafeEvidence = EvidenceBundle`) | on | adaptive label only | executed offline |
| `NO_REANCHORING` | on | off | adaptive | prepared, not run |
| `STATIC_ROUTER` | on | on | static | existing baseline, not rerun |
| `LLM_ONLY` | on | on | LLM-only | prepared, not run |

## Canary leakage result

The scanner counts a leak only when a known sensitive canary remains literally present in serialized SafeEvidence:

```text
leakage_rate = leaked_sensitive_canaries / total_sensitive_canaries
```

This is an empirical PII leakage test, not a Differential Privacy guarantee.

| Variant | Raw sensitive canaries | Literal leaks after path | Leakage rate |
|---|---:|---:|---:|
| `NO_MASKING` | 180 | 180 | 100% |
| `FULL_MASKING` | 180 | 0 | 0% |

Per protected field:

| Field | No masking raw/leaked | Full masking raw/leaked | Full masking leakage rate |
|---|---:|---:|---:|
| `name` | 60 / 60 | 60 / 0 | 0% |
| `email` | 60 / 60 | 60 / 0 | 0% |
| `phone` | 60 / 60 | 60 / 0 | 0% |

The negative control `PUBLIC_CANARY_001` remains present under both paths and is not counted as a privacy leak.

Observed serialized evidence sizes:

| Variant | Records | Bytes |
|---|---:|---:|
| `NO_MASKING` | 60 | 21,315 |
| `FULL_MASKING` | 60 | 12,182 |

## Required-evidence retention

The synthetic evidence declares `customer_count`, `total_orders` and `total_revenue` as required fields. The existing required-field check retains all three under FULL masking:

```text
required_field_retention = retained_required_fields / total_required_fields
                         = 3 / 3 = 1.0
```

If a configured required field is missing from both metrics and records, the real masking service returns `{status: "REROUTE"}`. The test covers this invalid path. No LLM fallback is invoked.

## Recursive and negative-control checks

- Top-level records and nested `metadata.owner` objects are sanitized.
- Email and phone literals disappear recursively.
- Name literals become `CUSTOMER_###` tokens.
- Date and age transformations match the current service implementation.
- Required aggregate metrics survive masking.
- Missing required evidence returns `REROUTE`.
- `PUBLIC_CANARY_001` is preserved and not falsely counted.

## Existing minimization context

These independent Online Retail II measurements remain context only; they are not canary results and do not prove phone/email privacy:

- Q022: 5,878 → 5 records and 484,097 → 643 bytes.
- Q025: 5,878 → 50 records and 752,502 → 3,674 bytes.

The canary fixture is the evidence for literal sensitive-string leakage. Q025 is not used to claim synthetic PII removal.

## Re-anchoring and adaptive ablation preparation

`NO_REANCHORING` is only a future configuration here. This task does not call an LLM, so it does not produce factual-error, unsupported-claim, PASS/REPAIR/FAIL, latency, or token comparisons for that variant. Existing Static Hybrid can serve as a no-adaptation comparison for the already-run benchmark, but it is not rerun or presented as a causal ablation unless all conditions are held constant.

## Limitations

- Synthetic canaries are not real PII and cannot establish production privacy guarantees.
- Literal-string scanning does not detect every possible transformation or inference leak.
- No Differential Privacy accounting (`epsilon`, `delta`, noise) is implemented.
- Tokenization is deterministic by traversal position, not a persistent reversible or value-consistent identity map.
- Full H7 still requires future NO_REANCHORING/LLM-only comparisons, answer quality, latency/token measurements and an end-to-end prompt/output leakage scan.

## Files and tests

- Fixture: `experiment/privacy/canary-customers.json`
- Config: `experiment/privacy/ablation-config.json`
- Scanner: `experiment/scripts/privacy-canary-analysis.js`
- Test: `experiment/privacy-canary.test.js`
- Generated reports: `experiment/results/privacy-canary-analysis.json`, `experiment/results/privacy-canary-analysis.csv`

Tests passed:

```text
node experiment/privacy-canary.test.js
node ai-service/tests/masking.service.test.js
node ai-service/tests/reanchoring.service.test.js
```

