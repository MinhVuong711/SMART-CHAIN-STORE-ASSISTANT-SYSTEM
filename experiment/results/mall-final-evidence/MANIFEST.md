# Mall final evidence manifest

## KMeans evidence
- dataset-audit.json
- kmeans-k2-k9.csv
- silhouette-by-k.png
- davies-bouldin-by-k.png
- inertia-elbow.png
- clusters-k5-scatter.png
- cluster-profiles.csv

## Baseline
- mallqa-baseline-results.jsonl
- mallqa-baseline-table.csv

## Rule-LLM
- mallqa-rule-llm-results.jsonl (v1)
- mall-rule-llm-results-v2.jsonl
- mall-rule-llm-table.csv
- mall-rule-llm-table-v2.csv
- mall-fail-root-cause.csv
- mall-rule-llm-v1-v2.csv
- mall-rule-llm-generation-config.json
- hybrid-example.json
- llm-assisted-example.json
- fail-example.json
- local-llm-environment.json

## Code
- source/experiment, bridge, Mall evidence adapter, tests and local runner

## Reproduction
- REPRODUCE.md

Provider: local Ollama at http://localhost:11434; model: qwen2.5:3b-instruct. No external API used.
