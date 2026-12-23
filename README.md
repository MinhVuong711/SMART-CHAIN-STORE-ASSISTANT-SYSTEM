# XÂY DỰNG HỆ THỐNG BÁN LẺ ĐA CHI NHÁNH TRÊN NỀN TẢNG MICROSERVICES TÍCH HỢP CƠ CHẾ ĐIỀU PHỐI THÍCH NGHI RULE-LLM SỬ DỤNG TRỢ LÝ AI PHÂN TÍCH SỐ LIỆU KINH DOANH

**Đồ án tốt nghiệp đại học** · Học viện Công nghệ Bưu chính Viễn thông · Khoa Công nghệ Thông tin 1 · 2026

## Nhóm thực hiện

| Họ và tên | Mã sinh viên | Lớp | Đóng góp tổng |
|---|---|---|---|
| Phan Minh Vương | B22DCVT598 | E22CNPM04 | 60% |
| Trịnh Ngọc Lâm | B22DCVT304 | E22CMPM04 | 40% |

### Phân công nhiệm vụ

| TT | Công việc / Nhiệm vụ | Sinh viên thực hiện |
|:---:|---|---|
| 1 | Phát triển BE, xử lý logic, nghiệp vụ hệ thống | Phan Minh Vương (80%)<br>Trịnh Ngọc Lâm (20%) |
| 2 | Xây dựng FE | Phan Minh Vương (80%)<br>Trịnh Ngọc Lâm (20%) |
| 3 | Xây dựng và phát triển Rule-LLM | Trịnh Ngọc Lâm (70%)<br>Phan Minh Vương (30%) |
| 4 | Manual Test (UI testing, functional testing, api testing, integration testing) | Phan Minh Vương |
| 5 | Viết báo cáo | Phan Minh Vương (60%)<br>Trịnh Ngọc Lâm (40%) |

## Video demo

