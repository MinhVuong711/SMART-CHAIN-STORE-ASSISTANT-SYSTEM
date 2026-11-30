# Pipeline final verification

This note reflects the current implementation in `ai-service/controllers/ai.controller.js`, `ai-service/services/ai.service.js`, `data.service.js`, `masking.service.js`, `reanchoring.service.js`, and `rule.service.js`.

## Canonical seven steps

1. **Authentication and store scope** — `verifyToken`/role middleware runs on `/ai/ask`; the controller validates `store_id` and rejects staff requests outside their store before calling `ai.service.ask`.
2. **SISD/query profiling** — `intentService.detect` and `sensitivityService.detect` create the query profile.
3. **Pareto route selection** — `routerService.buildQueryProfile` and `routerService.route` select RULE, HYBRID, or LLM_ASSISTED.
4. **Scoped retrieval** — `data.service` obtains backend data with the caller token and store scope.
5. **Evidence and Differential Masking** — the data becomes an EvidenceBundle; non-RULE routes receive masked SafeEvidence. Missing required evidence returns `{status: "REROUTE"}`.
6. **Route execution and Semantic Re-anchoring** — RULE uses deterministic `rule.service`; LLM routes call the configured provider and verify claims with `reanchoring.service`.
7. **Output Guard, FinalResponse and logging** — FAIL/provider/REROUTE branches fall back to deterministic output or an explicit provider error; the final response is returned and experiment logging records the route/result.

Auth is therefore before retrieval and routing execution. SISD is step 2. Output Guard and FinalResponse are not separate network modules: they are the final response/fallback branch after route execution and re-anchoring, with logging in the same completion path.

## REROUTE status

REROUTE is implemented, not only conceptual. `masking.service.js` emits it when configured required evidence is absent. `ai.service.js` handles it for a non-RULE route by returning the deterministic Rule answer; it does not send incomplete SafeEvidence to the LLM. This fallback preserves the existing store scope.
