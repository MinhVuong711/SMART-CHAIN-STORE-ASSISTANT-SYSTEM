# SMART-CHAIN-STORE-ASSISTANT-SYSTEM

Hệ thống quản lý chuỗi cửa hàng bán lẻ gồm giao diện web, các API service và trợ lý AI. Trợ lý lấy dữ liệu qua API nghiệp vụ, xử lý theo quyền/Store scope và dùng câu trả lời có căn cứ; các truy vấn tra cứu đơn giản có thể được trả lời bằng RULE.

## Chức năng chính

- Quản lý cửa hàng, sản phẩm, danh mục và tồn kho.
- Quản lý khách hàng, nhân viên và đơn hàng; các thao tác đơn hàng gồm duyệt, hoàn tất và hủy theo quyền của endpoint.
- Analytics tổng hợp doanh thu, đơn hàng, sản phẩm và một số chỉ số theo thời gian/Store.
- Trợ lý AI nhận câu hỏi tiếng Việt, dùng API làm evidence, che dữ liệu trước khi gửi generation và kiểm chứng draft trước khi trả lời.

Các API có chính sách quyền riêng theo route. AI `/ai/ask` chỉ cho Admin và Manager; Staff không được gọi endpoint này. Manager bị giới hạn Store được phân công ở luồng AI. Admin có thể yêu cầu phạm vi nhiều Store theo quyền. Không suy rộng các quyền này sang mọi endpoint.

## Kiến trúc và cổng mặc định

Frontend gọi API Gateway. Gateway chuyển tiếp yêu cầu tới service tương ứng. Các service nghiệp vụ kết nối MySQL; Analytics và AI gọi các API nghiệp vụ để lấy dữ liệu tổng hợp.

| Thành phần | Trách nhiệm | Cổng mặc định |
|---|---|---:|
| Frontend | Giao diện web | 8080 (`FRONTEND_PORT`) |
| API Gateway | Proxy API và xác thực token | 3000 |
| Auth Service | Đăng nhập, token, tài khoản và quyền | 3001 |
| Product Service | Sản phẩm, danh mục, tồn kho | 3002 |
| Order Service | Đơn hàng và aggregate liên quan | 3003 |
| Customer Service | Khách hàng và aggregate loại khách | 3004 |
| Store Service | Thông tin cửa hàng | 3005 |
| Analytics Service | Chỉ số và chuỗi thời gian | 3006 (`PORT`) |
| AI Service | Pipeline trợ lý AI | 3007 (`PORT`) |
| Local Qwen adapter (tùy chọn) | Inference LoRA qua Python | 8012 |

MySQL dùng các database riêng: `auth_db`, `store_db`, `product_db`, `customer_db`, `order_db`. Analytics tổng hợp qua service API; AI cũng truy xuất evidence qua API. Các file demo SQL không tạo database analytics riêng.

## Pipeline trợ lý AI

AI Service điều phối sáu module:

1. **SISD** phân tích câu hỏi thành QueryProfile.
2. **Constrained Pareto Router** xét tuyến khả dụng, hard constraints và trạng thái định tuyến.
3. **Evidence Orchestration** gọi API nghiệp vụ trong phạm vi được phép.
4. **Differential Masking & Safe Context** tạo SafeEvidence và ClaimContract.
5. **Grounded Structured Generation** tạo draft khi tuyến cần LLM và provider sẵn sàng.
6. **Semantic Re-anchoring & Response Control** kiểm tra claim với evidence.

`RULE` trả lời xác định và bỏ qua generation/kiểm chứng draft. `HYBRID` dùng evidence để tạo draft có ràng buộc; nếu draft lỗi hoặc không đạt, pipeline có thể dùng fallback xác định. `LLM_ASSISTED` dành cho yêu cầu cần diễn giải/lập kế hoạch, vẫn chịu policy, evidence và kiểm chứng hiện có. Câu bị từ chối, cần làm rõ hoặc thiếu evidence có thể dừng trước Module 5. Fallback đúng không chứng minh model draft đúng.

## Yêu cầu

- Windows PowerShell, Node.js và npm. Repository không khóa phiên bản Node/npm trong `package.json`.
- MySQL đang chạy và tài khoản có quyền tạo/đọc các database demo.
- Để dùng local Python adapter: Python 3.11, base model `Qwen/Qwen2.5-3B-Instruct`, adapter V3 và Python packages được cài theo hướng dẫn bên dưới. Base model/adapter không được lưu trong Git.
- Adapter cần GPU NVIDIA/CUDA để chạy cấu hình inference 4-bit theo hướng dẫn. Khi không chạy adapter 8012, launcher cấu hình provider local Ollama với model `qwen25-retail-local`; model này phải được cài sẵn trong Ollama.

