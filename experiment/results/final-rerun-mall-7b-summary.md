# Mall MLLM003 local 7B rerun

## Configuration

- Query: `MLLM003` only, using the existing Mall evidence, masking, prompt, re-anchoring and evaluator.
- Provider/model: local Ollama `qwen2.5:7b`; temperature 0; no external API.
- Attempts: one run with a 240,000 ms timeout and one run with a 300,000 ms timeout.
- No prompt, evidence, verifier, threshold or ground-truth changes were made.

## Results

| Attempt | Elapsed ms | Status | Error |
|---|---:|---|---|
| 240 s | 240037.1716 | N/A | `LOCAL_LLM_TIMEOUT` |
| 300 s | 300039.5932 | N/A | `LOCAL_LLM_TIMEOUT` |

Both attempts timed out before a structured answer/claims were available. They remain `N/A`; they are not converted to factual `FAIL`.

## Mall 7B distribution

Before rerun: 3 PASS / 1 REPAIR / 1 FAIL / 1 N/A.

After incorporating the two MLLM003 rerun attempts: 3 PASS / 1 REPAIR / 1 FAIL / 1 N/A.

The rerun demonstrates a local runtime limitation for this query. It does not support a model-superiority claim over the 3B run; no accuracy comparison is made from this six-query set.
