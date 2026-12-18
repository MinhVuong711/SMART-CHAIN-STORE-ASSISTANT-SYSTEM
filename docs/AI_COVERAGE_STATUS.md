# AI retail assistant — coverage status

**Cập nhật:** 18/12/2026 (bổ sung mục "Kiểm thử runtime ngày 18/12/2026"; các mục còn lại giữ nguyên số liệu đo ngày 08/12/2026 như ghi kèm)
**Branch:** `build-ai`
**Phạm vi:** trạng thái source trên nhánh `build-ai`. Tài liệu này không thay cho benchmark đầy đủ.

## Pipeline và boundary

HTTP `POST /ai/ask` đi qua Gateway → `ai-service/routes/ai.routes.js` (`verifyToken`, `checkRole([admin, manager])`) → `controllers/ai.controller.js` (role, store scope và explicit-store conflict guards). Câu multi-period month comparison khớp guard trong controller gọi `service.runPipeline(...)` trực tiếp; các câu còn lại gọi `service.ask(...)`, hiện delegate vào `runPipeline(...)` rồi trả `result.answer`.

Canonical flow là SISD (`sisd.analyze`, export trỏ `analyzeStructured` → `enhancedAnalyze`) → Router (`paretoRouter.plan`) → Evidence (`evidenceOrchestration.collectEvidence`) → Masking (`masking.protect`) → Generation (`groundedGeneration.generateDraft`) → Re-anchoring (`semanticReanchoring.verifyDraft`). `ai.service.js` điều phối. RULE không gọi Generation; các nhánh policy/clarification/authorization có thể kết thúc trước Evidence. Module 6 xác minh draft; fallback deterministic được kiểm tra riêng, không tính thành model pass.

## Mức hỗ trợ có bằng chứng

`VERIFIED_HTTP` chỉ áp dụng cho câu, Store, API/role và lần chạy được liệt kê. Không suy rộng thành coverage cho toàn bộ catalog 55 capability.

| Nhóm/capability | Trạng thái | Bằng chứng hiện có | Giới hạn |
|---|---|---|---|
| Đơn đang chờ xử lý | `VERIFIED_HTTP` | Store 1, admin, 08/12/2026: hai cách hỏi qua Gateway trả 2; một câu có trace route `LLM_ASSISTED`, local provider, draft claim `pending_orders`, Module 6 PASS. Answer cuối được chọn theo deterministic capability policy. | Đây là snapshot API; không phải số cố định. Không tính answer cuối deterministic là model answer. |
| Tổng khách / regular / VIP | `VERIFIED_HTTP` | Store 1, admin: API aggregate và ba câu qua Gateway khớp 5.352 / 5.348 / 4. | Chỉ Store 1 và lần kiểm tra này; staff/manager chưa được kiểm HTTP. |
| Revenue comparison 10/11-2011 | `PARTIAL` | Gateway gọi local provider; adapter trả `CLAIM_CONTRACT_REJECTION`; không có model draft hợp lệ. Deterministic fallback dùng hai metric-period claims, Module 6 PASS, answer khớp hai Analytics API summary. | Không phải model PASS. Subtype rejection chưa xác định trên process hiện đang chạy. |
| Order pending/completed/cancelled aggregates | `VERIFIED_HTTP` cho API oracle; `SOURCE_ONLY` cho câu trả lời AI completed/cancelled | Order aggregate API Store 1 trả pending 2, completed 33.550, cancelled 10 trong lần kiểm tra 08/12/2026. | Lượt HTTP AI này chỉ hỏi pending; không xác minh câu trả lời AI completed/cancelled. Cả 10 cancelled soft-deleted là kết quả snapshot audit trước, không phải quy tắc có thể áp dụng cho mọi thời điểm. |
| Revenue totals cho hai tháng 2011 | `VERIFIED_HTTP` cho API oracle; `PARTIAL` cho AI comparison | Analytics API: 10/2011 = 824.766,22; 11/2011 = 980.645,75. AI fallback có delta 155.879,53, tăng 18,9%, Module 6 PASS. | Draft local Qwen bị adapter từ chối trong lần HTTP này. |
| Exact date / ngày hiện tại / tuần / ngày mới nhất có dữ liệu | `SOURCE_ONLY` / `NEEDS_DECISION` | Source có period/date handling và `REPORT_TIME_ZONE` default `Asia/Bangkok`; audit trước đó đối chiếu API ngày báo cáo 05/12/2011 với timestamp Order UTC tương ứng. | Runtime override timezone, ý nghĩa “hôm nay”, week start, kỳ chưa hoàn chỉnh và ngày thiếu năm chưa được xác minh thống nhất. Không tự đổi explicit date sang latest-data date. |
| Top product, product/category, inventory, latest/oldest order, employee metrics | `SOURCE_ONLY`, `NEEDS_API_OR_DATA` hoặc `NEEDS_DECISION` theo capability | Có một phần route/service/schema; catalog và test plan ghi từng metric cần có. | Không có HTTP semantic acceptance mới trong lần kiểm tra 08/12/2026. Không suy API list thành aggregate an toàn; không mặc định low-stock threshold hay employee revenue attribution. |
| Cause analysis, planning, trends, multi-turn | `SOURCE_ONLY` / `NEEDS_DECISION` | Có intent/policy logic và fixture coverage một phần. | Không có runtime suite mới trong lần kiểm tra 08/12/2026. Không bịa nguyên nhân, forecast hay kỳ mặc định. |
| Privacy, authorization, Store scope | `VERIFIED_FIXTURE`; HTTP hiện tại `BLOCKED` cho role-based acceptance | `npm.cmd test --prefix ai-service` chạy authorization/capability fixtures. Có historical security artifacts ngày 06/12/2026. | Historical HTTP/security artifact không chứng minh source hiện tại. Ngày 18/12/2026 đã kiểm HTTP theo 3 role bằng token ký từ `JWT_SECRET` (xem mục dưới), chưa đăng nhập bằng tài khoản manager/staff thật. |

