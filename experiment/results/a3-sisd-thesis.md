# A3 SISD-native RetailQA audit

## Scope

The legacy RetailQA runner used fixture labels for sensitivity and complexity when constructing QueryProfile. This audit runs the production keyword intent detector and the deterministic explicit-PII sensitivity rule from raw questions; expectedRoute is evaluation metadata only.

## Results

- Intent correct: 27/36 (75.00%).
- Pre-labeled expected route distribution: RULE 12, HYBRID 16, LLM_ASSISTED 8.
- Router with labeled profile: RULE 11, HYBRID 17, LLM_ASSISTED 8.
- Prior A2 controlled V1 artifact: RULE 9, HYBRID 17, LLM_ASSISTED 10. It used an earlier profile variant without the S3 planning exclusion; this is not a new label or expectedRoute change.
- Router with SISD-native profile: RULE 25, HYBRID 10, LLM_ASSISTED 1.
- Route changes: 15/36; IDs: Q002, Q004, Q008, Q010, Q011, Q014, Q019, Q020, Q021, Q022, Q025, Q029, Q033, Q034, Q035.

## Sensitivity

The new rule targets explicit name/email/phone requests. S3 recall before the rule was 0% in the prior ML benchmark; this RetailQA audit reports the measured post-rule precision/recall in a separate in-domain fixture. S0-S2 are not fabricated: the production detector returns null unless an explicit S3 signal is present.

## Complexity and confidence

Production does not currently provide a calibrated complexity classifier or intent probability. SISD_NATIVE therefore records complexity and confidence as null; no HIGH/MEDIUM/LOW or probability values are inferred from labels.

## End-to-end status

The SISD-native run uses only localhost Retail services and the local Ollama provider. Status: COMPLETE_WITH_PROVIDER_ERRORS. Metrics are reported separately from the frozen pre-labeled benchmark.

## Limitation

The historical benchmark measures a pipeline with pre-labeled profile metadata. The native run measures behavior when QueryProfile is produced from raw questions. The old benchmark is not invalid, but it does not isolate SISD semantic classification error.