## Chạy demo nhanh trên Windows

### 1. Clone nhánh `Branch-Demo`

```powershell
git clone --branch Branch-Demo --single-branch https://github.com/MinhVuong711/SMART-CHAIN-STORE-ASSISTANT-SYSTEM.git
Set-Location .\SMART-CHAIN-STORE-ASSISTANT-SYSTEM
```

### 2. Cài dependencies Node

Chạy tại thư mục gốc. Cài cả package gốc vì module dùng chung trong `shared/` cần các dependency ở root, cùng các package service:

```powershell
$packages = @('.', 'auth-service', 'product-service', 'order-service', 'customer-service', 'store-service', 'analytics-service', 'ai-service', 'gateway-service', 'frontend')
foreach ($package in $packages) {
  npm ci --prefix $package
  if ($LASTEXITCODE -ne 0) { throw "npm ci failed for $package" }
}
```

### 3. Tạo cấu hình local

Tạo `.env` từ các mẫu, không ghi đè file đã có:

```powershell
$envDirs = @('auth-service','product-service','order-service','customer-service','store-service','analytics-service','ai-service','gateway-service','frontend')
foreach ($dir in $envDirs) {
  $sample = Join-Path $dir '.env.example'
  $target = Join-Path $dir '.env'
  if ((Test-Path -LiteralPath $sample) -and -not (Test-Path -LiteralPath $target)) {
    Copy-Item -LiteralPath $sample -Destination $target
  }
}
```

Điền cấu hình riêng trên máy: DB host/user/password và đúng DB name; `JWT_SECRET` dùng chung cho Auth/Gateway/services; URL service; tài khoản Admin local. Các mẫu chứa placeholder, không phải credential dùng được. Launcher đọc DB credential và JWT từ `auth-service/.env`, rồi đặt DB name theo từng service. Auth tạo tài khoản Admin với mật khẩu đã cấu hình nếu database chưa có Admin; repository không cấp sẵn mật khẩu demo. Không commit các file `.env`.

### 4. Tạo database demo

`database/demo/*.sql` tạo năm database và dữ liệu tổng hợp để chạy demo. Cần MySQL client `mysql.exe` trong `PATH`. Từ PowerShell tại thư mục gốc:

```powershell
Get-ChildItem .\database\demo\*.sql | ForEach-Object {
  $sqlPath = $_.FullName
  cmd.exe /c "mysql.exe -u root -p < `"$sqlPath`""
  if ($LASTEXITCODE -ne 0) { throw "Import failed: $($_.Name)" }
}
```

Nhập mật khẩu MySQL khi được hỏi. Với database đã tồn tại, đừng nhập lại dữ liệu demo hoặc chạy toàn bộ migration theo suy đoán. `database/migrations/` chứa các SQL migration riêng; người quản trị cần xác định schema hiện tại, sao lưu và chỉ áp dụng migration cần thiết vào database tương ứng. Không có migration runner tự động trong project.

### 5. (Tùy chọn) Cài và chạy local Qwen adapter

Chỉ làm bước này nếu đã có base model và thư mục adapter V3 trên máy. Tạo môi trường Python riêng:

```powershell
Set-Location .\ai-service
py -3.11 -m venv .venv-inference
& .\.venv-inference\Scripts\python.exe -m pip install --upgrade pip
& .\.venv-inference\Scripts\python.exe -m pip install torch==2.8.0 torchvision==0.23.0 torchaudio==2.8.0 --index-url https://download.pytorch.org/whl/cu126
& .\.venv-inference\Scripts\python.exe -m pip install transformers==4.56.2 peft==0.22.0 accelerate==1.16.0 bitsandbytes==0.50.2
$env:BASE_MODEL_PATH = 'D:\AIModels\Qwen2.5-3B-Instruct'
$env:ADAPTER_PATH = "$PWD\training\artifacts\qwen25-retail-unified-v3"
$env:LOCAL_ADAPTER_PORT = '8012'
$env:LOCAL_ADAPTER_MAX_NEW_TOKENS = '160'
$env:LOCAL_ADAPTER_MAX_GENERATE_SECONDS = '30'
$env:HF_HUB_OFFLINE = '1'
& .\.venv-inference\Scripts\python.exe .\training\local_adapter_server.py
```

Thay `BASE_MODEL_PATH` và `ADAPTER_PATH` theo nơi đã đặt artifact. Giữ terminal này mở. Bước này cần mạng để cài packages; sau khi artifacts/packages đã có, adapter được cấu hình chạy offline. Nếu không có Qwen adapter, có thể bỏ qua và dùng Ollama local đã chuẩn bị sẵn; các nhánh cần LLM sẽ không sẵn sàng nếu không có provider local hoạt động.

### 6. Khởi động các service và mở ứng dụng

Mở PowerShell thứ hai tại thư mục gốc. Launcher chạy Auth, các service nghiệp vụ, Analytics, AI, Gateway và Frontend ở các cổng trên. Dùng Execution Policy chỉ trong process PowerShell hiện tại:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\start-local-runtime.ps1
```

