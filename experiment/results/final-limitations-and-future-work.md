# Final limitations and future work

## Limitations

1. Multi-store behavior is simulated from Country, not measured on real branches.
2. The Online Retail distribution is strongly UK-heavy.
3. The common evaluable factual set contains only 17/36 queries.
4. The qualitative rubric is prepared but not human-scored.
5. The LLM-only baseline is incomplete and cannot support a final comparison claim.
6. Mall Customer segmentation is blocked because the dataset is missing.
7. V2 adaptation is primarily demonstrated in controlled sensitivity/drift experiments.
8. SISD sensitivity models have 0% S3 recall and are not safe to deploy.
9. Production SISD remains rule-based and lacks calibrated confidence plus complete sensitivity/complexity branches.

## Future work mapped to limitations

| Limitation | Direct next step |
|---|---|
| Incomplete LLM-only baseline | Run a local model under the same service, timeout, evidence, and evaluator conditions until all 36 queries are valid. |
| Missing Mall Customer data | Add the approved dataset and run the predefined MallQA/KMeans protocol without fabricating records. |
| Human rubric incomplete | Use two independent human scorers on the blind cases and report inter-rater agreement. |
| Router inertia | Compare arithmetic-mean RoutingState with EMA/windowed estimates under the same drift workload. |
| Weak SISD sensitivity | Collect real user queries and implement an explicit, independently evaluated sensitivity detector. |
| Simulated stores | Validate with a dataset containing genuine branch identifiers and cross-store authorization cases. |