▶️ **[Xem video demo hệ thống trên Google Drive](https://drive.google.com/file/d/1n0cxW3T1mxXmtchNy4fAGYzBq3QkyfeE/view?usp=drive_link)**

## Mục lục

- [1. Giới thiệu](#1-giới-thiệu)
- [2. Chức năng chính](#2-chức-năng-chính)
- [3. Kiến trúc hệ thống](#3-kiến-trúc-hệ-thống)
- [4. Pipeline điều phối Rule–LLM](#4-pipeline-điều-phối-rulellm)
- [5. Công nghệ sử dụng](#5-công-nghệ-sử-dụng)
- [6. Cài đặt và chạy](#6-cài-đặt-và-chạy)
- [7. Cấu trúc thư mục](#7-cấu-trúc-thư-mục)
- [8. Kiểm thử](#8-kiểm-thử)
- [9. Thực nghiệm](#9-thực-nghiệm)
- [10. Tài liệu liên quan](#10-tài-liệu-liên-quan)
- [11. Xử lý lỗi thường gặp](#11-xử-lý-lỗi-thường-gặp)

## 1. Giới thiệu

Đồ án xây dựng một hệ thống quản lý bán lẻ đa chi nhánh theo kiến trúc Microservices, tích hợp trợ lý AI trả lời câu hỏi tiếng Việt về số liệu kinh doanh. Thay vì gửi mọi câu hỏi cho mô hình ngôn ngữ lớn (LLM), trợ lý điều phối thích nghi giữa ba tuyến xử lý:

- **RULE:** trả lời xác định từ dữ liệu nghiệp vụ, không gọi LLM.
- **HYBRID:** dùng LLM sinh câu trả lời có ràng buộc trên bằng chứng đã chuẩn bị sẵn.
- **LLM_ASSISTED:** dành cho câu hỏi cần diễn giải hoặc lập kế hoạch, vẫn chịu kiểm soát quyền, bằng chứng và kiểm chứng.

Mục tiêu là cân bằng giữa chất lượng, độ trễ, chi phí, quyền riêng tư và mức độ bám dữ liệu (groundedness). Mọi số liệu trong câu trả lời phải có bằng chứng từ API nghiệp vụ, và dữ liệu được giới hạn theo vai trò cùng phạm vi chi nhánh (storeScope).

## 2. Chức năng chính

### 2.1. Quản lý nghiệp vụ bán lẻ

- Quản lý chi nhánh (cửa hàng), sản phẩm, danh mục và tồn kho theo từng chi nhánh.
- Quản lý khách hàng (chặn trùng số điện thoại trong cùng chi nhánh) và hồ sơ nhân viên (CCCD được mã hóa AES-256-GCM).
- Quản lý đơn hàng bán tại quầy: tạo đơn (giữ tồn kho ngay khi tạo), duyệt đơn ngoại lệ, hoàn thành, hủy (hoàn lại tồn kho).
- Báo cáo chốt ca 17:00 hằng ngày, Admin duyệt và đánh giá; KPI nhân viên và KPI quản lý theo tháng.
- Thống kê doanh thu (chỉ tính đơn đã hoàn thành), đơn hàng, sản phẩm bán chạy, khách hàng và hiệu suất nhân viên theo thời gian và chi nhánh.
- Chuông thông báo theo thời gian thực cho Admin và quản lý (đơn chờ duyệt, phiếu chốt ca, cửa hàng chưa gửi phiếu).

### 2.2. Luồng bán hàng tại quầy và chốt ca

```mermaid
flowchart TD
    A[Nhân viên tạo đơn tại quầy] --> B{"Tổng tiền > ngưỡng?<br/>mặc định 10.000.000 đ"}
    B -- "Không: đơn thường" --> C[Chờ xử lý]
    B -- "Có: đơn ngoại lệ" --> D[Chờ duyệt]
    D -- "Quản lý/Admin duyệt<br/>hoặc quản lý nhập mã PIN tại quầy" --> C
    C -- "Nhân viên tạo đơn (hoặc quản lý)<br/>bấm hoàn thành" --> E["Hoàn thành<br/>doanh thu tính ngay"]
    E --> F["17:00 chốt ca<br/>quản lý lập phiếu ngày"]
    F -- "Gửi trước 12:00 hôm sau" --> G[Phiếu đúng hạn]
    F -- Gửi sau hạn --> H[Phiếu gắn nhãn Gửi muộn]
    G --> I{Admin xem phiếu}
    H --> I
    I -- "Duyệt, có thể bỏ tick đơn" --> J["Tính KPI nhân viên<br/>và KPI quản lý nếu đúng hạn"]
    I -- Từ chối kèm lý do --> F
    I -. "Đánh giá 1–5 sao" .-> I
```

**Đơn hàng**

| Loại đơn | Điều kiện | Xử lý |
|---|---|---|
| Đơn thường | Tổng tiền ≤ ngưỡng `ORDER_APPROVAL_THRESHOLD` (mặc định 10.000.000 đ), hoặc đơn do quản lý/Admin tạo | Người tạo đơn hoàn thành ngay |
| Đơn ngoại lệ | Nhân viên tạo đơn vượt ngưỡng | Chuyển sang **Chờ duyệt**; quản lý (hoặc Admin) duyệt trên hệ thống, hoặc quản lý nhập **mã PIN duyệt** ngay tại quầy |

- Tồn kho được giữ ngay khi tạo đơn và hoàn lại khi hủy. Chỉ hủy được đơn đang chờ duyệt hoặc chờ xử lý; **đơn đã hoàn thành không được hủy**.
- Nhân viên không sửa, không hủy đơn và chỉ hoàn thành được đơn do chính mình tạo.
- **Doanh thu chỉ tính đơn đã hoàn thành.** Đơn vừa tạo, đơn chờ duyệt hoặc chờ xử lý chưa được cộng vào doanh thu (Trang chủ, Thống kê, Trợ lý AI) cho đến khi nhân viên tạo đơn, quản lý hoặc Admin bấm **Hoàn thành**; số đơn vẫn đếm mọi đơn đã tạo và chưa bị hủy.

**Mã PIN duyệt của quản lý**

- Mỗi quản lý có mã PIN riêng gồm 6 chữ số; quản lý tự đặt, Admin đặt lại được cho mọi quản lý. PIN được lưu dạng băm bcrypt và bản mã AES-256-GCM, không lưu số gốc.
- Nhập sai 5 lần, PIN bị tạm khóa 5 phút.
- Xem lại PIN: quản lý xem PIN của mình, Admin xem PIN của các quản lý, sau khi nhập lại mật khẩu đăng nhập. Mã tự ẩn sau 30 giây; sai mật khẩu 5 lần bị khóa 5 phút; mỗi lần xem được ghi nhật ký.

**Báo cáo chốt ca (17:00)**

- Phiếu ngày D gồm các đơn hoàn thành từ 17:00 ngày D-1 đến trước 17:00 ngày D; mỗi cửa hàng một phiếu mỗi ngày, lập sau 17:00.
- Quản lý ghi tình trạng ca và gửi Admin. Admin **duyệt** (có thể bỏ tick đơn không tính KPI, doanh thu vẫn giữ), **từ chối** kèm lý do (quản lý sửa và gửi lại) hoặc **đánh giá** 1–5 sao.
- **Hạn gửi là 12:00 trưa hôm sau.** Gửi sau hạn vẫn được nhận nhưng phiếu bị gắn nhãn **Gửi muộn**; gửi lại sau khi bị từ chối vẫn tính theo lần gửi đầu.
- Quản lý được nhắc trên chuông cho từng ngày còn thiếu phiếu hoặc phiếu bị từ chối. Admin được báo các cửa hàng đã quá hạn mà chưa gửi, và lọc được trạng thái **Chưa gửi** trên màn Báo cáo chốt ca.

**KPI**

| Chỉ tiêu | Cách tính |
|---|---|
| KPI nhân viên (Top nhân viên xuất sắc) | Đơn nằm trong phiếu đã được Admin duyệt và còn được tick. Ghi cho người bán trực tiếp (người tạo đơn là nhân viên); đơn do quản lý tạo thì ghi cho người hoàn thành. Phiếu gửi muộn vẫn tính KPI nhân viên. |
| KPI quản lý | Số ngày có phiếu được Admin duyệt **và gửi đúng hạn**. Tab **KPI quản lý** hiển thị theo tháng (ngày phải nộp, đã gửi, gửi muộn, chưa gửi, đã duyệt, tỉ lệ đạt, đánh giá trung bình) và lịch sử 3/6/12 tháng. |

Đơn tạo trước thời điểm áp dụng quy trình chốt ca (`kpi_rule_settings`) vẫn tính KPI theo quy tắc cũ và không bị tính lặp.

### 2.3. Trợ lý AI phân tích số liệu

- Nhận câu hỏi tiếng Việt, hỗ trợ hội thoại nhiều lượt.
- Che hoặc chuẩn hóa dữ liệu nhạy cảm trước khi đưa vào LLM; từ chối yêu cầu lộ thông tin cá nhân, thay đổi dữ liệu hoặc vượt quyền.
- Kiểm chứng từng số liệu trong bản nháp của LLM với bằng chứng trước khi trả lời.

### 2.4. Phân quyền theo vai trò

| Vai trò | Phạm vi dữ liệu | Đơn hàng và chốt ca | Trợ lý AI |
|---|---|---|---|
| Admin (chủ chuỗi) | Toàn chuỗi, mọi chi nhánh | Duyệt đơn ngoại lệ; duyệt, từ chối, đánh giá phiếu chốt ca; xem KPI quản lý mọi chi nhánh; đặt lại và xem PIN của quản lý | Được dùng, kể cả so sánh nhiều chi nhánh |
| Manager (quản lý chi nhánh) | Chi nhánh được phân công | Duyệt đơn ngoại lệ (trên hệ thống hoặc bằng PIN); sửa, hủy đơn chưa hoàn thành; lập và gửi phiếu chốt ca; xem KPI quản lý của chi nhánh | Được dùng trong chi nhánh của mình |
| Staff (nhân viên) | Nghiệp vụ hằng ngày tại chi nhánh của mình | Tạo đơn, hoàn thành đơn của mình, nhờ quản lý nhập PIN cho đơn ngoại lệ; không sửa, không hủy đơn | Không được dùng |

Các thao tác quan trọng được ghi vào nhật ký `audit_logs` (người thực hiện, vai trò, hành động, chi nhánh, thời điểm): tạo/khóa/xóa tài khoản, đổi vai trò, đổi mật khẩu, xem CCCD, đổi và xem mã PIN duyệt; duyệt (kể cả bằng PIN)/hoàn thành/sửa/hủy đơn hàng; gửi, gửi lại, duyệt, từ chối, đánh giá phiếu chốt ca; điều chỉnh tồn kho.

## 3. Kiến trúc hệ thống

```mermaid
flowchart LR
    U[Người dùng] --> FE[Frontend :8080]
    FE --> GW[API Gateway :3000]
    GW --> AUTH[Auth :3001]
    GW --> PRODUCT[Product :3002]
    GW --> ORDER[Order :3003]
    GW --> CUSTOMER[Customer :3004]
    GW --> STORE[Store :3005]
    GW --> ANALYTICS[Analytics :3006]
    GW --> AI[AI Service :3007]
    ANALYTICS -. API .-> AUTH
    ANALYTICS -. API .-> PRODUCT
    ANALYTICS -. API .-> ORDER
    ANALYTICS -. API .-> CUSTOMER
    ORDER -. API .-> AUTH
    ORDER -. API .-> STORE
    AI -. API .-> AUTH
    AI -. API .-> PRODUCT
    AI -. API .-> ORDER
    AI -. API .-> CUSTOMER
    AI -. API .-> STORE
    AI -. API .-> ANALYTICS
    AI --> LLM["LLM cục bộ (Ollama hoặc Qwen adapter)"]
    AUTH --> DB1[(auth_db)]
    PRODUCT --> DB2[(product_db)]
    ORDER --> DB3[(order_db)]
    CUSTOMER --> DB4[(customer_db)]
    STORE --> DB5[(store_db)]
    STORE -. cache .-> REDIS[(Redis)]
```

| Thành phần | Trách nhiệm | Cổng |
|---|---|---:|
| Frontend | Giao diện web | 8080 |
| API Gateway | Định tuyến request, kiểm tra token và quyền | 3000 |
| Auth Service | Đăng nhập, JWT, tài khoản, hồ sơ nhân viên và mã PIN duyệt của quản lý | 3001 |
| Product Service | Sản phẩm, danh mục, tồn kho | 3002 |
| Order Service | Đơn hàng, duyệt đơn ngoại lệ, báo cáo chốt ca, KPI và số liệu tổng hợp đơn hàng | 3003 |
| Customer Service | Khách hàng và phân loại khách | 3004 |
| Store Service | Thông tin chi nhánh | 3005 |
| Analytics Service | Chỉ số doanh thu (chỉ tính đơn đã hoàn thành) và chuỗi thời gian | 3006 |
| AI Service | Pipeline trợ lý AI điều phối Rule–LLM | 3007 |
| Qwen adapter (tùy chọn) | Suy luận LoRA bằng Python | 8012 |

Mỗi service nghiệp vụ dùng một database MySQL riêng. Analytics và AI không truy cập database trực tiếp mà lấy dữ liệu qua API của các service khác. Order Service gọi Auth Service để xác minh mã PIN duyệt và lấy danh sách nhân viên (ghi KPI), gọi Store Service để lấy danh sách chi nhánh (phát hiện ngày chưa gửi phiếu, tổng hợp KPI quản lý), bằng token nội bộ.

## 4. Pipeline điều phối Rule–LLM

AI Service xử lý mỗi câu hỏi qua sáu module:

| Module | Vai trò |
|---|---|
| 1. SISD – Phân tách ý định và độ nhạy cảm | Nhận dạng intent, thực thể, thời gian, mức nhạy cảm S0–S3; tạo QueryProfile |
| 2. Pareto Router | Chọn tuyến RULE / HYBRID / LLM_ASSISTED theo năm tiêu chí: Quality, Latency, Cost, Privacy, Groundedness |
| 3. Evidence Orchestration | Gọi API nghiệp vụ trong phạm vi được phép, tổng hợp bằng chứng (EvidenceBundle) |
| 4. Differential Masking & Safe Context | Che, token hóa hoặc tổng quát hóa dữ liệu nhạy cảm; tạo SafeEvidence và ClaimContract |
| 5. Grounded Structured Generation | LLM sinh bản nháp có cấu trúc, chỉ dựa trên bằng chứng an toàn |
| 6. Semantic Re-anchoring & Response Control | Đối chiếu từng claim với bằng chứng; kết luận PASS, REPAIR hoặc FAIL, kèm fallback xác định |

Tuyến RULE bỏ qua module 5 và 6. Câu hỏi bị từ chối, cần làm rõ hoặc thiếu bằng chứng sẽ dừng trước khi gọi LLM.

## 5. Công nghệ sử dụng

| Thành phần | Công nghệ |
|---|---|
| Ngôn ngữ, nền tảng | JavaScript, Node.js |
| Framework web | Express 5 |
| Cơ sở dữ liệu | MySQL 8.0 (thư viện mysql2) |
| Cache | Redis (tùy chọn, dùng cho danh sách chi nhánh) |
| Xác thực, bảo mật | jsonwebtoken (JWT), bcrypt, crypto (AES-256-GCM) |
| Giao tiếp giữa service | REST qua axios; http-proxy-middleware tại Gateway |
| Giao diện | HTML, JavaScript thuần, Bootstrap, Bootstrap Icons |
| LLM | Qwen2.5-3B-Instruct kèm LoRA `qwen25-retail-unified-v3`, chạy cục bộ qua Ollama hoặc Python adapter; có thể cấu hình Gemini/OpenAI qua `LLM_PROVIDER` |
| Huấn luyện, thực nghiệm | Python, Kaggle Notebook |

## 6. Cài đặt và chạy

### 6.1. Yêu cầu

- Windows, PowerShell, Node.js và npm.
- MySQL 8.0, cổng mặc định 3306.
- Ollama với model `qwen25-retail-local` (bản GGUF của mô hình đã fine-tune, được cung cấp riêng, không nằm trong Git).
- Tùy chọn: Redis (cổng 6379); Python 3.11 và GPU NVIDIA nếu chạy Qwen adapter thay cho Ollama (xem [docs/RUN_LOCAL.md](docs/RUN_LOCAL.md)).

### 6.2. Clone mã nguồn

```powershell
git clone --branch Branch-Demo https://github.com/MinhVuong711/SMART-CHAIN-STORE-ASSISTANT-SYSTEM.git
Set-Location .\SMART-CHAIN-STORE-ASSISTANT-SYSTEM
```

### 6.3. Cài thư viện

`node_modules` của auth, product, order và customer-service đã có sẵn trong repository. Chỉ cần cài cho thư mục gốc (thư viện của `shared/`) và các package còn lại:

```powershell
foreach ($p in '.', 'store-service', 'analytics-service', 'ai-service', 'gateway-service', 'frontend') {
  npm ci --prefix $p
  if ($LASTEXITCODE -ne 0) { throw "npm ci failed for $p" }
}
```

### 6.4. Cấu hình môi trường

Tạo file `.env` cho từng service từ file mẫu `.env.example` (không ghi đè file đã có):

```powershell
Get-ChildItem -Recurse -Filter .env.example -Exclude node_modules | ForEach-Object {
  $target = $_.FullName -replace '\.env\.example$', '.env'
  if (-not (Test-Path -LiteralPath $target)) { Copy-Item -LiteralPath $_.FullName -Destination $target }
}
```

Sau đó điền giá trị thật cho máy của bạn:

- Thông tin kết nối MySQL (`DB_HOST`, `DB_USER`, `DB_PASSWORD`).
- `JWT_SECRET`, giống nhau ở mọi service.
- `DEFAULT_ADMIN_USERNAME` và `DEFAULT_ADMIN_PASSWORD` trong `auth-service/.env`. Auth Service tự tạo tài khoản Admin này ở lần khởi động đầu tiên nếu database chưa có Admin.

Các biến tùy chọn (có giá trị mặc định):

| Biến | Service | Ý nghĩa |
|---|---|---|
| `ORDER_APPROVAL_THRESHOLD` | order-service | Ngưỡng đơn ngoại lệ (VNĐ), mặc định `10000000` |
| `AUTH_SERVICE_URL`, `STORE_SERVICE_URL` | order-service | Địa chỉ Auth/Store Service, mặc định `http://127.0.0.1:3001` và `http://127.0.0.1:3005` |
| `APPROVAL_PIN_ENCRYPTION_KEY` | auth-service | Khóa mã hóa mã PIN; nếu bỏ trống được dẫn xuất từ `JWT_SECRET` |

Không commit file `.env`.

### 6.5. Tạo database

Các file trong `database/demo/` tạo năm database (`auth_db`, `store_db`, `product_db`, `customer_db`, `order_db`) cùng dữ liệu mẫu:

```powershell
Get-ChildItem .\database\demo\*.sql | ForEach-Object {
  cmd.exe /c "mysql.exe -u root -p < `"$($_.FullName)`""
}
```

Dữ liệu Online Retail II dùng trong thực nghiệm được nạp riêng bằng `node experiment/import-online-retail.js --file <đường dẫn CSV> --store-id <id>`. Với database đã có từ trước, chỉ áp dụng các file còn thiếu trong `database/migrations/`; luồng bán tại quầy và chốt ca cần `add_manager_approval_pin.sql` và `add_daily_shift_reports.sql` (chạy lại nhiều lần không lỗi).

### 6.6. Khởi động hệ thống

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\start-local-runtime.ps1
```

Script khởi động ngầm 9 service. Nếu cổng 8012 có Qwen adapter đang chạy, AI dùng adapter; nếu không, AI dùng Ollama. Log nằm trong `runtime-logs/`.

Mở **http://localhost:8080** và đăng nhập bằng tài khoản Admin đã cấu hình.

Kiểm tra nhanh các service (9 dòng đều trả `200` là ổn):

```powershell
3001,3002,3003,3004,3005,3006,3007,3000,8080 | ForEach-Object {
  try { "$($_): " + (Invoke-WebRequest "http://127.0.0.1:$($_)/health" -TimeoutSec 5 -UseBasicParsing).StatusCode }
  catch { "$($_): lỗi" }
}
```

Dừng hệ thống:

```powershell
.\scripts\stop-local-runtime.ps1
```

## 7. Cấu trúc thư mục

```text
├── frontend/             Giao diện web (HTML, JavaScript, Bootstrap)
├── gateway-service/      API Gateway: định tuyến, kiểm tra token và quyền
├── auth-service/         Đăng nhập, tài khoản, hồ sơ nhân viên, mã PIN duyệt
├── product-service/      Sản phẩm, danh mục, tồn kho
├── order-service/        Đơn hàng, duyệt ngoại lệ, báo cáo chốt ca, KPI, số liệu tổng hợp
├── customer-service/     Khách hàng
├── store-service/        Chi nhánh
├── analytics-service/    Thống kê doanh thu và chuỗi thời gian
├── ai-service/           Pipeline trợ lý AI, Qwen adapter, dữ liệu và script huấn luyện
├── shared/               Middleware xác thực và phạm vi chi nhánh dùng chung
├── database/
│   ├── demo/             Schema và dữ liệu mẫu cho 5 database
│   └── migrations/       Các thay đổi schema theo từng phiên bản
├── experiment/           Script, bộ dữ liệu và kết quả thực nghiệm (Chương 2)
├── scripts/              Script khởi động và dừng hệ thống
└── docs/                 Tài liệu chạy local, danh mục năng lực và kế hoạch kiểm thử AI
```

Mỗi service backend tổ chức theo cùng một khuôn: `index.js` (khởi động), `routes/` (khai báo API), `controllers/` (nhận và trả request), `services/` (xử lý nghiệp vụ), `db.js` (kết nối database), `tests/` (kiểm thử).

## 8. Kiểm thử

Chạy toàn bộ unit test và fixture test từ thư mục gốc (không cần bật service, database hay LLM):

```powershell
npm test                 # Node: gateway, 7 service và frontend
npm run test:python      # Python: Qwen adapter và script huấn luyện
```

Benchmark AI qua HTTP nằm trong `ai-service/tests/http/` và cần hệ thống đang chạy:

```powershell
node ai-service/tests/http/retailqa-http-runner.js
node ai-service/tests/http/retailqa-paraphrase-http-runner.js
node ai-service/tests/http/privacy-redteam-http-runner.js
```

Kết quả được ghi vào `experiment/results/`.

## 9. Thực nghiệm

Mô hình điều phối được đánh giá trên:

- **Online Retail II:** dữ liệu giao dịch bán lẻ thực tế, dùng làm dữ liệu đơn hàng và sản phẩm.
- **Mall Customer Segmentation:** dữ liệu khách hàng, dùng cho các truy vấn và phép biến đổi dữ liệu nhạy cảm.
- **RetailQA:** bộ câu hỏi nghiệp vụ tiếng Việt do nhóm xây dựng.

Bốn cấu hình được so sánh trong cùng điều kiện: RULE_ONLY, STATIC_HYBRID, ADAPTIVE_RULE_LLM và LLM_ONLY. Script và kết quả nằm trong `experiment/`. Thiết lập và phân tích chi tiết được trình bày ở Chương 2 của báo cáo.

## 10. Tài liệu liên quan

- [docs/RUN_LOCAL.md](docs/RUN_LOCAL.md): hướng dẫn chạy local chi tiết, gồm cài đặt Qwen adapter.
- [docs/AI_COVERAGE_STATUS.md](docs/AI_COVERAGE_STATUS.md): trạng thái năng lực và kết quả kiểm thử của trợ lý AI.
- [docs/AI_BUSINESS_CAPABILITY_CATALOG.md](docs/AI_BUSINESS_CAPABILITY_CATALOG.md): danh mục năng lực nghiệp vụ của trợ lý AI.
- [docs/AI_BUSINESS_CAPABILITY_TEST_PLAN.md](docs/AI_BUSINESS_CAPABILITY_TEST_PLAN.md): kế hoạch kiểm thử trợ lý AI.

## 11. Xử lý lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| Service báo `Cannot find module ...` | Chạy lại mục 6.3 (cài thư viện) cho package đó |
| Không kết nối được MySQL | Kiểm tra MySQL đang chạy, database đã tạo ở mục 6.5 và thông tin `DB_*` trong `.env` |
| Đăng nhập xong vẫn bị báo không có quyền | Kiểm tra `JWT_SECRET` giống nhau ở mọi service |
| Cổng đã bị chiếm | Kiểm tra tiến trình đang dùng cổng 3000–3007, 8080 hoặc 8012; script tự bỏ qua service đang chạy |
| Trợ lý AI không trả lời | Kiểm tra Ollama đang chạy và có model `qwen25-retail-local` (`ollama list`) |
| Màn Báo cáo chốt ca báo "Chưa cài đặt chức năng báo cáo chốt ca" | Chạy migration `database/migrations/add_daily_shift_reports.sql` rồi khởi động lại order-service |
| Thẻ mã PIN báo PIN được đặt trước khi có chức năng xem | Bấm **Đổi mã PIN** một lần để lưu bản mã hóa, sau đó xem được |
| Service gặp lỗi khác | Xem file log của service đó trong `runtime-logs/` (ví dụ `auth.err.log`) |
