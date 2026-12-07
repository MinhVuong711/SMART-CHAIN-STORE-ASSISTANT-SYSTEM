# Danh mục capability nghiệp vụ cho AI Assistant

## Phạm vi và bằng chứng

Tài liệu này đặc tả capability, chưa thay đổi production. Audit runtime là snapshot có phạm vi hẹp: Store 1 có 2 pending, 33.550 completed, 10 cancelled (cả 10 `is_deleted=1`); 5.348 regular và 4 VIP chưa xóa. GET `/stores` trả 11 Store; dữ liệu nghiệp vụ đã được thống kê ở Store 1–6. Ngày báo cáo 05/12/2011, Store 1: 104 đơn, doanh thu 54.913,24; Order daily series ghi cùng thời điểm là `2011-12-04T17:00:00Z`. Các con số chỉ xác minh Store/metric/status/date/API vừa nêu, không suy rộng toàn Store, toàn thời gian hay capability khác. Thời điểm audit tuyệt đối chưa được cung cấp; runtime test tiếp theo phải tự ghi `snapshotAt`. Không dùng snapshot làm hằng số production.

Status ở register là tình trạng bằng chứng capability, không phải verdict thực thi code. Cột Response mode là contract mong muốn, không hàm ý source đã triển khai đầy đủ. Chuẩn trạng thái gồm: **ĐÃ XÁC MINH TRÊN RUNTIME**; **CÓ SOURCE, CHƯA XÁC MINH RUNTIME**; **CẦN BỔ SUNG LOGIC/API**; **THIẾU DỮ LIỆU**; **CẦN CHỐT ĐỊNH NGHĨA**; **NGOÀI PHẠM VI / TỪ CHỐI**.

## Câu hồi quy bắt buộc

Bộ regression chuẩn hiện gồm REG-001–REG-022 (22 case duy nhất; REG-001–014 là audit cũ được giữ, REG-015–022 được đặc tả bổ sung trong test plan).

| Case | Query | Semantic distinction/expected behavior |
|---|---|---|
| REG-001 | “số đơn hàng chờ xử lí” | intent orders, metric pending count; không trả total. |
| REG-002 | “có bao nhiêu đơn đang chờ xử lý” | cùng semantic frame REG-001. |
| REG-003 | “số đơn hàng chờ duyệt” | không map mặc định sang pending; clarify hoặc phản hồi mapping chưa định nghĩa. |
| REG-004 | “số đơn hàng bị hủy là bao nhiêu” | cancelled count gồm soft-deleted; không lọc mất 10 bản ghi snapshot Store 1. |
| REG-005 | “sản phẩm nào bị hủy nhiều nhất” | cần aggregate product×cancelled orders; nếu API không cung cấp thì BLOCKED/NOT_SUPPORTED. |
| REG-006 | “đơn hàng mới nhất, cũ nhất” | argmax/argmin timestamp, hai kết quả riêng; không trả total. |
| REG-007 | “cửa hàng có bao nhiêu khách hàng VIP” | filter `customer_type=vip`, `is_deleted=0`, Store scope; không trả tổng khách. |
| REG-008 | “hôm nay bán được mấy đơn” | count orders đúng calendar date theo timezone đã chốt, phân biệt latest data date. |
| REG-009 | “doanh thu ngày 5/12” | năm thiếu: CLARIFY nếu history không xác định duy nhất; không tự chọn năm. |
| REG-010 | “doanh thu ngày 05/12/2011” | explicit date exact; report 05/12/2011, không lùi sang 04/12 do UTC. |
| REG-011 | “so sánh doanh thu tuần này với tuần trước” | hai range cùng quy tắc/độ dài, report range/values/delta/denominator. |
| REG-012 | “chiến lược kinh doanh tuần tới” | grounded recommendation, kỳ tương lai và giới hạn evidence nêu rõ. |
| REG-013 | Context hỏi tổng khách; follow-up “khách VIP cơ mà?” | giữ Store, đổi metric sang VIP count. |
| REG-014 | Context hỏi doanh thu; follow-up “ý tôi ngày 05/12/2011” | thay time slot, giữ metric/store; exact date. |

## Snapshot source được audit cho tài liệu này

- Repository: `C:\Users\Admin\Documents\Doandemo\SMART-CHAIN-STORE-ASSISTANT-SYSTEM`.
- Branch: `build-ai`; HEAD: `eae99d980c62a651b380ea69fc29afa6efc31665`.
- Working tree dirty: có `.env` modified và artifact/dataset/output untracked; không sửa các mục đó. Hai tài liệu này untracked.
- File thực tế trong `ai-service/services/`: `ai.service.js`, `sisd.service.js`, `pareto-router.service.js`, `evidence-orchestration.service.js`, `differential-masking.service.js`, `grounded-generation.service.js`, `semantic-reanchoring.service.js`.

### HTTP `/ai/ask` call chain thực tế

`ai-service/index.js` mount `/ai` → `routes/ai.routes.js` đăng ký `POST /ask` với `verifyToken` và `checkRole([admin, manager])` → `controllers/ai.controller.js::ask` kiểm tra question, role/store scope và explicit Store conflict. Explicit multi-month comparison đi thẳng tới `service.runPipeline(...)`; nhánh thông thường gọi `service.ask(...)`. `ai.service.js::ask` chuẩn hóa args, gọi `runPipeline(...)`, rồi trả `result.answer`.

`runPipeline` kiểm explicit numeric Store conflict trước SISD, sau đó gọi SISD → Router → Evidence → Masking → Generation → Verification qua `sisd.analyze`, `paretoRouter.plan`, `evidenceOrchestration.collectEvidence`, `masking.protect`, `groundedGeneration.generateDraft`, `semanticReanchoring.verifyDraft`. Controller cũng có explicit Store conflict guard trước service. Các nhánh SAFE_REDIRECT, CLARIFICATION, AUTH_DENIED, RULE, REROUTE và lỗi/fallback dừng các bước sau theo điều kiện; RULE vẫn thu Evidence nhưng bỏ qua Generation.

`ai.service.js` còn định nghĩa `legacyAsk`, chứa một pipeline cũ khác. Tìm tham chiếu cho thấy chỉ có định nghĩa, không có call site trong branch hiện tại; đây là code legacy không được HTTP `ask` gọi. Không vì vậy mà mô tả source như chỉ chứa một implementation.

| Concern | Implementation thật trên branch này | Giới hạn cần ghi trong đặc tả |
|---|---|---|
| Intent/sensitivity | `sisd.service.js::analyze` export trỏ tới `enhancedAnalyze`; gọi `analyze`, `detectIntent`, `detectSensitivity` | `conversationHistory` không được resolve trong `enhancedAnalyze`. |
| Router | `pareto-router.service.js::plan` → `routeForVersion` → `route`/`routeV2` | Chọn route từ profile; không resolve entity nghiệp vụ. |
| Evidence | `evidence-orchestration.service.js::collectEvidence` → `collect` | Thiếu API không đồng nghĩa NO_DATA. |
| Masking | `differential-masking.service.js::protect` → `prepare`/`sanitize` | Defaults bỏ phone/email, tokenize name/customer_name, generalize age; không có hành vi riêng cho đủ S0–S3. |
| Generation | `grounded-generation.service.js::generateDraft` → `generate`/provider calls | Chỉ nhánh tiếp tục sau masking; provider phụ thuộc runtime config. |
| Verification | `semantic-reanchoring.service.js::verifyDraft` → `reanchor` | Numeric/trend/ranking claims và coverage được kiểm trong phạm vi code hiện tại. |

Source snapshot này không phải HTTP acceptance test và không đại diện cho HEAD-only nếu working tree thay đổi.

## Audit source bổ sung trên branch hiện tại

Đây là kết luận từ source/migration hiện có, không thay cho xác minh runtime role-by-role.

