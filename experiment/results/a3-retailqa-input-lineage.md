# A3 RetailQA input lineage

The legacy benchmark fixture contains semantic labels. The production path used for SISD_NATIVE receives only the raw question (plus normal authorized context); expectedRoute is evaluation metadata and is never passed to the native Router decision.

| Field | Source benchmark cũ | Production SISD tự sinh? | Có bị label leakage không? |
|---|---|---|---|
| intent | RetailQA.intent | Yes, keyword detector | YES in legacy runner; NO in SISD_NATIVE |
| sensitivity | RetailQA.sensitivity | Only explicit PII S3 rule added in production | YES in legacy runner; NO in SISD_NATIVE |
| complexity | RetailQA.complexity | No calibrated detector; null/pass-through | YES in legacy runner; NO in SISD_NATIVE |
| confidence | Not present in RetailQA rows | No calibrated probability; null | No fabricated value |
| lookup | Not a RetailQA label | Derived by QueryProfile builder from detected intent/context | No expectedRoute input |
| evidenceAvailable | Not a RetailQA label | QueryProfile default: intent != general | No expectedRoute input |
| requiresPlanning | Not a RetailQA label | Existing production default/intent context | Legacy runner derives it from labeled complexity; native path does not |
| expectedRoute | RetailQA.expectedRoute | No; evaluation/reference only | NO for native Router selection |

## Legacy integration finding

experiment/run-experiment.js currently calls intentService.detect(row.query) but then passes RetailQA sensitivity, complexity, objectives and a requiresPlanning expression derived from labels into QueryProfile. Therefore the historical benchmark is PRELABELED_PROFILE_USED = YES. The SISD_NATIVE audit below removes those labeled fields from Router input.
