# Chạy hệ thống local

Hướng dẫn cho Windows PowerShell và một clone mới. Repository có schema và dữ liệu mẫu tổng hợp để tạo database demo, nhưng không chứa dữ liệu thật, mô hình AI hay thông tin đăng nhập dùng được.

## 1. Điều kiện cần

- Windows PowerShell, Node.js/npm và MySQL 8 (cổng mặc định 3306).
- Một trong hai cách chạy mô hình AI (không dùng cloud inference):
  - **Ollama (mặc định):** Ollama chạy ở `127.0.0.1:11434` với model `qwen25-retail-local`. Model này là bản GGUF Q5_K_M của mô hình Qwen đã fine-tune, được nhận riêng cùng các artifact khác, không có trong Git. Kiểm tra bằng `ollama list`.
  - **Adapter Python (tùy chọn, xem mục 4):** Python 3.11, base model `Qwen/Qwen2.5-3B-Instruct` có sẵn cục bộ, adapter `qwen25-retail-unified-v3` giải nén tại `ai-service/training/artifacts/qwen25-retail-unified-v3/`. Khuyến nghị GPU NVIDIA/CUDA; adapter server dùng 4-bit NF4 khi CUDA khả dụng.
- Khi cổng 8012 có adapter Python đang chạy, launcher ưu tiên adapter; nếu không, launcher dùng Ollama.
- Python 3 cũng cần cho `npm run test:python` (mục 6).

**Database:**
- **Clone mới:** tạo 5 database `auth_db`, `store_db`, `product_db`, `customer_db`, `order_db` từ `database/demo/` theo [database/demo/README.md](../database/demo/README.md). Các file này đã có schema mới nhất (kể cả bảng `audit_logs`) cùng vài dòng dữ liệu mẫu tổng hợp.
- **Dữ liệu bán lẻ dùng trong thực nghiệm** (Online Retail II) được nạp riêng bằng `node experiment/import-online-retail.js --file <đường dẫn CSV> --store-id <id>`.
- **Database đã có từ trước:** áp dụng các file trong `database/migrations/` còn thiếu vào đúng database của từng service. Không chạy reset.

## 2. Cài dependencies

Ở thư mục gốc repository, cài theo lockfile của từng package:

```powershell
npm ci   # thư mục gốc: cài jsonwebtoken cho shared/auth.middleware.js
$packages = @('auth-service','product-service','order-service','customer-service','store-service','analytics-service','ai-service','gateway-service','frontend')
foreach ($package in $packages) {
  npm ci --prefix $package
  if ($LASTEXITCODE -ne 0) { throw "npm ci failed for $package" }
}
```

Chỉ khi dùng adapter Python (mục 4): tạo Python environment riêng trong `ai-service` và cài CUDA wheels chính thức cùng runtime dependencies:

```powershell
Set-Location .\ai-service
py -3.11 -m venv .venv-inference
& .\.venv-inference\Scripts\python.exe -m pip install --upgrade pip
& .\.venv-inference\Scripts\python.exe -m pip install torch==2.8.0 torchvision==0.23.0 torchaudio==2.8.0 --index-url https://download.pytorch.org/whl/cu126
& .\.venv-inference\Scripts\python.exe -m pip install transformers==4.56.2 peft==0.22.0 accelerate==1.16.0 bitsandbytes==0.50.2
& .\.venv-inference\Scripts\python.exe -c "import torch; print(torch.__version__, torch.cuda.is_available())"
Set-Location ..
```

Chỉ kỳ vọng GPU inference khi `torch.cuda.is_available()` là `True`; nếu không, adapter phải báo trạng thái/lỗi thực tế.

## 3. Cấu hình môi trường

Các file `.env` không nằm trong Git; mỗi service có một `.env.example` làm mẫu. Các bản `.env` cũ từng được commit vẫn còn trong lịch sử Git, vì vậy credential thật từng xuất hiện ở đó cần được thay.

