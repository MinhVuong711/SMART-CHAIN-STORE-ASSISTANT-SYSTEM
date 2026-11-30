# 6. Thực nghiệm và đánh giá

## 6.1. Mục tiêu thực nghiệm

| Thành phần | Mục tiêu | Chỉ số |
|---|---|---|
| Quality | Đánh giá câu trả lời theo ground truth và tập có thể đánh giá | Correct, Incorrect, Null, Coverage, Accuracy evaluable |
| Latency | Đo thời gian phản hồi end-to-end | Average, p50, p95 |
| Cost/LLM usage | Đo mức sử dụng mô hình ngôn ngữ | Số lần gọi, input/output tokens |
| Privacy | Kiểm tra giảm dữ liệu trước khi gửi cho mô hình | Số record/bytes trước và sau Differential Masking |
| Groundedness | Kiểm tra claim với evidence | PASS, REPAIR, FAIL |
| Adaptive routing | Đánh giá quyết định route và khả năng phản ứng với trạng thái vận hành | Route match, decision boundary |
| Multi-store authorization | Kiểm tra store scope và quyền truy cập | PASS/DENY, authorization violations |

Kiến trúc thực nghiệm sử dụng local services, SISD, Pareto Router, Rule/Hybrid/LLM-assisted, Differential Masking, Local LLM Adapter, Semantic Re-anchoring, Output Guard và logging.

## 6.2. Dataset sử dụng

### Online Retail II

Dataset sau cleaning có:

| Thành phần | Số lượng |
|---|---:|
| Products | 4,631 |
| Orders | 36,969 |
| Order details | 791,045 |
| Khoảng thời gian | 2009-12-01 – 2011-12-09 |

Dataset không có khái niệm chi nhánh bán lẻ trực tiếp. Nghiên cứu ánh xạ thuộc tính `Country` thành các chi nhánh mô phỏng nhằm kiểm thử store scope và phân tích đa chi nhánh.

| Store | Mapping | Orders | Revenue |
|---:|---|---:|---:|
| 1 | United Kingdom | 33,541 | 14,444,491.71 |
| 2 | Germany | 789 | 425,578.38 |
| 3 | France | 614 | 348,967.05 |
| 4 | EIRE | 567 | 616,897.33 |
| 5 | Netherlands | 228 | 554,039.74 |
| 6 | Other countries | 1,230 | 1,041,576.95 |

`authorization_violation_count = 0`. Các store ở trên là nhánh mô phỏng, không phải chi nhánh thật có trong dataset gốc.

### Mall Customer Segmentation

Mall Customer Segmentation được giữ làm dataset bổ trợ cho hướng phân tích/phân khúc khách hàng. Trong phạm vi thực nghiệm hiện tại chưa có quantitative benchmark hoàn chỉnh cho dataset này; các kết quả định lượng chính chỉ sử dụng Online Retail II.

## 6.3. Chuẩn bị dữ liệu thực nghiệm

| Đầu vào | Xử lý | Đầu ra |
|---|---|---|
| Online Retail II | Giữ `Quantity > 0`, `UnitPrice > 0`, loại credit invoice, bỏ record thiếu `CustomerID`/`InvoiceNo`/`StockCode`, nhóm theo invoice | Products, orders và order details hợp lệ |
| Country | Ánh xạ deterministic sang `store_id` | Dữ liệu đa store mô phỏng |
| CustomerID | Nạp customer unique, không tạo PII | Customer records dùng cho resolver |

Các bảng benchmark được import idempotent và kiểm tra tính toàn vẹn giữa orders và order details.

## 6.4. Xây dựng tập câu hỏi thực nghiệm

RetailQA canonical gồm 36 query, được phân bố như sau:

| Intent | Số câu |
|---|---:|
| revenue | 3 |
| summary | 4 |
| trend | 4 |
| comparison | 4 |
| top_products | 5 |
| orders | 4 |
| customers | 8 |
| cause_analysis | 3 |
| planning | 1 |
| **Tổng** | **36** |

Ground-truth resolver đạt `36/36` query. Ngoài tập canonical, RetailQA-MultiStore gồm 6 query kiểm thử riêng: 4 query analytics/data, 1 Staff cross-store DENY và 1 Admin cross-store ALLOW. Sáu query này không trộn vào 36 query canonical.

## 6.5. Các cấu hình so sánh

| Cấu hình | Cách xử lý | Vai trò |
|---|---|---|
| RULE_ONLY | Chỉ dùng Rule/backend deterministic | Baseline không LLM |
| STATIC_HYBRID | Dùng route policy cố định | Baseline kết hợp |
| ADAPTIVE_RULE_LLM | Pareto Router V1 và RoutingState | Benchmark chính |
| Adaptive Router V2 | Grid latency/failure có state độc lập | Controlled routing experiment, không gộp vào Accuracy 36 query |

Các cấu hình dùng cùng RetailQA, ground truth, masking, re-anchoring và evaluator. LLM là mô hình ngôn ngữ chạy cục bộ thông qua Local LLM Adapter.

## 6.6. Chỉ số và kết quả đánh giá

### Quality

