# Authorization API evidence

| Case | Role | User store | Requested store | HTTP | Result |
|---|---|---:|---:|---:|---|
| Staff same-store | staff | 1 | 1 | 200 | PASS |
| Staff cross-store | staff | 1 | 2 | 403 | PASS |
| Missing store_id | staff | 1 |  | 200 | PASS |
| Admin cross-store | admin |  | 2 | 200 | PASS |
| Tampered store_id | staff | 1 | 2 | 403 | PASS |
| Unauthorized | anonymous |  | 1 | 403 | PASS |

- authorization_violation_count: 0
- unexpected order leakage: false
- unexpected customer leakage: false
