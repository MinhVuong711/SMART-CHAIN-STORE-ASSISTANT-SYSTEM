# Adaptive latency final

The instrumented local run processed 36/36 queries after a separate Ollama warm-up (588.71 ms, excluded from benchmark latency). Mean/p50/p95 total latency were 1717.76/1488.11/4379.43 ms.

Retrieval/backend was the dominant measured component for 22 queries and LLM execution for 14; masking and re-anchoring were negligible in the measured tail. The largest totals were Q027 (4792.37 ms, retrieval 4060.57 ms), Q006 (4379.43 ms, retrieval 3752.24 ms), and Q020 (3784.42 ms, LLM 3676.75 ms). No cold-start explanation is asserted because the timing log does not establish one.
