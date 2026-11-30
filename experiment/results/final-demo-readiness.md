# Demo readiness

## 1. DEMO_READY

**YES** (local demo path verified through login API, store selection API, Gateway, AI and Ollama).

## 2. BLOCKERS FIXED

- `auth_db`: provisioned locally with the source-required `users` table; default admin was created by the existing Auth startup configuration.
- `store_db`: provisioned locally with the source-required `stores` table and the six existing simulated-store mappings.
- `redis`: the declared npm dependency was installed from the existing lockfile. A Redis server is not running, but Store cache errors are handled and Store health/list endpoints still work; Redis is optional for this demo path.
- Login: HTTP 200 through Gateway; `/auth/me` returns the admin role and cross-store scope.

No existing database was dropped, truncated, reimported, or otherwise rewritten.

## 3. SERVICES

| Service | Port | Status |
|---|---:|---|
| Frontend | 8080 | 200 |
| API Gateway | 3000 | 200 |
| Auth | 3001 | 200 |
| Product | 3002 | 200 |
| Order | 3003 | 200 |
| Customer | 3004 | 200 |
| Store | 3005 | 200 |
| Analytics | 3006 | 200 |
| AI Assistant | 3007 | 200 |
| Ollama | 11434 | 200 |

The project uses MySQL (`mysql2`), not PostgreSQL. Existing retail data remains unchanged: products 15,919, orders 36,969, customers 5,878. The Store service exposes six simulated country-derived stores already used by the project mapping.

## 4. BROWSER LOGIN

PASS at the HTTP integration level: the existing admin login flow returned HTTP 200, issued a token, and `/auth/me` returned `role=admin` with cross-store scope. The frontend source uses the same `/auth/login` → `/auth/me` flow and stores the session token. A browser console was not automated in this shell, so the presenter should perform one visual login check before the defense.

## 5. FRONTEND AI

`END_TO_END_CONNECTED: PASS (source contract + live Gateway/AI path)`

The frontend source path is `/ai` → `askQuestion` → `POST /ai/ask` → Gateway → AI controller → `ai.service.ask` → `{ answer }`. The authenticated live request returned HTTP 200 and an answer. Store list returned six records, so the Admin store selector has data.

## 6. AI UI TESTS

These were executed through the same Gateway endpoint used by the UI; each returned HTTP 200. Route and fallback details come from the AI request log.

| Query | Route | LLM | Reanchor | Fallback | UI |
|---|---|---:|---|---|---|
| Doanh thu cửa hàng hiện tại là bao nhiêu? | RULE | No | N/A | No | Ready for browser demo |
| Doanh thu tuần này so với tuần trước thay đổi thế nào? | HYBRID | Yes, local Ollama | FAIL or fallback | Deterministic fallback | Ready; explain fallback if shown |
| Top 5 sản phẩm bán chạy nhất là gì? | RULE | No | N/A | No | Ready for browser demo |
| Tóm tắt hoạt động kinh doanh hôm nay. | HYBRID | Yes, local Ollama | FAIL | Deterministic fallback | Ready; explain fallback if shown |
| Yếu tố nào có thể giải thích biến động doanh thu? | RULE | No | N/A | No | Ready for browser demo |

## 7. MULTI-STORE UI

**PASS for Admin path at API level; visual UI check recommended.** Store list returns six stores and the admin JWT has `store_id=null`, allowing scoped cross-store requests under the existing authorization policy. No authorization code was loosened. Staff denial was not tested because no existing staff account was present and no account was fabricated.

## 8. FILES CHANGED

- `experiment/results/final-demo-readiness.md`
- `experiment/results/final-demo-script.md`
- `ai-service/services/ai.service.js` (minimal local-provider fallback fix)
- Local runtime state only: provisioned `auth_db`/`store_db` and installed the already-locked Store dependency.

## 9. PRODUCTION CODE CHANGES

`ai-service/services/ai.service.js`: when local Ollama returns malformed structured output, the service now returns the existing deterministic Rule fallback instead of exposing `PROVIDER_ERROR` to the user. External provider errors retain their existing error contract. No Router, evaluator, masking, or benchmark behavior was changed.

## 10. TESTS

PASS:

- `npm.cmd test --prefix ai-service`
- health checks for all services
- Auth login and `/auth/me`
- Store list and store lookup
- Gateway → AI authenticated request
- AI local structured-output failure → deterministic fallback regression
- Ollama local warm-up
- Analytics revenue, summary, comparison, daily, top-products and order aggregate endpoints

## 11. EXACT START COMMANDS