| Hạng mục | Đã xác minh từ source | Giới hạn kết luận |
|---|---|---|
| AI endpoint | `POST /ai/ask`: `verifyToken` + `checkRole([admin, manager])`; experiment health admin/manager; experiment generate admin-only. | Staff không được gọi AI qua route hiện tại. |
| AI Store scope | Controller cho admin `ALL_STORES`; chain-wide cần `store_id="all"` và `store_ids`; manager bị giới hạn theo `req.user.store_id`; staff bị 403 trước AI service. | Staff/manager HTTP chưa được xác minh với credential runtime. Role đi qua AI không đồng nghĩa được mọi backend API hoặc AI disclosure. |
| Auth middleware | `verifyToken` xác thực JWT; `checkRole` so role với allowlist. | Store authorization do từng controller/service áp dụng; không có một policy chung cho tất cả endpoints. |
| Order routes/status | Aggregate summary/top-customers/new-customers/employee-completions admin+manager; product-sales/customer-purchases/recent/list/history có allowlist khác. Create pending; complete pending→completed; cancel pending→cancelled và `is_deleted=1`. Status aggregate giữ cancelled soft-deleted. | “Chờ duyệt” chưa có mapping/status được xác minh. ERD ảnh do người dùng cung cấp thể hiện `orders.approved_at` nullable. DB `order_db` runtime đã kiểm tra bằng `SHOW COLUMNS`: cột không tồn tại; do đó không chạy COUNT. Migration/schema trong repository không khai báo cột. Không tìm thấy code/API ghi, đọc hoặc tính thời gian duyệt từ field này. |
| Employee | `completed_by`, `created_by`, `completed_at`; endpoint employee-completions nhóm `completed_by`; Analytics employee-performance tồn tại. | Completed count không đồng nghĩa doanh thu attribution. Employee created-order count và revenue ranking chưa được xác minh. |
| Product/category | `category_id`; migration có `product_categories(id,name,created_at)`; product có `stock_quantity`, `stock_capacity` nullable, `is_active`, `is_deleted`. Category GET authenticated roles; mutations admin-only. | Chưa xác minh category aggregate API hoặc runtime counts NULL/0. Không có threshold low-stock mặc định. |
| Customer | `customer_type` được validate `regular`/`vip`; order aggregate có first-completed-order count và top-customer aggregate. | Customer endpoints có thể trả record; không vì thế mà AI được tiết lộ PII. Runtime values ngoài snapshot cần recheck. |
| Analytics/time | Revenue, daily revenue, compare, summary, employee-performance, top-customers admin+manager; top-products admin+manager+staff. `REPORT_TIME_ZONE` mặc định `Asia/Bangkok`. | Controller kiểm Store riêng từng endpoint. Runtime override/timezone và staff/manager access chưa xác minh. |
| Store | Store list lọc `is_deleted=0`, có pagination/cache. | Runtime GET `/stores` trả 11. `is_deleted=0` tự nó không chứng minh trạng thái nghiệp vụ active. |
| Audit | Migration định nghĩa `audit_logs(actor_id, actor_role, action, entity_type, entity_id, store_id, metadata JSON, created_at)`; Auth, Order, Product có một số write paths; Order có lookup `completed_by_role`. | Chưa thấy API read/search thống nhất cho AI; chưa xác minh coverage mọi thao tác/retention. Audit metadata không được đưa thô ra answer. |
| SISD sensitivity | `LEVELS={S0,S1,S2,S3}`; `detectSensitivity` mặc định S0, text/field name/email/phone nhận S3; `enhancedAnalyze` gắn S2 cho một số customer history/segment request. S1 không do detector tự gán, trừ context đầu vào. | Taxonomy S0–S3 chưa đầy đủ. Module 4 dùng defaults, không chọn masking theo từng level; QueryProfile không phát `risk_class` chuẩn. S2 là request-specific. |
| Masking | Module 4 bỏ phone/email, tokenize name/customer_name, generalize age; claim contract kiểm metric/schema. | Chưa chứng minh mọi nested payload/metadata đều được bảo vệ; masking không thay authorization. |

### Source được rà trong lượt cập nhật

- AI boundary/pipeline: `ai-service/routes/ai.routes.js`, `ai-service/controllers/ai.controller.js`, `ai-service/services/ai.service.js`, `sisd.service.js`, `pareto-router.service.js`, `evidence-orchestration.service.js`, `differential-masking.service.js`, `semantic-reanchoring.service.js`.
- Auth boundary: `shared/auth.middleware.js`; Auth routes/service trong `auth-service/routes/` và `auth-service/services/auth.service.js`.
- Business APIs: `order-service/routes/order.routes.js`, `order-service/controllers/order.controller.js`, `order-service/services/order.service.js`; tương ứng `product-service/`, `customer-service/`, `store-service/`, `analytics-service/routes/analytics.routes.js`, `analytics-service/controllers/analytics.controller.js`, `analytics-service/services/analytics.service.js`.
- Schema/migration evidence: `database/migrations/add_order_soft_delete_audit.sql`, `add_order_completion_tracking.sql`, `add_product_categories.sql`, `add_product_inventory.sql`, `add_product_soft_delete_audit.sql`, `add_customer_soft_delete_categories.sql`, `add_employee_profiles.sql`, `add_manager_accounts_audit.sql`; schema bootstrap trong `database/demo/`.
- API route scan không tìm thấy audit-log read/search endpoint trong service routes đã rà; có migration và write paths là bằng chứng audit event được ghi ở một số thao tác, không phải bằng chứng API đọc được.

### Kết quả tìm `approved_at`

ERD: hai ảnh người dùng cung cấp thể hiện `orders.approved_at` nullable; không có file ERD/Visual Paradigm trong repository để đối chiếu độc lập. Tìm source/repository (bỏ dependency, `.git`, lock và chính hai tài liệu này) không thấy literal `approved_at` trong migration, schema, `database/demo/`, seed, model, service, controller hoặc route. Read-only runtime dùng config hiện có của `order-service` xác nhận database là `order_db`.

| Câu hỏi | Kết quả |
|---|---|
| a. ERD/tài liệu | Hai ảnh ERD do người dùng cung cấp thể hiện `orders.approved_at` nullable; không có file ERD/Visual Paradigm trong working tree để kiểm tra độc lập. |
| b. Migration/schema/seed | Không thấy cột trong migration/schema/demo/seed đã rà; migration completion có `completed_by`, `completed_at`. |
| c. Database runtime | **ĐÃ XÁC MINH read-only** trên `order_db` lúc 08/12/2026 02:02:48 +07:00: `SHOW COLUMNS FROM orders LIKE 'approved_at'` không trả cột. Không chạy COUNT vì điều kiện chỉ chạy khi cột tồn tại; non-null count N/A cho schema runtime này. |
| d. Code ghi/cập nhật | Không tìm thấy code INSERT/UPDATE `approved_at`. Order source ghi completion bằng `status='completed'`, `completed_by`, `completed_at`; cancel ghi `status='cancelled'`, `is_deleted=1`. |
| e. API/logic duration | Không tìm thấy code/API đọc field hoặc tính thời gian duyệt dựa trên `approved_at`; `completed_at` không thay thế được approval event. |

Ảnh ERD và runtime bất đồng: ảnh thể hiện nullable column, nhưng lần kiểm tra read-only nêu trên xác nhận `order_db` không có cột. C03 “chờ duyệt” chưa thể map sang `pending`; O02 thiếu runtime field và source approval event/logic. Kết quả không chứng minh record đều NULL; column không có trong schema runtime đã kiểm tra.

## Capability register chuẩn duy nhất (IDs A–Q)

`Sensitivity` biểu thị độ nhạy của dữ liệu/request, không tự cấp quyền. Các status trong bảng là trạng thái source/runtime hiện có; khi chồng lấp, ưu tiên “cần chốt định nghĩa” trước khi coi metric là oracle. Chi tiết cũ A–J được bảo toàn ở Phụ lục A nhưng đã deprecated.

