# Mall Customer final evidence v2

## Experiment A — Deterministic baseline

The original 13 MallQA queries remain unchanged: 13 RULE executions, 13/13 resolved, 13/13 correct, 12 PASS and one NOT_APPLICABLE validation case. This validates deterministic analysis but is not a Rule–LLM orchestration benchmark.

## Experiment B — Rule–LLM quality audit

The six new queries retained the audited routes: MLLM001–MLLM003 HYBRID and MLLM004–MLLM006 LLM_ASSISTED. The local model was qwen2.5:3b-instruct through Ollama at localhost:11434. SafeEvidence was reorganized into explicit selected_k and cluster-key structures while keeping all evidence values unchanged.

V1 had PASS=0, REPAIR=0 and FAIL=6. The prompt/schema refinement was then run as a separate V2 artifact. V2 produced PASS=0, REPAIR=0, FAIL=5, and NOT_APPLICABLE=1. The failures are retained: several responses used incorrect numeric values, unsupported ranking syntax, or omitted structured claims. This is evidence of local 3B model/claim-contract limitations, not a reason to relax re-anchoring.

The generation settings remained deterministic-oriented: Ollama local adapter temperature 0. No ground truth, evidence value, Router route or verifier threshold was changed. Recommendation quality remains HUMAN_SCORING_REQUIRED.
