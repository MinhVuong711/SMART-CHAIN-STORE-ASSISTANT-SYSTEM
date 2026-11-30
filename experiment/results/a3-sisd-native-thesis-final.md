# A3 SISD-native RetailQA end-to-end

## Scope

The legacy RetailQA benchmark supplied intent, sensitivity and complexity metadata before routing. This run starts from the raw question, applies the production SISD detector and explicit-PII sensitivity rule, then routes and executes locally. `expectedRoute` and ground truth are used only after execution for evaluation.

## SISD-native classification

- Intent: **27/36 (75.00%)**.
- Sensitivity: explicit S3 rule recognized Q023 and Q024 correctly (2/2). This is not a complete S0-S2 sensitivity classifier; most other cases remain `null`, with under-classification rate 94.44% under the audit definition.
- Complexity: `null`; production does not currently infer a calibrated complexity label.
- Confidence: `null`; no calibrated intent probability is available.

## Routing

SISD-native Router V1 selected RULE 25, HYBRID 10 and LLM_ASSISTED 1. The frozen legacy Adaptive run selected RULE 12, HYBRID 16 and LLM_ASSISTED 8. The route difference is a consequence of changing the QueryProfile input, not a correction to expectedRoute labels. Query-level comparison reports 14 route differences against the frozen Adaptive records.

## End-to-end local run

All 36 raw questions were processed using localhost Retail services and local Ollama `qwen2.5:3b-instruct`. Thirty-three records were benchmark-valid; Q017, Q018 and Q032 ended with local structured-schema errors (`business_summary` was emitted as a non-numeric claim), so they remain invalid/provider-error records rather than fabricated answers.

- Correct: **23**
- Incorrect: **4**
- Null: **9**
- Coverage (evaluable / total): **75.00%**
- Valid execution rate (valid records / total): **91.67%**
- Evaluable accuracy: **85.19%**
- Overall success rate: **63.89%**
- LLM calls: **11/36**
- Groundedness: PASS **2**, REPAIR **0**, FAIL **6**, NOT_APPLICABLE **25**
- Latency: mean **929.48 ms**, p50 **139 ms**, p95 **3927 ms**, max **4168 ms**

These metrics are a separate current local SISD-native run. They are not a replacement for, nor a directly comparable accuracy claim against, the frozen pre-labeled Gemini Adaptive benchmark.

## Conclusion

1. The old benchmark measured execution with pre-labeled QueryProfile metadata and therefore did not fully isolate SISD classification error.
2. SISD-native intent detection correctly classified 27/36 RetailQA questions.
3. Removing pre-labeled profile fields shifted routing to RULE-heavy behavior (25/10/1).
4. The native run achieved 33/36 valid records, 85.19% evaluable accuracy and 63.89% overall success in the local runtime, with three local schema/provider errors.
5. The new sensitivity rule covers explicit S3 requests only; it is not a complete sensitivity classifier.
6. Complexity and confidence are not automatically inferred or calibrated in the current production SISD.

No claim of causal superiority is made from route/result correlation alone.