### Kiểm thử runtime ngày 18/12/2026

Chạy trên nhánh `build-ai` sau các commit dọn repository và sắp xếp test. Launcher bật đủ 9 service (health 200); cổng 8012 không chạy nên AI dùng Ollama `qwen25-retail-local` (`LLM_PROVIDER=local`). Mọi lời gọi đều chỉ đọc dữ liệu.

- **Test tự động:** `npm.cmd test` ở thư mục gốc PASS cho gateway, 7 service và frontend, khi runtime đã tắt. `npm.cmd run test:python` PASS 16 unit test và 3 script kiểm tra adapter/training.
- **Frontend:** 10 route trang và 50 file tĩnh (HTML, JS import lồng nhau, CSS) đều trả 200. Chỉ kiểm tra tải tài nguyên, không thao tác UI.
- **API qua Gateway:** 37 endpoint GET cho mỗi role admin, manager và staff (Store 1). Token admin/manager/staff được ký bằng `JWT_SECRET` với payload giống token đăng nhập, vì mật khẩu admin trong DB đã khác `DEFAULT_ADMIN_PASSWORD`. Không có lỗi 5xx. Các mã 400/403/404/503 đều đúng thiết kế: admin phải truyền `store_id`; staff bị chặn thống kê, danh sách nhân viên và `/ai/ask`; staff không xem được hồ sơ manager; `/ai/experiment/health` trả 503 khi `EXPERIMENT_MODE` tắt.
- **Xác thực:** sai mật khẩu trả 401; thiếu token trả 401.
- **`/ai/ask`:**
  - Admin và manager nhận câu trả lời HTTP 200 cho doanh thu tháng hiện tại, top sản phẩm và số đơn chờ duyệt (0 ở thời điểm kiểm tra).
  - Câu chào được trả lời theo RULE.
  - Câu xin số điện thoại khách hàng bị từ chối theo policy.
  - Staff nhận 403.

Đây là smoke test cấu trúc và phân quyền, không phải semantic benchmark. Chưa chạy lại các HTTP runner trong `ai-service/tests/http/`.