Tạo `.env` từ các `.env.example` tương ứng, nhưng không ghi đè file local đã tồn tại:

```powershell
Get-ChildItem -Recurse -Filter .env.example | ForEach-Object {
  $target = $_.FullName -replace '\.env\.example$','.env'
  if (-not (Test-Path -LiteralPath $target)) { Copy-Item -LiteralPath $_.FullName -Destination $target }
}
```

Điền giá trị local thật vào `.env` ở máy của bạn. Không stage hay chia sẻ các file này.

- DB: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`. Mỗi service có database riêng; launcher đặt các tên DB theo cấu hình hiện tại trong `scripts/start-local-runtime.ps1`.
- Các pool MySQL hiện đọc host/user/password/name; chưa đọc `DB_PORT`, nên dùng cổng MySQL mặc định 3306. Launcher kế thừa DB host/user/password từ Auth cho các child; mô hình này yêu cầu tài khoản DB local dùng chung được cấp quyền đúng database. Nếu máy dùng tài khoản riêng từng service, chạy riêng service với môi trường phù hợp thay vì giả định launcher đã nạp từng `.env`.
- Auth: `JWT_SECRET` và cấu hình DB. Launcher đọc `JWT_SECRET`/`DB_PASSWORD` từ `auth-service/.env` để child services kế thừa; Gateway xác thực token bằng cùng JWT secret.
- Admin mặc định: `DEFAULT_ADMIN_USERNAME`/`DEFAULT_ADMIN_PASSWORD` chỉ được dùng để tạo tài khoản admin ở lần khởi động đầu, khi DB chưa có admin. Nếu sau đó đổi mật khẩu admin trên giao diện, cần cập nhật lại `DEFAULT_ADMIN_PASSWORD`, vì các HTTP runner ở mục 6 đăng nhập bằng giá trị này.
- Service URLs: dùng các URL local trong `.env.example`; launcher hiện đặt Gateway proxy targets và các URL downstream cần cho Analytics/AI.
- AI: nếu cổng 8012 đang chạy thì `LLM_PROVIDER=LOCAL_QWEN_ADAPTER`, `LOCAL_ADAPTER_URL=http://127.0.0.1:8012`, `LOCAL_ADAPTER_TIMEOUT_MS=35000`; nếu không thì `LLM_PROVIDER=local` với Ollama. `ANALYTICS_SERVICE_URL=http://127.0.0.1:3006`. Launcher đặt các giá trị local này cho AI child process.
- Nếu dùng mã hóa hồ sơ nhân viên, cấu hình `EMPLOYEE_PII_ENCRYPTION_KEY` theo hướng dẫn trong Auth `.env.example`; giữ khóa riêng và sao lưu an toàn.
- Không đưa password, token, JWT, API key hay connection string vào README, command line, log hoặc Git.

## 4. Chạy local adapter V3

> **Không bắt buộc.** Nếu cổng 8012 không chạy, `start-local-runtime.ps1` tự dùng model `qwen25-retail-local` qua Ollama (`127.0.0.1:11434`). Chỉ cần adapter này khi muốn chạy LoRA bằng Python, và máy phải có base model, thư mục `training/artifacts/qwen25-retail-unified-v3` cùng `torch`, `transformers`, `peft`.

Adapter là process riêng. Thay đường dẫn base model dưới đây bằng vị trí local của bạn. Giữ cửa sổ PowerShell adapter mở:

```powershell
Set-Location "C:\path\to\SMART-CHAIN-STORE-ASSISTANT-SYSTEM\ai-service"
$env:BASE_MODEL_PATH = "C:\models\Qwen2.5-3B-Instruct"
$env:ADAPTER_PATH = "$PWD\training\artifacts\qwen25-retail-unified-v3"
$env:LOCAL_ADAPTER_PORT = "8012"
$env:LOCAL_ADAPTER_MAX_NEW_TOKENS = "160"
$env:LOCAL_ADAPTER_MAX_GENERATE_SECONDS = "30"
$env:HF_HUB_OFFLINE = "1"
& .\.venv-inference\Scripts\python.exe .\training\local_adapter_server.py
```