| Mode | Correct | Incorrect | Null | Evaluable | Correct/Total | Coverage | Accuracy evaluable |
|---|---:|---:|---:|---:|---:|---:|---:|
| RULE_ONLY | 27 | 4 | 5 | 31 | 75.00% | 86.11% | 87.10% |
| STATIC_HYBRID | 17 | 3 | 16 | 20 | 47.22% | 55.56% | 85.00% |
| ADAPTIVE_RULE_LLM | 20 | 1 | 15 | 21 | 55.56% | 58.33% | 95.24% |

Accuracy evaluable sử dụng mẫu số khác nhau giữa các cấu hình nên không được dùng độc lập để kết luận cấu hình nào vượt trội. Trên common evaluable set gồm 17 query:

| Mode | Correct | Accuracy |
|---|---:|---:|
| RULE_ONLY | 16/17 | 94.12% |
| STATIC_HYBRID | 16/17 | 94.12% |
| ADAPTIVE_RULE_LLM | 16/17 | 94.12% |

Trên tập câu hỏi cùng đánh giá được, ba cấu hình cho kết quả factual tương đương; chưa có cơ sở kết luận Adaptive vượt trội về factual accuracy.

### Latency và mức sử dụng LLM

| Mode | Average (ms) | p50 (ms) | p95 (ms) | LLM calls | Input tokens | Output tokens |
|---|---:|---:|---:|---:|---:|---:|
| RULE_ONLY | 899.25 | 101 | 4,043 | 0 | 0 | 0 |
| STATIC_HYBRID | 4,848.50 | 3,407 | 13,427 | 28/36 | 123,360 | 3,691 |
| ADAPTIVE_RULE_LLM | 7,491.17 | 3,806 | 43,916 | 24/36 | 159,005 | 3,295 |

Adaptive giảm số lần kích hoạt LLM so với Static (24 so với 28), nhưng benchmark hiện tại chưa cho thấy lợi thế về latency.

### Privacy và data minimization

| Query | Original records | SafeEvidence records | Original bytes | SafeEvidence bytes | Record reduction | Byte reduction |
|---|---:|---:|---:|---:|---:|---:|
| Q022 | 5,878 | 5 | 484,097 | 643 | 99.915% | 99.867% |
| Q025 | 5,878 | 50 | 752,502 | 3,674 | 99.149% | 99.512% |

Đây là Differential Masking/data minimization, không phải Differential Privacy. Với Q025, phone/email được loại bỏ khỏi payload. Việc đánh giá leakage PII đầy đủ ngoài các kiểm thử hiện có vẫn là một giới hạn.

### Groundedness và Semantic Re-anchoring

| Mode | LLM responses | PASS | REPAIR | FAIL | Factual FAIL | Unverifiable/incomplete | Qualitative/non-deterministic |
|---|---:|---:|---:|---:|---:|---:|---:|
| STATIC_HYBRID | 28 | 7 | 2 | 19 | 3 | 12 | 4 |
| ADAPTIVE_RULE_LLM | 24 | 6 | 2 | 16 | 1 | 11 | 4 |

| Chỉ số | STATIC_HYBRID | ADAPTIVE_RULE_LLM |
|---|---:|---:|
| Factual failure rate | 3/13 = 23.08% | 1/10 = 10.00% |
| Verification coverage | 46.43% | 41.67% |

`FAIL` không đồng nghĩa với hallucination. Các FAIL không factual chủ yếu là claim thiếu, metric không kiểm chứng được, evidence shape/claim contract không phù hợp hoặc câu hỏi qualitative.

Các factual FAIL được xác nhận:

- STATIC_HYBRID: Q004, Q010, Q025.
- ADAPTIVE_RULE_LLM: Q025.

Các trường hợp REPAIR Q026 và Q034 đều thành công trên cả Static và Adaptive (`2/2` evaluable). Điều này cho thấy hệ thống có thể hiệu chỉnh claim khi evidence cung cấp giá trị thay thế xác định, nhưng không khẳng định hiệu quả trên mọi loại query.

### Output Guard

| Re-anchor | Production behavior |
|---|---|
| PASS | Trả answer đã kiểm chứng |
| REPAIR | Trả answer đã sửa theo evidence |
| FAIL | Không trả unsupported LLM answer; fallback về Rule/backend deterministic |

Experiment runner vẫn lưu LLM response khi FAIL để audit; đây không phải output gửi tới người dùng.

Q025 là factual failure quan trọng: claim `customer_count = 5878` đúng, nhưng claim `customer_records_truncated = 0` trái với evidence cho biết dữ liệu đã bị truncate. Vì claim sai thật, Re-anchoring không thể biến trường hợp này thành PASS mà không bịa dữ liệu.

### Multi-store authorization

| Test | Result |
|---|---|
| Staff same-store | PASS |
| Staff cross-store | DENY 403 |
| Missing `store_id` | Dùng `user.store_id` |
| Admin cross-store | ALLOW |
| Authorization violations | 0 |
| Unexpected leakage | 0 |

### Adaptive routing