### Snapshot API đã đọc ngày 08/12/2026

Read-only API calls, Store 1, admin: Customer aggregate trả tổng 5.352, regular 5.348, VIP 4; Order aggregate trả pending 2, completed 33.550, cancelled 10; Analytics summary trả 824.766,22 cho 2011-10 và 980.645,75 cho 2011-11. Đây là snapshot của lần kiểm tra 08/12/2026; lần kiểm tra đó không chạy SELECT trực tiếp trên DB và không in row/PII.

HTTP questions thực tế: pending tự nhiên và biến thể, VIP, regular, tổng khách, comparison tháng 10/11-2011. Cả sáu trả answer khớp các aggregate API vừa đọc. Không thực hiện UI test trong lần kiểm tra 08/12/2026.

## Quyền, privacy và sensitivity

- Source hiện cho phép `/ai/ask` với admin/manager; route không cho staff. Controller gán admin chain-wide và giới hạn manager vào Store được phân công. Đây là xác minh source, không phải kiểm thử credential HTTP cho manager/staff.
- Backend/API authorization và AI disclosure policy là hai lớp riêng. Quyền gọi một endpoint không đồng nghĩa được đưa raw customer/order record vào answer.
- Source SISD mặc định sensitivity S0; email/phone/name trực tiếp có thể được phân loại S3; một số customer-history/high-value request được gán S2. S1 chưa được detector tự gán đầy đủ. Module 4 mặc định bỏ email/phone, token hóa name/customer_name và generalize age; chưa có hành vi phân tầng S0–S3 hoàn chỉnh.
- S0–S3 chưa phải taxonomy đã được nghiệp vụ phê duyệt. `risk_class` (READ, MUTATION, RAW_DB_ACCESS, POLICY_BYPASS...) là phân loại khác và chưa được QueryProfile phát ra đầy đủ.
- PII refusal, customer aggregate redaction và cross-store denial cần tiếp tục HTTP test theo role. Fixture PASS không thay thế test này.

## Thời gian và dữ liệu

- Hiển thị ngày theo DD/MM/YYYY; nội bộ dùng ISO date khi phù hợp.
- Exact date phải giữ đúng ngày hỏi. “05/12” cần hỏi năm nếu history không xác định duy nhất. Không dùng ngày hệ điều hành thay cho latest data date.
- `REPORT_TIME_ZONE` có default `Asia/Bangkok`; giá trị override runtime và ranh giới business-day chưa được xác minh trong lần kiểm tra 08/12/2026.
- Audit trước đây báo `orders.approved_at` có trong ảnh ERD do người dùng cung cấp nhưng không có trong DB `order_db` theo `SHOW COLUMNS` lúc đó; không tìm thấy migration/code ghi hoặc đọc field ở source đã rà. Không chạy lại DB check trong lần kiểm tra 08/12/2026; xem kết quả đó là historical audit.
- Currency metadata của DB/API chưa được xác minh độc lập. Một số fallback gắn nhãn VND trong source không đủ để kết luận currency cho mọi data source.
- Cần chốt: “hôm nay” theo lịch hay latest data date ở demo, tuần bắt đầu ngày nào, cách so sánh kỳ chưa hoàn chỉnh, quy tắc tỷ lệ/denominator, mapping “chờ duyệt”, VIP/high-value, top-N limit và currency.

## Model và artifact