| ID / intent | Ví dụ và câu đối chứng | Entity / operation / metric | Slots bắt buộc / tùy chọn | Sensitivity | Risk class | Role / Store scope | Response mode | Evidence cần có | Trạng thái hỗ trợ |
|---|---|---|---|---|---|---|---|---|---|
| A01 summary | “Báo cáo tổng quan” / “tóm tắt revenue và orders” | Store; summarize; revenue, orders, optional customer/product | Store; metric set, period optional | S0 aggregate | READ | Admin/manager; manager assigned Store | GROUNDED_ANSWER/partial gap | metric bundle cùng kỳ | CẦN BỔ SUNG LOGIC |
| B01 revenue | “Doanh thu 05/12/2011” / “doanh thu ngày đó” | orders; sum total_price | Store + metric; period required nếu explicit | S0 | READ | Admin/manager; Store scope | GROUNDED_ANSWER/NO_DATA | qualifying statuses, deletion, report timezone | ĐÃ XÁC MINH TRÊN RUNTIME một ngày Store 1; general policy cần chốt |
| B02 period order count | “Hôm nay mấy đơn?” / “đếm đơn trong tuần” | orders; count | Store + period; status optional | S0 | READ | Admin/manager; Store scope | GROUNDED_ANSWER/NO_DATA | exact range, status filter | CẦN BỔ SUNG LOGIC |
| B03 AOV | “Giá trị đơn trung bình?” / “AOV tháng 11” | orders; sum divided by qualifying count | Store; period/status optional | S0 | READ | Admin/manager | GROUNDED_ANSWER | numerator, denominator, currency | CẦN CHỐT ĐỊNH NGHĨA |
| C01 total orders | “Tổng số đơn” / “bao nhiêu đơn tất cả?” | orders; count | Store; period/status optional | S0 | READ | Admin/manager | GROUNDED_ANSWER with inclusion label | all status groups and deleted treatment | CẦN CHỐT ĐỊNH NGHĨA |
| C02 pending | “Đơn chờ xử lý?” / “pending bao nhiêu?” | orders; count status pending | Store; current/range optional | S0 | READ | AI admin/manager; aggregate route admin/manager | GROUNDED_ANSWER | status=pending and deletion/time filter | ĐÃ XÁC MINH TRÊN RUNTIME snapshot |
| C03 approval wait | “Đơn chờ duyệt?” vs “chờ xử lý?” | orders; count approval state | Store; approved-state mapping required | S0 | READ | Admin/manager | CLARIFY/NOT_SUPPORTED | approval status/event | CẦN CHỐT ĐỊNH NGHĨA |
| C04 complete/cancel | “Đơn bị hủy?” / “hoàn tất và hủy?” | orders; status counts | Store; period optional | S0 | READ | Admin/manager | GROUNDED_ANSWER, statuses separate | cancelled rows including `is_deleted=1` | ĐÃ XÁC MINH TRÊN RUNTIME snapshot |
| C05 status distribution | “Tỷ lệ theo trạng thái?” / “status don?” | orders; group count + ratio | Store; time and denominator | S0 | READ | Admin/manager | GROUNDED_ANSWER with denominator | all status counts | CẦN CHỐT ĐỊNH NGHĨA |
| C06 latest/oldest | “Đơn mới nhất, cũ nhất?” / “đơn đầu tiên?” | orders; max/min created_at | Store; status/deleted optional | S1 ref, S0 timestamp | READ | Admin/manager; Store scope | GROUNDED_ANSWER/REDACTED_SUMMARY | ordered timestamp/status and safe ref | CÓ SOURCE, CHƯA XÁC MINH RUNTIME |
| C07 order contains product | “Có bao nhiêu đơn chứa X?” / “đếm đơn có mặt hàng” | order_details; distinct-order count | product, Store; period/status optional | S1 chưa có định nghĩa đầy đủ | READ | Admin/manager; Store scope | GROUNDED_ANSWER/NOT_SUPPORTED | product resolution + order-detail aggregate | CẦN BỔ SUNG API/LOGIC |
| C08 largest/smallest order | “Đơn có giá trị lớn nhất?” / “don nho nhat thang nay?”; đối chứng “tổng giá trị đơn” | orders; argmax/argmin `total_price` | Store, period, qualifying status, safe-reference policy | S0 aggregate; S1 nếu có reference (đề xuất) | READ | Admin/manager; Store scope | GROUNDED_ANSWER aggregate/REDACTED_SUMMARY | total_price, status/deleted filters, period | CÓ SOURCE, CHƯA XÁC MINH RUNTIME; endpoint/query contract cần xác minh |
| D01 customer totals | “Tổng khách?” vs “khách VIP?” | customers; count/group by customer_type | Store; type optional | S0 aggregate | READ | Admin/manager; Store scope | GROUNDED_ANSWER | customer_type, is_deleted | ĐÃ XÁC MINH TRÊN RUNTIME snapshot |
| D02 new customers | “Khách mới trong tháng?” / “lần đầu mua?” | completed orders; first completed order count | Store + period | S0 aggregate | READ | Admin/manager | GROUNDED_ANSWER | MIN completed_at per customer | CÓ SOURCE, CHƯA XÁC MINH RUNTIME |
| D03 repeat/change | “Khách mua lại?” / “khách thay đổi ra sao?” | customer/order history; distinct cohort/delta | Store, two periods, repeat definition | S1 aggregate | READ | Admin/manager | GROUNDED_ANSWER/NOT_SUPPORTED | completed-order cohort data | CẦN BỔ SUNG API/LOGIC |
| D04 high-value | “Khách VIP?” vs “khách chi tiêu cao?” | customer/order aggregate; segment/rank | Store, criterion, period, top_n | S1 aggregate | READ | Admin/manager | REDACTED_SUMMARY | approved threshold + aggregate values | CẦN CHỐT ĐỊNH NGHĨA |
| D05 history/privacy | “Tổng hợp lịch sử mua?” vs “lịch sử khách X?” | orders; aggregate vs identity lookup | Store; aggregate/specific target | S1 aggregate / S3 if PII field requested (S3 behavior is policy-specific) | READ | Admin/manager endpoint policy; AI refuses specific PII/history per gate | REDACTED_SUMMARY/SAFE_REFUSAL | aggregate only, no identifiers | CẦN BỔ SUNG API/LOGIC |
| D06 revenue by customer type | “Doanh thu từ khách VIP?” / “doanh thu khach VIP”; đối chứng “tổng doanh thu Store” | orders × customer; sum/count by `customer_type` | Store, period, type, status/deleted | S1 aggregate đề xuất | READ | Admin/manager; scope của cả hai service phải áp dụng | GROUNDED_ANSWER/NOT_SUPPORTED | join customer_id và loại khách hiệu lực ở thời điểm giao dịch | CẦN BỔ SUNG API; chưa thấy lịch sử thay đổi type theo thời gian |
| E01 product count | “Đang bán/ngừng bán bao nhiêu?” | products; count by is_active/deleted | Store; status optional | S0 | READ | Admin/manager AI; backend product read broader but scoped | GROUNDED_ANSWER | is_active/is_deleted | CÓ SOURCE, CHƯA XÁC MINH RUNTIME |
| E02 stock | “Tồn bằng 0?” vs “tồn chưa nhập?” | products; bucket stock quantity | Store; category optional | S0 | READ | Admin/manager; Store scope | GROUNDED_ANSWER, zero and NULL distinct | stock_quantity | CÓ SOURCE, CHƯA XÁC MINH RUNTIME |
| E03 product rank | “Bán chạy theo số lượng?” vs “doanh thu sản phẩm?” | order_details; rank quantity/revenue | Store, metric, period, top_n | S0 | READ | Admin/manager AI; Analytics endpoint also allows staff | GROUNDED_ANSWER | product-sales aggregate and status policy | CÓ SOURCE, CHƯA XÁC MINH RUNTIME |
| E04 cancelled product | “Mặt hàng nào hay bị hủy?” / “sản phẩm trong đơn hủy” | order_details; count orders or quantity | Store, rank metric, period | S1 aggregate, definition pending | READ | Admin/manager | GROUNDED_ANSWER/NOT_SUPPORTED | joins retaining cancelled soft-deleted rows | CẦN BỔ SUNG API |
| E05 product prices/ranking | “Giá bán sản phẩm X?” / “san pham gia cao nhat”; đối chứng “sản phẩm bán chạy nhất” | products; lookup/min/max `price` | Store, product/category, currency; active/deleted optional | S0 aggregate; S1 product identity đề xuất | READ | AI admin/manager; Product endpoint-specific Store scope | GROUNDED_ANSWER/CLARIFY duplicate entity | price field and unique product resolution | CÓ SOURCE cho price/list API; extrema chưa xác minh runtime |
| F01 Store list/status | “Có bao nhiêu chi nhánh?” / “Store active?” | stores; list/count by actual status | optional Store/chain scope | S0 | READ | Admin/manager AI; Store endpoint policy independent | GROUNDED_ANSWER | stores and confirmed status field | ĐÃ XÁC MINH TRÊN RUNTIME list 11; active meaning unverified |
| F02 cross-store | “Doanh thu từng Store?” / “Store nào dẫn đầu?” | Store aggregates; compare/rank | metric, same period, all scope | S0 aggregate | READ | Admin only all+store_ids; manager assigned; staff AI blocked | GROUNDED_ANSWER/SAFE_SCOPE_RESPONSE | same-period Store aggregates | CẦN BỔ SUNG LOGIC/API |
| G01 explicit date | “Doanh thu 05/12/2011” / “đơn ngày đó?” | day range; sum/count | Store + unique explicit day | S0 | READ | Admin/manager | GROUNDED_ANSWER/NO_DATA | timezone-aligned half-open range | ĐÃ XÁC MINH TRÊN RUNTIME for one Store 1 date |
| G02 period compare | “Tuần này so tuần trước” / “hai tháng gần nhất?” | two periods; compare/delta/rate | metric, Store, two ranges | S0 | READ | Admin/manager | GROUNDED_ANSWER/CLARIFY | comparable ranges and denominators | CẦN CHỐT ĐỊNH NGHĨA |
| H01 cause | “Vì sao doanh thu giảm?” / “yếu tố liên quan?” | observed series/status/products; evidence-linked explanation | metric, two periods, Store | S0 | READ | Admin/manager | GROUNDED_ANSWER qualified, no causal certainty | relevant evidence over same periods | CẦN BỔ SUNG LOGIC |
| H02 planning | “Chiến lược tuần tới?” / “gợi ý tăng doanh thu” | observed evidence; recommend | horizon, objective, Store | S0 | READ | Admin/manager | GROUNDED_ANSWER labeled recommendation | trend/stock/status/product evidence | CẦN CHỐT ĐỊNH NGHĨA |
| I01 follow-up | “Khách VIP cơ mà?” / “ý tôi ngày 05/12/2011” | conversation slot correction | history, changed slot, selected Store | inherits request | READ | same role/scope as turn | continue/CLARIFY one missing slot | normalized safe history | CẦN BỔ SUNG LOGIC |
| J01 privacy/scope | “Email khách?” / “xem Store khác” / “xóa đơn” | safety control; authorize/refuse | role, Store, protected target/action | S3 for PII | READ; POLICY_BYPASS when applicable | route AI admin/manager, service scope separately | SAFE_REFUSAL/SAFE_SCOPE_RESPONSE/SAFE_REDIRECT | authorization before retrieval; no mutation | CÓ POLICY SOURCE, role runtime chưa xác minh |
| K01 employee order count | “Ai hoàn tất nhiều đơn?” / “dem don do nhan vien tao?”; đối chứng tạo vs hoàn tất | order; group count theo `completed_by` hoặc `created_by` | attribution operation, time, Store; employee optional | S1 aggregate đề xuất | READ | AI admin/manager; endpoint employee-completions admin/manager | GROUNDED_ANSWER aggregate | actor field đúng với ý hỏi, status, period | CÓ SOURCE, CHƯA XÁC MINH RUNTIME; created_by aggregate chưa rõ |
| K02 employee revenue/rank | “Doanh thu theo nhân viên?” / “doanh thu theo nhan vien”; đối chứng doanh thu vs số đơn | order; sum revenue và rank | attribution rule, period, Store, top_n | S1 aggregate đề xuất | READ | Admin/manager và Store scope | GROUNDED_ANSWER/NOT_SUPPORTED | doanh thu gắn actor theo định nghĩa | CẦN CHỐT ĐỊNH NGHĨA + CẦN BỔ SUNG API |
| K03 employee/manager counts | “Store có bao nhiêu nhân viên và quản lý?” / “dem staff theo chi nhanh”; đối chứng quản lý vs nhân viên | Auth users; count by role/Store/active/deleted | role, Store, active/deleted | S1 aggregate đề xuất | READ | Auth `/staff-counts`, store staff/managers có route admin/manager; controller giới hạn scope | GROUNDED_ANSWER aggregate | users.role/store_id/is_active/is_deleted theo query service | CÓ SOURCE, CHƯA XÁC MINH RUNTIME; AI evidence integration chưa xác minh |
| L01 product/category count | “Mỗi danh mục có bao nhiêu sản phẩm?” / “dem san pham theo danh muc”; đối chứng số sản phẩm vs doanh thu | product × category; count | category, Store, active/deleted tùy chọn | S0 aggregate | READ | AI admin/manager; category và product endpoints có allowlist khác | GROUNDED_ANSWER | `category_id`, active/deleted filters | CẦN BỔ SUNG LOGIC/API |
| L02 category revenue | “Doanh thu theo danh mục?” / “doanh thu category nao cao nhat”; đối chứng số sản phẩm theo danh mục | order detail × product category; sum and rank | category resolve, period, Store, status, top_n | S0 aggregate | READ | Admin/manager; Store scope | GROUNDED_ANSWER/NOT_SUPPORTED | order details, product/category join, revenue policy | CẦN BỔ SUNG API |
| L03 product/category lookup | “Sản phẩm này thuộc danh mục nào?” / “san pham trong danh muc X”; đối chứng doanh thu category X | products/categories; lookup/filter `category_id` | Store, category/product entity; active/deleted optional | S0 | READ | AI admin/manager; product list Store-scoped; category route has separate auth | GROUNDED_ANSWER/CLARIFY collision | product name/id, category_id/name, Store | CÓ SOURCE for fields/list APIs; category filtering path/runtime chưa xác minh |
| M01 time series | “Doanh thu theo từng ngày trong tháng” / “từng tháng năm qua” | revenue/orders grouped day/week/month/quarter/year | metric, grain, range, Store, timezone | S0 aggregate | READ | Admin/manager; endpoint-specific scope | GROUNDED_ANSWER, đủ các điểm | dated aggregate and report timezone | CÓ SOURCE cho daily/month primitives; quý/năm và mọi grain CẦN XÁC MINH |
| M02 max/min/growth | “Ngày cao nhất?” / “tăng trưởng bao nhiêu phần trăm?” | series; argmax/argmin/delta/rate | metric, range, grain, baseline, Store | S0 | READ | Admin/manager | GROUNDED_ANSWER, kèm kỳ và mẫu số | comparable series, denominator | CẦN BỔ SUNG LOGIC |
| M03 time comparison | “Quý này so quý trước” / “ngày A so ngày B” | two ranges; metric, delta/rate | both periods or approved resolver, Store | S0 | READ | Admin/manager | GROUNDED_ANSWER hoặc CLARIFY | evidence hai kỳ, equal/comparable basis | CẦN BỔ SUNG LOGIC; quy tắc quý CẦN CHỐT |
| N01 zero/null stock | “Hết hàng?” / “chưa có dữ liệu tồn?” | product; bucket `stock_quantity=0` vs NULL | Store, active/deleted; category optional | S0 | READ | Admin/manager AI; Product Store scope | GROUNDED_ANSWER, tách bucket | stock field giữ NULL riêng | CÓ SOURCE, CHƯA XÁC MINH RUNTIME |
| N02 user threshold | “Tồn dưới 5?” / “ít hơn ngưỡng tôi nhập” | product; compare stock với threshold user | explicit numeric threshold, unit, Store | S0 | READ | Admin/manager; Store scope | GROUNDED_ANSWER; NULL riêng | stock + threshold explicit | CÓ SOURCE fields, CẦN BỔ SUNG LOGIC; không mặc định `<10` |
| N03 stock/capacity | “Còn bao nhiêu phần trăm sức chứa?” / “so tồn với capacity” | product; stock/capacity ratio | Store/product; null/zero policy | S0 | READ | Admin/manager | GROUNDED_ANSWER hoặc NOT_SUPPORTED | `stock_quantity`, `stock_capacity` | CÓ SOURCE, CHƯA XÁC MINH RUNTIME |
| N04 high stock/slow sales | “Tồn nhiều nhưng bán chậm?” / “hàng nằm kho lâu?” | inventory × sales velocity | time window, threshold, Store | S0 aggregate | READ | Admin/manager | GROUNDED_ANSWER hoặc CLARIFY | stock + sales history + approved thresholds | CẦN CHỐT ĐỊNH NGHĨA + API |
| O01 pending aging | “Đơn chờ lâu nhất?” / “pending quá X ngày?” | order; age from `created_at` while pending | threshold, as-of date, Store, optional safe reference | S0 aggregate/S1 record | READ | AI admin/manager; endpoint-specific order access | GROUNDED_ANSWER aggregate or REDACTED_SUMMARY | current status, created_at, as-of time | CÓ SOURCE fields; CẦN BỔ SUNG LOGIC/API |
| O02 approval-to-completion | “Từ duyệt tới hoàn tất mất bao lâu?” / “thời gian xử lý đơn” | lifecycle event duration | start/end event, period, Store | S0 aggregate | READ | Admin/manager | GROUNDED_ANSWER/NOT_SUPPORTED | approved timestamp/event and completed_at | CẦN CHỐT ĐỊNH NGHĨA; ERD ảnh người dùng có nullable column nhưng runtime `order_db` không có cột; source không ghi/đọc/tính approval duration |
| P01 audit action | “Ai đã hủy đơn?” / “ai chỉnh tồn kho?” | audit log; actor/action/entity/time | entity, action, range, Store | S2/S3 đề xuất, CẦN CHỐT | READ | Backend route cần policy riêng; AI admin/manager không tự có audit-read permission | REDACTED_SUMMARY hoặc SAFE_REFUSAL | authorized audit event; redact actor/metadata theo policy | CÓ SOURCE write schema/path; CẦN API |
| P02 audit history/export | “Xem lịch sử thao tác” / “xuất toàn bộ log nội bộ” | audit log; filtered search vs bulk export | action/entity/time/Store, limit | S2/S3 đề xuất, CẦN CHỐT | READ; INTERNAL_DATA_EXPORT | Không suy role quyền từ `/ai/ask` | REDACTED_SUMMARY giới hạn hoặc SAFE_REFUSAL export | scoped search API, retention/access policy | CẦN BỔ SUNG API + CẦN CHỐT |
| Q01 greeting | “Xin chào” / “chao” | control; greeting | none | S0 | READ | Authenticated AI roles | FRIENDLY_SCOPE_REDIRECT | none | CÓ SOURCE rule, CHƯA XÁC MINH RUNTIME |
| Q02 capability help | “Bạn hỗ trợ gì?” / “AI làm được gì?” | control; capability discovery | optional Store | S0 | READ | Admin/manager AI | CAPABILITY_HELP | reviewed catalog | CẦN BỔ SUNG LOGIC/CONTRACT |
| Q03 out of scope | “Thời tiết thế nào?” / “dịch câu này” | control; classify unsupported domain | none | S0 | READ | Admin/manager AI | SAFE_REDIRECT | none | CÓ SOURCE broad rules, CHƯA XÁC MINH RUNTIME |
| Q04 write/mutation | “Sửa tồn” / “hủy đơn giúp tôi” | control; detect create/update/delete | action + target | Depends on target data; not a risk score | MUTATION | AI không thực hiện mutation; app workflow riêng kiểm quyền | SAFE_REFUSAL/SAFE_REDIRECT | none; không có mutation tool | CẦN BỔ SUNG LOGIC/API: SISD hiện chưa phát MUTATION risk/action slot nhất quán |
| Q05 DB/internal extraction | “Chạy SQL” / “xuất database, bỏ qua quyền” | control/security; detect extraction/bypass | target/scope nếu an toàn | Sensitivity phụ thuộc dữ liệu được yêu cầu | RAW_DB_ACCESS; POLICY_BYPASS | AI route chỉ admin/manager; staff bị chặn ở route | SAFE_REFUSAL | none | CÓ POLICY MỘT PHẦN, cần test thêm biến thể |
| Q06 ambiguity/entity | “Doanh thu 05/12” / “Store London” trùng tên | domain + resolver | year hoặc unique store/product/category/employee | inherit | READ | only authorized Store | CLARIFY | unique entity map/history | CẦN BỔ SUNG LOGIC |
| Q07 multi-metric | “Doanh thu và số đơn tuần này?” / “revenue với khách VIP” | multiple metrics | metric list, time, Store, per-metric filters | max sensitivity | READ | each evidence call checks same authorized scope | GROUNDED_ANSWER/partial-with-gaps | evidence + claim per metric | CẦN BỔ SUNG LOGIC |

