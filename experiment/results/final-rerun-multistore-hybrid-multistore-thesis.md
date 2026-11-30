# A5 Multi-store Rule–LLM pipeline

## Dataset simulation
Store IDs are deterministic simulations from Country: United Kingdom→1, Germany→2, France→3, EIRE→4, Netherlands→5, all other countries→6. These are not physical branches; the source is strongly UK-dominant.

Queries: 4; allowed: 4; denied: 0.
Correctly allowed: 0; correctly denied: 0; leakage violations: 0.
Allowed latency: {"mean":2143.6898250000004,"p50":1549.7513,"p95":2927.7774,"max":2927.7774}
Denied latency: {"mean":null,"p50":null,"p95":null}

| Query | Role | Route | Auth | Correct | Latency ms |
|---|---|---|---|---|---:|
| MSH001 | ADMIN | HYBRID | ALLOW | false | 2648.1 |
| MSH002 | ADMIN | HYBRID | ALLOW | false | 1549.8 |
| MSH003 | ADMIN | HYBRID | ALLOW | false | 2927.8 |
| MSH004 | ADMIN | HYBRID | ALLOW | false | 1449.1 |

## Limitations
Stores are simulated from Country; UK dominates the dataset. Existing audit retains 6 customer/order store mismatches. Manager role is not implemented in the current authorization schema.
