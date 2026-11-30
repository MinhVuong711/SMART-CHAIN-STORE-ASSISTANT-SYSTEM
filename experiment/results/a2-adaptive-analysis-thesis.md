# A2 Adaptive analysis

## Adaptive latency

The canonical Adaptive raw JSONL is `experiment/results/adaptive-full-v4.jsonl`. After one valid/deduplicated record per RetailQA query, mean latency is 7491.17 ms, median 3806 ms, canonical nearest-rank p95 43916 ms, and maximum 49816 ms. The highest-latency records are listed in `a2-adaptive-latency-outliers.csv`.

The available records contain end-to-end latency and selected token/provider fields, but not component timestamps for retrieval, masking, model execution, re-anchoring, or process startup. Therefore, the p95 tail is confirmed as an observed workload result, while a specific cold-start, timeout, retrieval, or re-anchoring cause is **UNCONFIRMED / INSUFFICIENT LOGGING**. A long reported input-token count is evidence of a larger prompt for the relevant records, not proof that it caused the entire latency.

## Percentile convention

The frozen benchmark p95 uses the nearest-rank equivalent `sorted[Math.ceil(n*0.95)-1]`. The linear-interpolation p95 is reported separately in `a2-latency-percentile-audit.json` and does not replace the canonical table.

## Router V2 RetailQA audit

With empty/default state, Router V2 selected LLM_ASSISTED for 36/36 queries. This is a limitation of the current V2 prior/utility calibration, not evidence that the V2 policy is superior. Under the controlled NORMAL state the distribution was {"LLM_ASSISTED":36}; under DEGRADED state it was {"RULE":9,"HYBRID":27}; the fixed RECOVERY state returned {"LLM_ASSISTED":36}. The sequential recovery-after-degraded state is recorded separately.

The RetailQA Adaptive benchmark itself had route divergence 0. In contrast, the existing controlled Router V2 experiments report sensitivity divergence 10/108 and sequential drift divergence 7/180. These controlled results demonstrate that state can change decisions under tested operational conditions; they are not claims that the frozen RetailQA run changed routes.

## Interpretation

The current results do not prove that Adaptive Rule-LLM improves factual accuracy, latency, or total cost. The strongest evidence is for masking/data minimization, claim verification, and the ability to change route under controlled operational state. Token totals are only partially comparable across Gemini and local Ollama and must not be converted into a cost claim without measured pricing/runtime accounting.