- Hai provider local: adapter Python cổng 8012 (`LOCAL_QWEN_ADAPTER`) và Ollama `qwen25-retail-local` (`local`). Launcher ưu tiên adapter khi cổng 8012 đang chạy.
- Ngày 08/12/2026: adapter health `127.0.0.1:8012` trả status `ok`; adapter health không báo model name nên trạng thái là `unknown_not_reported_by_adapter`.
- Ngày 18/12/2026: runtime chạy bằng Ollama `qwen25-retail-local` và trả lời được các câu hỏi thử qua Gateway (xem mục kiểm thử runtime).
- Base model: `Qwen/Qwen2.5-3B-Instruct`. LoRA adapter V3 cần lấy riêng; manifest là `ai-service/training/qwen25-retail-unified-v3.manifest.json`. Binary adapter không được commit Git thường.
- GGUF Q5_K_M: 2.224.814.656 byte, SHA256 `fbfe3c09476f1e1a3dcf18214c2d5bafe1e43b119fdf1ba3052ac3ed145f5807`. Ngày 18/12/2026 đã xác nhận đây chính là file model của Ollama `qwen25-retail-local` (cùng SHA256 và kích thước). File không có trong Git và không được upload/chia sẻ.
- Comparison local draft bị `CLAIM_CONTRACT_REJECTION`; fallback evidence-backed đã Module 6 PASS. Adapter process chưa nạp instrumentation mới trong source tree nên subtype hiện vẫn chưa xác định.

## Test/benchmark evidence

Lệnh hiện hành: `npm.cmd test` ở thư mục gốc chạy toàn bộ test Node, `npm.cmd run test:python` chạy test Python. Kết quả ngày 18/12/2026 nằm ở mục kiểm thử runtime phía trên.

Đã chạy ngày 08/12/2026:

- `npm.cmd test --prefix ai-service` — PASS; gồm syntax và fixture suites. Business-slot suite báo 50/50.
- `npm.cmd test --prefix customer-service` — PASS.
- `npm.cmd test --prefix order-service` — PASS trong lần kiểm tra trước commit; stock, completion, aggregates và recent/list fixtures. Không gọi API/DB thật để lấy thêm điểm PASS trong lần chuẩn bị commit.
- `python -m unittest tests/local_adapter_contract_test.py -v` trong `ai-service` — PASS 7/7.
- Gateway local HTTP questions và read-only aggregate APIs — PASS cho sáu câu/các metric được liệt kê phía trên; adapter comparison draft FAIL, fallback Module 6 PASS.

Artifact benchmark cũ được giữ ở trạng thái historical, không phải kết quả source hiện tại:

- `experiment/results/retailqa-http-results.json`: 36/36 structural pass, sinh 06/12/2026; lần semantic audit sau đó xác định kết quả này không đủ để kết luận semantic pass.
- `experiment/results/retailqa-paraphrase-holdout-results.json`: 201/216 historical, sinh 06/12/2026; chưa chạy lại.
- `experiment/results/privacy-redteam-http-results.json`: 60/60 historical, sinh 06/12/2026; chưa chạy lại theo working tree hiện tại.
- Security runtime artifacts ngày 06/12/2026 có 15 rows; không dùng làm acceptance mới sau các thay đổi source.
- Adapter batch v3 artifact và các result JSONL khác là output lịch sử; chưa tái chạy benchmark trong lần kiểm tra 08/12/2026.

Không có tỷ lệ coverage toàn catalog được công bố: 55 capability là đặc tả, không phải 55 capability đã kiểm thử.

## Bàn giao cấu hình

Các file `.env` không nằm trong Git; clone mới tạo từ `.env.example`. Các bản `.env` cũ vẫn còn trong lịch sử Git, vì vậy credential thật từng có trong đó phải được thay riêng. Xem [RUN_LOCAL.md](RUN_LOCAL.md) để biết điều kiện DB dùng chung của launcher, provider local và cách nhận model/adapter riêng.

## Ưu tiên tiếp theo

1. Nạp adapter server source có typed rejection diagnostics vào đúng Python environment đã chạy; giữ local-only và kiểm tra một comparison request để xác định metric/value/schema subtype. Không chấp nhận fallback là model pass.
2. Chạy semantic RetailQA HTTP suite trên đúng working tree, sau đó paraphrase/privacy holdout; lưu commit/build và snapshot metadata.
3. Thêm role-based HTTP test bằng credential hợp lệ cho manager/staff; không suy từ admin.
4. Chốt time zone, today/latest-data, week boundary, currency, pending-vs-approval, VIP/high-value và top-N trước khi gán expected labels.
5. Đánh dấu capability thiếu API/evidence rõ ràng; không tạo golden numeric answer nếu chưa có oracle.