Mở `http://localhost:8080`. Đăng nhập bằng tài khoản Admin local đã cấu hình ở bước 3, rồi chọn Store phù hợp. Dừng các Node service bằng:

```powershell
.\scripts\stop-local-runtime.ps1
```

Adapter 8012 chạy ở terminal riêng và dừng bằng `Ctrl+C` tại terminal đó.

### 7. Kiểm tra service

```powershell
3001,3002,3003,3004,3005,3006,3007,3000,8080 | ForEach-Object {
  try {
    $r = Invoke-WebRequest "http://127.0.0.1:$($_)/health" -TimeoutSec 5 -UseBasicParsing
    "$($_): $($r.StatusCode)"
  } catch { "$($_): health failed" }
}
```

Health 200 chỉ xác nhận process phản hồi. AI provider có thể kiểm tra qua `GET /ai/experiment/health` bằng token Admin/Manager; kết quả ready không thay thế kiểm tra câu trả lời nghiệp vụ.

## Cấu trúc thư mục

```text
frontend/            Giao diện web
gateway-service/     API Gateway
auth-service/        Xác thực và tài khoản
product-service/     Sản phẩm, danh mục, tồn kho
order-service/       Đơn hàng
customer-service/    Khách hàng
store-service/       Cửa hàng
analytics-service/   API chỉ số và chuỗi thời gian
ai-service/          Pipeline AI và local adapter server
database/demo/       SQL schema và dữ liệu demo tổng hợp
database/migrations/ SQL migration theo từng thay đổi schema
shared/              Middleware và code dùng chung
scripts/             Launcher/dừng runtime local
docs/                Hướng dẫn chạy và tài liệu capability/test
experiment/          Script, dữ liệu và kết quả thực nghiệm (Chương 2)
```

## Kiểm thử

Từ thư mục gốc, chạy toàn bộ unit/fixture test; không cần bật service, database hay model:

```powershell
npm.cmd test              # test Node: gateway, 7 service và frontend
npm.cmd run test:python   # test Python của local adapter và training
```

HTTP benchmark nằm trong `ai-service/tests/http/` (`retailqa-http-runner.js`, `retailqa-paraphrase-http-runner.js`, `privacy-redteam-http-runner.js`) và chạy bằng `node ai-service/tests/http/<tên file>` khi runtime đang bật.

Các HTTP benchmark cần runtime, database/API và tài khoản local hợp lệ; kết quả có thể tạo artifact. Chỉ chạy khi chủ động muốn thực hiện benchmark, và không xem HTTP 200 đơn thuần là semantic PASS. Xem [docs/RUN_LOCAL.md](docs/RUN_LOCAL.md), [trạng thái coverage AI](docs/AI_COVERAGE_STATUS.md), [catalog](docs/AI_BUSINESS_CAPABILITY_CATALOG.md) và [test plan](docs/AI_BUSINESS_CAPABILITY_TEST_PLAN.md).

## Xử lý lỗi thường gặp

- **Service thiếu biến môi trường:** kiểm tra `.env` tương ứng, đặc biệt `JWT_SECRET`, DB settings và URL service; không chia sẻ giá trị bí mật.
- **Không kết nối được MySQL:** xác nhận MySQL đang chạy, database đã được tạo và tài khoản có quyền trên đúng database của service.
- **Cổng đã được sử dụng:** kiểm tra process đang dùng cổng `3000–3007`, `8080` hoặc `8012` trước khi chạy launcher; launcher bỏ qua service mà nó nhận diện đang listen.
- **AI chưa sẵn sàng:** với adapter, kiểm tra base model, adapter path, Python environment và `http://127.0.0.1:8012/health`; với Ollama, kiểm tra model local `qwen25-retail-local` đã được cài. Không chuyển sang cloud để xử lý lỗi local.
