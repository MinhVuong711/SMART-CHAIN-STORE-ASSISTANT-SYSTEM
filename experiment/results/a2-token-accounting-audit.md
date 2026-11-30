# A2 token accounting audit

Status: **PARTIALLY_COMPARABLE**.

Static and Adaptive report Gemini usage metadata for LLM calls, while LLM-only reports Ollama prompt/evaluation counters. The providers, tokenizers, model context, and prompt serialization are therefore not identical. Static and Adaptive also execute different route/evidence mixes (28 versus 24 calls), so their aggregate input totals are not a controlled per-query cost measure. Rule-only has no LLM tokens.

Observed totals:

- Static Hybrid: 28 calls, input 123,360, output 3,691.
- Adaptive Rule-LLM: 24 calls, input 159,005, output 3,295.
- LLM-only local Ollama: 36 calls, input 14,514, output 1,280.

The token fields are provider-reported/runner-recorded, but they are not a single comparable accounting basis across Gemini and Ollama. Consequently, these values must not be used to claim relative monetary cost. At most, the Adaptive run reduced calls versus Static while using more reported input tokens in this frozen workload.