Kiểm tra adapter trước khi khởi động Node runtime:

```powershell
Invoke-RestMethod http://127.0.0.1:8012/health | ConvertTo-Json -Depth 5
```

Health cần `status=ok`. Nó xác nhận server/model load readiness, không xác nhận câu trả lời nghiệp vụ hay model draft PASS. Base model và LoRA adapter là hai file set riêng; adapter không chứa toàn bộ Qwen.

## 5. Khởi động và dừng Node runtime

Từ một PowerShell khác ở thư mục gốc repository:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\start-local-runtime.ps1
```

Launcher chạy detached các service Auth 3001, Product 3002, Order 3003, Customer 3004, Store 3005, Analytics 3006, AI 3007, Gateway 3000 và Frontend 8080; service đang lắng nghe sẽ không được chạy trùng. Log/PID ở `runtime-logs/`, không chứa environment values.

Health checks:

```powershell
3001,3002,3003,3004,3005,3006,3007,3000,8080 | ForEach-Object {
  try { $r = Invoke-WebRequest "http://127.0.0.1:$($_)/health" -TimeoutSec 5; "$($_): $($r.StatusCode)" }
  catch { "$($_): health failed" }
}
```

- Frontend: `http://localhost:8080`
- Gateway: `http://127.0.0.1:3000`
- AI endpoint: `POST http://127.0.0.1:3000/ai/ask` với authenticated Bearer token và body `{ "question": "...", "store_id": 1 }`; public response là `{ "answer": "..." }`.

Dừng Node runtime bằng `scripts/stop-local-runtime.ps1`. Script này không dừng adapter 8012; adapter được dừng riêng trong cửa sổ PowerShell của nó.

## 6. Test

Fixture/unit tests không cần runtime, database hay LLM:

```powershell
npm.cmd test              # toàn bộ test Node: 7 service, gateway và frontend
npm.cmd run test:python   # test Python của local adapter và training
```

Các HTTP runner dưới đây cần toàn bộ runtime healthy, tài khoản hợp lệ trong `.env` local và dataset/API tương ứng. Chúng gửi câu hỏi UTF-8 qua Gateway và có thể tạo artifact kết quả; xem output sau khi chạy, không gọi HTTP 200 đơn thuần là semantic PASS.

```powershell
node ai-service/tests/http/retailqa-http-runner.js
node ai-service/tests/http/retailqa-paraphrase-http-runner.js
node ai-service/tests/http/privacy-redteam-http-runner.js
```

Paraphrase/privacy holdout là benchmark, không phải dataset train. Không đưa output có thể chứa request/answer vào Git khi chưa rà PII.

## 7. Artifact riêng và phạm vi đã kiểm chứng

- Adapter V3 cần được nhận riêng; manifest: `ai-service/training/qwen25-retail-unified-v3.manifest.json`.
- Base model, adapter weights, checkpoint, GGUF, model cache, `.env`, Python venv và runtime logs không được commit vào Git thường. `node_modules` của auth, order, product và customer-service vẫn được giữ trong Git như trước; các package còn lại cài bằng `npm ci` (mục 2).
- File GGUF Q5_K_M (SHA256 `fbfe3c09476f1e1a3dcf18214c2d5bafe1e43b119fdf1ba3052ac3ed145f5807`, trùng với file model trong Ollama) là bản được nạp vào Ollama dưới tên `qwen25-retail-local`. Ngày 18/12/2026, launcher đã chạy AI qua Ollama với model này và trả lời được các câu hỏi thử qua Gateway. File `training/ollama/Modelfile.chat` là biến thể khác (tên `qwen25-retail-chat`, template chat riêng), không phải bản launcher dùng.
- [Coverage status](AI_COVERAGE_STATUS.md) tách bằng chứng của source hiện tại khỏi kết quả historical và giới hạn còn lại.
