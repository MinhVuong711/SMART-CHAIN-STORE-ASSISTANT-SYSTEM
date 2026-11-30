# A5 Multi-store Rule-LLM Pipeline

## Dataset simulation

Store IDs are deterministic simulations from Country: United Kingdom -> 1, Germany -> 2, France -> 3, EIRE -> 4, Netherlands -> 5, and other countries -> 6. These are not physical branches; the source is strongly UK-dominant. The existing audit retains 6 customer/order store mismatches.

## Pipeline queries

The 12 queries use raw text through production intent/sensitivity detection, JWT authentication, effective store scope, Pareto Router, scoped service retrieval, SafeEvidence/masking for LLM routes, local Ollama when selected, and deterministic re-anchoring.

## Authorization

- 9 queries were ALLOW and 3 STAFF cross-store/tampered queries were DENY before retrieval.
- Correctly allowed: 9/9 authorization decisions reached the expected scope.
- Correctly denied: 3/3.
- Unauthorized retrieval and leakage: 0.
- DENY queries were recorded as NOT_ROUTED_AUTH_DENIED because authorization stops before Router/retrieval.

## Store 1 vs Store 2

Runtime backend aggregation produced:

| Metric | Store 1 | Store 2 | Difference (1-2) |
|---|---:|---:|---:|
| Revenue | 14444491.710000062 | 425578.37999999995 | 14018913.330000062 |
| Orders | 33541 | 789 | 32752 |
| Customers | 5349 | 107 | 5242 |

MS011 and MS012 retrieved two-store evidence as ADMIN requests and invoked the local LLM through the experiment adapter. Their current re-anchoring status is FAIL, so they remain factual incorrect rather than being silently marked correct.

## Results

- Factual ALLOW: 7 correct, 2 incorrect, 0 null; evaluable accuracy 77.78%.
- Authorization: 3/3 DENY correct and 9/9 ALLOW decisions correct.
- Route distribution: RULE 7, HYBRID 2, LLM_ASSISTED 0, AUTH_DENIED 3.
- Allowed latency mean/p50/p95/max: 646.87/120.23/1988.05/1988.05 ms.
- Authorization-denied latency mean/p50: 0.23/0.24 ms.
- Local LLM calls: 2, both HYBRID comparison queries.

## Limitations

Manager role is not implemented in the current authorization schema. The store mapping is a Country-derived simulation, not real branch data, and United Kingdom is heavily over-represented. The 6 known customer/order store mismatches are retained rather than corrected.