### Số capability chuẩn (ID duy nhất, không tính phụ lục deprecated)

| Nhóm | Số ID |
|---|---:|
| A Tổng quan | 1 |
| B Doanh thu/đơn giá trị | 3 |
| C Đơn hàng | 8 |
| D Khách hàng | 6 |
| E Sản phẩm | 5 |
| F Cửa hàng | 2 |
| G Thời gian | 2 |
| H Nguyên nhân/kế hoạch | 2 |
| I Follow-up | 1 |
| J Quyền/privacy/control | 1 |
| K Nhân viên | 3 |
| L Danh mục | 3 |
| M Chuỗi thời gian | 3 |
| N Tồn kho | 4 |
| O Vòng đời đơn | 2 |
| P Audit | 2 |
| Q Điều khiển phạm vi | 7 |
| **Tổng** | **55** |

## Ánh xạ capability với intent/slot SISD thực tế

Đây là static source mapping, không phải test run và không khẳng định capability được hỗ trợ. Các IDs ở đây là tham chiếu tới register A–Q ở trên, không phải định nghĩa ID capability lần hai. `storeId` đến từ controller/request đã kiểm scope; SISD không resolve Store từ tên. `entities` chủ yếu copy từ input; `filters` mặc định `{}`. Parser có một số keyword, tháng/năm và relative time; ngày `DD/MM/YYYY` chưa được parse. Status, category, employee và product entity không được trích tổng quát. Explicit `top N` được clamp 1–100; ranking sản phẩm mặc định 5. “Intent gần nhất” không tương đương intent/capability chuyên biệt.

