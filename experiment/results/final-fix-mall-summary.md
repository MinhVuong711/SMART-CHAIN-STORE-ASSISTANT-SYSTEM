# Mall Rule--LLM final-fix summary

## 7B command and configuration

- Script: `experiment/scripts/mall-rule-llm-experiment.js`
- Input: `experiment/datasets/mallqa-rule-llm.json`
- Query count: 6 (`MLLM001`--`MLLM006`)
- Provider: local Ollama (`http://localhost:11434`)
- Model: `qwen2.5:7b`
- Temperature: 0; timeout: 120000 ms
- Evidence/masking: current `mall-evidence.service.js` and masking implementation
- Re-anchoring: current `reanchoring.service.js`, including numeric/ranking normalization and explicit cluster metrics
- Output: `experiment/results/final-fix-mall-7b-results.jsonl`

## Mall 3B after mapping fix

- PASS: 0
- REPAIR: 0
- FAIL: 5
- N/A: 1

## Mall 7B after mapping fix

- PASS: 3 (`MLLM002`, `MLLM005`, `MLLM006`)
- REPAIR: 1 (`MLLM004`)
- FAIL: 1 (`MLLM001`)
- N/A: 1 (`MLLM003`)

The 7B result is based on the new run, not the earlier 7B artifact.

## Root-cause table

See `final-fix-mall-7b-analysis.csv`. Evidence mapping is present for all six rows because the post-fix SafeEvidence contains the explicit `cluster_<id>_avg_*` and `cluster_<id>_customer_count` metrics. MLLM001 still fails because its ranking claims conflict with the evidence after numeric normalization. MLLM003 timed out locally before producing structured output. MLLM004 is a valid repair caused by numeric string formatting; MLLM002, MLLM005, and MLLM006 pass.

## 3B versus 7B conclusion

The mapping fix made explicit cluster metrics available to the masked evidence and allowed the verifier to resolve the corresponding numeric claims. It did not eliminate all failures: 3B remains at five FAIL plus one N/A, while the new 7B run has three PASS, one REPAIR, one FAIL, and one local timeout/N/A. The remaining 7B issues are evidenced as a ranking conflict (MLLM001), a local inference timeout (MLLM003), and a repaired numeric-format mismatch (MLLM004); the logs do not justify a broader model-quality claim.

These results compare observed statuses only. They do not establish that 7B is better or worse than 3B because the runs do not provide a controlled model-quality comparison with identical successful inference conditions.
