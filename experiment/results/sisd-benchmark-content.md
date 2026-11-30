# H10 — SISD classifier benchmark (offline controlled experiment)

## Scope

This is an independent, controlled SISD experiment. Production `ai-service` SISD remains the existing keyword/priority rule detector; no production classifier, Router, RetailQA, evaluator, or LLM path was changed.

## Dataset and split

- 360 deterministic records, 9 intents × 40 records.
- 54 template families (six per intent), with deterministic seed 42.
- Intent labels: revenue, summary, trend, comparison, top_products, orders, customers, cause_analysis, planning.
- Sensitivity labels: S0=120, S1=194, S2=32, S3=14.
- Group split by template family: train 189, validation 54, test 117.
- Template-family leakage: none; duplicate-text leakage: none.
- No external embedding model was available/used. Features were TF-IDF word/character n-grams plus handcrafted features.

## Intent classification (held-out test)

| Model | Accuracy | Macro precision | Macro recall | Macro F1 | Weighted F1 |
|---|---:|---:|---:|---:|---:|
| Production RULE | 0.5299 | see CSV | see CSV | 0.4948 | 0.4948 |
| Logistic Regression | 0.6667 | see CSV | see CSV | **0.6591** | 0.6591 |
| Random Forest | 0.6154 | see CSV | see CSV | 0.5832 | 0.5832 |
| MLP | 0.5726 | see CSV | see CSV | 0.5788 | 0.5788 |

Best macro-F1 in this controlled split: Logistic Regression (0.6591).

## Sensitivity classification (held-out test)

Production RULE is **unavailable** for this task because it emits no sensitivity label; no sensitivity score was invented.

| Model | Accuracy | Macro F1 | S3 recall | Underclassification rate |
|---|---:|---:|---:|---:|
| Logistic Regression | 0.4103 | 0.1509 | 0.0000 | 0.4872 |
| Random Forest | 0.3248 | 0.1388 | 0.0000 | 0.5897 |
| MLP | 0.4103 | 0.1491 | 0.0000 | 0.4872 |

The S3 result is low because S3 is rare (14/360) and the family-disjoint held-out split is intentionally difficult; it must not be presented as production sensitivity performance.

## Runtime

Measured after warm-up on CPU for the held-out classifier path; production rule timing is from the Node bridge with repeated inference. Values are milliseconds/query and are implementation measurements, not service-level latency guarantees.

- RULE: 0.0019 ms/query
- Logistic Regression: 0.0015 ms/query
- Random Forest: 0.3494 ms/query
- MLP: 0.0036 ms/query

## Hard subset

Status: **not run**. No human-hard subset, Mall Customer dataset, or external embedding benchmark was available in this task.

## Limitations

The dataset is template-labeled and controlled, not human-annotated. Results are suitable for a reproducible classifier comparison and leakage audit, not for claiming production SISD accuracy. No model weights or generated benchmark result files are committed; generated CSV/JSON outputs remain local artifacts.