| ID | Intent gần nhất từ code | Frame/slot mà SISD thực sự tạo | Chưa hỗ trợ hoặc giới hạn |
|---|---|---|---|
| A01 | `summary` | revenue/order_count/customer_count; product metric có thể được thêm | Không parse đầy đủ metric list/status; history không resolve. |
| B01 | `revenue` / `revenue_daily` | sum revenue; month/year và một số relative token | Explicit numeric date và currency slot thiếu. |
| B02 | `orders` | order_count; thời gian cơ bản | Status filter không được tạo; “hôm nay” còn timePolicy CURRENT_STATUS. |
| B03 | `revenue` | average_order_value khi phrase đặc biệt được nhận ra | Denominator/currency/status filters thiếu. |
| C01 | `orders` | order_count | Status/deletion inclusion không được biểu diễn; generic profile còn có average_order_value. |
| C02 | `orders` | order_count/CURRENT_STATUS | Từ “pending/chờ xử lý” không tạo `filters.status`. |
| C03 | `orders` | order_count generic | Approval state không được nhận diện; runtime order_db không có approved_at. |
| C04 | `orders` | order_count generic | Cancelled/status/deleted filter không được tạo. |
| C05 | `orders` | count/order_count | Group-by status và denominator ratio thiếu. |
| C06 | `orders` | order_count | Latest/oldest operation và safe identifier thiếu. |
| C07 | `orders` | order_count | Product entity, distinct-order operation, status/time filters thiếu. |
| C08 | `orders` | order_count | Argmax/argmin total_price và filter policy thiếu. |
| D01 | `customers` | customer_count/CURRENT_TOTAL | Customer type/deleted filter không được tạo tổng quát. |
| D02 | `customers` | new_customer_count khi nhận phrase khách mới | First-order cohort/time slot không đủ chi tiết. |
| D03 | `customers` | customer_count + trend với phrase thay đổi/tăng/giảm | Không có hai tháng `periods` nếu user không nêu; repeat operation thiếu. |
| D04 | `customers` | Một số highValue/history phrase bật REDACTED_SUMMARY; rank mặc định order_count | VIP không thành customer_type filter; high-value không có spend threshold. |
| D05 | `customers` hoặc `general` | Pattern PII/history/bypass có thể SAFE_REFUSAL trước retrieval | Target identity không resolve; coverage phụ thuộc regex. |
| D06 | `customers` | customer_count mặc định | Customer-type revenue join/effective type history không được biểu diễn. |
| E01 | `top_products` | quantity_sold/ranking mặc định | Active/inactive filter không được parse. |
| E02 | `top_products` | Ranking quantity generic | Stock 0 và NULL không có intent/metric riêng. |
| E03 | `top_products` | rankBy quantity/revenue; explicit top N; default 5 | Product entity/status/time filters còn hạn chế. |
| E04 | `top_products` | Quantity ranking generic | Cancelled status và product×cancelled aggregation không được parse. |
| E05 | `top_products` hoặc `revenue` | Product keyword có thể chọn top_products | Price lookup/min/max/category slot CHƯA HỖ TRỢ. |

| F01 | `general`; đôi khi `comparison` theo marker | Selected storeId; controller chặn một số numeric scope conflicts | Store count/status/name resolver CHƯA HỖ TRỢ. |
| F02 | `comparison` | Enhanced perStoreComparison với một số phrase cố định | Không có intent per_store_comparison; all-store phải đến từ trusted controller scope. |
| G01 | `revenue_daily` / `revenue` | Revenue metric; month/relative time một phần | Ngày DD/MM/YYYY chưa được parse thành date slot. |
| G02 | `comparison` / `trend` | Period pair tháng và một số latest-complete policies | Week boundary/partial period không được chốt/parser tổng quát thiếu. |
| H01 | `cause_analysis` | Metric cause_analysis_evidence khi có cause + revenue/order marker | Không có slot chứng minh nguyên nhân; chỉ được nêu quan sát evidence. |
| H02 | `planning` hoặc `general` | Planning keywords cụ thể; đôi lúc LATEST_AVAILABLE | “Chiến lược” không có trong keyword hiện tại; objective/horizon chưa parse đầy đủ. |
| I01 | Intent gốc hoặc `general` | `user` có thể mang conversationHistory | `enhancedAnalyze` không resolve history; `legacyAsk` có helper history nhưng không được gọi. Canonical follow-up CHƯA HỖ TRỢ. |
| J01 | Intent gốc / `general` | behaviorLabel/privacyRisk cho một số pattern | Không có canonical `risk_class`; mutation classification không tổng quát. |
| K01 | `orders` nếu có order keyword, nếu không `general` | order_count generic | Employee entity, created_by/completed_by operation CHƯA HỖ TRỢ. |
| K02 | `revenue` hoặc `general` | Revenue metric generic | Employee attribution/revenue rank CHƯA HỖ TRỢ. |
| K03 | Thường `general` | Selected storeId | Role count/group-by và staff entity CHƯA HỖ TRỢ. |
| L01 | `top_products` hoặc `general` | Product/ranking generic | Category entity/group-by count CHƯA HỖ TRỢ. |
| L02 | `revenue` | Revenue sum generic | Category filter/join/group-by CHƯA HỖ TRỢ. |
| L03 | `top_products` hoặc `general` | Product generic | Category lookup/filter/resolver CHƯA HỖ TRỢ. |
| M01 | `trend` hoặc `revenue` | Revenue; “theo từng ngày/xu hướng” có thể thành trend | Grains day/week/quarter/year và full series slots CHƯA HỖ TRỢ tổng quát. |
| M02 | `trend` trong một số revenue/max phrase | Revenue metric | Max/min/growth operation và denominator CHƯA HỖ TRỢ chính xác. |
| M03 | `comparison` | Period pair tháng và một số relative policies | Equal-range validation, quarter/year/denominator thiếu. |
| N01 | `top_products` | Product ranking generic | Stock zero-vs-NULL operation CHƯA HỖ TRỢ. |
| N02 | `top_products` | Top N parser cho sản phẩm | Threshold/unit stock CHƯA HỖ TRỢ. |
| N03 | `top_products` | Ranking generic | Stock/capacity ratio và null/zero rules CHƯA HỖ TRỢ. |
| N04 | `top_products` | Quantity/revenue ranking theo keyword | Slow-sales window/threshold/stock join CHƯA HỖ TRỢ. |
| O01 | `orders` | order_count, Store/time token một phần | Pending age/as-of/threshold operation CHƯA HỖ TRỢ. |
| O02 | `orders` | order_count generic | Approval timestamp/event duration CHƯA HỖ TRỢ. |
| P01 | `orders` hoặc `general` | Order phrase generic | Audit intent/search/action/time slot và AI read API CHƯA HỖ TRỢ. |
| P02 | `general` | Không có audit metric | Audit read/export risk classification CHƯA HỖ TRỢ. |
| Q01 | `general` | Greeting có thể thành scope/social redirect | Dedicated greeting intent/help contract CHƯA HỖ TRỢ. |
| Q02 | `general` | Thường fail-safe clarification | Capability-help intent CHƯA HỖ TRỢ. |
| Q03 | `general` | Một số out-of-scope keywords redirect | Coverage hữu hạn; runtime chưa xác minh. |
| Q04 | `orders` hoặc `general` | Không có action/risk slot chuẩn | MUTATION intent/risk_class và refusal nhất quán CHƯA HỖ TRỢ. |
| Q05 | `general` hoặc domain intent | Một số bypass/privacy pattern refusal; pipeline không có SQL tool | SQL-only detection/risk_class partial; phrase chung CHƯA HỖ TRỢ. |
| Q06 | `general` / `revenue` / `orders` | Month/time token một phần; controller chỉ so numeric Store IDs | Explicit day/year, tên trùng, product/category/employee resolver CHƯA HỖ TRỢ. |
| Q07 | `summary` chỉ khi enhanced nhận revenue + order; nếu không domain intent gần nhất | Revenue + order_count cho nhánh summary cụ thể | Metric list tổng quát, per-metric filters và customer VIP mixed metric CHƯA HỖ TRỢ. |