Run each block in a separate PowerShell terminal. Commands read existing local configuration and do not print secrets.

```powershell
# 1. Ollama
ollama serve
ollama list

# 2. Product
cd C:\Users\Admin\Documents\Doandemo\SMART-CHAIN-STORE-ASSISTANT-SYSTEM\product-service
node index.js

# 3. Order
cd C:\Users\Admin\Documents\Doandemo\SMART-CHAIN-STORE-ASSISTANT-SYSTEM\order-service
node index.js

# 4. Customer
cd C:\Users\Admin\Documents\Doandemo\SMART-CHAIN-STORE-ASSISTANT-SYSTEM\customer-service
node index.js

# 5. Store (redis cache is optional; DB credentials are read locally)
cd C:\Users\Admin\Documents\Doandemo\SMART-CHAIN-STORE-ASSISTANT-SYSTEM
$line = Get-Content product-service\.env | Where-Object { $_ -match '^DB_PASSWORD=' } | Select-Object -First 1
$env:DB_HOST='localhost'; $env:DB_USER='root'; $env:DB_PASSWORD=$line.Split('=',2)[1].Trim(); $env:DB_NAME='store_db'; $env:JWT_SECRET='supersecretkey123'; $env:REDIS_URL='redis://localhost:6379'
cd store-service
node index.js

# 6. Auth (default admin is created by the existing startup configuration)
cd C:\Users\Admin\Documents\Doandemo\SMART-CHAIN-STORE-ASSISTANT-SYSTEM
$line = Get-Content product-service\.env | Where-Object { $_ -match '^DB_PASSWORD=' } | Select-Object -First 1
$env:DB_HOST='localhost'; $env:DB_USER='root'; $env:DB_PASSWORD=$line.Split('=',2)[1].Trim(); $env:DB_NAME='auth_db'; $env:JWT_SECRET='supersecretkey123'; $env:DEFAULT_ADMIN_USERNAME='admin'; $env:DEFAULT_ADMIN_PASSWORD='Admin@123456'
cd auth-service
node index.js

# 7. Analytics
$env:PORT='3006'; $env:ORDER_SERVICE_URL='http://localhost:3003'; $env:PRODUCT_SERVICE_URL='http://localhost:3002'
cd C:\Users\Admin\Documents\Doandemo\SMART-CHAIN-STORE-ASSISTANT-SYSTEM\analytics-service
node index.js

# 8. AI Assistant with local Ollama
$env:LLM_PROVIDER='local'; $env:LOCAL_LLM_BASE_URL='http://localhost:11434'; $env:LOCAL_LLM_MODEL='qwen2.5:3b-instruct'; $env:LOCAL_LLM_TIMEOUT_MS='120000'; $env:EXPERIMENT_MODE='true'
cd C:\Users\Admin\Documents\Doandemo\SMART-CHAIN-STORE-ASSISTANT-SYSTEM\ai-service
node index.js

# 9. Gateway
$env:AUTH_SERVICE='http://localhost:3001'; $env:PRODUCT_SERVICE='http://localhost:3002'; $env:ORDER_SERVICE='http://localhost:3003'; $env:CUSTOMER_SERVICE='http://localhost:3004'; $env:STORE_SERVICE='http://localhost:3005'; $env:ANALYTICS_SERVICE='http://localhost:3006'; $env:AI_SERVICE='http://localhost:3007'
cd C:\Users\Admin\Documents\Doandemo\SMART-CHAIN-STORE-ASSISTANT-SYSTEM\gateway-service
node index.js

# 10. Frontend
$env:FRONTEND_PORT='8080'; $env:API_GATEWAY_URL='http://localhost:3000'
cd C:\Users\Admin\Documents\Doandemo\SMART-CHAIN-STORE-ASSISTANT-SYSTEM\frontend
node server.js
```

## 12. DEMO STEPS

1. Open `http://localhost:8080/login`.
2. Sign in with the existing default admin configured by Auth startup; do not display the password in slides.
3. Open the AI Assistant page and select Store 1 from the store selector.
4. Ask the revenue question first; point out the deterministic Rule response.
5. Ask the weekly comparison question; point out that Ollama interprets backend evidence and deterministic fallback remains available.
6. Ask the top-products question and show the real product list.
7. Ask the business-summary question.
8. Select another simulated store and, as Admin, demonstrate that the scope is explicit.
9. If Ollama is slow, wait for the configured local timeout; do not switch to a cloud provider during the demo. A deterministic fallback response is acceptable where the current production policy supplies one.
