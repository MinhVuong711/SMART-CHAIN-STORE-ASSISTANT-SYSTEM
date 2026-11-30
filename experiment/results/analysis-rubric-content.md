# H9 — Rubric for qualitative RetailQA analysis

## Mục tiêu

H9 bổ sung một kênh đánh giá định tính độc lập cho các câu RetailQA có nội dung `cause_analysis` hoặc `planning`, thay vì ép các câu này về `answerCorrect=true/false`. Factual evaluator, ground truth, answer canonical và Re-anchoring không bị thay đổi.

## Tập query

The preparation script reads the latest valid/deduplicated records from:

- `rule-only-full.jsonl`
- `static-hybrid-full.jsonl`
- `adaptive-full-v4.jsonl`

It audits every query with `answerCorrect = null`, classifies each null, and only selects `QUALITATIVE_ANALYSIS` and `PLANNING` cases for rubric scoring. The current qualitative/planning candidate set is:

```text
Q019, Q020, Q021, Q031
```

All available mode responses for each selected query are retained for same-query comparison. Other nulls remain in the audit as `NON_DETERMINISTIC`, `CLAIM_CONTRACT_FAILURE`, `INSUFFICIENT_OUTPUT`, or `MISSING_GROUND_TRUTH`; they are not silently converted into qualitative quality scores.

## Rubric (0–2 per criterion, maximum 8)

| Criterion | 0 | 1 | 2 |
|---|---|---|---|
| R1 — Evidence factual consistency | Wrong number, conflict, or unsupported factual assertion. | Mostly correct but missing/unclear evidence detail. | Factual claims agree with supplied evidence. |
| R2 — Question coverage | Misses the main request. | Answers only part of it. | Covers the main requested aspects. |
| R3 — Evidence-supported insight | Generic statement without evidence link. | Some evidence relation but weak reasoning. | Insight is explicitly linked to and supported by evidence. |
| R4 — Causal restraint / uncertainty | Treats correlation as causation or states unsupported cause as certain. | Some hedging but still overclaims. | Separates observation, interpretation and insufficient evidence; planning is clearly presented as a recommendation. |

```text
normalizedScore = total / 8
```

`answerCorrect` and `PASS/REPAIR/FAIL` are not rubric scores. `R1_auto_hint` from structured claims is deterministic support for a human reviewer, not a final human score.

## Blind scoring preparation

`prepare-analysis-rubric.js` uses seed 42 to assign per-query labels A/B/C. The blind CSV hides the mode while retaining the question, original answer, compact evidence summary, source answer SHA-256 and Re-anchoring metadata. `analysis-rubric-blind-map.json` is a separate mapping file and must not be given to the scorer.

Answers are not rewritten, grammar-corrected, repaired or truncated. Evidence is compacted to metrics, trend/ranking summaries, record counts and field names so the sheet does not dump a full EvidenceBundle.

## Human scoring status

```text
HUMAN_SCORING_REQUIRED
```

No human scores are fabricated. The current artifacts are templates. If only one real scorer is available, use `scorer = human_1` and document that inter-rater agreement was not measured. A second scorer and agreement statistics require actual second-scorer data.

## Factual versus qualitative reporting

Report separately:

1. Existing factual evaluation: Correct/Incorrect/Null, coverage and common evaluable accuracy.
2. Qualitative evaluation: rubric total/8, normalized score and criterion-level scores on the common candidate set.

Do not turn rubric scores into `answerCorrect`, and do not use rubric scores to alter canonical benchmark records.

## Limitations and status

- Current outputs may contain insufficient or non-deterministic responses; rubric eligibility does not imply a response is good.
- The candidate set is limited to cause-analysis/planning queries for this draft.
- No LLM judge is used.
- No human scoring has been completed.
- No inter-rater agreement has been measured.

The artifacts are ready for independent human scoring; final qualitative comparison remains incomplete until real scorer data are entered.