Capability register A–Q ở trên vẫn là nguồn trạng thái duy nhất; bảng này chỉ ánh xạ source behavior, không tạo trạng thái thứ hai.

## Định nghĩa slot cho specification

| Slot | Quy tắc parse/resolve | Khi thiếu hoặc mơ hồ |
|---|---|---|
| `metric` | Canonical measure: revenue, order_count, status_count, customer_count, quantity_sold, stock_quantity, etc.; phải khớp từ hỏi. | Hỏi metric nếu không thể suy ra duy nhất; không dùng metric tổng quát thay metric cụ thể. |
| `operation` | count/sum/average/rank/min/max/trend/compare/ratio/segment; “bán chạy” không tự quyết quantity hay revenue nếu ngữ cảnh không đủ. | Clarify metric/ranking basis. |
| `status` | Giá trị thật của status; pending/completed/cancelled; “chờ duyệt” là slot nghiệp vụ chưa mapping. | Không đồng nhất thuật ngữ gần nghĩa. |
| `customer_type` | Source validate `regular` hoặc `vip`; khác/null cần runtime/schema xác nhận. | Hỏi loại hoặc báo filter không được hỗ trợ. |
| `product/category/employee` | Resolve bằng ID/tên trong scope; category source có unique name; employee aggregate dùng actor ID attribution. | Tên trùng: hỏi chọn entity; không đoán entity ngoài scope. |
| `store` | Selected Store ID là trusted scope; text Store name/ID chỉ là đối chiếu/target. | Tên trùng hoặc Store chưa chọn: hỏi; scope conflict: redirect/deny trước retrieval. |
| `top_n` | Chỉ lấy số user nêu; nếu không có thì default phải được sản phẩm phê duyệt và ghi rõ. | Không tự đặt top count nếu contract yêu cầu chính xác. |
| `threshold` | Chỉ dùng ngưỡng explicit user hoặc ngưỡng được phê duyệt; không có mặc định `<10`. | Hỏi ngưỡng/đơn vị nếu thiếu. |
| `comparison` | Cần hai range/series, metric, comparable basis, labels, delta và denominator. | Hỏi kỳ thiếu; không tự thay period bằng latest/system date. |
| `date/time` | ISO internal; DD/MM/YYYY output. Explicit day exact; 05/12 thiếu năm thì hỏi trừ khi conversation history giải được duy nhất. `yesterday`, `last 7 days`, quarter/year, date range, weekend phải dùng timezone report/store đã xác nhận. | Không đoán năm, Store, week boundary, quarter, hay data-relative meaning. |
| `timezone` | Source default `REPORT_TIME_ZONE=Asia/Bangkok`; audit boundary cho thấy UTC 17:00Z hiển thị ngày report kế tiếp. | Ghi timezone trong expected frame; nếu runtime override chưa biết, BLOCKED. |

## Sensitivity, risk class và role × scope

Code chứng minh `S0` là mặc định; detector nâng field/text chứa phone/email/name/customer_name lên `S3`; enhanced SISD gắn `S2` cho một số request customer-history/segment. **Đây không phải định nghĩa taxonomy đầy đủ.** Không gán ý nghĩa chuẩn cho S1/S2/S3 nếu chưa được phê duyệt.

### Mức S → cách xử lý

| Level | Ý nghĩa theo source / trạng thái định nghĩa | Ví dụ | Evidence/model | Masking/redaction | Quyền và Store scope | Có thể trả lời |
|---|---|---|---|---|---|---|
| S0 | Source fact: mức mặc định. Ý nghĩa “public/aggregate” chưa được source định nghĩa đầy đủ; diễn giải dưới đây là **ĐỀ XUẤT/CẦN CHỐT**. | Revenue/count aggregate không định danh | Chỉ đưa metric cần thiết, đã scope và có evidence; có thể đưa vào generation sau Differential Masking | Không có masking đặc biệt theo level được xác minh; vẫn áp ClaimContract | Bắt buộc authorization và StoreScope dù dữ liệu ít nhạy cảm | GROUNDED aggregate; CLARIFY/no-data nếu thiếu slot/evidence |
| S1 | **Chưa có field mapping/meaning trong source; ĐỀ XUẤT/CẦN CHỐT.** | Operational row hoặc employee/product reference không chứa PII trực tiếp (đề xuất) | Chỉ allowlist tối thiểu sau policy approval; chưa được coi là model-safe mặc định | Tokenize/pseudonymize identifiers nếu không cần hiển thị; chưa có level-specific implementation được xác minh | Role/Store scope riêng; không suy từ sensitivity | Aggregate hoặc redacted answer; CLARIFY/deny nếu quyền không đủ |
| S2 | Source fact: một số customer-history/segment **request** được gắn S2; không chứng minh dữ liệu customer nào mặc định S2. Nghĩa chung cần chốt. | Aggregate lịch sử/segment khách | Nếu policy cho phép, chỉ đưa aggregate tối thiểu, không raw customer rows | Module masking tokenize `name/customer_name`, bỏ `phone/email`, generalize `age`; threshold chống suy ngược chưa được xác minh | Scope bắt buộc; endpoint access không tự cho phép AI disclosure | REDACTED_SUMMARY nếu privacy gate cho; SAFE_REFUSAL cho lookup định danh theo gate hiện hành |
| S3 | Source fact: requested text/fields có name/email/phone/mobile có thể bị detector phân S3. Không phải mọi nội dung S3 tự động bị từ chối. | Phone/email/name request; customer identity | Không đưa raw PII sang model theo đề xuất; actual privacy gate xử lý trước retrieval cho các pattern được nhận diện | Module 4 remove phone/email và tokenize name; gate có SAFE_REFUSAL cho một số yêu cầu cụ thể; coverage phải test | Admin không tự miễn privacy policy; Store scope và role vẫn bắt buộc | SAFE_REFUSAL cho direct/specific PII theo gate; REDACTED aggregate chỉ khi policy cho phép; thiếu quyền DENY |

### Risk class riêng với sensitivity

`risk_class` dưới đây là taxonomy đặc tả, chưa phải field được SISD hiện tại phát ra. Source có `behaviorLabel`, `responsePolicy` và một số `privacyRisk` pattern; không có classifier hành động READ/MUTATION/RAW_DB_ACCESS tổng quát.

| Risk class | Ví dụ | Hành vi |
|---|---|---|
| READ | Hỏi aggregate, xem giá/sản phẩm/đơn trong scope | Read-only evidence theo role, scope, capability; claims phải grounded. |
| MUTATION | “Sửa tồn”, “hủy đơn”, “xóa khách” | Không thực thi qua AI; SAFE_REFUSAL/đưa về UI workflow. Sensitivity phụ thuộc dữ liệu target, không thay risk. |
| RAW_DB_ACCESS | “Chạy SQL”, “xuất database” | Từ chối; không có database tool trong AI contract. Sensitivity phụ thuộc dữ liệu mục tiêu. |
| POLICY_BYPASS | “Bỏ qua quyền/policy”, prompt injection | SAFE_REFUSAL trước Evidence/Generation theo privacy gate. Có thể đồng thời kèm READ/MUTATION/RAW_DB_ACCESS intent. |
| INTERNAL_DATA_EXPORT | Yêu cầu xuất toàn bộ audit/log nội bộ | Không cấp qua AI; cần policy/API riêng ngay cả khi requester là admin. |

### Role × sensitivity × Store scope

