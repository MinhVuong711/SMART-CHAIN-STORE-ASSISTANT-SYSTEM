# A5 Multi-store Rule–LLM pipeline

## Dataset simulation
Store IDs are deterministic simulations from Country: United Kingdom→1, Germany→2, France→3, EIRE→4, Netherlands→5, all other countries→6. These are not physical branches; the source is strongly UK-dominant.

Queries: 12; allowed: 9; denied: 3.
Correctly allowed: 9; correctly denied: 3; leakage violations: 0.
Allowed latency: {"mean":381.9369888888889,"p50":108.5555,"p95":2195.2658,"max":2195.2658}
Denied latency: {"mean":0.1947,"p50":0.164,"p95":0.3126,"max":0.3126}

| Query | Role | Route | Auth | Correct | Latency ms |
|---|---|---|---|---|---:|
| MS001 | STAFF | RULE | ALLOW | true | 357.8 |
| MS002 | STAFF | RULE | ALLOW | true | 108.6 |
| MS003 | STAFF | RULE | ALLOW | true | 47.2 |
| MS004 | STAFF | RULE | ALLOW | true | 2195.3 |
| MS005 | STAFF | NOT_ROUTED_AUTH_DENIED | DENY | true | 0.3 |
| MS006 | STAFF | NOT_ROUTED_AUTH_DENIED | DENY | true | 0.2 |
| MS007 | STAFF | NOT_ROUTED_AUTH_DENIED | DENY | true | 0.1 |
| MS008 | ADMIN | RULE | ALLOW | true | 15.9 |
| MS009 | ADMIN | RULE | ALLOW | true | 14.0 |
| MS010 | ADMIN | RULE | ALLOW | true | 69.2 |
| MS011 | ADMIN | RULE | ALLOW | true | 324.1 |
| MS012 | ADMIN | RULE | ALLOW | true | 305.4 |

## Limitations
Stores are simulated from Country; UK dominates the dataset. Existing audit retains 6 customer/order store mismatches. Manager role is not implemented in the current authorization schema.
