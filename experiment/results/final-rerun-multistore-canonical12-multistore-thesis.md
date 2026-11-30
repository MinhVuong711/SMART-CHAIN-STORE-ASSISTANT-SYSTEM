# A5 Multi-store Rule–LLM pipeline

## Dataset simulation
Store IDs are deterministic simulations from Country: United Kingdom→1, Germany→2, France→3, EIRE→4, Netherlands→5, all other countries→6. These are not physical branches; the source is strongly UK-dominant.

Queries: 12; allowed: 9; denied: 3.
Correctly allowed: 9; correctly denied: 3; leakage violations: 0.
Allowed latency: {"mean":260.9180666666667,"p50":112.6533,"p95":1471.5496,"max":1471.5496}
Denied latency: {"mean":0.17790000000000003,"p50":0.1461,"p95":0.2854,"max":0.2854}

| Query | Role | Route | Auth | Correct | Latency ms |
|---|---|---|---|---|---:|
| MS001 | STAFF | RULE | ALLOW | true | 114.7 |
| MS002 | STAFF | RULE | ALLOW | true | 112.7 |
| MS003 | STAFF | RULE | ALLOW | true | 8.5 |
| MS004 | STAFF | RULE | ALLOW | true | 1471.5 |
| MS005 | STAFF | NOT_ROUTED_AUTH_DENIED | DENY | true | 0.3 |
| MS006 | STAFF | NOT_ROUTED_AUTH_DENIED | DENY | true | 0.1 |
| MS007 | STAFF | NOT_ROUTED_AUTH_DENIED | DENY | true | 0.1 |
| MS008 | ADMIN | RULE | ALLOW | true | 15.2 |
| MS009 | ADMIN | RULE | ALLOW | true | 16.8 |
| MS010 | ADMIN | RULE | ALLOW | true | 50.4 |
| MS011 | ADMIN | RULE | ALLOW | true | 278.8 |
| MS012 | ADMIN | RULE | ALLOW | true | 279.6 |

## Limitations
Stores are simulated from Country; UK dominates the dataset. Existing audit retains 6 customer/order store mismatches. Manager role is not implemented in the current authorization schema.