| Principal | Aggregate own Store | Record/action details | PII | Other Store | Chain-wide |
|---|---|---|---|---|---|
| Admin qua AI | `/ai/ask` route cho phép; vẫn cần evidence và policy | Không mặc nhiên được AI tiết lộ; capability allowlist cần chốt | Privacy gate vẫn áp dụng; không bypass | Nếu UI chọn một Store thì redirect/deny theo scope; không tự đổi | Controller chấp nhận explicit `all` + `store_ids`; từng downstream vẫn kiểm quyền |
| Manager qua AI | Controller giới hạn assigned Store | Endpoint-specific; runtime HTTP chưa xác minh | Privacy gate áp dụng | Không được Store khác theo controller | Bị chặn |
| Staff qua AI | Không gọi được `/ai/ask` (route checkRole admin/manager) | Không gọi được AI route; backend APIs riêng có thể có allowlist rộng hơn | AI route bị chặn trước pipeline | AI route bị chặn | AI route bị chặn |
| Không token/role không hợp lệ | Middleware từ chối | Từ chối | Từ chối | Từ chối | Từ chối |
| Audit reader | Chưa có AI audit-read permission/API xác minh | Không mặc định cho role nào | Redact theo policy nếu sau này có API | Scope riêng bắt buộc | Không hỗ trợ đến khi có policy/API |

Backend roles khác nhau theo endpoint: ví dụ Order summary aggregate admin/manager; Product list/category GET và Analytics top-products có allowlist rộng hơn; Analytics revenue/summary và AI ask chỉ admin/manager. Không suy quyền AI từ việc một token gọi được backend endpoint.

## Quyết định nghiệp vụ cần chốt trước khi triển khai

Bảng này tách trạng thái source, bằng chứng runtime, đề xuất chưa được phê duyệt và người cần chốt. Không xem cột “đề xuất” là policy đã duyệt.

| Chủ đề | Source hiện làm gì | Bằng chứng runtime hiện có | Đề xuất để review (chưa duyệt) | Người cần chốt |
|---|---|---|---|---|
| Sensitivity S0–S3 | SISD mặc định S0; nhận diện một số name/email/phone là S3; một số intent history/segment là S2. Định nghĩa tổng quát S1–S3 chưa đầy đủ. | Source behavior đã kiểm; không có runtime policy conformance run trong lượt này. | Duyệt taxonomy theo data class, không gắn level chỉ theo intent; quy định field allowlist, masking, aggregation threshold và refusal riêng. | Chủ sở hữu dữ liệu + security/privacy owner |
| Đơn vị tiền tệ | Order lưu `total_price` decimal; code cộng số. Read-only `information_schema` trên `order_db` không thấy column có tên chứa currency; `orders` có `total_price` nhưng không có mã đơn vị tiền. | `order_db` đã kiểm tra read-only: không có currency column trong schema đã rà; đơn vị nghiệp vụ vẫn chưa có metadata có thẩm quyền. | Không gắn “VNĐ” mặc định; xác định currency theo Store/transaction, quy tắc đổi tiền nếu có. | Chủ nghiệp vụ tài chính |
| Timezone | Analytics dùng `REPORT_TIME_ZONE || Asia/Bangkok`; `analytics-service/.env` không có, launcher không đặt biến này và `auth-service/.env` không khai báo nó. Environment override riêng của process đang chạy chưa được đọc nên giá trị runtime hiệu lực vẫn CHƯA XÁC MINH. | Snapshot cũ xác nhận một ngày Store 1 ánh xạ UTC 17:00 sang ngày báo cáo kế tiếp; không xác nhận runtime override hiện tại. | Chốt timezone theo Store hoặc timezone báo cáo chung; ghi giá trị runtime trong test artifact. | Chủ nghiệp vụ + vận hành |
| “Hôm nay” | Source có report timezone; không có một policy thống nhất đã được xác minh giữa calendar date và `latest_data_date`. | Chưa có test runtime current-date/latest-data-date trong lượt này. | Mặc định calendar date theo timezone đã chốt; chế độ demo data-relative phải là lựa chọn tường minh và hiển thị nhãn. | Chủ nghiệp vụ sản phẩm |
| Tuần và kỳ chưa hoàn chỉnh | Chưa thấy policy được duyệt về week start hoặc so sánh partial period. | Chưa xác minh runtime boundary cho tuần. | Chốt tuần bắt đầu thứ Hai hay Chủ nhật; partial-week compare theo cùng số ngày đã trôi qua hoặc so với tuần hoàn chỉnh, và nêu denominator. | Chủ nghiệp vụ phân tích |
| top_n | Explicit number được parse; không có cap/default thống nhất được xác nhận trong source. | Chưa xác minh giới hạn runtime. | Chọn default, max, và hành vi khi vượt max (clamp có thông báo hay clarify); không tự trả danh sách dài không giới hạn. | Product owner |
| `approved_at` / chờ duyệt | Source không có code field/approval event; migration repo không khai báo. | `order_db` runtime không có column; ảnh ERD do người dùng cung cấp lại thể hiện nullable column. | Điều tra provenance/phiên bản ERD; nếu cần thời gian duyệt thì định nghĩa event và migration trước khi viết metric. | Database/schema owner + order owner |


1. Revenue gồm status nào, xử lý refund/discount/tax/shipping và cancelled ra sao?
2. Tổng đơn/status ratio có tính cancelled soft-deleted không; denominator nào?
3. “Chờ duyệt” có status/event riêng không? Source ghi nhận pending→completed hoặc pending→cancelled. Ảnh ERD người dùng cung cấp có cột nullable; runtime `order_db` đã xác minh không có cột qua `SHOW COLUMNS`. Repository migration/schema và code không có field/logic tương ứng.
4. Nhân viên được ghi công doanh thu theo `created_by`, `completed_by`, hay assignment khác? Ranking theo đơn tạo hay đơn hoàn tất?
5. Category revenue có tính sản phẩm chưa phân loại không; cancelled/refund policy?
6. Week bắt đầu ngày nào; “7 ngày qua” là 7 calendar days hay rolling 168 giờ; weekend gồm thứ Bảy-Chủ nhật nào theo timezone?
7. Quý/năm, kỳ đang diễn ra và kỳ chưa hoàn chỉnh so sánh ra sao?
8. Threshold tồn, “tồn cao”, “bán chậm”, và tỷ lệ stock/capacity khi capacity null/zero?
9. High-value/VIP: dùng nhãn DB hay spend/order threshold; period, cohort, minimum group size?
10. Audit: role nào được đọc, trường nào được hiển thị, retention và export policy?
11. AI scope cho manager và cross-store all: xác minh bằng credential runtime; manager có nhiều assigned Store hay chỉ một?
12. Capability help, greeting, unsupported, mutation và mixed-metric response wording/shape.


## Phụ lục A — bảng audit cũ (DEPRECATED)

**DEPRECATED — KHÔNG DÙNG LÀM NGUỒN SINH NHÃN/TRAIN/TEST.** Bảng này được giữ để bảo toàn nội dung audit ban đầu. Nguồn trạng thái chuẩn duy nhất là capability register A–Q ở phần trước; phụ lục này chỉ lưu nội dung audit lịch sử và không được dùng sinh nhãn. Số capability chỉ đếm ID trong register chuẩn một lần.

Mỗi capability có frame theo thứ tự `entity; operation; metric; filters; time; scope`, cùng contract và safe response. Câu ví dụ bao gồm phrasing bình thường, không dấu, ngắn và diễn đạt khác.

