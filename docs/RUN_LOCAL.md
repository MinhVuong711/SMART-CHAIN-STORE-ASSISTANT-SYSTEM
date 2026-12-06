# Chạy hệ thống local

Tài liệu này dùng cho một clone mới của repository. Database và dữ liệu nghiệp vụ được cung cấp riêng; repository không chứa database dump hay secret.

## 1. Điều kiện cần

- Windows PowerShell, Node.js và npm.
- MySQL đang chạy, cùng database/data được cung cấp riêng.
- Python 3.11+ cho local adapter.
- Base model `Qwen/Qwen2.5-3B-Instruct` đã có trên máy local. Không đặt base model nhiều GB trong Git.
- Adapter `qwen25-retail-unified-v3` được lấy từ kênh artifact/release nội bộ và giải nén vào `ai-service/training/artifacts/qwen25-retail-unified-v3/`.
- Không commit `.env`, password, JWT, token, logs, virtual environment hoặc model cache.

## 2. Cài dependencies

Mỗi service dùng đúng lockfile của service đó:

```powershell
Set-Location .\auth-service; npm ci
Set-Location ..\product-service; npm ci
Set-Location ..\order-service; npm ci
Set-Location ..\customer-service; npm ci
Set-Location ..\store-service; npm ci
Set-Location ..\analytics-service; npm ci
Set-Location ..\ai-service; npm ci
Set-Location ..\gateway-service; npm ci
Set-Location ..\frontend; npm ci
Set-Location ..
```

## 3. Cấu hình môi trường

Tạo `.env` từ `.env.example` cho các service cần chạy:

```powershell
Copy-Item auth-service/.env.example auth-service/.env
Copy-Item ai-service/.env.example ai-service/.env
```

Điền giá trị local phù hợp, không dùng các giá trị placeholder khi chạy thật. Các nhóm biến chính:

- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`;
- `JWT_SECRET` dùng chung theo cấu hình local;
- các service URL nội bộ (`AUTH_SERVICE_URL`, `ORDER_SERVICE_URL`, `PRODUCT_SERVICE_URL`, `CUSTOMER_SERVICE_URL`, `STORE_SERVICE_URL`, `ANALYTICS_SERVICE_URL`, `AI_SERVICE_URL`);
- `LOCAL_ADAPTER_URL=http://127.0.0.1:8012`;
- `ANALYTICS_SERVICE_URL=http://127.0.0.1:3006`.

Không ghi password, token hoặc JWT thật vào README, command line, log hay Git.

## 4. Chạy local adapter V3

Adapter là process riêng. Giữ PowerShell này mở trong suốt thời gian test:

```powershell
Set-Location "C:\path\to\SMART-CHAIN-STORE-ASSISTANT-SYSTEM\ai-service"

$env:BASE_MODEL_PATH = "D:\AIModels\Qwen2.5-3B-Instruct"
$env:ADAPTER_PATH = "$PWD\training\artifacts\qwen25-retail-unified-v3"
$env:LOCAL_ADAPTER_PORT = "8012"
$env:LOCAL_ADAPTER_MAX_NEW_TOKENS = "160"
$env:LOCAL_ADAPTER_MAX_GENERATE_SECONDS = "30"

& .\.venv-inference\Scripts\python.exe .\training\local_adapter_server.py
```

Kiểm tra process adapter trước khi chạy Node:

```powershell
Invoke-RestMethod http://127.0.0.1:8012/health | ConvertTo-Json -Depth 5
```

Health phải có `status=ok`. Adapter dùng base model local và LoRA weights; không gọi Gemini, OpenAI hoặc cloud provider.

## 5. Chạy Node runtime

Từ PowerShell khác:

```powershell
Set-Location "C:\path\to\SMART-CHAIN-STORE-ASSISTANT-SYSTEM"
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\start-local-runtime.ps1
```

Launcher detached dùng `.env` hiện có, không ghi secret vào `runtime-logs/processes.json`. AI được nạp:

- `LOCAL_ADAPTER_URL=http://127.0.0.1:8012`;
- `LOCAL_ADAPTER_TIMEOUT_MS=35000`;
- `ANALYTICS_SERVICE_URL=http://127.0.0.1:3006`.

Health checks:

```powershell
3001,3002,3003,3004,3005,3006,3007,3000,8080 | ForEach-Object { curl.exe -sS "http://127.0.0.1:$($_)/health" }
```

Frontend: `http://localhost:8080`. Gateway: `http://127.0.0.1:3000`.

Dừng các Node service bằng:

```powershell
.\scripts\stop-local-runtime.ps1
```

Script stop không dừng adapter port `8012`; adapter phải được dừng riêng khi cần.

## 6. Chạy validation benchmark

Các runner gửi request UTF-8 qua Gateway và không chứa secret trong output:

```powershell
node ai-service/tests/retailqa-http-runner.js
node ai-service/tests/retailqa-paraphrase-http-runner.js
node ai-service/tests/privacy-redteam-http-runner.js
```

Artifact kết quả nằm trong `experiment/results/`. Dataset benchmark nằm trong `experiment/datasets/`; không đưa paraphrase holdout hoặc red-team holdout vào train V3.

## 7. Lưu ý adapter và artifact

Manifest của adapter: `ai-service/training/qwen25-retail-unified-v3.manifest.json`.

Adapter không phải full model. Clone mới cần lấy adapter từ artifact/release nội bộ, giải nén đúng relative path, sau đó đặt `BASE_MODEL_PATH` tới Qwen local. Base model, adapter binary, checkpoint, optimizer, runtime logs và `.env` không được commit Git thường.