Trong RetailQA benchmark V1, `adaptive divergence = 0`: RoutingState thay đổi nhưng chưa làm thay đổi quyết định route trong workload này. Đây không phải bằng chứng rằng Adaptive luôn thích nghi tốt hơn.

Adaptive Router V2 được đánh giá riêng trong controlled experiment với cấu hình cố định:

- `wQ=.30, wL=.15, wC=.15, wP=.15, wG=.25`.
- Grid `6 latency × 6 failure × 3 profile = 108 decisions`.
- Adaptive state divergences: `10`.
- Static route changes: `0`.

| Profile | Baseline | First switch | Chuyển route | Decision margin |
|---|---|---|---|---:|
| Q001 | LLM_ASSISTED | 1,000 ms / failure 1.0 | LLM_ASSISTED → RULE | 0.007 |
| Q005 | LLM_ASSISTED | 2,000 ms / failure 1.0 | LLM_ASSISTED → HYBRID | 0.001 |
| Q019 | LLM_ASSISTED | Không switch trong grid | — | 0.0135 tại 10,000 ms / failure 1.0 |

Q001 quay lại `LLM_ASSISTED` ở recovery step 2. Kết quả này là controlled routing experiment, không phải factual benchmark. Nó cho thấy Router V2 có decision boundary theo trạng thái vận hành, nhưng chưa chứng minh lợi thế tổng thể trên workload thực tế.

## 6.7. Quy trình thực nghiệm tổng thể

| Bước | Đầu vào | Xử lý | Đầu ra |
|---:|---|---|---|
| 1 | Dataset đã làm sạch | Import và kiểm tra schema | Database benchmark |
| 2 | RetailQA và metadata | Resolve ground truth | 36 query, resolver 36/36 |
| 3 | Ba cấu hình benchmark | Chạy Rule/Static/Adaptive | JSONL kết quả canonical |
| 4 | Kết quả canonical | Offline evaluator | Correct, null, coverage, accuracy |
| 5 | LLM claims và evidence | Masking/Re-anchoring analysis | PASS/REPAIR/FAIL và groundedness |
| 6 | Multi-store queries | Kiểm tra store scope | Authorization results |
| 7 | Query profiles và state fixture | Adaptive V2 sensitivity | Decision boundaries |
| 8 | Các metric đã xác nhận | Tổng hợp bảng và giới hạn | Section 6 report |

## 6.8. Kết luận

Thực nghiệm xác nhận pipeline Rule/Hybrid/LLM-assisted hoạt động trên dữ liệu Online Retail II với ground truth resolver đạt 36/36. Differential Masking làm giảm mạnh kích thước evidence trước khi gửi cho Local LLM Adapter. Semantic Re-anchoring phân biệt được PASS, REPAIR và FAIL; trong production, Output Guard fallback về Rule/backend deterministic khi claim không được kiểm chứng. Kiểm thử multi-store mô phỏng cho thấy store scope được thực thi, với `authorization_violation_count = 0` và không phát hiện rò rỉ ngoài phạm vi.

Trên common evaluable set 17 query, RULE_ONLY, STATIC_HYBRID và ADAPTIVE_RULE_LLM đều đạt 16/17. Vì vậy chưa có cơ sở kết luận Adaptive có factual accuracy cao hơn baseline. Adaptive giảm số lần gọi LLM so với Static nhưng chưa cho thấy lợi thế latency. Controlled sensitivity analysis riêng cho Router V2 cho thấy decision boundary tại các mức suy giảm vận hành xác định; đây là bằng chứng về khả năng phản ứng của Router, không phải bằng chứng Adaptive vượt trội trên workload RetailQA.

### Limitations

| Hạn chế | Ảnh hưởng |
|---|---|
| Multi-store được mô phỏng từ `Country` | Không đại diện đầy đủ cho chi nhánh bán lẻ thực tế |
| Common evaluable set chỉ 17/36 | So sánh factual trực tiếp có phạm vi hạn chế |
| Nhiều câu qualitative chưa chấm tự động đầy đủ | Accuracy không thể suy ra cho toàn bộ câu hỏi |
| Router V2 sensitivity là controlled experiment | Chưa phải kết quả benchmark factual |
| Mall Customer và local LLM full benchmark chưa hoàn tất | Chưa thể kết luận cho hai hướng này |

**Draft verification notes**

- Statements removed as overclaim: “Adaptive có Accuracy cao nhất”, “Adaptive nhanh hơn Static”, “Adaptive luôn tốt hơn Static”, và “Re-anchor FAIL = hallucination”.
- Limitations retained: mô phỏng multi-store từ Country; common evaluable set 17/36; query qualitative chưa đánh giá đầy đủ; Router V2 chỉ là controlled experiment; Mall Customer/local LLM full benchmark chưa hoàn tất.
- Numbers requiring no further verification: Online Retail II counts and date range; multi-store order/revenue counts; resolver 36/36; three-mode quality/latency/token tables; common set 16/17; Q022/Q025 minimization; groundedness and repair counts; Router V2 grid and switch thresholds; authorization violations 0.
- Numbers still marked incomplete: Mall Customer quantitative results, full local-LLM 36-query benchmark, and deterministic accuracy for qualitative/non-deterministic claims.