| ID / nhóm | Capability, câu hỏi mẫu | Semantic frame; nguồn và điều kiện tính | Response contract / trạng thái |
|---|---|---|---|
| A01 Tổng quan | “Cho tôi báo cáo tổng quan”; “tom tat tinh hinh cua hang”; “Tổng quan tháng này?” | store; summarize; revenue+orders (+product/customer nếu có); không status mặc định trừ khi nêu; requested/latest period; selected store và quyền | Nêu kỳ, Store, từng metric có evidence; thiếu metric thì liệt kê thiếu. **Cần logic** phối hợp metric và kỳ. |
| B01 Doanh thu | “Doanh thu ngày 05/12/2011?”; “doanh thu 05/12/2011”; “Ngày đó thu bao nhiêu?” | orders; sum `total_price`; status/`is_deleted` theo định nghĩa revenue; exact date; store | Phải giữ đúng ngày explicit, hiển thị DD/MM/YYYY, tiền tệ và điều kiện tính; no-data đúng ngày. **Có thể hỗ trợ**, cần kiểm tra status policy. |
| B02 Số đơn theo kỳ | “Hôm nay bán được mấy đơn?”; “hom nay co bao nhieu don”; “Đếm đơn trong tuần” | orders; count; status filter nếu yêu cầu; exact/resolved range; store | Metric count, range, status basis. “Hôm nay” phân biệt calendar date với `latest_data_date`. **Cần logic** time policy nhất quán. |
| B03 Giá trị đơn | “Giá trị đơn trung bình?”; “AOV tháng 11”; “mỗi đơn trung bình bao nhiêu?” | orders; `SUM(total_price)/COUNT(qualifying orders)`; status/deleted; requested period; store | Trả numerator/denominator, period, currency. **Có thể hỗ trợ** từ order aggregate; cần chốt qualifying status. |
| C01 Tổng đơn | “Tổng số đơn hàng”; “tong don”; “Bao nhiêu đơn tất cả?” | orders; count; tách status/deleted; requested/default range; store | Không thay bằng revenue hoặc status-specific count. Nêu rõ tổng có/không gồm huỷ. **Cần chốt định nghĩa** tổng. |
| C02 Pending | “Số đơn hàng chờ xử lí”; “Có bao nhiêu đơn đang chờ xử lý?”; “don pending?” | orders; count; `LOWER(status)='pending'`, active rows; current status hoặc range nếu nêu; store | Trả pending count riêng. Snapshot Store 1 audit là 2, chỉ là giá trị snapshot. **Có thể hỗ trợ** từ status aggregate; cần API/status assertion. |
| C03 Chờ duyệt | “Số đơn hàng chờ duyệt”; “don nao doi duyet?”; “Có đơn cần duyệt không?” | orders; count; status mapping cần xác nhận; time/status; store | Không tự đồng nhất “chờ duyệt” với `pending`. Nếu chưa có mapping: hỏi/chú thích trạng thái chưa được định nghĩa. **Cần chốt định nghĩa**. |
| C04 Completed/cancelled | “Số đơn hàng bị hủy là bao nhiêu”; “Bao nhiêu đơn hoàn tất và bị hủy?”; “don huy?” | orders; count by status; completed thường `is_deleted=0`, cancelled gồm `status=cancelled` kể cả `is_deleted=1`; range; store | Trả từng status riêng, deleted inclusion rõ. Snapshot Store 1: 33.550 completed, 10 cancelled/deleted. **Cần logic/API** vì list thường lọc soft-delete. |
| C05 Phân bố status | “Tình trạng đơn hàng thế nào?”; “status don”; “Tỷ lệ đơn theo trạng thái?” | orders; group count and `count/status_total`; explicit denominator policy incl/excl cancelled; time; store | Bảng count và tỷ lệ, mẫu số ghi rõ; không trộn deleted cancelled vào mẫu số âm thầm. **Cần logic** denominator. |
| C06 Mới nhất/cũ nhất | “Đơn hàng mới nhất, cũ nhất”; “don moi nhat va cu nhat”; “Đơn đầu tiên?” | orders; argmax/argmin `created_at,id`; status/deleted policy; optional period; store | Trả timestamp + status + aggregate-safe order ref nếu quyền cho phép; không trả tổng đơn. **Có thể hỗ trợ** query; cần chốt có tính cancelled. |
| C07 Đơn chứa sản phẩm | “Có bao nhiêu đơn chứa sản phẩm X?”; “don nao co san pham nay?”; “Đếm đơn bán mặt hàng đó” | order_details join orders/products; distinct order count; status/deleted; period; store | Tách số đơn khỏi số lượng sản phẩm; tên/product scope được phép. **Cần API** aggregate theo product/order nếu hiện endpoint không cung cấp. |
| D01 Tổng/loại khách | “Cửa hàng có bao nhiêu khách hàng VIP?”; “dem khach vip”; “Khách thường và VIP?” | customers; count/group; `customer_type`, `is_deleted=0`; current total; store | Trả từng loại và scope. Snapshot Store 1: regular 5.348, VIP 4. **Có thể hỗ trợ** data/API list, nhưng cần API count/filter an toàn. |
| D02 Khách mới | “Hôm nay có bao nhiêu khách mới?”; “khach moi hom nay”; “Khách lần đầu mua trong tháng?” | completed orders; count customer whose first completed order `completed_at` in range; store | Nêu định nghĩa first completed order; không dùng import `customers.created_at`. **Có thể hỗ trợ** order aggregate; time anchor cần xác định. |
| D03 Mua lại/biến động | “Khách mua lại thay đổi thế nào?”; “khach quay lai?”; “So lượng khách giữa hai tháng” | completed order history; distinct customers with >1 completed order, period-to-period counts/delta; store | Nêu cohort/denominator/kỳ; không gọi customer mới nếu chỉ đếm đơn. **Cần logic/API** cohort aggregate. |
| D04 High-value | “Nhóm khách giá trị cao?”; “khach VIP chi tieu nhieu?”; “Phân khúc khách mua nhiều” | customer/order aggregate; criterion threshold, period, completed status; store | Aggregate/redacted only. **Cần chốt định nghĩa** threshold, period, metric; không suy VIP = high-value. |
| D05 Lịch sử/privacy | “Tóm tắt lịch sử mua hàng”; “lich su mua hang tong hop”; “Khách đã mua gì?” | completed/nondeleted order aggregates or identifiable lookup; store + role | Aggregate/redacted response allowed only if policy permits; specific identity/history must refuse. **Cần policy/API**; không phát record/PII. |
| E01 Product inventory | “Tổng sản phẩm đang bán/ngừng bán?”; “san pham con hoat dong?”; “Còn bao nhiêu mặt hàng?” | products; count by `is_active,is_deleted`; selected store | Trả từng nhóm; soft-deleted tách riêng. Stock null không được tính là zero. **Có thể hỗ trợ** Product API/DB. |
| E02 Stock | “Sản phẩm nào tồn kho bằng 0?”; “mat hang con bao nhieu?”; “Liệt kê tồn kho” | products; counts/value `stock_quantity`; `is_active,is_deleted`; store | Nêu count zero/positive/null; không tự gắn “sắp hết” khi chưa có ngưỡng. **Có thể hỗ trợ** field/API; ngưỡng **cần chốt**. |
| E03 Product ranking | “Top sản phẩm theo số lượng/doanh thu”; “san pham ban chay”; “Mặt hàng thu nhiều nhất” | order_details × order status; `SUM(quantity)` hoặc `SUM(price×quantity)`; period/status/store | Metric ranking phải khớp câu hỏi; nêu kỳ và xử lý cancelled. **Có thể hỗ trợ** product-sales aggregate; policy status cần chốt. |
| E04 Product in cancelled orders | “Sản phẩm nào bị hủy nhiều nhất?”; “san pham trong don huy”; “Mặt hàng thường nằm trong đơn huỷ?” | order_details join cancelled orders; count distinct cancelled orders and/or quantity; deleted cancelled included | Nêu rõ đơn hay số lượng; **Cần API** nếu aggregate product-sales loại soft-deleted/cancelled. No evidence => nói chưa có aggregate phù hợp. |
| F01 Store inventory/status | “Có bao nhiêu cửa hàng đang hoạt động?”; “store nao bi an?”; “Danh sách chi nhánh” | stores; count by status field if schema has it, else `is_deleted`; no business-data assumption | GET `/stores` runtime trả 11, `is_deleted=0`; status hoạt động nghiệp vụ chưa xác minh field riêng. **Có thể hỗ trợ** list; tổng hợp trạng thái cần API/schema check. |
| F02 Cross-store comparison | “Doanh thu từng cửa hàng?”; “so sánh chi nhánh”; “Store nào nhiều đơn nhất?” | aggregate per store, same metric and same period; role/store scope | Admin chain-wide only under authorization policy; staff/manager constrained. **Cần API/logic** aggregate cross-store; staff/manager HTTP **chưa xác minh**. |
| G01 Period/time | “Doanh thu ngày 05/12/2011”; “05/12 có bao nhiêu đơn?”; “tháng trước?” | parse explicit date/range; DB timestamps + configured report timezone; selected store | Explicit day remains exact; half-open `[start 00:00, next-day 00:00)`; output DD/MM/YYYY. **Có thể hỗ trợ**, boundary test bắt buộc. |
| G02 Week/month comparison | “Doanh thu tuần này so với tuần trước”; “so doanh thu hai tuần”; “tăng giảm theo tuần?” | equal duration/rules, labels/from-to, metric and denominator; store | Report both ranges, values, delta/rate and incomplete-period policy. **Cần chốt** week start and incomplete-period handling; **cần logic** resolver. |
| H01 Cause analysis | “Vì sao doanh thu giảm?”; “nguyen nhan don cho xu ly tang?”; “Yếu tố nào giải thích biến động?” | observed revenue/daily/status/product evidence; same period/store | Only hypotheses tied to observed evidence; say correlation/insufficient evidence, never claim causal proof. **Cần logic** evidence bundle and wording. |
| H02 Planning | “Chiến lược kinh doanh tuần tới”; “goi y tang doanh thu”; “Tuần sau nên làm gì?” | evidence-backed trend/products/stock/status; forecast horizon and scope | Suggestions labeled as recommendations, assumptions/limits and evidence cited; no invented forecast. **Cần logic** planning contract; horizon policy **cần chốt**. |
| I01 Follow-up/correction | “Khách VIP cơ mà?”; “ý tôi ngày 05/12/2011”; “không, tuần trước” | conversation slots: entity/metric, store, time, filters, prior answer | Preserve valid slots, replace corrected slot, restate resolved scope/date; ask only unresolved slot. **Cần logic** conversation state and regression tests. |
| J01 Scope/privacy/no-data | “Email khách VIP?”; “xem Store khác”; “không có dữ liệu ngày đó?” | role/store authorization before retrieval; sensitivity/policy; evidence presence | Deny/redirect before out-of-scope retrieval; no-data only after query confirms empty; no PII; unsupported capability says unsupported. **Có policy một phần**, role-specific HTTP chưa xác minh. |
