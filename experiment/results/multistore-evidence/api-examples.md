# Local API evidence

Requests were made against the running local services with JWTs created from the configured local secret. Tokens are not stored.

| Endpoint | HTTP | Response summary |
|---|---:|---|
| GET /analytics/revenue?store_id=1 | 200 | {"keys":["store_id","total_orders","total_revenue"],"store_id":1,"total_orders":33541,"total_revenue":14444491.710000062} |
| GET /analytics/revenue?store_id=2 | 200 | {"keys":["store_id","total_orders","total_revenue"],"store_id":2,"total_orders":789,"total_revenue":425578.37999999995} |
| GET /analytics/summary?store_id=1 | 200 | {"keys":["store_id","total_orders","total_revenue","today_orders","today_revenue","total_products","cause_analysis_evidence"],"store_id":1,"total_orders":33541,"total_revenue":14444491.71,"total_products":4631} |
| GET /orders?store_id=1 | 200 | {"kind":"array","count":33541,"sampleKeys":["id","created_by","customer_id","store_id","total_price","status","created_at"]} |
| GET /customers?store_id=1 | 200 | {"kind":"array","count":5349,"sampleKeys":["id","name","phone","email","store_id"]} |

The production API exposes period comparison within one store ('/analytics/revenue/compare'); no A-vs-B cross-store comparison endpoint was found.
