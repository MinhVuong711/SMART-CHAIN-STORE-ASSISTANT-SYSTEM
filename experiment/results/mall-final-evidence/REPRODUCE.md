# Mall Customer evidence reproduction

From project root:

```bash
python experiment/scripts/mall-customer-experiment.py
node experiment/mall-customer-integration.test.js
node experiment/run-experiment.test.js
node ai-service/tests/router.service.test.js
npm.cmd test --prefix ai-service
\$env:LLM_PROVIDER='local'; \$env:LOCAL_LLM_BASE_URL='http://localhost:11434'; \$env:LOCAL_LLM_MODEL='qwen2.5:3b-instruct'
node experiment/scripts/mall-rule-llm-experiment.js experiment/datasets/mallqa-rule-llm.json experiment/results/mall-final-evidence/mall-rule-llm-results.jsonl
```

The Rule-LLM runner requires a local Ollama instruct model and never calls a paid provider.
